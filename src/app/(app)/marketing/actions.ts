"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { checkApiChoice, createCampaign, type RecipientInput, skipReason } from "@/lib/campaigns";
import { db } from "@/lib/db";
import { dealerWhere } from "@/lib/dealer-query";
import { renderMessage } from "@/lib/messages";
import { getWhatsAppConfig } from "@/lib/settings";
import { renderTemplateBody, resolveParams, type TemplateInfo } from "@/lib/whatsapp/templates";

const Audience = z.object({
  companyId: z.string().nullish(),
  categoryId: z.string().optional(),
  customerType: z.enum(["EXISTING", "MARKET"]).optional(),
  city: z.string().max(100).optional(),
  area: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
});
export type AudienceFilters = z.infer<typeof Audience>;

const LIST_LIMIT = 3000;

/** Matching dealers and the counts shown while building a campaign. */
export async function previewAudience(filters: AudienceFilters) {
  await requireUser();
  const where = await dealerWhere(Audience.parse(filters));
  const [total, optedOut, apiEligible, dealers] = await Promise.all([
    db.dealer.count({ where }),
    db.dealer.count({ where: { AND: [where, { optedOut: true }] } }),
    db.dealer.count({ where: { AND: [where, { optedOut: false, whatsappOptIn: true }] } }),
    db.dealer.findMany({ where, orderBy: { name: "asc" }, take: LIST_LIMIT, select: { id: true, name: true, mobile: true, city: true, area: true, whatsappOptIn: true, optedOut: true } }),
  ]);
  return { total, optedOut, apiEligible, dealers, capped: total > LIST_LIMIT };
}

const Input = z.object({
  name: z.string().trim().min(1, "Give the campaign a name.").max(120),
  audience: Audience,
  excludeIds: z.array(z.string()).max(LIST_LIMIT),
  method: z.enum(["MANUAL", "API"]),
  message: z.string().max(4096).optional(),
  attachmentIds: z.array(z.string()).max(20),
  api: z
    .object({
      templateId: z.string(),
      vars: z.array(z.object({ source: z.enum(["dealer_name", "company_name", "amount", "bills", "city", "signature", "custom"]), text: z.string().max(1000).optional() })).max(20),
      headerMediaId: z.string().nullish(),
    })
    .optional(),
});

export async function createMarketingCampaign(input: z.input<typeof Input>) {
  const user = await requireUser();
  const p = Input.parse(input);
  if (p.method === "MANUAL" && !p.message?.trim()) throw new Error("Write the message.");
  let info: TemplateInfo | undefined;
  if (p.method === "API") {
    if (!(await getWhatsAppConfig()).ready) throw new Error("Set up the WhatsApp API in Settings first.");
    if (!p.api) throw new Error("Choose a template.");
    info = (await checkApiChoice(p.api)).info;
  }
  const company = p.audience.companyId ? await db.company.findUnique({ where: { id: p.audience.companyId } }) : null;
  const dealers = await db.dealer.findMany({
    where: { AND: [await dealerWhere(p.audience), { id: { notIn: p.excludeIds } }] },
    orderBy: { name: "asc" },
  });
  const recipients = dealers.map((d): RecipientInput => {
    const skip = skipReason(d, p.method);
    const values = { dealer_name: d.name, city: d.city ?? "", company_name: company?.name ?? "", signature: company?.signature ?? "" };
    const params = p.method === "API" && p.api ? resolveParams(p.api.vars, values) : undefined;
    const message = params && info ? renderTemplateBody(info, params) : renderMessage(p.message ?? "", values);
    return { dealerId: d.id, name: d.name, mobile: d.mobile, message, params, status: skip ? "SKIPPED" : p.method === "API" ? "QUEUED" : "PENDING", error: skip };
  });
  if (!recipients.some((r) => r.status !== "SKIPPED")) throw new Error("No dealer in this audience can be messaged.");
  const campaignId = await createCampaign({
    kind: "MARKETING",
    name: p.name,
    method: p.method,
    companyId: company?.id ?? null,
    categoryId: p.audience.categoryId ?? null,
    message: p.method === "API" ? (info?.body ?? "") : (p.message ?? ""),
    audience: { ...p.audience, excluded: p.excludeIds.length },
    api: p.api,
    attachmentIds: p.method === "MANUAL" ? p.attachmentIds : p.api?.headerMediaId ? [p.api.headerMediaId] : [],
    createdBy: user.name,
    recipients,
  });
  return { campaignId };
}
