import { History, Send } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/filters";
import { PageHeader, PageSkeleton } from "@/components/page";
import { CampaignStatus, METHOD_LABEL } from "@/components/status";
import { Button } from "@/components/ui/button";
import { EmptyState, Progress } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { param } from "@/lib/dealer-query";

export const metadata = { title: "History" };

const PAGE_SIZE = 25;

export default function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  return (
    <Suspense fallback={<PageSkeleton title="History" />}>
      <Campaigns searchParams={searchParams} />
    </Suspense>
  );
}

async function Campaigns({ searchParams }: Pick<PageProps<"/campaigns">, "searchParams">) {
  await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, Number(param(sp, "page")) || 1);
  const where = { kind: "MARKETING" } as const;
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

  const DONE = ["COMPLETED", "SENT", "DELIVERED", "READ"];
  const ALL = ["PENDING", "OPENED", "COMPLETED", "QUEUED", "SENDING", "ACCEPTED", "SENT", "DELIVERED", "READ", "FAILED"];

  return (
    <>
      <PageHeader
        title="History"
        description="Every message you've sent, and what happened to it."
        actions={
          <Button asChild>
            <Link href="/">
              <Send /> Send a message
            </Link>
          </Button>
        }
      />
      <div className="overflow-hidden rounded-xl border border-line bg-white">
        {campaigns.length === 0 ? (
          <EmptyState icon={History} title="Nothing sent yet" description="Messages you send appear here, with who got them." className="py-16" />
        ) : (
          <ul className="divide-y divide-line">
            {campaigns.map((c) => {
              const all = n(c.id, ...ALL);
              const done = n(c.id, ...DONE);
              const failed = n(c.id, "FAILED");
              return (
                <li key={c.id}>
                  <Link href={`/campaigns/${c.id}`} className="grid gap-2 px-4 py-4 hover:bg-zinc-50 sm:grid-cols-[1fr_14rem] sm:items-center sm:gap-6">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[15.5px] font-semibold">{c.name}</span>
                        <CampaignStatus status={c.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-[13.5px] text-zinc-500">
                        {formatDateTime(c.createdAt)}, {METHOD_LABEL[c.method].toLowerCase()}
                        {c.company ? `, ${c.company.shortName}` : ""}
                      </span>
                    </span>
                    <span className="grid gap-1.5">
                      <Progress value={all ? (done / all) * 100 : 0} />
                      <span className="tabular text-[13px] text-zinc-600">
                        {done} of {all} sent{failed ? `, ${failed} failed` : ""}
                        {c.method === "API" && n(c.id, "READ") ? `, ${n(c.id, "READ")} read` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
      </div>
    </>
  );
}
