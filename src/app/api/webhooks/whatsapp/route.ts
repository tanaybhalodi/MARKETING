import { db } from "@/lib/db";
import { normalizeMobile } from "@/lib/phone";
import { getWhatsAppConfig } from "@/lib/settings";
import { consentKeyword, nextStatus, safeEqual, verifySignature } from "@/lib/whatsapp/webhook";

/** Meta's one-time check when you save the callback URL in the app dashboard. */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const { verifyToken } = await getWhatsAppConfig();
  if (p.get("hub.mode") === "subscribe" && verifyToken && safeEqual(p.get("hub.verify_token") ?? "", verifyToken)) {
    return new Response(p.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

type StatusEvent = { id: string; status: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };
type InboundMessage = { from: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string } } };

async function applyStatus(s: StatusEvent) {
  const r = await db.campaignRecipient.findUnique({ where: { waMessageId: s.id }, select: { id: true, status: true, dealerId: true } });
  await db.whatsAppMessageLog.create({ data: { recipientId: r?.id, waMessageId: s.id, event: "status", status: s.status, detail: s.errors ? { errors: s.errors } : undefined } });
  if (!r) return;
  const status = nextStatus(r.status, s.status);
  if (!status) return;
  const err = s.errors?.[0];
  await db.campaignRecipient.update({
    where: { id: r.id },
    data: { status, error: status === "FAILED" ? `${err?.code ? `(${err.code}) ` : ""}${err?.error_data?.details || err?.message || err?.title || "Failed"}` : null },
  });
  // 131050: the dealer turned off marketing messages from this business.
  if (status === "FAILED" && err?.code === 131050 && r.dealerId) await db.dealer.update({ where: { id: r.dealerId }, data: { optedOut: true, whatsappOptIn: false } });
}

async function applyInbound(m: InboundMessage) {
  const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? "";
  const keyword = consentKeyword(text);
  await db.whatsAppMessageLog.create({ data: { event: "inbound", status: keyword ?? m.type ?? "message", detail: { from: m.from, text: text.slice(0, 500) } } });
  const mobile = normalizeMobile(m.from);
  if (!keyword || !mobile) return;
  await db.dealer.updateMany({ where: { mobile }, data: keyword === "STOP" ? { optedOut: true, whatsappOptIn: false } : { optedOut: false, whatsappOptIn: true } });
}

/** Delivery statuses and replies. Every body must carry Meta's signature made with the app secret. */
export async function POST(request: Request) {
  const raw = await request.text();
  const { appSecret } = await getWhatsAppConfig();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), appSecret)) return new Response("Invalid signature", { status: 401 });
  let payload: { entry?: { changes?: { value?: { statuses?: StatusEvent[]; messages?: InboundMessage[] } }[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) await applyStatus(s);
      for (const m of change.value?.messages ?? []) await applyInbound(m);
    }
  }
  return new Response("OK");
}
