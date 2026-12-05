"use client";

import { DropdownMenu as M, Popover as P } from "radix-ui";
import { cn } from "@/lib/utils";

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ className, align = "end", ...props }: React.ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content align={align} sideOffset={4} className={cn("z-50 min-w-44 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg", className)} {...props} />
    </M.Portal>
  );
}

export function MenuItem({ className, destructive, ...props }: React.ComponentProps<typeof M.Item> & { destructive?: boolean }) {
  return (
    <M.Item
      className={cn(
        "flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-zinc-400",
        destructive ? "text-red-600 data-[highlighted]:bg-red-50" : "text-zinc-800 data-[highlighted]:bg-zinc-100",
        className,
      )}
      {...props}
    />
  );
}

export const MenuLabel = ({ className, ...props }: React.ComponentProps<typeof M.Label>) => (
  <M.Label className={cn("px-2 py-1.5 text-xs font-medium text-zinc-500", className)} {...props} />
);
export const MenuSeparator = () => <M.Separator className="-mx-1 my-1 h-px bg-zinc-100" />;
export const MenuSub = M.Sub;
export const MenuSubTrigger = ({ className, ...props }: React.ComponentProps<typeof M.SubTrigger>) => (
  <M.SubTrigger className={cn("flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm text-zinc-800 outline-none data-[highlighted]:bg-zinc-100 data-[state=open]:bg-zinc-100 [&_svg]:size-4 [&_svg]:text-zinc-400", className)} {...props} />
);
export const MenuSubContent = ({ className, ...props }: React.ComponentProps<typeof M.SubContent>) => (
  <M.Portal>
    <M.SubContent sideOffset={6} className={cn("z-50 min-w-44 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg", className)} {...props} />
  </M.Portal>
);

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export function PopoverContent({ className, align = "start", ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={4} className={cn("z-50 w-72 rounded-lg border border-zinc-200 bg-white p-3 shadow-lg outline-none", className)} {...props} />
    </P.Portal>
  );
}
