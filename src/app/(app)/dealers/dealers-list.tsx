"use client";

import { Download, Plus, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CategoryTag, CategoryToggles } from "@/components/category";
import { FilterSelect, Pagination, SearchBox, useSetParams } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/misc";
import type { DealerFilters } from "@/lib/dealer-query";
import { formatMobile } from "@/lib/phone";
import { cn, pluralize } from "@/lib/utils";
import { type BulkOp, bulkUpdateDealers } from "./actions";
import { DealerSheet } from "./dealer-sheet";
import type { CategoryRef, CompanyRef, DealerRow } from "./types";

export function DealersList({
  rows, total, page, pageSize, filters, companies, categories, cities, empty,
}: {
  rows: DealerRow[];
  total: number;
  page: number;
  pageSize: number;
  filters: DealerFilters;
  companies: CompanyRef[];
  categories: CategoryRef[];
  cities: string[];
  empty: boolean;
}) {
  const { set } = useSetParams();
  const [open, setOpen] = useState<DealerRow | "new" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [pending, start] = useTransition();
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const count = allMatching ? total : selected.size;

  const toggle = (id: string, on: boolean) => {
    setAllMatching(false);
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  };
  const clear = () => {
    setSelected(new Set());
    setAllMatching(false);
  };
  const apply = (op: BulkOp, done: string) =>
    start(async () => {
      const { count } = await bulkUpdateDealers(allMatching ? { filters: { ...filters, companyId: filters.companyId ?? null } } : { ids: [...selected] }, op);
      toast.success(`${done} for ${pluralize(count, "dealer")}`);
      clear();
    });

  if (empty) {
    return (
      <EmptyState
        icon={Users}
        title="Add your dealers"
        description="Import your dealer Excel sheet, or add dealers one at a time."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/dealers/import">
                <Upload /> Import Excel
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setOpen("new")}>
              <Plus /> Add a dealer
            </Button>
            <DealerSheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)} companies={companies} categories={categories} />
          </div>
        }
        className="rounded-xl border border-line bg-white py-16"
      />
    );
  }

  const exportParams = new URLSearchParams();
  for (const [k, v] of [["q", filters.q], ["category", filters.categoryIds?.join(",")], ["company", filters.companyId], ["city", filters.city], ["type", filters.customerType]]) if (v) exportParams.set(k!, v);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <div className="grid gap-4">
      <CategoryToggles categories={categories} value={filters.categoryIds ?? []} onChange={(ids) => set({ category: ids.join(",") || null })} />
      <div className="flex flex-wrap gap-2">
        <SearchBox placeholder="Search name or mobile" className="sm:w-72" />
        <FilterSelect param="company" label="All companies" options={companies.map((c) => ({ value: c.id, label: c.name }))} className="flex-1 sm:flex-none" />
        <FilterSelect param="city" label="All cities" options={cities.map((c) => ({ value: c, label: c }))} className="flex-1 sm:flex-none" />
        <Button variant="outline" onClick={() => setOpen("new")} className="ml-auto max-sm:w-full">
          <Plus /> Add a dealer
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2">
          <label className="flex items-center gap-3 text-[14px] text-zinc-600">
            <Checkbox
              checked={allMatching || allOnPage}
              onCheckedChange={(on) => {
                setAllMatching(false);
                setSelected(on ? new Set(rows.map((r) => r.id)) : new Set());
              }}
              aria-label="Select all on this page"
            />
            {count ? `${pluralize(count, "dealer")} selected` : `${total.toLocaleString("en-IN")} shown`}
          </label>
          {allOnPage && !allMatching && total > rows.length && (
            <button type="button" onClick={() => setAllMatching(true)} className="text-[14px] font-medium text-brand underline underline-offset-2">
              Select all {total.toLocaleString("en-IN")}
            </button>
          )}
          {count > 0 ? (
            <div className="ml-auto flex flex-wrap gap-2">
              <Confirm
                title={`Mark ${pluralize(count, "dealer")} as agreed to get messages?`}
                description="Only do this for dealers who agreed to receive your WhatsApp messages. They can then get automatic messages."
                confirmLabel="Mark as agreed"
                onConfirm={() => apply({ type: "setOptIn", optIn: true }, "Marked as agreed")}
              >
                <Button size="sm" variant="outline" disabled={pending}>
                  Mark WhatsApp consent
                </Button>
              </Confirm>
              {categories.map((c) => (
                <Button key={c.id} size="sm" variant="outline" disabled={pending} onClick={() => apply({ type: "addCategory", categoryId: c.id }, `Added ${c.name}`)}>
                  + {c.name}
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={clear}>
                Clear
              </Button>
            </div>
          ) : (
            <a href={`/api/dealers/export?${exportParams}`} download className="ml-auto inline-flex items-center gap-1.5 text-[14px] font-medium text-zinc-600 hover:text-zinc-900">
              <Download className="size-4" /> Download Excel
            </a>
          )}
        </div>

        {rows.length === 0 ? (
          <EmptyState title="No dealers match" description="Untick a category or clear the search to see more." className="py-14" />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((d) => (
              <li key={d.id} className={cn("flex items-center gap-3 px-4 hover:bg-zinc-50", (allMatching || selected.has(d.id)) && "bg-brand-soft/50")}>
                <Checkbox checked={allMatching || selected.has(d.id)} onCheckedChange={(on) => toggle(d.id, on)} aria-label={`Select ${d.name}`} />
                <button type="button" onClick={() => setOpen(d)} className="flex min-w-0 flex-1 flex-col gap-1 py-3 text-left sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{d.name}</span>
                    <span className="block truncate text-[13.5px] text-zinc-500">
                      {[formatMobile(d.mobile), d.area, d.city].filter(Boolean).join(", ")}
                      {d.customerType === "MARKET" && " – market dealer"}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {d.categoryIds.map((id) => catName(id)).filter(Boolean).map((n) => <CategoryTag key={n} name={n} />)}
                    {d.optedOut && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[12.5px] font-medium text-red-700">Replied STOP</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} pageSize={pageSize} total={total} />
      </div>

      <DealerSheet
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        dealer={open === "new" ? null : open}
        companies={companies}
        categories={categories}
      />
    </div>
  );
}
