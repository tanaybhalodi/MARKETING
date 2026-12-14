"use client";

import { FileSpreadsheet, FileText, Paperclip, Search, Send, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { type ApiChoice, apiChoiceReady, ApiTemplateFields, type TemplateOption } from "@/components/api-template-fields";
import { type CategoryRef, CategoryToggles } from "@/components/category";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { MARKETING_PLACEHOLDERS, renderMessage } from "@/lib/messages";
import { formatMobile } from "@/lib/phone";
import { cn, pluralize } from "@/lib/utils";
import { type AudienceFilters, createMarketingCampaign, previewAudience } from "./actions";

type Company = { id: string; name: string; shortName: string; signature: string };
type Media = { id: string; title: string; mimeType: string; companyId: string | null; categoryId: string | null };
type Audience = Awaited<ReturnType<typeof previewAudience>>;
type Method = "API" | "MANUAL";

const DEFAULT_MESSAGE = `Hello {dealer_name},

Please find our latest price list attached.

For orders, simply reply to this message.

{signature}`;

const PLACEHOLDER_NAMES: Record<string, string> = { "{dealer_name}": "Dealer name", "{city}": "City", "{company_name}": "Company", "{signature}": "Signature" };

/** One step of the page: a number, a title and its content. The steps really are a sequence. */
function Step({ n, title, hint, children }: { n: number; title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-line py-7 first:border-0 first:pt-0">
      <div className="flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[13px] font-semibold text-white">{n}</span>
        <div className="min-w-0">
          <h2 className="text-[18px] leading-7 font-semibold tracking-tight">{title}</h2>
          {hint && <p className="text-[14px] text-zinc-500">{hint}</p>}
        </div>
      </div>
      <div className="grid gap-4 sm:pl-10">{children}</div>
    </section>
  );
}

export function SendScreen({
  companies, categories, cities, apiReady, templates, media,
}: {
  companies: Company[];
  categories: CategoryRef[];
  cities: string[];
  apiReady: boolean;
  templates: TemplateOption[];
  media: Media[];
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<AudienceFilters>({ categoryIds: [] });
  const [audience, setAudience] = useState<Audience | null>(null);
  const [loading, setLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [showList, setShowList] = useState(false);
  const [listSearch, setListSearch] = useState("");
  const [method, setMethod] = useState<Method>(apiReady ? "API" : "MANUAL");
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [api, setApi] = useState<ApiChoice | null>(null);
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, start] = useTransition();

  useEffect(() => {
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const a = await previewAudience(filters);
      if (!live) return;
      setAudience(a);
      setExcluded(new Set());
      setLoading(false);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filters]);

  const set = (patch: Partial<AudienceFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const company = companies.find((c) => c.id === filters.companyId);
  const chosenCats = categories.filter((c) => filters.categoryIds?.includes(c.id));

  const total = audience?.total ?? 0;
  const canGet = (d: { whatsappOptIn: boolean; optedOut: boolean }) => (method === "API" ? d.whatsappOptIn && !d.optedOut : !d.optedOut);
  const blocked = method === "API" ? total - (audience?.apiEligible ?? 0) : (audience?.optedOut ?? 0);
  const untickedReachable = audience?.dealers.filter((d) => excluded.has(d.id) && canGet(d)).length ?? 0;
  const sending = Math.max(0, total - blocked - untickedReachable);
  const ready = sending > 0 && (method === "MANUAL" ? message.trim() : apiChoiceReady(api, templates));
  const missing = sending === 0 ? "No dealer to send to" : method === "MANUAL" ? (!message.trim() ? "Write the message" : null) : !apiChoiceReady(api, templates) ? "Choose a template" : null;

  const visible = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    const list = audience?.dealers ?? [];
    return q ? list.filter((d) => d.name.toLowerCase().includes(q) || d.mobile.includes(q.replace(/\D/g, "") || "~")) : list;
  }, [audience, listSearch]);

  const first = audience?.dealers.find((d) => !excluded.has(d.id) && canGet(d));
  const preview = renderMessage(message, { dealer_name: first?.name ?? "Shree Ram Electricals", city: first?.city ?? "Ahmedabad", company_name: company?.name ?? "", signature: company?.signature ?? "" });
  const chosenMedia = media.filter((m) => attachmentIds.includes(m.id));
  const autoName = [chosenCats.map((c) => c.name).join(", ") || "All dealers", filters.city, new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })].filter(Boolean).join(" – ");

  function launch() {
    start(async () => {
      try {
        const { campaignId } = await createMarketingCampaign({
          name: name.trim() || autoName,
          audience: filters,
          excludeIds: [...excluded],
          method,
          message: method === "MANUAL" ? message : undefined,
          api: method === "API" ? api! : undefined,
          attachmentIds,
        });
        toast.success(method === "API" ? "Sending started" : "Ready to send");
        router.push(`/campaigns/${campaignId}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not start sending. Try again.");
      }
    });
  }

  return (
    <div className="pb-24">
      <Step n={1} title="Choose dealers" hint="Tick categories to narrow it down. With none ticked, every category is included.">
        <CategoryToggles categories={categories} value={filters.categoryIds ?? []} onChange={(ids) => set({ categoryIds: ids })} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            aria-label="Company"
            value={filters.companyId ?? ""}
            onValueChange={(v) => set({ companyId: v || null })}
            options={[{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <Select aria-label="City" value={filters.city ?? ""} onValueChange={(v) => set({ city: v || undefined })} options={[{ value: "", label: "All cities" }, ...cities.map((c) => ({ value: c, label: c }))]} />
          <Select
            aria-label="Dealer type"
            value={filters.customerType ?? ""}
            onValueChange={(v) => set({ customerType: (v || undefined) as AudienceFilters["customerType"] })}
            options={[
              { value: "", label: "Existing and market dealers" },
              { value: "EXISTING", label: "Existing dealers only" },
              { value: "MARKET", label: "Market dealers only" },
            ]}
          />
        </div>

        <div className="rounded-xl border border-line bg-white">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <p className="min-w-0 flex-1 text-[15px]">
              {loading ? (
                <Skeleton className="h-6 w-40" />
              ) : (
                <>
                  <span className="tabular text-[22px] font-semibold tracking-tight">{total.toLocaleString("en-IN")}</span> <span className="text-zinc-600">{total === 1 ? "dealer matches" : "dealers match"}</span>
                </>
              )}
            </p>
            <Button variant="outline" size="sm" onClick={() => setShowList((s) => !s)} disabled={!total}>
              {showList ? "Hide list" : "See list"}
            </Button>
          </div>
          {!loading && blocked > 0 && (
            <p className="border-t border-line px-4 py-2.5 text-[13.5px] text-zinc-600">
              {method === "API"
                ? `${pluralize(blocked, "dealer")} can't get automatic messages yet (no WhatsApp consent marked, or they replied STOP).`
                : `${pluralize(blocked, "dealer")} replied STOP and will be left out.`}
            </p>
          )}
          {showList && audience && (
            <div className="border-t border-line">
              <div className="relative p-3">
                <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-zinc-400" />
                <Input value={listSearch} onChange={(e) => setListSearch(e.target.value)} placeholder="Find a dealer" className="pl-9" />
              </div>
              <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
                {visible.map((d) => {
                  const reachable = canGet(d);
                  return (
                    <li key={d.id}>
                      <label className={cn("flex items-center gap-3 px-4 py-3", reachable ? "cursor-pointer hover:bg-zinc-50" : "opacity-50")}>
                        <Checkbox
                          checked={reachable && !excluded.has(d.id)}
                          disabled={!reachable}
                          onCheckedChange={(on) =>
                            setExcluded((s) => {
                              const n = new Set(s);
                              if (on) n.delete(d.id);
                              else n.add(d.id);
                              return n;
                            })
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium">{d.name}</span>
                          <span className="block truncate text-[13px] text-zinc-500">
                            {[formatMobile(d.mobile), d.city].filter(Boolean).join(", ")}
                            {!reachable && (d.optedOut ? " – replied STOP" : " – no consent for automatic messages")}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {audience.capped && <p className="border-t border-line px-4 py-2.5 text-[13px] text-zinc-500">The list shows the first 3,000. Narrow the choice above to see the rest.</p>}
            </div>
          )}
        </div>
      </Step>

      <Step n={2} title="Write the message">
        <Segmented<Method>
          value={method}
          onChange={setMethod}
          className="grid w-full grid-cols-2 sm:inline-grid sm:w-auto"
          options={[
            { value: "API", label: "Send automatically", disabled: !apiReady },
            { value: "MANUAL", label: "Send one by one" },
          ]}
        />
        <p className="-mt-1 text-[14px] text-zinc-500">
          {method === "API"
            ? "WhatsApp sends to everyone by itself, using a message template approved by Meta."
            : "Free. The app opens each dealer's WhatsApp chat with the message typed in; you press send."}
          {!apiReady && (
            <>
              {" "}
              Automatic sending needs the WhatsApp API:{" "}
              <Link href="/settings?tab=whatsapp" className="font-medium text-brand underline underline-offset-2">
                connect it in Settings
              </Link>
              .
            </>
          )}
        </p>

        {method === "API" ? (
          <ApiTemplateFields templates={templates} media={media} value={api} onChange={setApi} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="grid content-start gap-2">
              <Textarea aria-label="Message" value={message} onChange={(e) => setMessage(e.target.value)} rows={10} />
              <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-zinc-500">
                Add:
                {MARKETING_PLACEHOLDERS.map((p) => (
                  <button key={p} type="button" onClick={() => setMessage((m) => `${m}${m.endsWith(" ") || m.endsWith("\n") || !m ? "" : " "}${p}`)} className="rounded-md bg-white px-2 py-1 font-medium text-zinc-700 ring-1 ring-line hover:bg-zinc-50">
                    {PLACEHOLDER_NAMES[p] ?? p}
                  </button>
                ))}
              </div>
              <div className="mt-2 grid gap-2">
                {chosenMedia.length > 0 && (
                  <ul className="grid gap-1.5">
                    {chosenMedia.map((m) => (
                      <li key={m.id} className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-[14px] ring-1 ring-line">
                        <FileIcon mime={m.mimeType} />
                        <span className="min-w-0 flex-1 truncate">{m.title}</span>
                        <button type="button" onClick={() => setAttachmentIds((ids) => ids.filter((i) => i !== m.id))} className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={`Remove ${m.title}`}>
                          <X className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <Button variant="outline" onClick={() => setPicking(true)} className="justify-self-start">
                  <Paperclip /> {chosenMedia.length ? "Change files" : "Attach price list or photos"}
                </Button>
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <p className="text-[13px] font-medium text-zinc-500">How {first?.name ?? "a dealer"} sees it</p>
              <div className="rounded-xl bg-[#e9e4dc] p-3">
                <p className="ml-auto max-w-[92%] rounded-lg rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-[14.5px] leading-relaxed whitespace-pre-wrap text-zinc-900 shadow-xs">{preview || " "}</p>
              </div>
            </div>
          </div>
        )}
      </Step>

      <Step n={3} title="Name it" hint="So you can find it later in History. Leave it empty to use the suggestion.">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} className="max-w-md" />
      </Step>

      {/* The send button stays in reach on long pages; on phones it sits above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-white/95 backdrop-blur lg:bottom-0 lg:left-64">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6 lg:px-10">
          <p className="min-w-0 flex-1 truncate text-[14px] text-zinc-600">{missing ?? `${method === "API" ? "Automatic" : "One by one"} · ${company?.shortName ?? "all companies"}`}</p>
          <Button size="lg" disabled={!ready || loading || busy} onClick={() => setConfirming(true)}>
            <Send /> {loading ? "Counting…" : `Send to ${sending.toLocaleString("en-IN")}`}
          </Button>
        </div>
      </div>

      <MediaPicker open={picking} onOpenChange={setPicking} media={media} value={attachmentIds} onChange={setAttachmentIds} />

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="max-w-lg">
          <DialogHeader
            title={`Send to ${pluralize(sending, "dealer")}?`}
            description={method === "API" ? "WhatsApp starts sending right away. Sent messages can't be taken back." : "Next you'll open each dealer's chat in WhatsApp and press send."}
          />
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-[14px]">
            <dt className="text-zinc-500">Name</dt>
            <dd className="min-w-0 truncate font-medium">{name.trim() || autoName}</dd>
            <dt className="text-zinc-500">Dealers</dt>
            <dd>
              {[chosenCats.map((c) => c.name).join(", ") || "All categories", company?.name ?? "all companies", filters.city ?? "all cities"].join(", ")}
            </dd>
            <dt className="text-zinc-500">Sending</dt>
            <dd>{method === "API" ? "Automatically (WhatsApp API)" : "One by one"}</dd>
            {method === "MANUAL" && (
              <>
                <dt className="text-zinc-500">Files</dt>
                <dd>{chosenMedia.length ? chosenMedia.map((m) => m.title).join(", ") : "None"}</dd>
              </>
            )}
          </dl>
          {method === "MANUAL" && chosenMedia.length > 0 && <Notice tone="blue">WhatsApp links can&apos;t attach files by themselves. While sending, the app keeps the files ready so you can attach them in each chat.</Notice>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Go back
            </Button>
            <Button onClick={launch} disabled={busy}>
              <Send /> {busy ? "Starting…" : method === "API" ? "Send now" : "Start sending"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FileIcon({ mime }: { mime: string }) {
  if (mime === "application/pdf") return <FileText className="size-4 shrink-0 text-red-600" />;
  if (mime.startsWith("image/")) return <Paperclip className="size-4 shrink-0 text-zinc-500" />;
  return <FileSpreadsheet className="size-4 shrink-0 text-emerald-700" />;
}

function MediaPicker({ open, onOpenChange, media, value, onChange }: { open: boolean; onOpenChange: (o: boolean) => void; media: Media[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader title="Choose files" description="Price lists and photos from Files." />
        {media.length === 0 ? (
          <EmptyState
            title="No files yet"
            description="Upload price lists and product photos once, then pick them here."
            action={
              <Button asChild>
                <Link href="/media">Go to Files</Link>
              </Button>
            }
            className="py-8"
          />
        ) : (
          <ul className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {media.map((m) => {
              const on = value.includes(m.id);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onChange(on ? value.filter((i) => i !== m.id) : [...value, m.id])}
                    className={cn("w-full overflow-hidden rounded-xl border-2 bg-white text-left", on ? "border-brand" : "border-line hover:border-zinc-300")}
                    aria-pressed={on}
                  >
                    <span className="flex aspect-[4/3] items-center justify-center bg-paper">
                      {m.mimeType.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${m.id}`} alt="" loading="lazy" className="size-full object-cover" />
                      ) : m.mimeType === "application/pdf" ? (
                        <FileText className="size-9 text-red-600/80" />
                      ) : (
                        <FileSpreadsheet className="size-9 text-emerald-700/80" />
                      )}
                    </span>
                    <span className="block truncate px-2.5 py-2 text-[13.5px] font-medium">{m.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done{value.length ? ` (${value.length})` : ""}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
