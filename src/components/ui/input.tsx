import { cn } from "@/lib/utils";

export const fieldClass =
  "w-full rounded-lg border border-line bg-white px-3 text-[16px] text-zinc-900 shadow-xs outline-none transition-colors placeholder:text-zinc-400 focus:border-brand focus:ring-2 focus:ring-brand/15 sm:text-[15px] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-red-400";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(fieldClass, "h-11 sm:h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(fieldClass, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("text-[14px] font-medium text-zinc-700", className)} {...props} />;
}

/** Label + control + optional hint/error, stacked; the wrapping <label> names the control for screen readers. */
export function Field({ label, hint, error, children, className }: { label?: React.ReactNode; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("grid min-w-0 content-start gap-1.5", className)}>
      {label && <span className="text-[14px] font-medium text-zinc-700">{label}</span>}
      {children}
      {error ? (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span className="text-xs text-zinc-500">{hint}</span>
      ) : null}
    </label>
  );
}
