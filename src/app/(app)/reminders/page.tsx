import { FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, StatCard } from "@/components/page";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { companiesAndCategories, locationOptions, param } from "@/lib/dealer-query";
import { formatINR } from "@/lib/money";
import { balanceWhere, reminderFiltersFromParams } from "@/lib/reminder-query";
import { getCompanyFilter, getWhatsAppConfig } from "@/lib/settings";
import { RemindersTable } from "./reminders-table";

export const metadata = { title: "Payment Reminders" };

const PAGE_SIZE = 50;
const SORTS = {
  "-amount": { amount: "desc" },
  amount: { amount: "asc" },
  name: { dealer: { name: "asc" } },
  "-updated": { updatedAt: "desc" },
} as const;

export default function RemindersPage({ searchParams }: PageProps<"/reminders">) {
  return (
    <Suspense fallback={<PageSkeleton title="Payment Reminders" />}>
      <Reminders searchParams={searchParams} />
    </Suspense>
  );
}

async function Reminders({ searchParams }: Pick<PageProps<"/reminders">, "searchParams">) {
  await requireUser();
  const sp = await searchParams;
  const companyId = await getCompanyFilter();
  const filters = reminderFiltersFromParams(sp, companyId);
  const sortKey = (param(sp, "sort") ?? "-amount") as keyof typeof SORTS;
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const where = await balanceWhere(filters);
  const scope = companyId ? { companyId } : {};

  const [total, balances, perCompany, totalOut, withOutstanding, zeroOutstanding, { companies, categories }, cities, wa, templates, media] = await Promise.all([
    db.outstandingBalance.count({ where }),
    db.outstandingBalance.findMany({
      where,
      orderBy: SORTS[sortKey] ?? SORTS["-amount"],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { dealer: { select: { id: true, name: true, mobile: true, city: true, area: true, optedOut: true, whatsappOptIn: true } }, _count: { select: { bills: true } } },
    }),
    db.outstandingBalance.groupBy({ by: ["companyId"], where: { amount: { gt: 0 } }, _sum: { amount: true }, _count: true }),
    db.outstandingBalance.aggregate({ where: { amount: { gt: 0 }, ...scope }, _sum: { amount: true } }),
    db.dealer.count({ where: { balances: { some: { amount: { gt: 0 }, ...scope } } } }),
    db.dealer.count({
      where: {
        customerType: "EXISTING",
        ...(companyId ? { companies: { some: { companyId } } } : {}),
        balances: { none: { amount: { gt: 0 }, ...scope } },
      },
    }),
    companiesAndCategories(),
    locationOptions("city"),
    getWhatsAppConfig(),
    db.whatsAppTemplate.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, language: true, category: true, components: true } }),
    db.mediaFile.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, title: true, mimeType: true } }),
  ]);

  const rows = balances.map((b) => ({
    id: b.id,
    dealerId: b.dealer.id,
    dealerName: b.dealer.name,
    partyName: b.partyName,
    mobile: b.dealer.mobile,
    place: [b.dealer.area, b.dealer.city].filter(Boolean).join(", "),
    companyId: b.companyId,
    amount: Number(b.amount),
    billCount: b._count.bills,
    updatedAt: b.updatedAt,
    optedOut: b.dealer.optedOut,
    optIn: b.dealer.whatsappOptIn,
  }));
  const companySum = (id: string) => Number(perCompany.find((p) => p.companyId === id)?._sum.amount ?? 0);
  const companyCount = (id: string) => perCompany.find((p) => p.companyId === id)?._count ?? 0;

  return (
    <>
      <PageHeader
        title="Payment Reminders"
        description="Outstanding balances per company. Select dealers and send reminders from your WhatsApp or through the WhatsApp API."
        actions={
          <Button variant="outline" asChild>
            <Link href="/reminders/import">
              <FileSpreadsheet /> Import outstanding
            </Link>
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={companyId ? "Outstanding (this company)" : "Total outstanding"} value={formatINR(Number(totalOut._sum.amount ?? 0))} />
        {companies.map((c) => (
          <StatCard key={c.id} label={c.name} value={formatINR(companySum(c.id))} hint={`${companyCount(c.id)} dealers`} />
        ))}
        <StatCard label="Dealers with outstanding" value={withOutstanding.toLocaleString("en-IN")} />
        <StatCard label="Dealers with zero outstanding" value={zeroOutstanding.toLocaleString("en-IN")} hint="Existing dealers" />
      </div>
      <RemindersTable
        rows={rows}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        sort={sortKey}
        filters={filters}
        companies={companies}
        categories={categories}
        cities={cities}
        apiReady={wa.ready}
        templates={templates}
        media={media}
      />
    </>
  );
}
