"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dealerWhere } from "@/lib/dealer-query";
import { formatMobile, normalizeMobile } from "@/lib/phone";

const optional = z.string().trim().max(120).optional().transform((v) => v || null);

const DealerInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Enter the dealer name.").max(200),
  mobile: z.string().trim(),
  altMobile: z.string().trim().optional(),
  city: optional,
  area: optional,
  state: optional,
  dealerType: optional,
  customerType: z.enum(["EXISTING", "MARKET"]),
  companyIds: z.array(z.string()).max(20),
  categoryIds: z.array(z.string()).max(50),
  whatsappOptIn: z.boolean(),
  optedOut: z.boolean(),
});
export type DealerInput = z.input<typeof DealerInput>;

export async function saveDealer(input: DealerInput): Promise<{ error?: string; field?: string }> {
  await requireUser();
  const parsed = DealerInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, companyIds, categoryIds, ...fields } = parsed.data;
  const mobile = normalizeMobile(fields.mobile);
  if (!mobile) return { error: "Enter a valid 10-digit Indian mobile number.", field: "mobile" };
  const altMobile = fields.altMobile ? normalizeMobile(fields.altMobile) : null;
  if (fields.altMobile && !altMobile) return { error: "The alternate mobile number is not valid.", field: "altMobile" };
  const clash = await db.dealer.findUnique({ where: { mobile }, select: { id: true, name: true } });
  if (clash && clash.id !== id) return { error: `${formatMobile(mobile)} already belongs to ${clash.name}.`, field: "mobile" };

  const data = { ...fields, mobile, altMobile };
  try {
    if (id) {
      await db.$transaction([
        db.dealer.update({ where: { id }, data }),
        db.dealerCompany.deleteMany({ where: { dealerId: id } }),
        db.dealerCompany.createMany({ data: companyIds.map((companyId) => ({ dealerId: id, companyId })) }),
        db.dealerCategory.deleteMany({ where: { dealerId: id } }),
        db.dealerCategory.createMany({ data: categoryIds.map((categoryId) => ({ dealerId: id, categoryId })) }),
      ]);
    } else {
      await db.dealer.create({
        data: {
          ...data,
          companies: { create: companyIds.map((companyId) => ({ companyId })) },
          categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
        },
      });
    }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: `${formatMobile(mobile)} already belongs to another dealer.`, field: "mobile" };
    }
    throw e;
  }
  refresh();
  return {};
}

export async function deleteDealer(id: string) {
  await requireUser();
  await db.dealer.delete({ where: { id } });
  refresh();
}

const Filters = z.object({
  q: z.string().optional(),
  companyId: z.string().nullish(),
  categoryId: z.string().optional(),
  city: z.string().optional(),
  area: z.string().optional(),
  state: z.string().optional(),
  customerType: z.enum(["EXISTING", "MARKET"]).optional(),
});
const Target = z.union([z.object({ ids: z.array(z.string()).min(1).max(50_000) }), z.object({ filters: Filters })]);
const BulkOp = z.discriminatedUnion("type", [
  z.object({ type: z.literal("addCompany"), companyId: z.string() }),
  z.object({ type: z.literal("removeCompany"), companyId: z.string() }),
  z.object({ type: z.literal("addCategory"), categoryId: z.string() }),
  z.object({ type: z.literal("removeCategory"), categoryId: z.string() }),
  z.object({ type: z.literal("setCustomerType"), customerType: z.enum(["EXISTING", "MARKET"]) }),
  z.object({ type: z.literal("setOptIn"), optIn: z.boolean() }),
]);
export type BulkOp = z.infer<typeof BulkOp>;
export type BulkTarget = z.infer<typeof Target>;

/** Applies one change to the selected dealers, or to every dealer matching the current filters. */
export async function bulkUpdateDealers(target: BulkTarget, op: BulkOp): Promise<{ count: number }> {
  await requireUser();
  const t = Target.parse(target);
  const o = BulkOp.parse(op);
  const dealerIds =
    "ids" in t ? t.ids : (await db.dealer.findMany({ where: await dealerWhere(t.filters), select: { id: true } })).map((d) => d.id);
  const where = { dealerId: { in: dealerIds } };
  switch (o.type) {
    case "addCompany":
      await db.dealerCompany.createMany({ data: dealerIds.map((dealerId) => ({ dealerId, companyId: o.companyId })), skipDuplicates: true });
      break;
    case "removeCompany":
      await db.dealerCompany.deleteMany({ where: { ...where, companyId: o.companyId } });
      break;
    case "addCategory":
      await db.dealerCategory.createMany({ data: dealerIds.map((dealerId) => ({ dealerId, categoryId: o.categoryId })), skipDuplicates: true });
      break;
    case "removeCategory":
      await db.dealerCategory.deleteMany({ where: { ...where, categoryId: o.categoryId } });
      break;
    case "setCustomerType":
      await db.dealer.updateMany({ where: { id: { in: dealerIds } }, data: { customerType: o.customerType } });
      break;
    case "setOptIn":
      await db.dealer.updateMany({ where: { id: { in: dealerIds } }, data: { whatsappOptIn: o.optIn } });
      break;
  }
  refresh();
  return { count: dealerIds.length };
}

/** Dealer lookup for pickers (linking a ledger party to a dealer). */
export async function searchDealers(q: string) {
  await requireUser();
  const term = q.trim().slice(0, 100);
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, "");
  return db.dealer.findMany({
    where: { OR: [{ name: { contains: term, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ mobile: { contains: digits } }] : [])] },
    select: { id: true, name: true, mobile: true, city: true, area: true },
    orderBy: { name: "asc" },
    take: 12,
  });
}
