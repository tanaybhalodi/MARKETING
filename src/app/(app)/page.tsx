import { FileSpreadsheet, Megaphone, Upload, Wallet } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, StatCard } from "@/components/page";
import { CampaignStatus, METHOD_LABEL, RecipientStatus } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, Skeleton } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getCompanyFilter } from "@/lib/settings";

export const metadata = { title: "Dashboard" };

const QUICK_ACTIONS = [
  { href: "/dealers/import", label: "Import dealers", icon: Upload },
  { href: "/reminders/import", label: "Import outstanding", icon: FileSpreadsheet },
  { href: "/marketing", label: "Create marketing campaign", icon: Megaphone },
  { href: "/reminders", label: "Send payment reminder", icon: Wallet },
];

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Outstanding payments and WhatsApp activity at a glance." />
      <div className="mb-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {QUICK_ACTIONS.map(({ href, label, icon: Icon }) => (
          <Button key={href} variant="outline" asChild className="h-auto min-h-9 justify-start whitespace-normal py-2 text-left">
            <Link href={href}>
              <Icon /> {label}
            </Link>
          </Button>
        ))}
      </div>
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  await requireUser();
  const companyId = await getCompanyFilter();
  const byCompany = companyId ? { companyId } : {};
  const dealerScope = companyId ? { companies: { some: { companyId } } } : {};

  const [companies, existing, market, outstanding, campaignCount, perCompany, lastImports, reminders, campaigns] = await Promise.all([
    db.company.findMany({ orderBy: { sortOrder: "asc" } }),
    db.dealer.count({ where: { customerType: "EXISTING", ...dealerScope } }),
    db.dealer.count({ where: { customerType: "MARKET", ...dealerScope } }),
    db.outstandingBalance.aggregate({ where: { amount: { gt: 0 }, ...byCompany }, _sum: { amount: true } }),
    db.campaign.count({ where: { kind: "MARKETING", ...byCompany } }),
    db.outstandingBalance.groupBy({ by: ["companyId"], where: { amount: { gt: 0 } }, _sum: { amount: true }, _count: true }),
    db.importHistory.groupBy({ by: ["companyId"], where: { kind: "OUTSTANDING" }, _max: { createdAt: true } }),
    db.campaignRecipient.findMany({
      where: { campaign: { kind: "REMINDER" }, ...byCompany },
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { campaign: { select: { id: true, method: true } } },
    }),
    db.campaign.findMany({
      where: { kind: "MARKETING", ...byCompany },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { company: { select: { shortName: true } }, _count: { select: { recipients: true } } },
    }),
  ]);
  const shortName = (id: string | null) => companies.find((c) => c.id === id)?.shortName ?? "—";

  return (
    <div className="grid gap-6">
      {existing + market === 0 && (
        <Card>
          <EmptyState
            icon={Upload}
            title="Start by importing your dealer database"
            description="Import the dealer and market dealer sheets first, then the ledger outstanding sheet. After that you can send payment reminders and marketing messages."
            action={
              <Button asChild>
                <Link href="/dealers/import">Import dealers</Link>
              </Button>
            }
          />
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Existing dealers" value={existing.toLocaleString("en-IN")} />
        <StatCard label="Market dealers" value={market.toLocaleString("en-IN")} />
        <StatCard label="Total outstanding" value={formatINR(Number(outstanding._sum.amount ?? 0))} />
        <StatCard label="Marketing campaigns" value={campaignCount.toLocaleString("en-IN")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Company-wise outstanding"
            action={
              <Button variant="ghost" size="xs" asChild>
                <Link href="/reminders">Open reminders</Link>
              </Button>
            }
          />
          <Table>
            <THead>
              <tr>
                <TH>Company</TH>
                <TH className="text-right">Outstanding</TH>
                <TH className="text-right">Dealers</TH>
                <TH className="hidden sm:table-cell">Last import</TH>
              </tr>
            </THead>
            <TBody>
              {companies.map((c) => {
                const row = perCompany.find((p) => p.companyId === c.id);
                const imported = lastImports.find((i) => i.companyId === c.id)?._max.createdAt;
                return (
                  <TR key={c.id}>
                    <TD className="font-medium">{c.name}</TD>
                    <TD className="tabular text-right">{formatINR(Number(row?._sum.amount ?? 0))}</TD>
                    <TD className="tabular text-right">{row?._count ?? 0}</TD>
                    <TD className="hidden text-zinc-500 sm:table-cell">{imported ? formatDate(imported) : "Never"}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Recent payment reminders" />
          {reminders.length === 0 ? (
            <EmptyState title="No reminders sent yet" description="Reminders you send from Payment Reminders show up here." className="py-10" />
          ) : (
            <ul className="divide-y divide-zinc-100">
              {reminders.map((r) => (
                <li key={r.id}>
                  <Link href={`/campaigns/${r.campaign.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.name}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {shortName(r.companyId)} · {r.amount ? formatINR(Number(r.amount)) : ""} · {METHOD_LABEL[r.campaign.method]}
                      </p>
                    </div>
                    <div className="grid justify-items-end gap-0.5">
                      <RecipientStatus status={r.status} />
                      <span className="text-[11px] text-zinc-400">{formatDateTime(r.updatedAt)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Recent marketing campaigns"
          action={
            <Button variant="ghost" size="xs" asChild>
              <Link href="/campaigns">All campaigns</Link>
            </Button>
          }
        />
        {campaigns.length === 0 ? (
          <EmptyState title="No campaigns yet" description="Create a campaign to send price lists and product images to your dealers." className="py-10" />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Campaign</TH>
                <TH className="hidden sm:table-cell">Company</TH>
                <TH className="text-right">Recipients</TH>
                <TH className="hidden md:table-cell">Method</TH>
                <TH>Status</TH>
                <TH className="hidden md:table-cell">Date</TH>
              </tr>
            </THead>
            <TBody>
              {campaigns.map((c) => (
                <TR key={c.id}>
                  <TD className="font-medium">
                    <Link href={`/campaigns/${c.id}`} className="hover:underline">
                      {c.name}
                    </Link>
                  </TD>
                  <TD className="hidden sm:table-cell">{c.company?.shortName ?? "All"}</TD>
                  <TD className="tabular text-right">{c._count.recipients}</TD>
                  <TD className="hidden md:table-cell">{METHOD_LABEL[c.method]}</TD>
                  <TD>
                    <CampaignStatus status={c.status} />
                  </TD>
                  <TD className="hidden text-zinc-500 md:table-cell">{formatDate(c.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[74px] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <Skeleton className="h-56 rounded-xl lg:col-span-3" />
        <Skeleton className="h-56 rounded-xl lg:col-span-2" />
      </div>
    </div>
  );
}
