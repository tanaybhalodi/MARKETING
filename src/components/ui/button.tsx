import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const variants = {
  default: "bg-zinc-900 text-white shadow-xs hover:bg-zinc-800",
  outline: "border border-zinc-200 bg-white text-zinc-900 shadow-xs hover:bg-zinc-50",
  secondary: "bg-zinc-100 text-zinc-900 hover:bg-zinc-200/70",
  ghost: "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
  destructive: "bg-red-600 text-white shadow-xs hover:bg-red-700",
  whatsapp: "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700",
  link: "h-auto px-0 text-zinc-900 underline-offset-4 hover:underline",
};

const sizes = {
  default: "h-9 px-3.5",
  sm: "h-8 px-2.5 text-[13px]",
  xs: "h-7 gap-1.5 px-2 text-xs",
  lg: "h-10 px-5",
  icon: "size-9",
  "icon-sm": "size-8",
};

export type ButtonProps = React.ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  asChild?: boolean;
};

export function Button({ className, variant = "default", size = "default", asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
