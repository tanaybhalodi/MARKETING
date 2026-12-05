import { cn } from "@/lib/utils";

export const Table = ({ className, ...props }: React.ComponentProps<"table">) => (
  <div className="w-full overflow-x-auto">
    <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
  </div>
);
export const THead = ({ className, ...props }: React.ComponentProps<"thead">) => <thead className={cn("border-b border-zinc-200 bg-zinc-50/60", className)} {...props} />;
export const TBody = ({ className, ...props }: React.ComponentProps<"tbody">) => <tbody className={cn("divide-y divide-zinc-100", className)} {...props} />;
export const TR = ({ className, ...props }: React.ComponentProps<"tr">) => <tr className={cn("transition-colors hover:bg-zinc-50/70 data-[selected=true]:bg-zinc-50", className)} {...props} />;
export const TH = ({ className, ...props }: React.ComponentProps<"th">) => (
  <th className={cn("h-9 whitespace-nowrap px-3 text-left align-middle text-xs font-medium text-zinc-500 first:pl-4 last:pr-4", className)} {...props} />
);
export const TD = ({ className, ...props }: React.ComponentProps<"td">) => <td className={cn("px-3 py-2.5 align-middle first:pl-4 last:pr-4", className)} {...props} />;
