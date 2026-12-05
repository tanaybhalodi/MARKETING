import "server-only";
import { settleCampaign, UNCERTAIN } from "../campaigns";
import { db } from "../db";
import { getWhatsAppConfig } from "../settings";
import { getFile } from "../storage";
import { sendTemplate, uploadMedia, WhatsAppError } from "./api";
import { type Failure, MAX_ATTEMPTS, retryDelay } from "./errors";
import { needsMedia, templateComponents, templateInfo } from "./templates";

type Config = Awaited<ReturnType<typeof getWhatsAppConfig>>;
type Outcome = "sent" | "failed" | "wait";

const STALE_MS = 2 * 60_000;
const WAIT_MS = 5 * 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let running = false;

/** Takes up to `limit` due messages for this process; other processes skip them (FOR UPDATE SKIP LOCKED). */
async function claim(limit: number) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE "CampaignRecipient"
    SET "status" = 'SENDING', "lockedAt" = now(), "attempts" = "attempts" + 1, "updatedAt" = now()
    WHERE "id" IN (
      SELECT r."id" FROM "CampaignRecipient" r
      JOIN "Campaign" c ON c."id" = r."campaignId"
      WHERE r."status" = 'QUEUED' AND c."status" = 'SENDING' AND c."method" = 'API'
        AND (r."nextAttemptAt" IS NULL OR r."nextAttemptAt" <= now())
      ORDER BY r."createdAt", r."id"
      LIMIT ${limit}
      FOR UPDATE OF r SKIP LOCKED
    )
    RETURNING "id"`;
  return rows.map((r) => r.id);
}

/** A message stuck in SENDING means the process died mid-send: it may have gone out, so it is not resent. */
async function recoverInterrupted() {
  const stuck = await db.campaignRecipient.findMany({ where: { status: "SENDING", lockedAt: { lt: new Date(Date.now() - STALE_MS) } }, select: { id: true, campaignId: true } });
  if (!stuck.length) return;
  await db.campaignRecipient.updateMany({
    where: { id: { in: stuck.map((s) => s.id) } },
    data: { status: "FAILED", lockedAt: null, error: `${UNCERTAIN} sending was interrupted; it may or may not have reached the dealer` },
  });
  for (const id of new Set(stuck.map((s) => s.campaignId))) await settleCampaign(id);
}

async function headerMedia(campaign: { id: string; waHeaderMediaId: string | null; templateVars: unknown }, cfg: Config) {
  const mediaId = (campaign.templateVars as { headerMediaId?: string | null } | null)?.headerMediaId;
  const file = mediaId ? await db.mediaFile.findUnique({ where: { id: mediaId } }) : null;
  if (!file) throw new WhatsAppError({ kind: "permanent", message: "The header file of this campaign was deleted from the Media Library." });
  if (campaign.waHeaderMediaId) return { id: campaign.waHeaderMediaId, fileName: file.fileName };
  // One upload per campaign; its id is reused for every recipient.
  const id = await uploadMedia(cfg, { data: await getFile(file.storageKey), mimeType: file.mimeType, fileName: file.fileName });
  await db.campaign.update({ where: { id: campaign.id }, data: { waHeaderMediaId: id } });
  return { id, fileName: file.fileName };
}

async function recordFailure(r: { id: string; attempts: number; dealerId: string | null }, f: Failure) {
  const data =
    f.kind === "retry" && r.attempts < MAX_ATTEMPTS
      ? { status: "QUEUED" as const, nextAttemptAt: new Date(Date.now() + retryDelay(r.attempts, f.delayMs)), error: `Retrying: ${f.message}` }
      : f.kind === "wait"
        ? { status: "QUEUED" as const, nextAttemptAt: new Date(Date.now() + WAIT_MS), error: `Waiting: ${f.message}`, attempts: { decrement: 1 } }
        : f.kind === "uncertain"
          ? { status: "FAILED" as const, error: f.message.startsWith(UNCERTAIN) ? f.message : `${UNCERTAIN} ${f.message}` }
          : { status: "FAILED" as const, error: f.kind === "retry" ? `Gave up after ${r.attempts} attempts: ${f.message}` : f.message };
  await db.campaignRecipient.update({ where: { id: r.id }, data: { ...data, lockedAt: null } });
  await db.whatsAppMessageLog.create({ data: { recipientId: r.id, event: "failed", status: f.kind, detail: { message: f.message } } });
  if (f.kind === "permanent" && f.optOut && r.dealerId) {
    await db.dealer.update({ where: { id: r.dealerId }, data: { optedOut: true, whatsappOptIn: false } });
  }
}

async function sendOne(id: string, cfg: Config): Promise<Outcome> {
  const r = await db.campaignRecipient.findUniqueOrThrow({ where: { id }, include: { campaign: { include: { template: true } } } });
  const c = r.campaign;
  let requested = false;
  try {
    if (!c.template) throw new WhatsAppError({ kind: "permanent", message: "The template of this campaign was removed." });
    const info = templateInfo(c.template.components);
    const media = needsMedia(info) ? await headerMedia(c, cfg) : undefined;
    requested = true;
    const res = await sendTemplate(cfg, {
      to: `91${r.mobile}`,
      name: c.template.name,
      language: c.template.language,
      components: templateComponents(info, (r.params as string[] | null) ?? [], media),
    });
    const waMessageId = res.messages?.[0]?.id;
    if (!waMessageId) throw new WhatsAppError({ kind: "uncertain", message: "WhatsApp answered without a message id" });
    await db.campaignRecipient.update({ where: { id }, data: { status: "ACCEPTED", waMessageId, sentAt: new Date(), lockedAt: null, error: null, nextAttemptAt: null } });
    await db.whatsAppMessageLog.create({ data: { recipientId: id, waMessageId, event: "accepted", status: res.messages?.[0]?.message_status ?? "accepted" } });
    return "sent";
  } catch (e) {
    const failure: Failure =
      e instanceof WhatsAppError ? e.failure : requested ? { kind: "uncertain", message: String((e as Error)?.message ?? e) } : { kind: "retry", message: String((e as Error)?.message ?? e), delayMs: 60_000 };
    await recordFailure(r, failure);
    return failure.kind === "wait" ? "wait" : "failed";
  } finally {
    await settleCampaign(c.id);
  }
}

/**
 * Sends due API messages for up to maxMs, at the configured messages per second and within the daily limit.
 * shortcut: the rate limit is per process; if you run several app servers, divide "messages per second" between them.
 */
export async function processQueue({ maxMs = 20_000 } = {}) {
  const stats = { sent: 0, failed: 0 };
  if (running) return stats;
  running = true;
  try {
    const cfg = await getWhatsAppConfig();
    if (!cfg.ready) return stats;
    await recoverInterrupted();
    const deadline = Date.now() + maxMs;
    const gap = 1000 / Math.max(1, cfg.perSecond);
    while (Date.now() < deadline) {
      const used = await db.campaignRecipient.count({ where: { sentAt: { gt: new Date(Date.now() - 24 * 3600_000) } } });
      const room = cfg.dailyLimit - used;
      if (room <= 0) break; // the rest stays queued until the 24-hour window frees up
      const ids = await claim(Math.min(room, Math.max(1, Math.ceil(cfg.perSecond * 2))));
      if (!ids.length) break;
      for (const [i, id] of ids.entries()) {
        const outcome = await sendOne(id, cfg);
        if (outcome === "wait") {
          // A setup problem fails every message the same way: hand the rest back and stop until it is fixed.
          const rest = ids.slice(i + 1);
          if (rest.length) {
            await db.campaignRecipient.updateMany({
              where: { id: { in: rest }, status: "SENDING" },
              data: { status: "QUEUED", lockedAt: null, attempts: { decrement: 1 }, nextAttemptAt: new Date(Date.now() + WAIT_MS) },
            });
          }
          return stats;
        }
        stats[outcome === "sent" ? "sent" : "failed"]++;
        await sleep(gap);
      }
    }
    return stats;
  } finally {
    running = false;
  }
}

/** Runs the queue every few seconds inside the app server (started from instrumentation.ts). */
export function startQueueLoop() {
  const g = globalThis as { waQueueLoop?: boolean };
  if (g.waQueueLoop) return;
  g.waQueueLoop = true;
  const tick = async () => {
    try {
      await processQueue();
    } catch (e) {
      console.error("[whatsapp queue]", e);
    } finally {
      setTimeout(tick, 3000);
    }
  };
  setTimeout(tick, 3000);
}
