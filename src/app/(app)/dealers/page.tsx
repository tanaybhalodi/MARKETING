import { Upload } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { companiesAndCategories, dealerWhere, filtersFromParams, locationOptions, param } from "@/lib/dealer-query";
import { DealersList } from "./dealers-list";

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
  const filters = filtersFromParams(sp);
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const where = dealerWhere(filters);
  const [total, all, dealers, { companies, categories }, cities] = await Promise.all([
    db.dealer.count({ where }),
    db.dealer.count(),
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

  return (
    <>
      <PageHeader
        title="Dealers"
        description={all ? `${all.toLocaleString("en-IN")} dealers in your list.` : undefined}
        actions={
          <Button variant="outline" asChild>
            <Link href="/dealers/import">
              <Upload /> Import Excel
            </Link>
          </Button>
        }
      />
      <DealersList rows={rows} total={total} page={page} pageSize={PAGE_SIZE} filters={filters} companies={companies} categories={categories} cities={cities} empty={all === 0} />
    </>
  );
}
