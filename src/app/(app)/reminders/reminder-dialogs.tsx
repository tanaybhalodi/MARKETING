"use client";

import { MessageCircle, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { markRecipient } from "@/app/(app)/campaigns/actions";
import { type ApiChoice, apiChoiceReady, ApiTemplateFields, type MediaOption, type TemplateOption } from "@/components/api-template-fields";
import { METHOD_LABEL, RecipientStatus } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Confirm, Dialog, DialogContent, DialogFooter, DialogHeader, Sheet } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Badge, Notice, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { daysBetween, formatBillDate, formatDate, formatDateTime, todayIST } from "@/lib/dates";
import { DEFAULT_REMINDER_TEMPLATE, isOverdue, REMINDER_PLACEHOLDERS, waLink } from "@/lib/messages";
import { formatINR } from "@/lib/money";
import { formatMobile } from "@/lib/phone";
import type { ReminderFilters } from "@/lib/reminder-query";
import { pluralize } from "@/lib/utils";
import { type DealerDetails, getDealerDetails, recordManualReminder, reminderDraft, sendReminders } from "./actions";

type ApiProps = { apiReady: boolean; templates: TemplateOption[]; media: MediaOption[] };
export type ReminderTarget = { ids: string[] } | { filters: ReminderFilters };

function ApiUnavailable({ apiReady }: { apiReady: boolean }) {
  return apiReady ? null : (
    <Notice tone="amber">
      The WhatsApp API is not set up yet. Add the credentials in{" "}
      <Link href="/settings?tab=whatsapp" className="underline">
        Settings → WhatsApp
      </Link>
      , or use Manual WhatsApp.
    </Notice>
  );
}

export function DetailsSheet({ dealerId, onClose }: { dealerId: string | null; onClose: () => void }) {
  const [details, setDetails] = useState<DealerDetails | null>(null);
  useEffect(() => {
    if (!dealerId) return;
    let live = true;
    getDealerDetails(dealerId).then((d) => live && setDetails(d));
    return () => {
      live = false;
      setDetails(null);
    };
  }, [dealerId]);
  const today = todayIST();
  return (
    <Sheet open={!!dealerId} onOpenChange={(o) => !o && onClose()} title={details?.name ?? "Dealer"} description={details ? `${formatMobile(details.mobile)}${details.location ? ` · ${details.location}` : ""}` : undefined}>
      {!details ? (
        <div className="grid gap-3 p-5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="grid gap-6 p-5">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={details.customerType === "EXISTING" ? "green" : "amber"}>{details.customerType === "EXISTING" ? "Existing dealer" : "Market dealer"}</Badge>
            {details.optedOut ? <Badge tone="red">Opted out</Badge> : details.whatsappOptIn ? <Badge tone="green">WhatsApp opt-in</Badge> : <Badge>No opt-in</Badge>}
            {details.companies.map((c) => (
              <Badge key={c}>{c}</Badge>
            ))}
            {details.categories.map((c) => (
              <Badge key={c} tone="blue">
                {c}
              </Badge>
            ))}
          </div>
          {details.balances.length === 0 && <p className="text-sm text-zinc-500">No outstanding records for this dealer.</p>}
          {details.balances.map((b) => (
            <section key={b.id} className="rounded-xl border border-zinc-200">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{b.company}</p>
                  <p className="truncate text-xs text-zinc-500">
                    Ledger: {b.partyName} · updated {formatDate(b.updatedAt)}
                  </p>
                </div>
                <p className="tabular text-lg font-semibold">{formatINR(b.amount)}</p>
              </div>
              {b.bills.length > 0 && (
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-zinc-500">
                      <th className="px-4 py-2 font-medium">Bill</th>
                      <th className="px-2 py-2 font-medium">Date</th>
                      <th className="px-2 py-2 font-medium">Age</th>
                      <th className="px-4 py-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {b.bills.map((x) => (
                      <tr key={x.id}>
                        <td className="px-4 py-1.5">
                          {x.billNo ?? "—"} {isOverdue(x, today) && <Badge tone="red">Overdue</Badge>}
                        </td>
                        <td className="tabular px-2 py-1.5">{x.billDate ? formatBillDate(x.billDate) : "—"}</td>
                        <td className="tabular px-2 py-1.5 text-zinc-500">{x.billDate ? `${daysBetween(x.billDate, today)} days` : ""}</td>
                        <td className="tabular px-4 py-1.5 text-right">{formatINR(x.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Recent reminders</h3>
            {details.reminders.length === 0 ? (
              <p className="text-sm text-zinc-500">No reminders sent yet.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {details.reminders.map((r) => (
                  <li key={r.id}>
                    <Link href={`/campaigns/${r.campaignId}`} className="flex items-center justify-between gap-3 px-4 py-2 hover:bg-zinc-50">
                      <span className="text-[13px]">
                        {formatDateTime(r.at)} · {METHOD_LABEL[r.method]}
                        {r.amount !== null && ` · ${formatINR(r.amount)}`}
                      </span>
                      <RecipientStatus status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}

type Row = { id: string; dealerName: string; mobile: string; companyName: string; amount: number; optIn: boolean; optedOut: boolean };

export function SingleReminderDialog({ row, onClose, apiReady, templates, media }: ApiProps & { row: Row | null; onClose: () => void }) {
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        {row && <SingleReminder key={row.id} row={row} onClose={onClose} apiReady={apiReady} templates={templates} media={media} />}
      </DialogContent>
    </Dialog>
  );
}

function SingleReminder({ row, onClose, apiReady, templates, media }: ApiProps & { row: Row; onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState<string | null>(null);
  const [method, setMethod] = useState<"MANUAL" | "API">("MANUAL");
  const [api, setApi] = useState<ApiChoice | null>(null);
  const [opened, setOpened] = useState<{ recipientId: string } | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    reminderDraft(row.id).then((d) => setText(d.message));
  }, [row.id]);

  function openWhatsApp() {
    if (!text) return;
    // Opened straight from the click so the browser doesn't block the new tab.
    window.open(waLink(row.mobile, text), "_blank", "noopener,noreferrer");
    start(async () => {
      try {
        setOpened(await recordManualReminder({ balanceId: row.id, message: text }));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not save the reminder.");
      }
    });
  }

  return (
    <>
      <DialogHeader title={`Remind ${row.dealerName}`} description={`${row.companyName} · ${formatINR(row.amount)} · ${formatMobile(row.mobile)}`} />
      <Segmented
        value={method}
        onChange={setMethod}
        options={[
          { value: "MANUAL", label: "Manual WhatsApp" },
          { value: "API", label: "WhatsApp API" },
        ]}
      />
      {row.optedOut ? (
        <Notice tone="red">This dealer replied STOP, so no reminder can be sent.</Notice>
      ) : method === "MANUAL" ? (
        <>
          {text === null ? <Skeleton className="h-64 w-full" /> : <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={14} className="text-[13px]" aria-label="Reminder message" />}
          <p className="text-xs text-zinc-500">WhatsApp opens with this message filled in. Press send there, then come back and mark it as sent.</p>
          <DialogFooter>
            {opened ? (
              <>
                <Button variant="outline" onClick={onClose}>
                  Not sent yet
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    start(async () => {
                      await markRecipient(opened.recipientId, "COMPLETED");
                      toast.success("Marked as sent");
                      onClose();
                    })
                  }
                >
                  Mark as sent
                </Button>
              </>
            ) : (
              <Button variant="whatsapp" onClick={openWhatsApp} disabled={!text?.trim() || busy}>
                <MessageCircle /> Open WhatsApp
              </Button>
            )}
          </DialogFooter>
        </>
      ) : (
        <>
          <ApiUnavailable apiReady={apiReady} />
          {apiReady && !row.optIn && <Notice tone="amber">This dealer has not opted in to WhatsApp messages, so the API can't message them. Use Manual WhatsApp, or record their opt-in on the Dealers page.</Notice>}
          {apiReady && row.optIn && (
            <>
              <ApiTemplateFields templates={templates} media={media} value={api} onChange={setApi} reminder />
              <DialogFooter>
                <Button
                  disabled={busy || !apiChoiceReady(api, templates)}
                  onClick={() =>
                    start(async () => {
                      try {
                        const r = await sendReminders({ target: { ids: [row.id] }, method: "API", api: api! });
                        toast.success("Reminder queued for sending");
                        router.push(`/campaigns/${r.campaignId}`);
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not queue the reminder.");
                      }
                    })
                  }
                >
                  <Send /> Send via WhatsApp API
                </Button>
              </DialogFooter>
            </>
          )}
        </>
      )}
    </>
  );
}

export function BulkReminderDialog({ open, onOpenChange, target, count, apiReady, templates, media }: ApiProps & { open: boolean; onOpenChange: (o: boolean) => void; target: ReminderTarget; count: number }) {
  const router = useRouter();
  const [method, setMethod] = useState<"MANUAL" | "API">("MANUAL");
  const [custom, setCustom] = useState(false);
  const [template, setTemplate] = useState(DEFAULT_REMINDER_TEMPLATE);
  const [api, setApi] = useState<ApiChoice | null>(null);
  const [busy, start] = useTransition();

  const go = () =>
    start(async () => {
      try {
        const r = await sendReminders({ target, method, customTemplate: method === "MANUAL" && custom ? template : undefined, api: method === "API" ? api! : undefined });
        toast.success(method === "API" ? `${pluralize(r.queued, "reminder")} queued${r.skipped ? `, ${r.skipped} skipped` : ""}` : `${pluralize(r.queued, "reminder")} ready to send`);
        router.push(`/campaigns/${r.campaignId}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not create the reminders.");
      }
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader title={`Send ${pluralize(count, "reminder")}`} description="Each dealer gets their own balance and bills, signed by the company the balance belongs to." />
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "MANUAL", label: "Manual WhatsApp" },
            { value: "API", label: "WhatsApp API" },
          ]}
        />
        {method === "MANUAL" ? (
          <>
            <p className="text-sm text-zinc-600">You'll get a list where each reminder opens in WhatsApp with one click, and you mark each one as sent.</p>
            <Segmented
              value={custom ? "custom" : "saved"}
              onChange={(v) => setCustom(v === "custom")}
              options={[
                { value: "saved", label: "Each company's saved message" },
                { value: "custom", label: "Custom message" },
              ]}
            />
            {custom && (
              <>
                <Textarea value={template} onChange={(e) => setTemplate(e.target.value)} rows={12} className="text-[13px]" aria-label="Custom reminder message" />
                <p className="text-xs text-zinc-500">Placeholders: {REMINDER_PLACEHOLDERS.join(" ")}</p>
              </>
            )}
            <DialogFooter>
              <Button variant="whatsapp" onClick={go} disabled={busy || (custom && !template.trim())}>
                <MessageCircle /> {busy ? "Preparing…" : "Start sending"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <ApiUnavailable apiReady={apiReady} />
            {apiReady && (
              <>
                <ApiTemplateFields templates={templates} media={media} value={api} onChange={setApi} reminder />
                <Notice tone="blue">Only dealers who opted in receive API messages. The rest, and anyone who replied STOP, are skipped and listed on the campaign page.</Notice>
                <DialogFooter>
                  <Confirm title={`Send ${pluralize(count, "reminder")} through the WhatsApp API?`} description="Messages start sending right away and can't be recalled once sent." confirmLabel="Send now" onConfirm={go}>
                    <Button disabled={busy || !apiChoiceReady(api, templates)}>
                      <Send /> {busy ? "Queuing…" : "Send through API"}
                    </Button>
                  </Confirm>
                </DialogFooter>
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
