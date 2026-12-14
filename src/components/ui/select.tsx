"use client";

import { Check, ChevronDown } from "lucide-react";
import { Select as S } from "radix-ui";
import { cn } from "@/lib/utils";
import { fieldClass } from "./input";

export type Option = { value: string; label: string };

/** A labelled single-choice dropdown. Radix forbids empty values, so "" is mapped to a sentinel. */
export function Select({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  className,
  name,
  disabled,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (v: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  name?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const EMPTY = "__empty__";
  // Radix shows the placeholder for value "", so "" only maps to a real item when the list has one.
  const hasEmpty = options.some((o) => o.value === "");
  return (
    <S.Root value={value === "" && hasEmpty ? EMPTY : value} onValueChange={(v) => onValueChange(v === EMPTY ? "" : v)} name={name} disabled={disabled}>
      <S.Trigger aria-label={ariaLabel} className={cn(fieldClass, "flex h-11 items-center justify-between gap-2 text-left sm:h-10 data-[placeholder]:text-zinc-400", className)}>
        <span className="min-w-0 truncate">
          {/* Rendering the label ourselves shows it before hydration, instead of an empty box. */}
          <S.Value placeholder={placeholder}>{options.find((o) => o.value === value)?.label}</S.Value>
        </span>
        <S.Icon>
          <ChevronDown className="size-4 text-zinc-400" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={4} className="z-50 max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-lg">
          <S.Viewport className="p-1">
            {options.map((o) => (
              <S.Item
                key={o.value || EMPTY}
                value={o.value === "" ? EMPTY : o.value}
                className="relative flex cursor-default select-none items-center rounded-md py-1.5 pl-7 pr-3 text-sm text-zinc-800 outline-none data-[highlighted]:bg-zinc-100"
              >
                <S.ItemIndicator className="absolute left-2">
                  <Check className="size-3.5" />
                </S.ItemIndicator>
                <S.ItemText>{o.label}</S.ItemText>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
