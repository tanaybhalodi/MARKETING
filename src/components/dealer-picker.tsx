"use client";

import { ChevronDown, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { searchDealers } from "@/app/(app)/dealers/actions";
import { formatMobile } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { fieldClass, Input } from "./ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/menu";

type Found = Awaited<ReturnType<typeof searchDealers>>[number];

/** Search dealers by name or mobile and pick one. */
export function DealerPicker({ value, onPick, className }: { value?: { name: string; mobile: string }; onPick: (d: Found) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const found = await searchDealers(q);
      if (live) setResults(found);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(fieldClass, "flex h-8 items-center justify-between gap-2 text-left", className)}>
        <span className={cn("truncate", !value && "text-zinc-400")}>{value ? `${value.name} · ${formatMobile(value.mobile)}` : "Choose a dealer…"}</span>
        <ChevronDown className="size-4 shrink-0 text-zinc-400" />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="end">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-zinc-400" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or mobile" className="pl-8" />
        </div>
        <ul className="mt-2 max-h-64 overflow-y-auto">
          {q.trim().length >= 2 && results.length === 0 && <li className="px-2 py-3 text-center text-xs text-zinc-500">No dealer found</li>}
          {results.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(d);
                  setOpen(false);
                }}
                className="w-full rounded-md px-2 py-1.5 text-left hover:bg-zinc-100"
              >
                <span className="block truncate text-sm font-medium">{d.name}</span>
                <span className="block truncate text-xs text-zinc-500">
                  {formatMobile(d.mobile)} {[d.area, d.city].filter(Boolean).join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
