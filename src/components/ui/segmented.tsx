"use client";

import { cn } from "@/lib/utils";

/** Two or three mutually exclusive choices shown as one control. */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; disabled?: boolean }[]; className?: string }) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-lg bg-zinc-100 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-[14px] font-medium transition-colors disabled:opacity-40 [&_svg]:size-4",
            value === o.value ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-600 hover:text-zinc-900",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
