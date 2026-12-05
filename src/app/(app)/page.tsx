import { Megaphone, Upload } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, StatCard } from "@/components/page";
import { CampaignStatus, METHOD_LABEL } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getCompanyFilter, getWhatsAppConfig } from "@/lib/settings";

export const metadata = { title: "Dashboard" };

const QUICK_ACTIONS = [
  { href: "/marketing", label: "Send WhatsApp messages", icon: Megaphone },
  { href: "/dealers/import", label: "Import dealers", icon: Upload },
];

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your dealers and WhatsApp campaigns at a glance." />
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

  const [existing, market, optedIn, sent30, campaigns, wa] = await Promise.all([
    db.dealer.count({ where: { customerType: "EXISTING", ...dealerScope } }),
    db.dealer.count({ where: { customerType: "MARKET", ...dealerScope } }),
    db.dealer.count({ where: { whatsappOptIn: true, optedOut: false, ...dealerScope } }),
    db.campaignRecipient.count({
      where: { status: { in: ["SENT", "DELIVERED", "READ", "COMPLETED"] }, updatedAt: { gte: new Date(Date.now() - 30 * 86_400_000) }, campaign: { kind: "MARKETING", ...byCompany } },
    }),
    db.campaign.findMany({
      where: { kind: "MARKETING", ...byCompany },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { company: { select: { shortName: true } }, _count: { select: { recipients: true } } },
    }),
    getWhatsAppConfig(),
  ]);

  return (
    <div className="grid gap-6">
      {existing + market === 0 && (
        <Card>
          <EmptyState
            icon={Upload}
            title="Start by importing your dealer database"
            description="Import your dealer and market dealer sheets first. Then pick dealers by company, category and city and send them WhatsApp messages."
            action={
              <Button asChild>
                <Link href="/dealers/import">Import dealers</Link>
              </Button>
            }
          />
        </Card>
      )}

      {!wa.ready && (
        <Notice tone="amber">
          Automatic sending is not connected yet, so campaigns use manual WhatsApp (one tap per dealer).{" "}
          <Link href="/settings?tab=whatsapp" className="font-medium underline">
            Connect the WhatsApp API
          </Link>{" "}
          to send to everyone with one click.
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Existing dealers" value={existing.toLocaleString("en-IN")} />
        <StatCard label="Market dealers" value={market.toLocaleString("en-IN")} />
        <StatCard label="Opted in for automatic sending" value={optedIn.toLocaleString("en-IN")} />
        <StatCard label="Messages sent (30 days)" value={sent30.toLocaleString("en-IN")} />
      </div>

      <Card>
        <CardHeader
          title="Recent campaigns"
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
      <Skeleton className="h-56 rounded-xl" />
    </div>
  );
}
