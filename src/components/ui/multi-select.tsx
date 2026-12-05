"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { CheckboxLabel } from "./checkbox";
import { fieldClass } from "./input";
import { Popover, PopoverContent, PopoverTrigger } from "./menu";

/** Pick several options from a short list; the button shows what is picked. */
export function MultiSelect({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: { value: string; label: string; indent?: boolean }[];
  value: string[];
  onChange: (v: string[]) => void;
  className?: string;
}) {
  const picked = options.filter((o) => value.includes(o.value)).map((o) => o.label);
  return (
    <Popover>
      <PopoverTrigger className={cn(fieldClass, "flex h-9 items-center justify-between gap-2 text-left", className)} aria-label={label}>
        <span className={cn("truncate", !picked.length && "text-zinc-400")}>{picked.length ? picked.join(", ") : label}</span>
        <ChevronDown className="size-4 shrink-0 text-zinc-400" />
      </PopoverTrigger>
      <PopoverContent className="grid w-64 gap-2">
        <p className="text-xs font-medium text-zinc-500">{label}</p>
        {options.map((o) => (
          <CheckboxLabel
            key={o.value}
            className={o.indent ? "pl-6" : undefined}
            checked={value.includes(o.value)}
            onCheckedChange={(on) => onChange(on === true ? [...value, o.value] : value.filter((v) => v !== o.value))}
          >
            {o.label}
          </CheckboxLabel>
        ))}
      </PopoverContent>
    </Popover>
  );
}
