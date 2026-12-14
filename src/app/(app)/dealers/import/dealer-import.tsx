"use client";

import { CheckCircle2, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { type ImportPayload, SheetMapper } from "@/components/import/sheet-mapper";
import { Button } from "@/components/ui/button";
import { CheckboxLabel } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/dialog";
import { Label } from "@/components/ui/input";
import { Badge, Card, EmptyState, Notice } from "@/components/ui/misc";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DEALER_FIELDS } from "@/lib/import-fields";
import { nameKey } from "@/lib/names";
import { formatMobile } from "@/lib/phone";
import type { SheetPrefs } from "@/lib/settings";
import { pluralize } from "@/lib/utils";
import { CATEGORY_ALIASES } from "@/lib/categories";
import { type CategoryRef, type CompanyRef, CUSTOMER_TYPES } from "../types";
import { confirmDealerImport, type DealerPreview, previewDealerImport } from "./actions";

type Settings = { customerType: "EXISTING" | "MARKET"; companyIds: string[]; categoryIds: string[]; optIn: boolean };
type Mode = "fill" | "overwrite" | "skip";

const MODES = [
  { value: "fill", label: "Only fill empty fields of existing dealers" },
  { value: "overwrite", label: "Replace existing values with the file's" },
  { value: "skip", label: "Leave existing dealers unchanged" },
];

export function DealerImport({ companies, categories, saved, defaultMode }: { companies: CompanyRef[]; categories: CategoryRef[]; saved: Record<string, SheetPrefs>; defaultMode: Mode }) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [payload, setPayload] = useState<ImportPayload<Settings> | null>(null);
  const [preview, setPreview] = useState<DealerPreview | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof confirmDealerImport>> | null>(null);
  const [busy, start] = useTransition();

  const run = (fn: () => Promise<void>) =>
    start(async () => {
      try {
        await fn();
      } catch {
        toast.error("Something went wrong. Check the file and try again.");
      }
    });

  if (result) {
    return (
      <Card>
        <EmptyState
          icon={CheckCircle2}
          title="Import complete"
          description={`${pluralize(result.created, "new dealer")} added, ${pluralize(result.updated, "dealer")} updated, ${pluralize(result.merged, "duplicate row")} merged, ${pluralize(result.invalid, "row")} skipped.`}
          action={
            <div className="flex gap-2">
              <Button asChild>
                <Link href="/dealers">Open dealers</Link>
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
        <SheetMapper<Settings>
          fields={DEALER_FIELDS}
          savedMapping={(name) => saved[name]?.mapping}
          initialSettings={({ name }) => {
            const pref = saved[name];
            if (pref) return { customerType: pref.customerType ?? "EXISTING", companyIds: pref.companyIds ?? [], categoryIds: pref.categoryIds ?? [], optIn: pref.optIn ?? false };
            const key = nameKey(name);
            const guess = categories.find((c) => key.includes(nameKey(c.name)) || Object.entries(CATEGORY_ALIASES).some(([word, cat]) => cat === c.name && key.includes(word)));
            return { customerType: "EXISTING", companyIds: [], categoryIds: guess ? [guess.id] : [], optIn: false };
          }}
          missing={(m) => [...(m.name < 0 ? ["no name column"] : []), ...(m.mobile < 0 ? ["no mobile column"] : [])]}
          settingsEditor={(s, change) => (
            <>
              <Select aria-label="Customer type" value={s.customerType} onValueChange={(v) => change({ customerType: v as Settings["customerType"] })} options={CUSTOMER_TYPES} className="w-52" />
              <MultiSelect label="Categories" className="w-44" value={s.categoryIds} onChange={(categoryIds) => change({ categoryIds })} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
              <MultiSelect label="Companies" className="w-44" value={s.companyIds} onChange={(companyIds) => change({ companyIds })} options={companies.map((c) => ({ value: c.id, label: c.name }))} />
              <CheckboxLabel checked={s.optIn} onCheckedChange={(on) => change({ optIn: on === true })} className="text-xs">
                All agreed to get messages
              </CheckboxLabel>
            </>
          )}
          options={
            <div className="grid gap-1.5">
              <Label>When a mobile number already exists</Label>
              <Select aria-label="When a mobile number already exists" value={mode} onValueChange={(v) => setMode(v as Mode)} options={MODES} className="w-full sm:w-80" />
            </div>
          }
          busy={busy}
          onSubmit={(p) =>
            run(async () => {
              setPayload(p);
              setPreview(await previewDealerImport({ ...p, mode }));
            })
          }
        />
      </div>
      {preview && payload && (
        <PreviewView
          preview={preview}
          companies={companies}
          categories={categories}
          busy={busy}
          onBack={() => setPreview(null)}
          onConfirm={() =>
            run(async () => {
              setResult(await confirmDealerImport({ ...payload, mode }));
              toast.success("Dealers imported");
            })
          }
        />
      )}
    </>
  );
}

function More({ shown, count }: { shown: number; count: number }) {
  return count > shown ? <p className="border-t border-zinc-100 px-4 py-2 text-xs text-zinc-500">Showing {shown} of {count.toLocaleString("en-IN")}.</p> : null;
}

const rowRef = (r: { sheet: string; row: number }) => `${r.sheet} · row ${r.row}`;

function PreviewView({ preview: p, companies, categories, busy, onBack, onConfirm }: { preview: DealerPreview; companies: CompanyRef[]; categories: CategoryRef[]; busy: boolean; onBack: () => void; onConfirm: () => void }) {
  const company = (id: string) => companies.find((c) => c.id === id)?.shortName ?? id;
  const category = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const nothing = p.creates.count + p.updates.count === 0;
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["New dealers", p.creates.count, "text-emerald-700"],
          ["Will be updated", p.updates.count, "text-sky-700"],
          ["No change", p.unchanged.count, "text-zinc-900"],
          ["Duplicates merged", p.duplicates.count, "text-zinc-900"],
          ["Invalid rows", p.invalid.count, p.invalid.count ? "text-red-700" : "text-zinc-900"],
        ].map(([label, n, tone]) => (
          <Card key={label as string} className="px-4 py-3">
            <p className="text-xs font-medium text-zinc-500">{label}</p>
            <p className={`tabular mt-1 text-xl font-semibold ${tone}`}>{(n as number).toLocaleString("en-IN")}</p>
          </Card>
        ))}
      </div>
      {p.unknownNames.length > 0 && (
        <Notice>
          These company or category names in the file matched nothing and were ignored: {p.unknownNames.slice(0, 12).join(", ")}
          {p.unknownNames.length > 12 && "…"}
        </Notice>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="outline" onClick={onBack} disabled={busy}>
          <ChevronLeft /> Back to columns
        </Button>
        <Confirm
          title="Import these dealers?"
          description={`${pluralize(p.creates.count, "new dealer")} will be added and ${pluralize(p.updates.count, "existing dealer")} updated as shown. Invalid rows are skipped.`}
          confirmLabel="Import"
          onConfirm={onConfirm}
        >
          <Button size="lg" disabled={busy || nothing}>
            {busy ? "Importing…" : nothing ? "Nothing to import" : "Confirm import"}
          </Button>
        </Confirm>
      </div>
      <Card className="overflow-hidden">
        <Tabs defaultValue={p.updates.count ? "updates" : "new"}>
          <div className="overflow-x-auto border-b border-zinc-100 px-4 py-3">
            <TabsList>
              <TabsTrigger value="new">New ({p.creates.count})</TabsTrigger>
              <TabsTrigger value="updates">Updates ({p.updates.count})</TabsTrigger>
              <TabsTrigger value="duplicates">Duplicates ({p.duplicates.count})</TabsTrigger>
              <TabsTrigger value="invalid">Invalid ({p.invalid.count})</TabsTrigger>
              <TabsTrigger value="unchanged">No change ({p.unchanged.count})</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="new">
            <Table>
              <THead>
                <tr>
                  <TH>Dealer</TH>
                  <TH>Mobile</TH>
                  <TH className="hidden md:table-cell">Location</TH>
                  <TH>Type</TH>
                  <TH className="hidden md:table-cell">Categories / companies</TH>
                  <TH className="hidden lg:table-cell">From</TH>
                </tr>
              </THead>
              <TBody>
                {p.creates.items.map((d) => (
                  <TR key={d.mobile}>
                    <TD className="max-w-64 truncate font-medium">{d.name}</TD>
                    <TD className="tabular whitespace-nowrap">{formatMobile(d.mobile)}</TD>
                    <TD className="hidden max-w-48 truncate text-zinc-600 md:table-cell">{[d.area, d.city].filter(Boolean).join(", ") || "—"}</TD>
                    <TD>{d.customerType === "EXISTING" ? <Badge tone="green">Existing</Badge> : <Badge tone="amber">Market</Badge>}</TD>
                    <TD className="hidden md:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {d.categoryIds.map((id) => (
                          <Badge key={id} tone="blue">
                            {category(id)}
                          </Badge>
                        ))}
                        {d.companyIds.map((id) => (
                          <Badge key={id}>{company(id)}</Badge>
                        ))}
                      </div>
                    </TD>
                    <TD className="hidden text-xs text-zinc-500 lg:table-cell">{d.rows.map(rowRef).join(", ")}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <More shown={p.creates.items.length} count={p.creates.count} />
          </TabsContent>
          <TabsContent value="updates">
            {p.updates.count === 0 ? (
              <EmptyState title="No existing dealer will change" className="py-10" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Dealer</TH>
                    <TH>Mobile</TH>
                    <TH>Changes</TH>
                  </tr>
                </THead>
                <TBody>
                  {p.updates.items.map((u) => (
                    <TR key={u.dealerId}>
                      <TD className="max-w-56 truncate font-medium">{u.name}</TD>
                      <TD className="tabular whitespace-nowrap">{formatMobile(u.mobile)}</TD>
                      <TD>
                        <ul className="grid gap-0.5 text-[13px]">
                          {u.changes.map((c) => (
                            <li key={c.field}>
                              <span className="text-zinc-500">{c.label}:</span> <span className="text-zinc-400 line-through">{c.from}</span> → <span className="font-medium">{c.to}</span>
                            </li>
                          ))}
                          {u.addCompanyIds.map((id) => (
                            <li key={id} className="text-emerald-700">+ company {company(id)}</li>
                          ))}
                          {u.addCategoryIds.map((id) => (
                            <li key={id} className="text-emerald-700">+ category {category(id)}</li>
                          ))}
                        </ul>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
            <More shown={p.updates.items.length} count={p.updates.count} />
          </TabsContent>
          <TabsContent value="duplicates">
            <Table>
              <THead>
                <tr>
                  <TH>Row</TH>
                  <TH>Name</TH>
                  <TH>Mobile</TH>
                  <TH>Merged into</TH>
                </tr>
              </THead>
              <TBody>
                {p.duplicates.items.map((d) => (
                  <TR key={rowRef(d.row)}>
                    <TD className="whitespace-nowrap text-xs text-zinc-500">{rowRef(d.row)}</TD>
                    <TD className="max-w-64 truncate">{d.name}</TD>
                    <TD className="tabular">{formatMobile(d.mobile)}</TD>
                    <TD className="whitespace-nowrap text-xs text-zinc-500">{rowRef(d.mergedInto)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <More shown={p.duplicates.items.length} count={p.duplicates.count} />
          </TabsContent>
          <TabsContent value="invalid">
            <Table>
              <THead>
                <tr>
                  <TH>Row</TH>
                  <TH>Name</TH>
                  <TH>Value</TH>
                  <TH>Problem</TH>
                </tr>
              </THead>
              <TBody>
                {p.invalid.items.map((d) => (
                  <TR key={rowRef(d.row)}>
                    <TD className="whitespace-nowrap text-xs text-zinc-500">{rowRef(d.row)}</TD>
                    <TD className="max-w-64 truncate">{d.name || "—"}</TD>
                    <TD className="max-w-40 truncate text-zinc-600">{d.value || "—"}</TD>
                    <TD className="text-red-700">{d.reason}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <More shown={p.invalid.items.length} count={p.invalid.count} />
          </TabsContent>
          <TabsContent value="unchanged">
            <Table>
              <TBody>
                {p.unchanged.items.map((d) => (
                  <TR key={d.dealerId}>
                    <TD className="font-medium">{d.name}</TD>
                    <TD className="tabular">{formatMobile(d.mobile)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <More shown={p.unchanged.items.length} count={p.unchanged.count} />
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  );
}
