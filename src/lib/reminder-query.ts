import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { categoryWithChildren, param } from "./dealer-query";

export type ReminderFilters = { q?: string; companyId?: string | null; categoryId?: string; city?: string; min?: number; includeZero?: boolean };

export function reminderFiltersFromParams(sp: Record<string, string | string[] | undefined>, companyId: string | null): ReminderFilters {
  const min = Number(param(sp, "min"));
  return {
    q: param(sp, "q"),
    companyId,
    categoryId: param(sp, "category"),
    city: param(sp, "city"),
    min: min > 0 ? min : undefined,
    includeZero: param(sp, "all") === "1",
  };
}

/** Rows of the reminders table are balances: one per dealer per company. */
export async function balanceWhere(f: ReminderFilters): Promise<Prisma.OutstandingBalanceWhereInput> {
  const and: Prisma.OutstandingBalanceWhereInput[] = [];
  if (f.companyId) and.push({ companyId: f.companyId });
  if (!f.includeZero) and.push({ amount: { gt: 0 } });
  if (f.min) and.push({ amount: { gte: f.min } });
  if (f.city) and.push({ dealer: { city: { equals: f.city, mode: "insensitive" } } });
  if (f.categoryId) and.push({ dealer: { categories: { some: { categoryId: { in: await categoryWithChildren(f.categoryId) } } } } });
  if (f.q) {
    const digits = f.q.replace(/\D/g, "");
    and.push({
      OR: [
        { partyName: { contains: f.q, mode: "insensitive" } },
        { dealer: { name: { contains: f.q, mode: "insensitive" } } },
        ...(digits.length >= 3 ? [{ dealer: { mobile: { contains: digits } } }] : []),
      ],
    });
  }
  return { AND: and };
}
