import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { type ApiChoice, needsMedia, templateInfo } from "./whatsapp/templates";

export type Method = "MANUAL" | "API";

/** Error prefix for API sends that timed out after the request left: they may have been delivered, so never auto-retried. */
export const UNCERTAIN = "Uncertain:";

/** Nobody who replied STOP is messaged; the API additionally needs the dealer's opt-in. */
export function skipReason(d: { optedOut: boolean; whatsappOptIn: boolean }, method: Method) {
  if (d.optedOut) return "Opted out (replied STOP)";
  if (method === "API" && !d.whatsappOptIn) return "No WhatsApp opt-in";
  return null;
}

/** Checks an API choice against the synced template before anything is queued. */
export async function checkApiChoice(api: ApiChoice) {
  const template = await db.whatsAppTemplate.findUnique({ where: { id: api.templateId } });
  if (!template || template.status !== "APPROVED") throw new Error("Choose an approved WhatsApp template.");
  const info = templateInfo(template.components);
  if (info.unsupported) throw new Error(`This template can't be sent from here: ${info.unsupported}`);
  if (api.vars.length !== info.vars.length) throw new Error("Fill every variable of the template.");
  if (needsMedia(info)) {
    const media = api.headerMediaId ? await db.mediaFile.findUnique({ where: { id: api.headerMediaId } }) : null;
    const ok =
      media &&
      ((info.headerFormat === "IMAGE" && /^image\/(jpeg|png)$/.test(media.mimeType)) || (info.headerFormat === "DOCUMENT" && !media.mimeType.startsWith("image/")));
    if (!ok) throw new Error(info.headerFormat === "IMAGE" ? "This template needs a JPG or PNG image." : "This template needs a document (PDF or Excel).");
  }
  return { template, info };
}

export type RecipientInput = {
  dealerId: string;
  companyId?: string | null;
  name: string;
  mobile: string;
  amount?: number | null;
  message: string;
  params?: string[];
  status: "PENDING" | "OPENED" | "QUEUED" | "SKIPPED";
  error?: string | null;
};

export async function createCampaign(c: {
  kind: "MARKETING";
  name: string;
  method: Method;
  companyId?: string | null;
  categoryId?: string | null;
  message: string;
  audience?: object;
  api?: ApiChoice;
  attachmentIds?: string[];
  createdBy: string;
  recipients: RecipientInput[];
}) {
  const open = c.recipients.some((r) => r.status !== "SKIPPED");
  const campaign = await db.campaign.create({
    data: {
      kind: c.kind,
      name: c.name,
      method: c.method,
      status: open ? "SENDING" : "COMPLETED",
      completedAt: open ? null : new Date(),
      companyId: c.companyId ?? null,
      categoryId: c.categoryId ?? null,
      message: c.message,
      audience: c.audience as Prisma.InputJsonValue | undefined,
      templateId: c.api?.templateId ?? null,
      templateVars: c.api ? ({ vars: c.api.vars, headerMediaId: c.api.headerMediaId ?? null } as Prisma.InputJsonValue) : undefined,
      createdBy: c.createdBy,
      attachments: c.attachmentIds?.length ? { connect: c.attachmentIds.map((id) => ({ id })) } : undefined,
      recipients: { createMany: { data: c.recipients.map((r) => ({ ...r, params: r.params as Prisma.InputJsonValue | undefined })) } },
    },
  });
  return campaign.id;
}

const OPEN_STATUSES = ["PENDING", "OPENED", "QUEUED", "SENDING"] as const;

/** A campaign is finished when nothing is waiting any more; a stopped campaign stays stopped. */
export async function settleCampaign(campaignId: string) {
  const campaign = await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { status: true } });
  if (campaign.status === "CANCELLED") return;
  const open = await db.campaignRecipient.count({ where: { campaignId, status: { in: [...OPEN_STATUSES] } } });
  await db.campaign.update({ where: { id: campaignId }, data: open ? { status: "SENDING", completedAt: null } : { status: "COMPLETED", completedAt: new Date() } });
}
