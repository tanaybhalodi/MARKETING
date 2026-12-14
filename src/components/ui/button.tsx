import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const variants = {
  default: "bg-brand text-white shadow-xs hover:bg-brand-dark",
  outline: "border border-line bg-white text-zinc-900 shadow-xs hover:bg-zinc-50",
  secondary: "bg-zinc-100 text-zinc-900 hover:bg-zinc-200/70",
  ghost: "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
  destructive: "bg-red-600 text-white shadow-xs hover:bg-red-700",
  whatsapp: "bg-brand text-white shadow-xs hover:bg-brand-dark",
  link: "h-auto px-0 text-zinc-900 underline-offset-4 hover:underline",
};

const sizes = {
  default: "h-10 px-4",
  sm: "h-8 px-2.5 text-[13px]",
  xs: "h-7 gap-1.5 px-2 text-xs",
  lg: "h-12 px-6 text-[15px]",
  icon: "size-10",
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
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
