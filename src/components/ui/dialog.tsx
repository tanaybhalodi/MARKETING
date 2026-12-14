"use client";

import { X } from "lucide-react";
import { AlertDialog as AD, Dialog as D } from "radix-ui";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const overlay = "fixed inset-0 z-50 bg-zinc-950/30 backdrop-blur-[1px]";
const panel =
  // Phones: a sheet rising from the bottom, within thumb reach. Larger screens: a centred dialog.
  "fixed inset-x-0 bottom-0 z-50 mx-auto grid max-h-[92dvh] w-full gap-4 overflow-y-auto rounded-t-2xl border border-line bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:p-6";

export function DialogContent({ className, children, ...props }: React.ComponentProps<typeof D.Content>) {
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content className={cn(panel, "max-w-lg", className)} {...props}>
        {children}
        <D.Close className="absolute right-3 top-3 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800" aria-label="Close">
          <X className="size-5" />
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}

export function DialogHeader({ title, description }: { title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <div className="grid gap-1 pr-8">
      <D.Title className="text-[18px] font-semibold text-zinc-900">{title}</D.Title>
      {description ? <D.Description className="text-sm text-zinc-500">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
    </div>
  );
}

export const DialogFooter = ({ className, ...props }: React.ComponentProps<"div">) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);

/** Asks before a destructive or bulk action. Either wraps its trigger (children) or is opened by the caller. */
export function Confirm({
  children,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive,
  onConfirm,
}: {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AD.Root open={open} onOpenChange={onOpenChange}>
      {children && <AD.Trigger asChild>{children}</AD.Trigger>}
      <AD.Portal>
        <AD.Overlay className={overlay} />
        <AD.Content className={cn(panel, "max-w-md")}>
          <div className="grid gap-1.5">
            <AD.Title className="text-[18px] font-semibold text-zinc-900">{title}</AD.Title>
            <AD.Description asChild>
              <div className="text-sm text-zinc-600">{description}</div>
            </AD.Description>
          </div>
          <DialogFooter>
            <AD.Cancel asChild>
              <Button variant="outline">Cancel</Button>
            </AD.Cancel>
            <AD.Action asChild>
              <Button variant={destructive ? "destructive" : "default"} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </AD.Action>
          </DialogFooter>
        </AD.Content>
      </AD.Portal>
    </AD.Root>
  );
}

/** Right-hand drawer (details panels, mobile navigation uses the left side). */
export function Sheet({
  open,
  onOpenChange,
  side = "right",
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  side?: "left" | "right";
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={overlay} />
        <D.Content
          className={cn(
            "fixed inset-y-0 z-50 flex w-full flex-col bg-white shadow-xl outline-none",
            side === "right" ? "right-0 max-w-xl border-l border-zinc-200" : "left-0 max-w-72 border-r border-zinc-200",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
            <div className="grid gap-0.5">
              <D.Title className="text-[18px] font-semibold text-zinc-900">{title}</D.Title>
              <D.Description className={description ? "text-sm text-zinc-500" : "sr-only"}>{description ?? title}</D.Description>
            </div>
            <D.Close className="-m-1.5 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800" aria-label="Close">
              <X className="size-5" />
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
