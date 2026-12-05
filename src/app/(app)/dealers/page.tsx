import { Download, Upload } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { companiesAndCategories, dealerWhere, filtersFromParams, locationOptions, param } from "@/lib/dealer-query";
import { getCompanyFilter } from "@/lib/settings";
import { pluralize } from "@/lib/utils";
import { AddDealerButton } from "./dealer-dialog";
import { DealersTable } from "./dealers-table";

export const metadata = { title: "Dealers" };

const PAGE_SIZE = 50;

export default function DealersPage({ searchParams }: PageProps<"/dealers">) {
  return (
    <Suspense fallback={<PageSkeleton title="Dealers" />}>
      <Dealers searchParams={searchParams} />
    </Suspense>
  );
}

async function Dealers({ searchParams }: Pick<PageProps<"/dealers">, "searchParams">) {
  await requireUser();
  const sp = await searchParams;
  const filters = filtersFromParams(sp, await getCompanyFilter());
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const where = await dealerWhere(filters);
  const [total, dealers, { companies, categories }, cities] = await Promise.all([
    db.dealer.count({ where }),
    db.dealer.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { companies: { select: { companyId: true } }, categories: { select: { categoryId: true } } },
    }),
    companiesAndCategories(),
    locationOptions("city"),
  ]);

  const rows = dealers.map(({ companies, categories, createdAt, updatedAt, ...d }) => ({
    ...d,
    companyIds: companies.map((c) => c.companyId),
    categoryIds: categories.map((c) => c.categoryId),
  }));
  const exportParams = new URLSearchParams();
  for (const [k, v] of [["q", filters.q], ["category", filters.categoryId], ["city", filters.city], ["type", filters.customerType]]) if (v) exportParams.set(k!, v);
  const hasFilters = Boolean(filters.q || filters.companyId || filters.categoryId || filters.city || filters.customerType);

  return (
    <>
      <PageHeader
        title="Dealers"
        description={`${pluralize(total, "dealer")}${hasFilters ? " match the filters" : " in total"}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/dealers/import">
                <Upload /> Import
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/api/dealers/export?${exportParams}`} download>
                <Download /> Export
              </a>
            </Button>
            <AddDealerButton companies={companies} categories={categories} />
          </>
        }
      />
      <DealersTable
        rows={rows}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        filters={filters}
        hasFilters={hasFilters}
        companies={companies}
        categories={categories}
        cities={cities}
      />
    </>
  );
}
