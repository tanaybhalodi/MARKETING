"use client";

import { CheckCircle2, ChevronLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { DealerPicker } from "@/components/dealer-picker";
import { type ImportPayload, SheetMapper } from "@/components/import/sheet-mapper";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { Label } from "@/components/ui/input";
import { Badge, Card, EmptyState, Notice } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OUTSTANDING_FIELDS, suggestCompany } from "@/lib/import-fields";
import { partyKey, type Resolution } from "@/lib/import/plan-outstanding";
import { formatINR } from "@/lib/money";
import { formatMobile } from "@/lib/phone";
import type { SheetPrefs } from "@/lib/settings";
import { pluralize } from "@/lib/utils";
import { confirmOutstandingImport, type OutstandingImportPayload, type OutstandingPreview, previewOutstandingImport } from "./actions";

type Company = { id: string; name: string; shortName: string };
type Mode = "full" | "partial";
type Linked = Record<string, { name: string; mobile: string }>;

export function OutstandingImport({ companies, saved, defaultMode }: { companies: Company[]; saved: Record<string, SheetPrefs>; defaultMode: Mode }) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [payload, setPayload] = useState<OutstandingImportPayload | null>(null);
  const [preview, setPreview] = useState<OutstandingPreview | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({});
  const [linked, setLinked] = useState<Linked>({});
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof confirmOutstandingImport>> | null>(null);
  const [busy, start] = useTransition();

  const run = (fn: () => Promise<void>) =>
    start(async () => {
      try {
        await fn();
      } catch {
        toast.error("Something went wrong. Check the file and try again.");
      }
    });

  const toPayload = (p: ImportPayload<{ companyId: string }>): OutstandingImportPayload => ({
    fileName: p.fileName,
    mode,
    // A sheet with a bill number or bill date column lists one bill per row.
    sheets: p.sheets.map((s) => {
      const first = p.rows.find((r) => r.sheet === s.name) ?? {};
      return { ...s, billWise: "billNo" in first || "billDate" in first };
    }),
    rows: p.rows as OutstandingImportPayload["rows"],
    resolutions: {},
  });

  if (result) {
    return (
      <Card>
        <EmptyState
          icon={CheckCircle2}
          title="Outstanding updated"
          description={`${pluralize(result.balances, "balance")} saved (${formatINR(result.imported)}), ${pluralize(result.newDealers, "new dealer")} added, ${pluralize(result.zeroed, "balance")} set to ₹0, ${pluralize(result.unmatched, "party", "parties")} not imported.`}
          action={
            <div className="flex gap-2">
              <Button asChild>
                <Link href="/reminders">Open payment reminders</Link>
              </Button>
              <Button variant="outline" onClick={() => location.reload()}>
                Import another file
              </Button>
            </div>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <div hidden={!!preview}>
        <SheetMapper<{ companyId: string }>
          fields={OUTSTANDING_FIELDS}
          savedMapping={(name) => saved[name]?.mapping}
          initialSettings={({ name, headers }) => ({ companyId: saved[name]?.companyId ?? suggestCompany([headers[0] ?? "", name], companies) ?? "" })}
          missing={(m, s) => [...(m.party < 0 ? ["no party name column"] : []), ...(m.amount < 0 ? ["no amount column"] : []), ...(!s.companyId ? ["choose the company"] : [])]}
          settingsEditor={(s, change) => (
            <Select
              aria-label="Company for this sheet"
              value={s.companyId}
              onValueChange={(companyId) => change({ companyId })}
              placeholder="Which company is this sheet for?"
              options={companies.map((c) => ({ value: c.id, label: c.name }))}
              className="w-80"
            />
          )}
          options={
            <div className="grid gap-1.5">
              <Label>Dealers who are not in the sheet</Label>
              <Select
                aria-label="Dealers who are not in the sheet"
                value={mode}
                onValueChange={(v) => setMode(v as Mode)}
                options={[
                  { value: "full", label: "Set their balance to ₹0 (the sheet lists everyone who owes)" },
                  { value: "partial", label: "Leave their balance as it is" },
                ]}
                className="w-full sm:w-[26rem]"
              />
            </div>
          }
          busy={busy}
          onSubmit={(p) =>
            run(async () => {
              const next = toPayload(p);
              setPayload(next);
              setResolutions({});
              setDirty(false);
              setPreview(await previewOutstandingImport(next));
            })
          }
        />
      </div>
      {preview && payload && (
        <PreviewView
          p={preview}
          companies={companies}
          resolutions={resolutions}
          linked={linked}
          dirty={dirty}
          busy={busy}
          onResolve={(keys, r, dealer) => {
            setResolutions((all) => ({ ...all, ...Object.fromEntries(keys.map((k) => [k, r])) }));
            if (dealer && r.action === "link") setLinked((all) => ({ ...all, [r.dealerId]: dealer }));
            setDirty(true);
          }}
          onRefresh={() =>
            run(async () => {
              setPreview(await previewOutstandingImport({ ...payload, resolutions }));
              setDirty(false);
            })
          }
          onBack={() => setPreview(null)}
          onConfirm={() =>
            run(async () => {
              setResult(await confirmOutstandingImport({ ...payload, resolutions }));
              toast.success("Outstanding imported");
            })
          }
        />
      )}
    </>
  );
}

function PartyAction({ keys, canCreate, resolutions, linked, onResolve }: { keys: string[]; canCreate: boolean; resolutions: Record<string, Resolution>; linked: Linked; onResolve: (keys: string[], r: Resolution, dealer?: { name: string; mobile: string }) => void }) {
  const current = resolutions[keys[0]] ?? { action: canCreate ? "create" : "skip" };
  return (
    <div className="flex min-w-60 flex-col gap-1.5">
      <Select
        aria-label="What to do with this party"
        value={current.action}
        onValueChange={(action) => onResolve(keys, action === "link" ? { action: "link", dealerId: "" } : { action: action as "create" | "skip" })}
        options={[...(canCreate ? [{ value: "create", label: "Create a new dealer" }] : []), { value: "link", label: "Link to an existing dealer" }, { value: "skip", label: "Skip (don't import)" }]}
        className="h-8"
      />
      {current.action === "link" && (
        <DealerPicker value={current.dealerId ? linked[current.dealerId] : undefined} onPick={(d) => onResolve(keys, { action: "link", dealerId: d.id }, d)} />
      )}
    </div>
  );
}

function PreviewView({
  p, companies, resolutions, linked, dirty, busy, onResolve, onRefresh, onBack, onConfirm,
}: {
  p: OutstandingPreview;
  companies: Company[];
  resolutions: Record<string, Resolution>;
  linked: Linked;
  dirty: boolean;
  busy: boolean;
  onResolve: (keys: string[], r: Resolution, dealer?: { name: string; mobile: string }) => void;
  onRefresh: () => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const short = (id: string) => companies.find((c) => c.id === id)?.shortName ?? "";
  const created = p.balances.filter((b) => b.newDealer);
  const changed = p.balances.filter((b) => !b.newDealer && b.status !== "unchanged");
  const unchanged = p.balances.filter((b) => b.status === "unchanged");
  const combined = p.balances.filter((b) => b.partyNames.length > 1);
  const perCompany = companies
    .map((c) => ({ ...c, list: p.balances.filter((b) => b.companyId === c.id) }))
    .filter((c) => c.list.length || p.zeroed.some((z) => z.companyId === c.id));
  const action = { resolutions, linked, onResolve };

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Balances added or changed", changed.length, "text-sky-700"],
          ["New dealers", created.length, "text-emerald-700"],
          ["Set to ₹0", p.zeroed.length, "text-zinc-900"],
          ["Unmatched parties", p.unmatched.length, p.unmatched.length ? "text-amber-700" : "text-zinc-900"],
          ["Invalid or duplicate rows", p.invalid.length + p.duplicates.length, "text-zinc-900"],
        ].map(([label, n, tone]) => (
          <Card key={label as string} className="px-4 py-3">
            <p className="text-xs font-medium text-zinc-500">{label}</p>
            <p className={`tabular mt-1 text-xl font-semibold ${tone}`}>{(n as number).toLocaleString("en-IN")}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <Table>
          <THead>
            <tr>
              <TH>Company</TH>
              <TH className="text-right">Dealers with balance</TH>
              <TH className="text-right">Outstanding after import</TH>
            </tr>
          </THead>
          <TBody>
            {perCompany.map((c) => (
              <TR key={c.id}>
                <TD className="font-medium">{c.name}</TD>
                <TD className="tabular text-right">{c.list.filter((b) => b.amount > 0).length}</TD>
                <TD className="tabular text-right font-medium">{formatINR(c.list.reduce((s, b) => s + b.amount, 0))}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <p className="border-t border-zinc-100 px-4 py-2.5 text-xs text-zinc-500">
          File total {formatINR(p.totals.file)} · importing {formatINR(p.totals.imported)}
          {p.totals.notImported > 0 && <span className="text-amber-700"> · not imported {formatINR(p.totals.notImported)} (unmatched parties)</span>}
        </p>
      </Card>

      {combined.length > 0 && (
        <Notice tone="blue">
          {pluralize(combined.length, "dealer")} combine{combined.length === 1 ? "s" : ""} ledger parties that share one mobile number, because the mobile number is the customer ID. See the Combined tab.
        </Notice>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="outline" onClick={onBack} disabled={busy}>
          <ChevronLeft /> Back to columns
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row">
          {dirty && (
            <Button variant="outline" onClick={onRefresh} disabled={busy}>
              <RefreshCw /> Update preview
            </Button>
          )}
          <Confirm
            title="Update outstanding balances?"
            description={
              <>
                {pluralize(p.balances.length, "balance")} will be saved{created.length ? ` and ${pluralize(created.length, "new dealer")} added` : ""}.
                {p.zeroed.length > 0 && ` ${pluralize(p.zeroed.length, "dealer")} not in the sheet will be set to ₹0.`} Your choices for unmatched parties are applied.
              </>
            }
            confirmLabel="Update outstanding"
            onConfirm={onConfirm}
          >
            <Button size="lg" disabled={busy || p.balances.length + p.zeroed.length === 0}>
              {busy ? "Working…" : "Confirm import"}
            </Button>
          </Confirm>
        </div>
      </div>

      <Card className="overflow-hidden">
        <Tabs defaultValue={p.unmatched.length ? "unmatched" : "changes"}>
          <div className="overflow-x-auto border-b border-zinc-100 px-4 py-3">
            <TabsList>
              <TabsTrigger value="changes">Changes ({changed.length})</TabsTrigger>
              <TabsTrigger value="new">New dealers ({created.length})</TabsTrigger>
              <TabsTrigger value="unmatched">Unmatched ({p.unmatched.length})</TabsTrigger>
              <TabsTrigger value="zeroed">Set to ₹0 ({p.zeroed.length})</TabsTrigger>
              <TabsTrigger value="combined">Combined ({combined.length})</TabsTrigger>
              <TabsTrigger value="rows">Invalid & duplicates ({p.invalid.length + p.duplicates.length})</TabsTrigger>
              <TabsTrigger value="unchanged">No change ({unchanged.length})</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="changes">
            <Table>
              <THead>
                <tr>
                  <TH>Dealer</TH>
                  <TH>Company</TH>
                  <TH className="text-right">Before</TH>
                  <TH className="text-right">After</TH>
                  <TH className="hidden md:table-cell">Matched by</TH>
                </tr>
              </THead>
              <TBody>
                {changed.map((b) => (
                  <TR key={`${b.companyId}${b.dealerId}`}>
                    <TD className="max-w-72">
                      <div className="truncate font-medium">{b.dealerName}</div>
                      <div className="truncate text-xs text-zinc-500">{b.partyNames.join(" + ")}</div>
                    </TD>
                    <TD>
                      <Badge>{short(b.companyId)}</Badge>
                    </TD>
                    <TD className="tabular text-right text-zinc-500">{b.oldAmount === null ? "—" : formatINR(b.oldAmount)}</TD>
                    <TD className="tabular text-right font-medium">
                      {formatINR(b.amount)}
                      <div className="text-xs font-normal text-zinc-500">{pluralize(b.billCount, "bill")}</div>
                    </TD>
                    <TD className="hidden text-xs text-zinc-500 md:table-cell">{{ mobile: "Mobile", alias: "Saved link", name: "Same name", link: "Your link", create: "New" }[b.matchedBy]}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {changed.length === 0 && <EmptyState title="No balance changes" className="py-10" />}
          </TabsContent>

          <TabsContent value="new">
            {created.length === 0 ? (
              <EmptyState title="No new dealers" description="Every party in the sheet matched a dealer." className="py-10" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Ledger party</TH>
                    <TH>Mobile</TH>
                    <TH>Company</TH>
                    <TH className="text-right">Outstanding</TH>
                    <TH>Action</TH>
                  </tr>
                </THead>
                <TBody>
                  {created.map((b) => (
                    <TR key={`${b.companyId}${b.mobile}`}>
                      <TD className="max-w-72 truncate font-medium">{b.partyNames.join(" + ")}</TD>
                      <TD className="tabular whitespace-nowrap">{formatMobile(b.mobile)}</TD>
                      <TD>
                        <Badge>{short(b.companyId)}</Badge>
                      </TD>
                      <TD className="tabular text-right">{formatINR(b.amount)}</TD>
                      <TD>
                        <PartyAction keys={b.partyNames.map((n) => partyKey(b.companyId, n))} canCreate {...action} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="unmatched">
            {p.unmatched.length === 0 ? (
              <EmptyState title="Every party matched" className="py-10" />
            ) : (
              <>
                <p className="border-b border-zinc-100 px-4 py-2.5 text-xs text-zinc-500">
                  These parties have no valid mobile number and no dealer with the same name. Link each one to a dealer (remembered for future imports) or skip it.
                </p>
                <Table>
                  <THead>
                    <tr>
                      <TH>Ledger party</TH>
                      <TH>Company</TH>
                      <TH className="text-right">Outstanding</TH>
                      <TH>Action</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {p.unmatched.map((u) => (
                      <TR key={u.key}>
                        <TD className="max-w-72">
                          <div className="truncate font-medium">{u.partyName}</div>
                          <div className="text-xs text-zinc-500">
                            {pluralize(u.billCount, "bill")} · {u.rows[0].sheet} row {u.rows[0].row}
                          </div>
                        </TD>
                        <TD>
                          <Badge>{short(u.companyId)}</Badge>
                        </TD>
                        <TD className="tabular text-right">{formatINR(u.amount)}</TD>
                        <TD>
                          <PartyAction keys={[u.key]} canCreate={u.mobiles.length > 0} {...action} />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </>
            )}
          </TabsContent>

          <TabsContent value="zeroed">
            {p.zeroed.length === 0 ? (
              <EmptyState title="No balance will be set to ₹0" className="py-10" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Dealer</TH>
                    <TH>Company</TH>
                    <TH className="text-right">Current balance</TH>
                  </tr>
                </THead>
                <TBody>
                  {p.zeroed.map((z) => (
                    <TR key={`${z.companyId}${z.dealerId}`}>
                      <TD className="font-medium">{z.dealerName}</TD>
                      <TD>
                        <Badge>{short(z.companyId)}</Badge>
                      </TD>
                      <TD className="tabular text-right">
                        {formatINR(z.oldAmount)} → <span className="font-medium">₹0</span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </TabsContent>

          <TabsContent value="combined">
            <Table>
              <THead>
                <tr>
                  <TH>Mobile</TH>
                  <TH>Company</TH>
                  <TH>Ledger parties combined</TH>
                  <TH className="text-right">Total</TH>
                </tr>
              </THead>
              <TBody>
                {combined.map((b) => (
                  <TR key={`${b.companyId}${b.mobile}`}>
                    <TD className="tabular whitespace-nowrap">{formatMobile(b.mobile)}</TD>
                    <TD>
                      <Badge>{short(b.companyId)}</Badge>
                    </TD>
                    <TD className="text-[13px]">{b.partyNames.join(" + ")}</TD>
                    <TD className="tabular text-right">{formatINR(b.amount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {combined.length === 0 && <EmptyState title="No shared mobile numbers" className="py-10" />}
          </TabsContent>

          <TabsContent value="rows">
            <Table>
              <THead>
                <tr>
                  <TH>Row</TH>
                  <TH>Party</TH>
                  <TH>Problem</TH>
                </tr>
              </THead>
              <TBody>
                {[...p.duplicates.map((d) => ({ ...d, value: "" })), ...p.invalid].map((r) => (
                  <TR key={`${r.row.sheet}${r.row.row}`}>
                    <TD className="whitespace-nowrap text-xs text-zinc-500">
                      {r.row.sheet} · row {r.row.row}
                    </TD>
                    <TD className="max-w-72 truncate">{r.partyName || "—"}</TD>
                    <TD className="text-zinc-700">
                      {r.reason}
                      {r.value && <span className="text-zinc-400"> ({r.value})</span>}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TabsContent>

          <TabsContent value="unchanged">
            <Table>
              <TBody>
                {unchanged.map((b) => (
                  <TR key={`${b.companyId}${b.dealerId}`}>
                    <TD className="font-medium">{b.dealerName}</TD>
                    <TD>
                      <Badge>{short(b.companyId)}</Badge>
                    </TD>
                    <TD className="tabular text-right">{formatINR(b.amount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  );
}
