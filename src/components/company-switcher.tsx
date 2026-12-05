"use client";

import { useTransition } from "react";
import { setCompanyFilter } from "@/app/actions";
import { cn } from "@/lib/utils";
import { Select } from "./ui/select";

/** Global company filter (cookie). Used in the sidebar and mirrored in page toolbars. */
export function CompanySwitcher({ value, companies, compact }: { value: string; companies: { id: string; name: string }[]; compact?: boolean }) {
  const [pending, start] = useTransition();
  const select = (
    <Select
      aria-label="Company"
      value={value}
      onValueChange={(v) => start(() => setCompanyFilter(v))}
      options={[{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]}
      className={cn(compact ? "w-auto min-w-44" : "bg-white", pending && "opacity-60")}
    />
  );
  if (compact) return select;
  return (
    <div className="grid gap-1">
      <span className="px-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">Company</span>
      {select}
    </div>
  );
}
