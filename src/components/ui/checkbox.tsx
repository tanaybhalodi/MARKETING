"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<"input">, "type" | "checked" | "onChange"> & {
  checked?: boolean | "indeterminate";
  onCheckedChange?: (checked: boolean) => void;
};

/** The browser's own checkbox, tinted to match; "indeterminate" shows the half-selected dash. */
export function Checkbox({ checked, onCheckedChange, className, ...props }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = checked === "indeterminate";
  }, [checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked === true}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      className={cn("size-5 shrink-0 cursor-pointer sm:size-4 accent-zinc-900 disabled:cursor-not-allowed disabled:opacity-40", className)}
      {...props}
    />
  );
}

/** Checkbox with a clickable text label. */
export function CheckboxLabel({ children, className, ...props }: Props & { children: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2 text-sm text-zinc-700", className)}>
      <Checkbox {...props} />
      {children}
    </label>
  );
}
