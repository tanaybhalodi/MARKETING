import { Skeleton } from "./ui/misc";

export function PageHeader({ title, description, actions }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight text-zinc-900 lg:text-[30px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-[15px] text-zinc-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Loading state for a page whose content streams in. */
export function PageSkeleton({ title, rows = 8 }: { title: string; rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <PageHeader title={title} />
      <Skeleton className="mb-4 h-11 w-full max-w-md" />
      <div className="overflow-hidden rounded-xl border border-line bg-white">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex gap-4 border-b border-line px-4 py-4 last:border-0">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="ml-auto h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
