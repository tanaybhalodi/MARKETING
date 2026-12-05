import { History } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/filters";
import { PageHeader, PageSkeleton } from "@/components/page";
import { CampaignStatus, METHOD_LABEL } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { param } from "@/lib/dealer-query";
import { getCompanyFilter } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const metadata = { title: "Campaign History" };

const PAGE_SIZE = 25;

export default function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  return (
    <Suspense fallback={<PageSkeleton title="Campaign History" />}>
      <Campaigns searchParams={searchParams} />
    </Suspense>
  );
}

async function Campaigns({ searchParams }: Pick<PageProps<"/campaigns">, "searchParams">) {
  await requireUser();
  const sp = await searchParams;
  const kind = param(sp, "kind") === "REMINDER" ? "REMINDER" : "MARKETING";
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const companyId = await getCompanyFilter();
  const where = { kind, ...(companyId ? { companyId } : {}) } as const;
  const [total, campaigns] = await Promise.all([
    db.campaign.count({ where }),
    db.campaign.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { company: { select: { shortName: true } }, category: { select: { name: true } } },
    }),
  ]);
  const counts = await db.campaignRecipient.groupBy({ by: ["campaignId", "status"], where: { campaignId: { in: campaigns.map((c) => c.id) } }, _count: true });
  const n = (id: string, ...statuses: string[]) => counts.filter((c) => c.campaignId === id && statuses.includes(c.status)).reduce((s, c) => s + c._count, 0);

  return (
    <>
      <PageHeader
        title="Campaign History"
        description="Every marketing campaign and payment reminder batch, with what happened to each message."
        actions={
          <Button asChild>
            <Link href="/marketing">Create campaign</Link>
          </Button>
        }
      />
      <div className="mb-4 inline-flex rounded-lg bg-zinc-100 p-1">
        {(["MARKETING", "REMINDER"] as const).map((k) => (
          <Link
            key={k}
            href={k === "MARKETING" ? "/campaigns" : "/campaigns?kind=REMINDER"}
            className={cn("rounded-md px-3 py-1 text-[13px] font-medium", kind === k ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-600 hover:text-zinc-900")}
          >
            {k === "MARKETING" ? "Marketing campaigns" : "Payment reminders"}
          </Link>
        ))}
      </div>
      <Card className="overflow-hidden">
        {campaigns.length === 0 ? (
          <EmptyState icon={History} title="Nothing here yet" description={kind === "MARKETING" ? "Campaigns you create in WhatsApp Marketing appear here." : "Reminders you send from Payment Reminders appear here."} />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Campaign</TH>
                <TH className="hidden md:table-cell">Company</TH>
                <TH className="hidden lg:table-cell">Category</TH>
                <TH className="hidden sm:table-cell">Date</TH>
                <TH className="text-right">Recipients</TH>
                <TH className="hidden md:table-cell">Method</TH>
                <TH>Progress</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <TBody>
              {campaigns.map((c) => {
                const all = n(c.id, ...["PENDING", "OPENED", "COMPLETED", "SKIPPED", "QUEUED", "SENDING", "ACCEPTED", "SENT", "DELIVERED", "READ", "FAILED"]);
                return (
                  <TR key={c.id}>
                    <TD className="max-w-72">
                      <Link href={`/campaigns/${c.id}`} className="block truncate font-medium hover:underline">
                        {c.name}
                      </Link>
                    </TD>
                    <TD className="hidden md:table-cell">{c.company?.shortName ?? "All"}</TD>
                    <TD className="hidden lg:table-cell">{c.category?.name ?? "—"}</TD>
                    <TD className="hidden whitespace-nowrap text-zinc-500 sm:table-cell">{formatDateTime(c.createdAt)}</TD>
                    <TD className="tabular text-right">{all}</TD>
                    <TD className="hidden md:table-cell">{METHOD_LABEL[c.method]}</TD>
                    <TD>
                      <div className="flex flex-wrap gap-1 text-xs">
                        {c.method === "MANUAL" ? (
                          <>
                            <Badge tone="green">{n(c.id, "COMPLETED")} marked sent</Badge>
                            {n(c.id, "OPENED") > 0 && <Badge tone="blue">{n(c.id, "OPENED")} opened</Badge>}
                            {n(c.id, "PENDING") > 0 && <Badge>{n(c.id, "PENDING")} pending</Badge>}
                          </>
                        ) : (
                          <>
                            <Badge tone="blue">{n(c.id, "SENT", "DELIVERED", "READ")} sent</Badge>
                            <Badge tone="green">{n(c.id, "DELIVERED", "READ")} delivered</Badge>
                            <Badge tone="green">{n(c.id, "READ")} read</Badge>
                            {n(c.id, "FAILED") > 0 && <Badge tone="red">{n(c.id, "FAILED")} failed</Badge>}
                          </>
                        )}
                      </div>
                    </TD>
                    <TD>
                      <CampaignStatus status={c.status} />
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
      </Card>
    </>
  );
}
