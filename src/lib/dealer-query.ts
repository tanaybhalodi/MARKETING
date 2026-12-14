import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

export type DealerFilters = {
  q?: string;
  companyId?: string | null;
  /** Dealers with any of these categories. */
  categoryIds?: string[];
  city?: string;
  area?: string;
  state?: string;
  customerType?: "EXISTING" | "MARKET";
};

type Params = Record<string, string | string[] | undefined>;
export const param = (sp: Params, key: string) => {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};

export function filtersFromParams(sp: Params): DealerFilters {
  const type = param(sp, "type");
  return {
    q: param(sp, "q"),
    companyId: param(sp, "company") ?? null,
    categoryIds: param(sp, "category")?.split(",").filter(Boolean),
    city: param(sp, "city"),
    area: param(sp, "area"),
    state: param(sp, "state"),
    customerType: type === "EXISTING" || type === "MARKET" ? type : undefined,
  };
}

export function dealerWhere(f: DealerFilters): Prisma.DealerWhereInput {
  const and: Prisma.DealerWhereInput[] = [];
  if (f.q) {
    const digits = f.q.replace(/\D/g, "");
    and.push({
      OR: [
        { name: { contains: f.q, mode: "insensitive" } },
        ...(digits.length >= 3 ? [{ mobile: { contains: digits } }, { altMobile: { contains: digits } }] : []),
      ],
    });
  }
  if (f.companyId) and.push({ companies: { some: { companyId: f.companyId } } });
  if (f.categoryIds?.length) and.push({ categories: { some: { categoryId: { in: f.categoryIds } } } });
  if (f.city) and.push({ city: { equals: f.city, mode: "insensitive" } });
  if (f.area) and.push({ area: { equals: f.area, mode: "insensitive" } });
  if (f.state) and.push({ state: { equals: f.state, mode: "insensitive" } });
  if (f.customerType) and.push({ customerType: f.customerType });
  return { AND: and };
}

/** Distinct values for a location filter; "AHMEDABAD" and "Ahmedabad" count once. */
export async function locationOptions(field: "city" | "area" | "state") {
  const col = Prisma.raw(`"${field}"`); // one of three fixed column names, never user input
  const rows = await db.$queryRaw<{ v: string }[]>`
    SELECT MIN(TRIM(${col})) AS v FROM "Dealer"
    WHERE TRIM(COALESCE(${col}, '')) <> ''
    GROUP BY LOWER(TRIM(${col})) ORDER BY 1`;
  return rows.map((r) => r.v);
}

export async function companiesAndCategories() {
  const [companies, categories] = await Promise.all([
    db.company.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, shortName: true } }),
    db.productCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  return { companies, categories };
}
