"use client";

import { Building2, MoreHorizontal, Pencil, Tags, Trash2, UserCheck, Users, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CompanySwitcher } from "@/components/company-switcher";
import { FilterSelect, Pagination, SearchBox } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger } from "@/components/ui/menu";
import { Badge, Card, EmptyState } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { DealerFilters } from "@/lib/dealer-query";
import { formatMobile } from "@/lib/phone";
import { pluralize } from "@/lib/utils";
import { type BulkOp, bulkUpdateDealers, deleteDealer } from "./actions";
import { DealerDialog } from "./dealer-dialog";
import { type CategoryRef, type CompanyRef, type DealerRow, sortCategories } from "./types";

type Props = {
  rows: DealerRow[];
  total: number;
  page: number;
  pageSize: number;
  filters: DealerFilters;
  hasFilters: boolean;
  companies: CompanyRef[];
  categories: CategoryRef[];
  cities: string[];
};

export function DealersTable({ rows, total, page, pageSize, filters, hasFilters, companies, categories, cities }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [editing, setEditing] = useState<DealerRow | null>(null);
  const [pending, start] = useTransition();
  // A new page or new filters means a new set of rows: start with nothing selected.
  const [rowsSeen, setRowsSeen] = useState(rows);
  if (rowsSeen !== rows) {
    setRowsSeen(rows);
    setSelected(new Set());
    setAllMatching(false);
  }

  const companyName = (id: string) => companies.find((c) => c.id === id)?.shortName ?? "";
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const count = allMatching ? total : selected.size;

  const toggleAll = (on: boolean) => {
    setAllMatching(false);
    setSelected(on ? new Set(rows.map((r) => r.id)) : new Set());
  };
  const toggle = (id: string, on: boolean) => {
    setAllMatching(false);
    setSelected((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const bulk = (op: BulkOp, label: string) =>
    start(async () => {
      try {
        const { count: n } = await bulkUpdateDealers(allMatching ? { filters } : { ids: [...selected] }, op);
        toast.success(`${label} for ${pluralize(n, "dealer")}`);
      } catch {
        toast.error("Could not update the dealers. Please try again.");
      }
    });

  const sortedCategories = sortCategories(categories);

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBox placeholder="Search name or mobile" />
        <CompanySwitcher compact value={filters.companyId ?? ""} companies={companies} />
        <FilterSelect param="category" label="All categories" options={sortedCategories.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))} />
        <FilterSelect param="city" label="All cities" options={cities.map((c) => ({ value: c, label: c }))} />
        <FilterSelect param="type" label="All customer types" options={[{ value: "EXISTING", label: "Existing dealers" }, { value: "MARKET", label: "Market dealers" }]} />
      </div>

      {count > 0 && (
        <div className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-sm lg:top-2">
          <span className="text-sm font-medium">{pluralize(count, "dealer")} selected</span>
          {allOnPage && !allMatching && total > rows.length && (
            <Button variant="link" size="sm" onClick={() => setAllMatching(true)}>
              Select all {total.toLocaleString("en-IN")} matching
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  <Building2 /> Companies
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuSub>
                  <MenuSubTrigger>Add to company</MenuSubTrigger>
                  <MenuSubContent>
                    {companies.map((c) => (
                      <MenuItem key={c.id} onSelect={() => bulk({ type: "addCompany", companyId: c.id }, `Added to ${c.shortName}`)}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </MenuSubContent>
                </MenuSub>
                <MenuSub>
                  <MenuSubTrigger>Remove from company</MenuSubTrigger>
                  <MenuSubContent>
                    {companies.map((c) => (
                      <MenuItem key={c.id} onSelect={() => bulk({ type: "removeCompany", companyId: c.id }, `Removed from ${c.shortName}`)}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </MenuSubContent>
                </MenuSub>
              </MenuContent>
            </Menu>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  <Tags /> Categories
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuSub>
                  <MenuSubTrigger>Add category</MenuSubTrigger>
                  <MenuSubContent>
                    {sortedCategories.map((c) => (
                      <MenuItem key={c.id} className={c.parentId ? "pl-6" : undefined} onSelect={() => bulk({ type: "addCategory", categoryId: c.id }, `Added ${c.name}`)}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </MenuSubContent>
                </MenuSub>
                <MenuSub>
                  <MenuSubTrigger>Remove category</MenuSubTrigger>
                  <MenuSubContent>
                    {sortedCategories.map((c) => (
                      <MenuItem key={c.id} className={c.parentId ? "pl-6" : undefined} onSelect={() => bulk({ type: "removeCategory", categoryId: c.id }, `Removed ${c.name}`)}>
                        {c.name}
                      </MenuItem>
                    ))}
                  </MenuSubContent>
                </MenuSub>
              </MenuContent>
            </Menu>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  <UserCheck /> More
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuLabel>Customer type</MenuLabel>
                <MenuItem onSelect={() => bulk({ type: "setCustomerType", customerType: "EXISTING" }, "Marked as existing dealers")}>Mark as existing dealers</MenuItem>
                <MenuItem onSelect={() => bulk({ type: "setCustomerType", customerType: "MARKET" }, "Marked as market dealers")}>Mark as market dealers</MenuItem>
                <MenuSeparator />
                <MenuLabel>WhatsApp consent</MenuLabel>
                <MenuItem onSelect={() => bulk({ type: "setOptIn", optIn: true }, "Marked as opted in")}>Mark as opted in</MenuItem>
                <MenuItem onSelect={() => bulk({ type: "setOptIn", optIn: false }, "Opt-in removed")}>Remove opt-in</MenuItem>
              </MenuContent>
            </Menu>
            <Button variant="ghost" size="icon-sm" onClick={() => toggleAll(false)} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? "No dealers match these filters" : "No dealers yet"}
            description={hasFilters ? "Try clearing a filter or searching for something else." : "Import your dealer and market dealer Excel sheets, or add a dealer by hand."}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH className="w-10">
                  <Checkbox checked={allOnPage ? true : selected.size > 0 ? "indeterminate" : false} onCheckedChange={(on) => toggleAll(on === true)} aria-label="Select all on this page" />
                </TH>
                <TH>Dealer</TH>
                <TH>Mobile (Customer ID)</TH>
                <TH className="hidden md:table-cell">Location</TH>
                <TH>Companies</TH>
                <TH className="hidden lg:table-cell">Categories</TH>
                <TH>Type</TH>
                <TH className="w-10" />
              </tr>
            </THead>
            <TBody>
              {rows.map((d) => (
                <TR key={d.id} data-selected={allMatching || selected.has(d.id)}>
                  <TD>
                    <Checkbox checked={allMatching || selected.has(d.id)} onCheckedChange={(on) => toggle(d.id, on === true)} aria-label={`Select ${d.name}`} />
                  </TD>
                  <TD className="max-w-72">
                    <div className="truncate font-medium text-zinc-900">{d.name}</div>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      {d.dealerType && <span className="truncate">{d.dealerType}</span>}
                      {d.optedOut ? <Badge tone="red">Opted out</Badge> : d.whatsappOptIn ? <Badge tone="green">WhatsApp opt-in</Badge> : null}
                    </div>
                  </TD>
                  <TD className="tabular whitespace-nowrap">
                    {formatMobile(d.mobile)}
                    {d.altMobile && <div className="text-xs text-zinc-500">{formatMobile(d.altMobile)}</div>}
                  </TD>
                  <TD className="hidden max-w-56 truncate text-zinc-600 md:table-cell">{[d.area, d.city].filter(Boolean).join(", ") || "—"}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {d.companyIds.map((id) => (
                        <Badge key={id}>{companyName(id)}</Badge>
                      ))}
                    </div>
                  </TD>
                  <TD className="hidden lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {d.categoryIds.map((id) => (
                        <Badge key={id} tone="blue">
                          {categoryName(id)}
                        </Badge>
                      ))}
                    </div>
                  </TD>
                  <TD>{d.customerType === "EXISTING" ? <Badge tone="green">Existing</Badge> : <Badge tone="amber">Market</Badge>}</TD>
                  <TD>
                    <RowMenu dealer={d} onEdit={() => setEditing(d)} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} total={total} />
      </Card>

      <DealerDialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} dealer={editing} companies={companies} categories={categories} />
    </>
  );
}

function RowMenu({ dealer, onEdit }: { dealer: DealerRow; onEdit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [, start] = useTransition();
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${dealer.name}`}>
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={onEdit}>
            <Pencil /> Edit
          </MenuItem>
          <MenuItem destructive onSelect={() => setConfirming(true)}>
            <Trash2 /> Delete
          </MenuItem>
        </MenuContent>
      </Menu>
      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${dealer.name}?`}
        description="This removes the dealer, their outstanding balances and their company and category links. Past campaign history keeps the name and number."
        confirmLabel="Delete dealer"
        destructive
        onConfirm={() =>
          start(async () => {
            await deleteDealer(dealer.id);
            toast.success("Dealer deleted");
          })
        }
      />
    </>
  );
}
