"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { type OutstandingPlan, planOutstandingImport } from "@/lib/import/plan-outstanding";
import { nameKey } from "@/lib/names";
import { getSetting, IMPORT_DEFAULTS, saveSetting } from "@/lib/settings";

const text = z.string().max(500).optional();
const Payload = z.object({
  fileName: z.string().max(255),
  mode: z.enum(["full", "partial"]),
  sheets: z
    .array(z.object({ name: z.string().max(120), companyId: z.string().min(1), billWise: z.boolean(), mapping: z.record(z.string(), z.string().max(200)) }))
    .min(1)
    .max(30),
  rows: z
    .array(z.object({ sheet: z.string().max(120), row: z.number().int(), party: text, mobile: text, amount: text, billNo: text, billDate: text, dueDate: text }))
    .max(60_000),
  resolutions: z
    .record(
      z.string(),
      z.union([z.object({ action: z.literal("create") }), z.object({ action: z.literal("skip") }), z.object({ action: z.literal("link"), dealerId: z.string() })]),
    )
    .default({}),
});
export type OutstandingImportPayload = z.input<typeof Payload>;

async function plan(payload: OutstandingImportPayload) {
  const p = Payload.parse(payload);
  const companyIds = [...new Set(p.sheets.map((s) => s.companyId))];
  const [dealers, aliases, balances, known] = await Promise.all([
    db.dealer.findMany({ select: { id: true, name: true, mobile: true } }),
    db.partyAlias.findMany(),
    db.outstandingBalance.findMany({ where: { companyId: { in: companyIds } }, select: { dealerId: true, companyId: true, amount: true } }),
    db.company.count({ where: { id: { in: companyIds } } }),
  ]);
  if (known !== companyIds.length) throw new Error("A sheet points to a company that does not exist.");
  const x = planOutstandingImport(p, {
    dealers,
    aliases: new Map(aliases.map((a) => [a.name, a.dealerId])),
    balances: balances.map((b) => ({ ...b, amount: Number(b.amount) })),
    mode: p.mode,
    resolutions: p.resolutions,
  });
  return { p, plan: x };
}

const preview = (x: OutstandingPlan) => ({
  ...x,
  // Bills stay on the server; the preview only needs how many there are.
  balances: x.balances.map(({ bills, ...b }) => ({ ...b, billCount: bills.length })),
});
export type OutstandingPreview = ReturnType<typeof preview>;

export async function previewOutstandingImport(payload: OutstandingImportPayload) {
  await requireUser();
  return preview((await plan(payload)).plan);
}

/** Re-plans against the database as it is now and writes it in one transaction. */
export async function confirmOutstandingImport(payload: OutstandingImportPayload) {
  const user = await requireUser();
  const { p, plan: x } = await plan(payload);
  const sheetCompany = new Map(p.sheets.map((s) => [s.name, s.companyId]));
  const companyIds = [...new Set(p.sheets.map((s) => s.companyId))];

  await db.$transaction(
    async (tx) => {
      // One history entry per company, so each company shows its own last import.
      const historyId = new Map<string, string>();
      for (const companyId of companyIds) {
        const mine = <T extends { companyId: string }>(list: T[]) => list.filter((i) => i.companyId === companyId);
        const fromSheets = <T extends { row: { sheet: string } }>(list: T[]) => list.filter((i) => sheetCompany.get(i.row.sheet) === companyId).length;
        const balances = mine(x.balances);
        const summary = {
          mode: p.mode,
          sheets: p.sheets.filter((s) => s.companyId === companyId).map((s) => s.name),
          newBalances: balances.filter((b) => b.status === "new").length,
          updated: balances.filter((b) => b.status === "updated").length,
          unchanged: balances.filter((b) => b.status === "unchanged").length,
          newDealers: balances.filter((b) => b.newDealer).length,
          zeroed: mine(x.zeroed).length,
          unmatched: mine(x.unmatched).length,
          duplicates: fromSheets(x.duplicates),
          invalid: fromSheets(x.invalid),
          total: balances.reduce((s, b) => s + b.amount, 0),
        };
        const h = await tx.importHistory.create({ data: { kind: "OUTSTANDING", companyId, fileName: p.fileName, summary, createdBy: user.name } });
        historyId.set(companyId, h.id);
      }

      const creates = x.balances.flatMap((b) => (b.newDealer ? [b.newDealer] : []));
      if (creates.length) {
        await tx.dealer.createMany({ data: creates.map((d) => ({ ...d, customerType: "EXISTING" as const })), skipDuplicates: true });
      }
      const newIds = new Map(
        (await tx.dealer.findMany({ where: { mobile: { in: creates.map((d) => d.mobile) } }, select: { id: true, mobile: true } })).map((d) => [d.mobile, d.id]),
      );

      for (const b of x.balances) {
        const dealerId = b.dealerId ?? newIds.get(b.newDealer!.mobile)!;
        const data = { amount: b.amount, partyName: b.partyNames.join(" + "), importId: historyId.get(b.companyId)! };
        const balance = await tx.outstandingBalance.upsert({
          where: { dealerId_companyId: { dealerId, companyId: b.companyId } },
          create: { dealerId, companyId: b.companyId, ...data },
          update: data,
        });
        await tx.outstandingBill.deleteMany({ where: { balanceId: balance.id } });
        if (b.bills.length) await tx.outstandingBill.createMany({ data: b.bills.map((bill) => ({ ...bill, balanceId: balance.id })) });
        if (b.matchedBy === "link") {
          // Remember the link so next month's sheet matches this party by itself.
          for (const name of b.partyNames) {
            await tx.partyAlias.upsert({ where: { name: nameKey(name) }, create: { name: nameKey(name), dealerId }, update: { dealerId } });
          }
        }
        await tx.dealerCompany.createMany({ data: [{ dealerId, companyId: b.companyId }], skipDuplicates: true });
      }

      for (const z of x.zeroed) {
        const balance = await tx.outstandingBalance.update({
          where: { dealerId_companyId: { dealerId: z.dealerId, companyId: z.companyId } },
          data: { amount: 0, importId: historyId.get(z.companyId)! },
        });
        await tx.outstandingBill.deleteMany({ where: { balanceId: balance.id } });
      }
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  const settings = await getSetting("import", IMPORT_DEFAULTS);
  for (const s of p.sheets) settings.sheets[`outstanding:${s.name}`] = { mapping: s.mapping, companyId: s.companyId };
  await saveSetting("import", settings);

  return {
    balances: x.balances.length,
    newDealers: x.balances.filter((b) => b.newDealer).length,
    zeroed: x.zeroed.length,
    unmatched: x.unmatched.length,
    imported: x.totals.imported,
  };
}
