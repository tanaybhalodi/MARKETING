"use client";

import { FileSpreadsheet, FileText, Paperclip, Search, Send, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { type ApiChoice, apiChoiceReady, ApiTemplateFields, type TemplateOption } from "@/components/api-template-fields";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxLabel } from "@/components/ui/checkbox";
import { Confirm, Dialog, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Badge, Card, CardHeader, EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { MARKETING_PLACEHOLDERS, renderMessage } from "@/lib/messages";
import { formatMobile } from "@/lib/phone";
import { pluralize } from "@/lib/utils";
import { type CategoryRef, type CompanyRef, sortCategories } from "../dealers/types";
import { type AudienceFilters, createMarketingCampaign, previewAudience } from "./actions";

type Media = { id: string; title: string; mimeType: string; size: number; companyId: string | null; categoryId: string | null };
type Audience = Awaited<ReturnType<typeof previewAudience>>;

const DEFAULT_MESSAGE = `Hello {dealer_name},

Please find our latest price list attached.

For orders and enquiries, simply reply to this message.

Regards,
{company_name}`;

export function CampaignBuilder({
  companies, categories, locations, apiReady, templates, media, defaultCompany,
}: {
  companies: CompanyRef[];
  categories: CategoryRef[];
  locations: { cities: string[]; areas: string[]; states: string[] };
  apiReady: boolean;
  templates: TemplateOption[];
  media: Media[];
  defaultCompany: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [filters, setFilters] = useState<AudienceFilters>({ companyId: defaultCompany || null });
  const [audience, setAudience] = useState<Audience | null>(null);
  const [loading, setLoading] = useState(true);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [listSearch, setListSearch] = useState("");
  const [method, setMethod] = useState<"MANUAL" | "API">(apiReady ? "API" : "MANUAL");
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [api, setApi] = useState<ApiChoice | null>(null);
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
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
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filters]);

  const set = (patch: Partial<AudienceFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const company = companies.find((c) => c.id === filters.companyId);
  const cats = sortCategories(categories);
  const visible = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    const list = audience?.dealers ?? [];
    return q ? list.filter((d) => d.name.toLowerCase().includes(q) || d.mobile.includes(q.replace(/\D/g, "") || "~")) : list;
  }, [audience, listSearch]);

  const total = audience?.total ?? 0;
  const excludedEligible = audience?.dealers.filter((d) => excluded.has(d.id)) ?? [];
  const blocked = method === "API" ? total - (audience?.apiEligible ?? 0) : (audience?.optedOut ?? 0);
  const sending = Math.max(0, total - blocked - excludedEligible.filter((d) => (method === "API" ? d.whatsappOptIn && !d.optedOut : !d.optedOut)).length);
  const first = audience?.dealers.find((d) => !excluded.has(d.id) && !d.optedOut);
  const ready = name.trim() && sending > 0 && (method === "MANUAL" ? message.trim() : apiChoiceReady(api, templates));
  const chosenMedia = media.filter((m) => attachmentIds.includes(m.id));

  function launch() {
    start(async () => {
      try {
        const { campaignId } = await createMarketingCampaign({
          name,
          audience: filters,
          excludeIds: [...excluded],
          method,
          message: method === "MANUAL" ? message : undefined,
          api: method === "API" ? api! : undefined,
          attachmentIds,
        });
        toast.success("Campaign created");
        router.push(`/campaigns/${campaignId}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not create the campaign.");
      }
    });
  }

  return (
    <div className="grid items-start gap-6 pb-20 lg:grid-cols-[1fr_20rem] lg:pb-0">
      <div className="grid min-w-0 gap-5">
        <Card>
          <CardHeader title="1. Campaign" />
          <div className="grid gap-4 p-4 sm:grid-cols-3">
            <Field label="Campaign name *" className="sm:col-span-3">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. LED price list – December" />
            </Field>
            <Field label="Company">
              <Select value={filters.companyId ?? ""} onValueChange={(v) => set({ companyId: v || null })} options={[{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]} />
            </Field>
            <Field label="Product category">
              <Select value={filters.categoryId ?? ""} onValueChange={(v) => set({ categoryId: v || undefined })} options={[{ value: "", label: "All categories" }, ...cats.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))]} />
            </Field>
            <Field label="Customer type">
              <Select
                value={filters.customerType ?? ""}
                onValueChange={(v) => set({ customerType: (v || undefined) as AudienceFilters["customerType"] })}
                options={[{ value: "", label: "Existing and market dealers" }, { value: "EXISTING", label: "Existing dealers" }, { value: "MARKET", label: "Market dealers" }]}
              />
            </Field>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="2. Audience" description="Company, category and customer type above filter the audience too. Untick anyone you want to leave out." />
          <div className="grid gap-3 p-4 sm:grid-cols-3">
            <Select aria-label="City" value={filters.city ?? ""} onValueChange={(v) => set({ city: v || undefined })} options={[{ value: "", label: "All cities" }, ...locations.cities.map((c) => ({ value: c, label: c }))]} />
            <Select aria-label="Area" value={filters.area ?? ""} onValueChange={(v) => set({ area: v || undefined })} options={[{ value: "", label: "All areas" }, ...locations.areas.map((c) => ({ value: c, label: c }))]} />
            <Select aria-label="State" value={filters.state ?? ""} onValueChange={(v) => set({ state: v || undefined })} options={[{ value: "", label: "All states" }, ...locations.states.map((c) => ({ value: c, label: c }))]} />
          </div>
          <div className="border-t border-zinc-100 px-4 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-zinc-400" />
              <Input value={listSearch} onChange={(e) => setListSearch(e.target.value)} placeholder="Find a dealer in this list" className="pl-8" />
            </div>
          </div>
          {loading ? (
            <div className="grid gap-2 p-4">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-6 w-full" />
              ))}
            </div>
          ) : total === 0 ? (
            <EmptyState icon={Users} title="No dealers match" description="Loosen the filters to include more dealers." className="py-10" />
          ) : (
            <>
              <div className="flex items-center justify-between border-y border-zinc-100 bg-zinc-50/60 px-4 py-2 text-xs text-zinc-500">
                <CheckboxLabel
                  className="text-xs"
                  checked={excluded.size === 0 ? true : excluded.size >= (audience?.dealers.length ?? 0) ? false : "indeterminate"}
                  onCheckedChange={(on) => setExcluded(on ? new Set() : new Set(audience?.dealers.map((d) => d.id)))}
                >
                  {pluralize(total, "dealer")} match
                </CheckboxLabel>
                {audience?.capped && <span>Showing the first {audience.dealers.length.toLocaleString("en-IN")}</span>}
              </div>
              <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto">
                {visible.slice(0, 500).map((d) => (
                  <li key={d.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-zinc-50 sm:py-2">
                      <Checkbox
                        checked={!excluded.has(d.id)}
                        onCheckedChange={(on) =>
                          setExcluded((s) => {
                            const next = new Set(s);
                            if (on) next.delete(d.id);
                            else next.add(d.id);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 flex-1 truncate text-sm">{d.name}</span>
                      <span className="tabular hidden text-xs text-zinc-500 sm:inline">{formatMobile(d.mobile)}</span>
                      <span className="hidden w-32 truncate text-xs text-zinc-500 md:inline">{d.city ?? ""}</span>
                      {d.optedOut ? <Badge tone="red">Opted out</Badge> : d.whatsappOptIn ? <Badge tone="green">Opt-in</Badge> : <Badge>No opt-in</Badge>}
                    </label>
                  </li>
                ))}
              </ul>
              {visible.length > 500 && <p className="border-t border-zinc-100 px-4 py-2 text-xs text-zinc-500">Search the list to find more of the {visible.length.toLocaleString("en-IN")} dealers.</p>}
            </>
          )}
        </Card>

        <Card>
          <CardHeader title="3. Message" />
          <div className="grid gap-4 p-4">
            <Segmented
              value={method}
              onChange={setMethod}
              options={[
                { value: "MANUAL", label: "Manual WhatsApp" },
                { value: "API", label: "WhatsApp API" },
              ]}
            />
            {method === "MANUAL" ? (
              <>
                <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={9} aria-label="Message" />
                <p className="text-xs text-zinc-500">
                  Placeholders: {MARKETING_PLACEHOLDERS.join(" ")}. Each chat opens with this text filled in; you press send in WhatsApp.
                </p>
              </>
            ) : !apiReady ? (
              <Notice tone="amber">
                The WhatsApp API is not set up yet. Add the credentials in{" "}
                <Link href="/settings?tab=whatsapp" className="underline">
                  Settings → WhatsApp
                </Link>
                , or use Manual WhatsApp.
              </Notice>
            ) : (
              <ApiTemplateFields templates={templates} media={media} value={api} onChange={setApi} />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="4. Attachments"
            description={method === "MANUAL" ? "Price lists, catalogues and product images. You attach them in each chat (download or share them from the sending screen)." : undefined}
            action={
              method === "MANUAL" && (
                <Button variant="outline" size="sm" onClick={() => setPicking(true)}>
                  <Paperclip /> Choose files
                </Button>
              )
            }
          />
          <div className="p-4">
            {method === "API" ? (
              <p className="text-sm text-zinc-600">WhatsApp API messages carry one header file, chosen with the template above. To send several files, use Manual WhatsApp.</p>
            ) : chosenMedia.length === 0 ? (
              <p className="text-sm text-zinc-500">No files attached.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {chosenMedia.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 rounded-lg border border-zinc-200 py-1 pl-2 pr-1 text-[13px]">
                    {m.mimeType.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/media/${m.id}`} alt="" className="size-6 rounded object-cover" />
                    ) : m.mimeType === "application/pdf" ? (
                      <FileText className="size-4 text-red-500" />
                    ) : (
                      <FileSpreadsheet className="size-4 text-emerald-600" />
                    )}
                    {m.title}
                    <button type="button" onClick={() => setAttachmentIds((ids) => ids.filter((i) => i !== m.id))} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={`Remove ${m.title}`}>
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card className="lg:sticky lg:top-6">
        <CardHeader title="Summary" />
        <dl className="grid gap-2 p-4 text-sm">
          {[
            ["Total matching dealers", total],
            ["Valid mobile numbers", total],
            ["Eligible for WhatsApp API", audience?.apiEligible ?? 0],
            [method === "API" ? "Excluded (no opt-in or opted out)" : "Excluded (opted out)", blocked],
            ["Unticked by you", excluded.size],
          ].map(([label, n]) => (
            <div key={label as string} className="flex justify-between gap-3">
              <dt className="text-zinc-500">{label}</dt>
              <dd className="tabular font-medium">{(n as number).toLocaleString("en-IN")}</dd>
            </div>
          ))}
          <div className="mt-2 flex justify-between gap-3 border-t border-zinc-100 pt-3">
            <dt className="font-medium">Will receive the message</dt>
            <dd className="tabular text-lg font-semibold">{loading ? "…" : sending.toLocaleString("en-IN")}</dd>
          </div>
        </dl>
        <div className="border-t border-zinc-100 p-4">
          <Button className="w-full" size="lg" disabled={!ready || loading} onClick={() => setReviewing(true)}>
            Review campaign
          </Button>
          {!name.trim() && <p className="mt-2 text-center text-xs text-zinc-500">Give the campaign a name to continue.</p>}
        </div>
      </Card>

      {/* On phones the summary sits at the end of a long page, so the next step stays in reach here. */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-zinc-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <p className="min-w-0 flex-1 text-sm">
          <span className="tabular font-semibold">{loading ? "…" : sending.toLocaleString("en-IN")}</span> <span className="text-zinc-500">will receive it</span>
        </p>
        <Button size="lg" disabled={!ready || loading} onClick={() => setReviewing(true)}>
          Review campaign
        </Button>
      </div>

      <MediaPicker open={picking} onOpenChange={setPicking} media={media} filters={filters} value={attachmentIds} onChange={setAttachmentIds} />

      <Dialog open={reviewing} onOpenChange={setReviewing}>
        <DialogContent className="max-w-xl">
          <DialogHeader title="Review campaign" description="Check everything before it starts." />
          <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-zinc-500">Campaign</dt>
            <dd className="font-medium">{name}</dd>
            <dt className="text-zinc-500">Company</dt>
            <dd>{company?.name ?? "All companies"}</dd>
            <dt className="text-zinc-500">Category</dt>
            <dd>{categories.find((c) => c.id === filters.categoryId)?.name ?? "All categories"}</dd>
            <dt className="text-zinc-500">Sending method</dt>
            <dd>{method === "MANUAL" ? "Manual WhatsApp (one chat at a time)" : "WhatsApp API (automatic)"}</dd>
            <dt className="text-zinc-500">Recipients</dt>
            <dd>
              {pluralize(sending, "dealer")} <span className="text-zinc-500">({blocked + excluded.size} left out)</span>
            </dd>
            {method === "MANUAL" && (
              <>
                <dt className="text-zinc-500">Attachments</dt>
                <dd>{chosenMedia.length ? chosenMedia.map((m) => m.title).join(", ") : "None"}</dd>
              </>
            )}
          </dl>
          {method === "MANUAL" && first && (
            <div className="grid gap-1.5">
              <p className="text-xs text-zinc-500">Message for {first.name}:</p>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-sans text-[13px]">
                {renderMessage(message, { dealer_name: first.name, city: first.city ?? "", company_name: company?.name ?? "" })}
              </pre>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewing(false)}>
              Back
            </Button>
            {method === "API" ? (
              <Confirm title={`Send to ${pluralize(sending, "dealer")} now?`} description="Messages start sending through the WhatsApp API right away. Sent messages can't be recalled." confirmLabel="Send now" onConfirm={launch}>
                <Button disabled={busy}>
                  <Send /> {busy ? "Starting…" : "Start campaign"}
                </Button>
              </Confirm>
            ) : (
              <Button variant="whatsapp" onClick={launch} disabled={busy}>
                <Send /> {busy ? "Starting…" : "Start campaign"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MediaPicker({ open, onOpenChange, media, filters, value, onChange }: { open: boolean; onOpenChange: (o: boolean) => void; media: Media[]; filters: AudienceFilters; value: string[]; onChange: (ids: string[]) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? media : media.filter((m) => (!filters.companyId || !m.companyId || m.companyId === filters.companyId) && (!filters.categoryId || !m.categoryId || m.categoryId === filters.categoryId));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader title="Choose attachments" description="Files from the Media Library for this campaign's company and category." />
        <CheckboxLabel checked={all} onCheckedChange={setAll} className="text-xs">
          Show files of all companies and categories
        </CheckboxLabel>
        {shown.length === 0 ? (
          <EmptyState title="No files here" description={<Link href="/media" className="underline">Upload files in the Media Library</Link>} className="py-8" />
        ) : (
          <ul className="grid max-h-96 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {shown.map((m) => {
              const on = value.includes(m.id);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onChange(on ? value.filter((i) => i !== m.id) : [...value, m.id])}
                    className={`w-full overflow-hidden rounded-lg border text-left ${on ? "border-zinc-900 ring-2 ring-zinc-900" : "border-zinc-200 hover:border-zinc-400"}`}
                    aria-pressed={on}
                  >
                    <span className="flex aspect-[4/3] items-center justify-center bg-zinc-50">
                      {m.mimeType.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${m.id}`} alt="" loading="lazy" className="size-full object-cover" />
                      ) : m.mimeType === "application/pdf" ? (
                        <FileText className="size-8 text-red-500/80" />
                      ) : (
                        <FileSpreadsheet className="size-8 text-emerald-600/80" />
                      )}
                    </span>
                    <span className="block truncate px-2 py-1.5 text-xs font-medium">{m.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done ({value.length})</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
