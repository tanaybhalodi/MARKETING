"use client";

import { ArrowDown, ArrowUp, Eye, MessageCircle, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { MediaOption, TemplateOption } from "@/components/api-template-fields";
import { CompanySwitcher } from "@/components/company-switcher";
import { FilterSelect, Pagination, SearchBox, useSetParams } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxLabel } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge, Card, EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { formatMobile } from "@/lib/phone";
import type { ReminderFilters } from "@/lib/reminder-query";
import { pluralize } from "@/lib/utils";
import { type CategoryRef, type CompanyRef, sortCategories } from "../dealers/types";
import { BulkReminderDialog, DetailsSheet, SingleReminderDialog } from "./reminder-dialogs";

type Row = {
  id: string;
  dealerId: string;
  dealerName: string;
  partyName: string;
  mobile: string;
  place: string;
  companyId: string;
  amount: number;
  billCount: number;
  updatedAt: Date;
  optedOut: boolean;
  optIn: boolean;
};

type Props = {
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  filters: ReminderFilters;
  companies: CompanyRef[];
  categories: CategoryRef[];
  cities: string[];
  apiReady: boolean;
  templates: TemplateOption[];
  media: MediaOption[];
};

function MinAmount({ value }: { value?: number }) {
  const { set } = useSetParams();
  const [v, setV] = useState(value ? String(value) : "");
  useEffect(() => {
    if (v === (value ? String(value) : "")) return;
    const t = setTimeout(() => set({ min: Number(v) > 0 ? v : null }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  return (
    <div className="relative w-full sm:w-40">
      <span className="pointer-events-none absolute left-3 top-2 text-sm text-zinc-400">₹ ≥</span>
      <Input value={v} onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="Min amount" className="pl-10" aria-label="Minimum outstanding amount" />
    </div>
  );
}

export function RemindersTable({ rows, total, page, pageSize, sort, filters, companies, categories, cities, apiReady, templates, media }: Props) {
  const { set } = useSetParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const [remind, setRemind] = useState<Row | null>(null);
  const [bulk, setBulk] = useState(false);
  const [rowsSeen, setRowsSeen] = useState(rows);
  if (rowsSeen !== rows) {
    setRowsSeen(rows);
    setSelected(new Set());
    setAllMatching(false);
  }

  const company = (id: string) => companies.find((c) => c.id === id);
  const sendable = (r: Row) => r.amount > 0 && !r.optedOut;
  const pageIds = rows.filter(sendable).map((r) => r.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const count = allMatching ? total : selected.size;
  const toggle = (id: string, on: boolean) => {
    setAllMatching(false);
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const sortHeader = (key: string, label: string, desc = `-${key}`) => {
    const active = sort === key || sort === desc;
    return (
      <button type="button" className="inline-flex items-center gap-1 hover:text-zinc-900" onClick={() => set({ sort: sort === desc ? key : desc })}>
        {label}
        {active && (sort === desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
      </button>
    );
  };

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBox placeholder="Search dealer, party or mobile" />
        <CompanySwitcher compact value={filters.companyId ?? ""} companies={companies} />
        <FilterSelect param="category" label="All categories" options={sortCategories(categories).map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))} />
        <FilterSelect param="city" label="All cities" options={cities.map((c) => ({ value: c, label: c }))} />
        <MinAmount value={filters.min} />
        <CheckboxLabel checked={!filters.includeZero} onCheckedChange={(on) => set({ all: on === true ? null : "1" })} className="sm:ml-1">
          With outstanding only
        </CheckboxLabel>
      </div>

      {count > 0 && (
        <div className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-sm lg:top-2">
          <span className="text-sm font-medium">{pluralize(count, "balance")} selected</span>
          {allOnPage && !allMatching && total > rows.length && (
            <Button variant="link" size="sm" onClick={() => setAllMatching(true)}>
              Select all {total.toLocaleString("en-IN")} matching
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="whatsapp" size="sm" onClick={() => setBulk(true)}>
              <MessageCircle /> Send reminders
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setSelected(new Set())} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No outstanding balances here"
            description="Import the ledger sheet to load outstanding balances, or clear the filters."
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH className="w-10">
                  <Checkbox
                    checked={allOnPage ? true : selected.size > 0 ? "indeterminate" : false}
                    onCheckedChange={(on) => {
                      setAllMatching(false);
                      setSelected(on === true ? new Set(pageIds) : new Set());
                    }}
                    aria-label="Select all on this page"
                  />
                </TH>
                <TH>{sortHeader("name", "Dealer", "name")}</TH>
                <TH>Mobile</TH>
                <TH>Company</TH>
                <TH className="text-right">{sortHeader("amount", "Outstanding")}</TH>
                <TH className="hidden md:table-cell">{sortHeader("updated", "Last updated", "-updated")}</TH>
                <TH className="text-right">Action</TH>
              </tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id} data-selected={allMatching || selected.has(r.id)}>
                  <TD>
                    <Checkbox disabled={!sendable(r)} checked={allMatching || selected.has(r.id)} onCheckedChange={(on) => toggle(r.id, on === true)} aria-label={`Select ${r.dealerName}`} />
                  </TD>
                  <TD className="max-w-72">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{r.dealerName}</span>
                      {r.optedOut && <Badge tone="red">Opted out</Badge>}
                    </div>
                    <div className="truncate text-xs text-zinc-500">{r.partyName !== r.dealerName ? r.partyName : r.place || " "}</div>
                  </TD>
                  <TD className="tabular whitespace-nowrap">{formatMobile(r.mobile)}</TD>
                  <TD>
                    <Badge title={company(r.companyId)?.name}>{company(r.companyId)?.shortName}</Badge>
                  </TD>
                  <TD className="tabular text-right font-medium">
                    {formatINR(r.amount)}
                    {r.billCount > 0 && <div className="text-xs font-normal text-zinc-500">{pluralize(r.billCount, "bill")}</div>}
                  </TD>
                  <TD className="hidden whitespace-nowrap text-zinc-500 md:table-cell">{formatDate(r.updatedAt)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => setDetails(r.dealerId)} aria-label={`Details for ${r.dealerName}`} title="View details">
                        <Eye />
                      </Button>
                      <Button variant="whatsapp" size="xs" disabled={!sendable(r)} onClick={() => setRemind(r)}>
                        <MessageCircle /> Remind
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} total={total} />
      </Card>

      <DetailsSheet dealerId={details} onClose={() => setDetails(null)} />
      <SingleReminderDialog
        row={remind && { ...remind, companyName: company(remind.companyId)?.name ?? "" }}
        onClose={() => setRemind(null)}
        apiReady={apiReady}
        templates={templates}
        media={media}
      />
      <BulkReminderDialog
        open={bulk}
        onOpenChange={setBulk}
        target={allMatching ? { filters } : { ids: [...selected] }}
        count={count}
        apiReady={apiReady}
        templates={templates}
        media={media}
      />
    </>
  );
}
