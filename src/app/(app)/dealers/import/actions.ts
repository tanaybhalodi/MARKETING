"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { companiesAndCategories } from "@/lib/dealer-query";
import { type DealerPlan, planDealerImport } from "@/lib/import/plan-dealers";
import { extractMobiles } from "@/lib/phone";
import { getSetting, IMPORT_DEFAULTS, saveSetting } from "@/lib/settings";

const text = z.string().max(500).optional();
const Payload = z.object({
  fileName: z.string().max(255),
  mode: z.enum(["fill", "overwrite", "skip"]),
  sheets: z
    .array(
      z.object({
        name: z.string().max(120),
        customerType: z.enum(["EXISTING", "MARKET"]),
        companyIds: z.array(z.string()).max(10),
        categoryIds: z.array(z.string()).max(30),
        optIn: z.boolean(),
        mapping: z.record(z.string(), z.string().max(200)),
      }),
    )
    .min(1)
    .max(50),
  rows: z
    .array(
      z.object({
        sheet: z.string().max(120),
        row: z.number().int(),
        name: text, mobile: text, altMobile: text, city: text, area: text, state: text,
        dealerType: text, customerType: text, companies: text, categories: text, optIn: text,
      }),
    )
    .max(60_000),
});
export type DealerImportPayload = z.input<typeof Payload>;

async function plan(payload: DealerImportPayload) {
  const p = Payload.parse(payload);
  const mobiles = [...new Set(p.rows.flatMap((r) => extractMobiles(r.mobile)))];
  const [found, { companies, categories }] = await Promise.all([
    db.dealer.findMany({
      where: { mobile: { in: mobiles } },
      include: { companies: { select: { companyId: true } }, categories: { select: { categoryId: true } } },
    }),
    companiesAndCategories(),
  ]);
  const existing = new Map(
    found.map((d) => [d.mobile, { ...d, companyIds: d.companies.map((c) => c.companyId), categoryIds: d.categories.map((c) => c.categoryId) }]),
  );
  return { p, plan: planDealerImport(p, { existing, companies, categories, mode: p.mode }) };
}

const LIMIT = 100; // rows sent back per list; counts are always complete
const cap = <T,>(list: T[]) => ({ count: list.length, items: list.slice(0, LIMIT) });
const preview = (x: DealerPlan) => ({
  creates: cap(x.creates),
  updates: cap(x.updates),
  unchanged: cap(x.unchanged),
  duplicates: cap(x.duplicates),
  invalid: cap(x.invalid),
  unknownNames: x.unknownNames,
});
export type DealerPreview = ReturnType<typeof preview>;

export async function previewDealerImport(payload: DealerImportPayload) {
  await requireUser();
  return preview((await plan(payload)).plan);
}

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Re-plans against the database as it is now, then writes everything in one transaction. */
export async function confirmDealerImport(payload: DealerImportPayload) {
  const user = await requireUser();
  const { p, plan: x } = await plan(payload);
  const summary = { created: x.creates.length, updated: x.updates.length, unchanged: x.unchanged.length, merged: x.duplicates.length, invalid: x.invalid.length };

  await db.$transaction(
    async (tx) => {
      for (const part of chunks(x.creates, 1000)) {
        await tx.dealer.createMany({ data: part.map(({ companyIds, categoryIds, rows, ...d }) => d), skipDuplicates: true });
      }
      const ids = new Map(
        (await tx.dealer.findMany({ where: { mobile: { in: x.creates.map((c) => c.mobile) } }, select: { id: true, mobile: true } })).map((d) => [d.mobile, d.id]),
      );
      const companyLinks = [
        ...x.creates.flatMap((c) => c.companyIds.map((companyId) => ({ dealerId: ids.get(c.mobile)!, companyId }))),
        ...x.updates.flatMap((u) => u.addCompanyIds.map((companyId) => ({ dealerId: u.dealerId, companyId }))),
      ];
      const categoryLinks = [
        ...x.creates.flatMap((c) => c.categoryIds.map((categoryId) => ({ dealerId: ids.get(c.mobile)!, categoryId }))),
        ...x.updates.flatMap((u) => u.addCategoryIds.map((categoryId) => ({ dealerId: u.dealerId, categoryId }))),
      ];
      for (const part of chunks(companyLinks, 5000)) await tx.dealerCompany.createMany({ data: part, skipDuplicates: true });
      for (const part of chunks(categoryLinks, 5000)) await tx.dealerCategory.createMany({ data: part, skipDuplicates: true });
      for (const u of x.updates) {
        if (Object.keys(u.data).length) await tx.dealer.update({ where: { id: u.dealerId }, data: u.data });
      }
      await tx.importHistory.create({ data: { kind: "DEALERS", fileName: p.fileName, summary, createdBy: user.name } });
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  // Remember each sheet's choices so the next upload of the same workbook needs no setup.
  const settings = await getSetting("import", IMPORT_DEFAULTS);
  for (const { name, mapping, customerType, companyIds, categoryIds, optIn } of p.sheets) {
    settings.sheets[`dealers:${name}`] = { mapping, customerType, companyIds, categoryIds, optIn };
  }
  await saveSetting("import", settings);
  return summary;
}
