import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, PageSkeleton, StatCard } from "@/components/page";
import { CampaignStatus, METHOD_LABEL } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { param } from "@/lib/dealer-query";
import { ApiProgress, ManualSender, RecipientList } from "./campaign-view";

export const metadata = { title: "Campaign" };

const PAGE_SIZE = 100;

export default function CampaignPage({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton title="Campaign" />}>
      <Campaign params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Campaign({ params, searchParams }: Pick<PageProps<"/campaigns/[id]">, "params" | "searchParams">) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const status = param(sp, "status");
  const campaign = await db.campaign.findUnique({
    where: { id },
    include: { company: true, category: true, template: true, attachments: { select: { id: true, title: true, fileName: true, mimeType: true, size: true } } },
  });
  if (!campaign) notFound();
  const where = { campaignId: id, ...(status ? { status: status as never } : {}) };
  const [counts, total, recipients, next, companies] = await Promise.all([
    db.campaignRecipient.groupBy({ by: ["status"], where: { campaignId: id }, _count: true }),
    db.campaignRecipient.count({ where }),
    db.campaignRecipient.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    campaign.method === "MANUAL"
      ? db.campaignRecipient.findFirst({ where: { campaignId: id, status: { in: ["PENDING", "OPENED"] } }, orderBy: [{ name: "asc" }, { id: "asc" }] })
      : null,
    db.company.findMany({ select: { id: true, shortName: true } }),
  ]);
  const n = (...s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((sum, c) => sum + c._count, 0);
  const all = n(...counts.map((c) => c.status));
  const plain = (r: (typeof recipients)[number]) => ({
    id: r.id,
    name: r.name,
    mobile: r.mobile,
    company: companies.find((c) => c.id === r.companyId)?.shortName ?? null,
    amount: r.amount === null ? null : Number(r.amount),
    message: r.message,
    status: r.status,
    error: r.error,
    updatedAt: r.updatedAt,
  });
  const reminder = campaign.kind === "REMINDER";

  return (
    <>
      <PageHeader
        title={campaign.name}
        description={`${reminder ? "Payment reminders" : "Marketing campaign"} · ${METHOD_LABEL[campaign.method]} · created ${formatDateTime(campaign.createdAt)}${campaign.createdBy ? ` by ${campaign.createdBy}` : ""}`}
        actions={
          <Button variant="ghost" asChild>
            <Link href={reminder ? "/reminders" : "/campaigns"}>
              <ChevronLeft /> {reminder ? "Payment reminders" : "Campaign history"}
            </Link>
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <CampaignStatus status={campaign.status} />
        <Badge>{campaign.company?.name ?? "All companies"}</Badge>
        {campaign.category && <Badge tone="blue">{campaign.category.name}</Badge>}
        {campaign.template && <Badge tone="violet">Template: {campaign.template.name}</Badge>}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {campaign.method === "MANUAL" ? (
          <>
            <StatCard label="Recipients" value={all} />
            <StatCard label="Marked sent" value={n("COMPLETED")} />
            <StatCard label="Opened, not marked" value={n("OPENED")} />
            <StatCard label="Pending" value={n("PENDING")} hint={n("SKIPPED") ? `${n("SKIPPED")} skipped` : undefined} />
          </>
        ) : (
          <>
            <StatCard label="Recipients" value={all} hint={n("SKIPPED") ? `${n("SKIPPED")} skipped` : undefined} />
            <StatCard label="Sent" value={n("SENT", "DELIVERED", "READ")} hint={n("ACCEPTED") ? `+${n("ACCEPTED")} accepted, awaiting confirmation` : undefined} />
            <StatCard label="Delivered / read" value={`${n("DELIVERED", "READ")} / ${n("READ")}`} />
            <StatCard label="Failed" value={n("FAILED")} hint={n("QUEUED", "SENDING") ? `${n("QUEUED", "SENDING")} still queued` : undefined} />
          </>
        )}
      </div>
      {campaign.method === "MANUAL" ? (
        <ManualSender
          campaignId={campaign.id}
          next={next && plain(next)}
          done={n("COMPLETED", "SKIPPED")}
          total={all}
          attachments={campaign.attachments}
          stopped={campaign.status === "CANCELLED"}
        />
      ) : (
        <ApiProgress
          campaignId={campaign.id}
          status={campaign.status}
          processed={all - n("QUEUED", "SENDING")}
          total={all}
          failed={n("FAILED")}
        />
      )}
      <RecipientList
        rows={recipients.map(plain)}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        manual={campaign.method === "MANUAL"}
        showAmount={reminder}
        statusFilter={status ?? ""}
        statuses={counts.map((c) => ({ status: c.status, count: c._count }))}
      />
    </>
  );
}
