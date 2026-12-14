"use client";

import { Check } from "lucide-react";
import { categoryStyle } from "@/lib/categories";
import { cn } from "@/lib/utils";

export type CategoryRef = { id: string; name: string };

/** A small coloured dot and name, for lists. */
export function CategoryTag({ name }: { name: string }) {
  const s = categoryStyle(name);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12.5px] font-medium" style={{ background: s.soft, color: s.color }}>
      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
      {name}
    </span>
  );
}

/** The four categories as large toggles: used to filter and to tick a dealer's categories. */
export function CategoryToggles({ categories, value, onChange, className }: { categories: CategoryRef[]; value: string[]; onChange: (ids: string[]) => void; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4", className)}>
      {categories.map((c) => {
        const on = value.includes(c.id);
        const s = categoryStyle(c.name);
        return (
          <button
            key={c.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => onChange(on ? value.filter((v) => v !== c.id) : [...value, c.id])}
            className="flex h-12 items-center gap-2.5 rounded-xl border-2 px-3 text-left text-[15px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
            style={on ? { borderColor: s.color, background: s.soft, color: s.color } : { borderColor: "#e2e5e1", background: "#fff", color: "#3f3f46" }}
          >
            <span
              className="flex size-5 shrink-0 items-center justify-center rounded-md border-2"
              style={on ? { background: s.color, borderColor: s.color } : { borderColor: "#c9cec8" }}
            >
              {on && <Check className="size-3.5 stroke-[3] text-white" />}
            </span>
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
