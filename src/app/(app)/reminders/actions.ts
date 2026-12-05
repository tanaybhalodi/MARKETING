"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { checkApiChoice, createCampaign, reminderRecipients, skipReason } from "@/lib/campaigns";
import { db } from "@/lib/db";
import { greetingName, reminderVars, renderMessage } from "@/lib/messages";
import { balanceWhere } from "@/lib/reminder-query";
import { getWhatsAppConfig } from "@/lib/settings";
import type { TemplateInfo } from "@/lib/whatsapp/templates";

export async function getDealerDetails(dealerId: string) {
  await requireUser();
  const d = await db.dealer.findUnique({
    where: { id: dealerId },
    include: {
      companies: { include: { company: true } },
      categories: { include: { category: true } },
      balances: { include: { company: true, bills: { orderBy: [{ billDate: "asc" }, { billNo: "asc" }] } }, orderBy: { company: { sortOrder: "asc" } } },
      recipients: { where: { campaign: { kind: "REMINDER" } }, orderBy: { updatedAt: "desc" }, take: 10, include: { campaign: { select: { id: true, method: true } } } },
    },
  });
  if (!d) return null;
  return {
    id: d.id,
    name: d.name,
    mobile: d.mobile,
    altMobile: d.altMobile,
    location: [d.area, d.city, d.state].filter(Boolean).join(", "),
    dealerType: d.dealerType,
    customerType: d.customerType,
    whatsappOptIn: d.whatsappOptIn,
    optedOut: d.optedOut,
    companies: d.companies.map((c) => c.company.name),
    categories: d.categories.map((c) => c.category.name),
    balances: d.balances.map((b) => ({
      id: b.id,
      company: b.company.name,
      partyName: b.partyName,
      amount: Number(b.amount),
      updatedAt: b.updatedAt,
      bills: b.bills.map((x) => ({ id: x.id, billNo: x.billNo, billDate: x.billDate, dueDate: x.dueDate, amount: Number(x.amount) })),
    })),
    reminders: d.recipients.map((r) => ({ id: r.id, campaignId: r.campaign.id, method: r.campaign.method, status: r.status, companyId: r.companyId, amount: r.amount ? Number(r.amount) : null, at: r.updatedAt })),
  };
}
export type DealerDetails = NonNullable<Awaited<ReturnType<typeof getDealerDetails>>>;

/** The ready-to-edit reminder text for one balance, in the company's saved format. */
export async function reminderDraft(balanceId: string) {
  await requireUser();
  const b = await db.outstandingBalance.findUniqueOrThrow({
    where: { id: balanceId },
    include: { dealer: true, company: true, bills: { orderBy: [{ billDate: "asc" }, { billNo: "asc" }] } },
  });
  const amount = Number(b.amount);
  const bills = b.bills.map((x) => ({ ...x, amount: Number(x.amount) }));
  return {
    message: renderMessage(b.company.reminderTemplate, reminderVars({ dealerName: greetingName(b.partyName, b.dealer.name), companyName: b.company.name, signature: b.company.signature, amount, bills })),
    dealerName: b.dealer.name,
    mobile: b.dealer.mobile,
    companyName: b.company.name,
    amount,
    optedOut: b.dealer.optedOut,
    optIn: b.dealer.whatsappOptIn,
  };
}

/** Logs a reminder the user opened in their own WhatsApp; it counts as sent only once they mark it. */
export async function recordManualReminder(input: { balanceId: string; message: string }) {
  const user = await requireUser();
  const { balanceId, message } = z.object({ balanceId: z.string(), message: z.string().trim().min(1).max(4096) }).parse(input);
  const b = await db.outstandingBalance.findUniqueOrThrow({ where: { id: balanceId }, include: { dealer: true, company: true } });
  const skip = skipReason(b.dealer, "MANUAL");
  if (skip) throw new Error(skip);
  const campaignId = await createCampaign({
    kind: "REMINDER",
    name: `Reminder · ${b.dealer.name}`,
    method: "MANUAL",
    companyId: b.companyId,
    message,
    createdBy: user.name,
    recipients: [{ dealerId: b.dealerId, companyId: b.companyId, name: b.dealer.name, mobile: b.dealer.mobile, amount: Number(b.amount), message, status: "OPENED" }],
  });
  const recipient = await db.campaignRecipient.findFirstOrThrow({ where: { campaignId }, select: { id: true } });
  return { campaignId, recipientId: recipient.id };
}

const Filters = z.object({
  q: z.string().optional(),
  companyId: z.string().nullish(),
  categoryId: z.string().optional(),
  city: z.string().optional(),
  min: z.number().optional(),
  includeZero: z.boolean().optional(),
});
const Input = z.object({
  target: z.union([z.object({ ids: z.array(z.string()).min(1).max(20_000) }), z.object({ filters: Filters })]),
  method: z.enum(["MANUAL", "API"]),
  customTemplate: z.string().max(4096).optional(),
  api: z
    .object({
      templateId: z.string(),
      vars: z.array(z.object({ source: z.enum(["dealer_name", "company_name", "amount", "bills", "city", "signature", "custom"]), text: z.string().max(1000).optional() })).max(20),
      headerMediaId: z.string().nullish(),
    })
    .optional(),
});

/** Creates a reminder batch (manual: sent one by one from the campaign page; API: queued). */
export async function sendReminders(input: z.input<typeof Input>) {
  const user = await requireUser();
  const p = Input.parse(input);
  const ids =
    "ids" in p.target
      ? p.target.ids
      : (await db.outstandingBalance.findMany({ where: { AND: [await balanceWhere(p.target.filters), { amount: { gt: 0 } }] }, select: { id: true } })).map((b) => b.id);
  let info: TemplateInfo | undefined;
  if (p.method === "API") {
    if (!(await getWhatsAppConfig()).ready) throw new Error("Set up the WhatsApp API in Settings first.");
    if (!p.api) throw new Error("Choose a template.");
    info = (await checkApiChoice(p.api)).info;
  }
  const recipients = await reminderRecipients(ids, p.method, { customTemplate: p.customTemplate?.trim() || undefined, api: p.api, info });
  if (!recipients.length) throw new Error("There is nothing to send.");
  const companies = [...new Set(recipients.map((r) => r.companyId))];
  const campaignId = await createCampaign({
    kind: "REMINDER",
    name: recipients.length === 1 ? `Reminder · ${recipients[0].name}` : `Payment reminders · ${recipients.length} dealers`,
    method: p.method,
    companyId: companies.length === 1 ? companies[0] : null,
    message: p.method === "API" ? (info?.body ?? "") : p.customTemplate?.trim() || "Each company's saved reminder message",
    api: p.api,
    createdBy: user.name,
    recipients,
  });
  return { campaignId, queued: recipients.filter((r) => r.status !== "SKIPPED").length, skipped: recipients.filter((r) => r.status === "SKIPPED").length };
}
