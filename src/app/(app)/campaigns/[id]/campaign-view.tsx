"use client";

import { CheckCircle2, Download, MessageCircle, MoreHorizontal, RotateCcw, Share2, SkipForward, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pagination, useSetParams } from "@/components/filters";
import { RecipientStatus } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Badge, Card, CardHeader, EmptyState, Notice, Progress } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatMobile } from "@/lib/phone";
import { pluralize } from "@/lib/utils";
import { markRecipient, retryFailed, stopCampaign } from "../actions";

type Recipient = {
  id: string;
  name: string;
  mobile: string;
  company: string | null;
  amount: number | null;
  message: string;
  status: string;
  error: string | null;
  updatedAt: Date;
};
type Attachment = { id: string; title: string; fileName: string; mimeType: string; size: number };

// On a computer, WhatsApp Web skips the "Continue to chat" page; the same tab is reused for every dealer.
type Opener = "app" | "web";
function chatUrl(opener: Opener, mobile: string, text: string) {
  const t = encodeURIComponent(text);
  return opener === "web" ? `https://web.whatsapp.com/send?phone=91${mobile}&text=${t}` : `https://wa.me/91${mobile}?text=${t}`;
}
function useOpener(): [Opener, (o: Opener) => void] {
  const [opener, setOpener] = useState<Opener>("app");
  useEffect(() => {
    try {
      if (localStorage.getItem("wa-opener") === "web") setOpener("web");
    } catch {}
  }, []);
  return [
    opener,
    (o) => {
      setOpener(o);
      try {
        localStorage.setItem("wa-opener", o);
      } catch {}
    },
  ];
}

export function AttachmentBar({ attachments }: { attachments: Attachment[] }) {
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "x.txt", { type: "text/plain" })] }));
  }, []);
  async function share() {
    try {
      const files = await Promise.all(
        attachments.map(async (a) => new File([await (await fetch(`/api/media/${a.id}`)).blob()], a.fileName, { type: a.mimeType })),
      );
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Could not share the files. Download them instead.");
    }
  }
  return (
    <div className="grid gap-2 rounded-lg border border-zinc-200 p-3">
      <p className="text-xs text-zinc-600">
        WhatsApp links can't attach files. {canShare ? "Share" : "Download"} {attachments.length === 1 ? "this file" : "these files"} and attach {attachments.length === 1 ? "it" : "them"} in the chat.
      </p>
      <ul className="grid gap-1">
        {attachments.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2 text-[13px]">
            <span className="truncate">{a.title}</span>
            <a href={`/api/media/${a.id}?download=1`} className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900" aria-label={`Download ${a.title}`}>
              <Download className="size-4" />
            </a>
          </li>
        ))}
      </ul>
      {canShare && (
        <Button variant="outline" size="sm" onClick={share}>
          <Share2 /> Share files
        </Button>
      )}
    </div>
  );
}

export function ManualSender({ campaignId, next, done, total, attachments, stopped }: { campaignId: string; next: Recipient | null; done: number; total: number; attachments: Attachment[]; stopped: boolean }) {
  const [opener, setOpener] = useOpener();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [busy, start] = useTransition();
  if (stopped) return <Notice className="mb-6">This campaign was stopped.</Notice>;
  if (!next) {
    return (
      <Card className="mb-6">
        <EmptyState icon={CheckCircle2} title="Everyone is done" description={`${done} of ${total} handled. Reopen any dealer from the list below if needed.`} />
      </Card>
    );
  }
  const opened = openedId === next.id || next.status === "OPENED";
  const open = () => {
    window.open(chatUrl(opener, next.mobile, next.message), "whatsapp");
    setOpenedId(next.id);
    start(() => markRecipient(next.id, "OPENED"));
  };
  const mark = (status: "COMPLETED" | "SKIPPED") =>
    start(async () => {
      await markRecipient(next.id, status);
      setOpenedId(null);
    });

  return (
    <Card className="mb-6" key={campaignId}>
      <CardHeader
        title={`Next: ${pluralize(total - done, "dealer")} to go`}
        description="Open the chat, press send in WhatsApp, then mark it as sent here."
        action={
          <Segmented
            value={opener}
            onChange={setOpener}
            options={[
              { value: "app", label: "WhatsApp app" },
              { value: "web", label: "WhatsApp Web" },
            ]}
          />
        }
      />
      <div className="grid gap-5 p-4 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold">{next.name}</span>
            <span className="tabular text-zinc-500">{formatMobile(next.mobile)}</span>
            {next.company && <Badge>{next.company}</Badge>}
            {next.amount !== null && <Badge tone="amber">{formatINR(next.amount)}</Badge>}
          </div>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-sans text-[13px] leading-relaxed text-zinc-800">{next.message}</pre>
        </div>
        <div className="grid content-start gap-2">
          <Progress value={(done / Math.max(total, 1)) * 100} className="mb-1" />
          <p className="mb-2 text-xs text-zinc-500">
            {done} of {total} done
          </p>
          <Button variant="whatsapp" size="lg" onClick={open} disabled={busy}>
            <MessageCircle /> Open WhatsApp
          </Button>
          <Button size="lg" variant={opened ? "default" : "outline"} onClick={() => mark("COMPLETED")} disabled={busy}>
            <CheckCircle2 /> Mark as sent, next
          </Button>
          <Button variant="ghost" onClick={() => mark("SKIPPED")} disabled={busy}>
            <SkipForward /> Skip this dealer
          </Button>
          {attachments.length > 0 && <AttachmentBar attachments={attachments} />}
        </div>
      </div>
    </Card>
  );
}

export function ApiProgress({ campaignId, status, processed, total, failed }: { campaignId: string; status: string; processed: number; total: number; failed: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  useEffect(() => {
    if (status !== "SENDING") return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [status, router]);
  return (
    <Card className="mb-6 grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium">
          {status === "SENDING" ? "Sending…" : status === "CANCELLED" ? "Stopped" : "Finished"} <span className="tabular font-normal text-zinc-500">{processed} of {total} handled</span>
        </p>
        <div className="flex gap-2">
          {status === "SENDING" && (
            <Confirm title="Stop sending?" description="Messages not yet handed to WhatsApp will be skipped. Messages already sent can't be recalled." confirmLabel="Stop sending" destructive onConfirm={() => start(() => stopCampaign(campaignId))}>
              <Button variant="outline" size="sm" disabled={busy}>
                <Square /> Stop sending
              </Button>
            </Confirm>
          )}
          {failed > 0 && status !== "SENDING" && (
            <Confirm
              title={`Retry ${pluralize(failed, "failed message")}?`}
              description="Failed messages go back in the queue. Messages whose result was uncertain (a timeout after sending) are not retried, to avoid sending twice."
              confirmLabel="Retry"
              onConfirm={() =>
                start(async () => {
                  const n = await retryFailed(campaignId);
                  toast.success(`${pluralize(n, "message")} queued again`);
                })
              }
            >
              <Button size="sm" disabled={busy}>
                <RotateCcw /> Retry failed
              </Button>
            </Confirm>
          )}
        </div>
      </div>
      <Progress value={(processed / Math.max(total, 1)) * 100} />
      <p className="text-xs text-zinc-500">Sent, delivered and read update by themselves from WhatsApp's status webhook. "Accepted" means WhatsApp took the message but hasn't confirmed sending yet.</p>
    </Card>
  );
}

export function RecipientList({ rows, total, page, pageSize, manual, showAmount, statusFilter, statuses }: { rows: Recipient[]; total: number; page: number; pageSize: number; manual: boolean; showAmount: boolean; statusFilter: string; statuses: { status: string; count: number }[] }) {
  const { set } = useSetParams();
  const [opener] = useOpener();
  const [, start] = useTransition();
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-100 px-4 py-3">
        <Button size="xs" variant={statusFilter ? "ghost" : "secondary"} onClick={() => set({ status: null })}>
          All
        </Button>
        {statuses.map((s) => (
          <Button key={s.status} size="xs" variant={statusFilter === s.status ? "secondary" : "ghost"} onClick={() => set({ status: s.status })}>
            <RecipientStatus status={s.status} /> {s.count}
          </Button>
        ))}
      </div>
      <Table>
        <THead>
          <tr>
            <TH>Dealer</TH>
            <TH>Mobile</TH>
            {showAmount && <TH className="text-right">Amount</TH>}
            <TH>Status</TH>
            <TH className="hidden md:table-cell">Updated</TH>
            {manual && <TH className="w-10" />}
          </tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.id}>
              <TD className="max-w-72">
                <div className="truncate font-medium">{r.name}</div>
                {r.company && <div className="text-xs text-zinc-500">{r.company}</div>}
              </TD>
              <TD className="tabular whitespace-nowrap">{formatMobile(r.mobile)}</TD>
              {showAmount && <TD className="tabular text-right">{r.amount === null ? "—" : formatINR(r.amount)}</TD>}
              <TD>
                <RecipientStatus status={r.status} />
                {r.error && <div className="mt-0.5 max-w-64 truncate text-xs text-zinc-500" title={r.error}>{r.error}</div>}
              </TD>
              <TD className="hidden whitespace-nowrap text-zinc-500 md:table-cell">{formatDateTime(r.updatedAt)}</TD>
              {manual && (
                <TD>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem
                        onSelect={() => {
                          window.open(chatUrl(opener, r.mobile, r.message), "whatsapp");
                          start(() => markRecipient(r.id, "OPENED"));
                        }}
                      >
                        <MessageCircle /> Open WhatsApp
                      </MenuItem>
                      <MenuItem onSelect={() => start(() => markRecipient(r.id, "COMPLETED"))}>
                        <CheckCircle2 /> Mark as sent
                      </MenuItem>
                      <MenuItem onSelect={() => start(() => markRecipient(r.id, "SKIPPED"))}>
                        <SkipForward /> Skip
                      </MenuItem>
                      <MenuItem onSelect={() => start(() => markRecipient(r.id, "PENDING"))}>
                        <RotateCcw /> Back to pending
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </TD>
              )}
            </TR>
          ))}
        </TBody>
      </Table>
      <Pagination page={page} pageSize={pageSize} total={total} />
    </Card>
  );
}
