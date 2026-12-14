"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CategoryToggles } from "@/components/category";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxLabel } from "@/components/ui/checkbox";
import { Confirm, Sheet } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { deleteDealer, saveDealer } from "./actions";
import type { CategoryRef, CompanyRef, DealerRow } from "./types";

type Props = { companies: CompanyRef[]; categories: CategoryRef[] };

const blank = {
  name: "", mobile: "", altMobile: "", city: "", area: "", state: "", dealerType: "",
  customerType: "EXISTING" as "EXISTING" | "MARKET", companyIds: [] as string[], categoryIds: [] as string[],
  whatsappOptIn: false, optedOut: false,
};

const fromDealer = (d?: DealerRow | null) =>
  d ? { ...d, altMobile: d.altMobile ?? "", city: d.city ?? "", area: d.area ?? "", state: d.state ?? "", dealerType: d.dealerType ?? "" } : blank;

/** A dealer's profile: details, the four category ticks, companies and WhatsApp consent. */
export function DealerSheet({ open, onOpenChange, dealer, companies, categories }: Props & { open: boolean; onOpenChange: (o: boolean) => void; dealer?: DealerRow | null }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={dealer ? dealer.name : "Add a dealer"} className="w-full sm:max-w-lg">
      {/* Keyed so opening another dealer starts from that dealer's values. */}
      <DealerForm key={dealer?.id ?? "new"} dealer={dealer} companies={companies} categories={categories} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

function DealerForm({ dealer, companies, categories, onDone }: Props & { dealer?: DealerRow | null; onDone: () => void }) {
  const [form, setForm] = useState(() => fromDealer(dealer));
  const [error, setError] = useState<{ error?: string; field?: string }>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const text = (key: "name" | "mobile" | "altMobile" | "city" | "area") => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value }),
    "aria-invalid": error.field === key || undefined,
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await saveDealer({ ...form, id: dealer?.id });
      if (res.error) setError(res);
      else {
        toast.success(dealer ? "Dealer saved" : "Dealer added");
        onDone();
      }
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-6 p-5">
      <div className="grid gap-4">
        <Field label="Shop name" error={error.field === "name" ? error.error : undefined}>
          <Input {...text("name")} autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mobile (WhatsApp)" error={error.field === "mobile" ? error.error : undefined} hint="Each mobile number belongs to one dealer.">
            <Input {...text("mobile")} inputMode="tel" placeholder="98250 12345" />
          </Field>
          <Field label="Second mobile" error={error.field === "altMobile" ? error.error : undefined}>
            <Input {...text("altMobile")} inputMode="tel" />
          </Field>
          <Field label="City">
            <Input {...text("city")} />
          </Field>
          <Field label="Area">
            <Input {...text("area")} />
          </Field>
        </div>
      </div>

      <fieldset className="grid gap-2.5">
        <legend className="mb-2.5 text-[15px] font-semibold">Categories</legend>
        <CategoryToggles categories={categories} value={form.categoryIds} onChange={(ids) => set({ categoryIds: ids })} />
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[15px] font-semibold">Buys from</legend>
        {companies.map((c) => (
          <CheckboxLabel
            key={c.id}
            checked={form.companyIds.includes(c.id)}
            onCheckedChange={(on) => set({ companyIds: on ? [...form.companyIds, c.id] : form.companyIds.filter((x) => x !== c.id) })}
            className="text-[15px]"
          >
            {c.name}
          </CheckboxLabel>
        ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[15px] font-semibold">Dealer type</legend>
        <Segmented
          value={form.customerType}
          onChange={(v) => set({ customerType: v })}
          className="grid w-full grid-cols-2"
          options={[
            { value: "EXISTING", label: "Existing dealer" },
            { value: "MARKET", label: "Market dealer" },
          ]}
        />
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[15px] font-semibold">WhatsApp</legend>
        <label className="flex items-start gap-3 text-[15px]">
          <Checkbox checked={form.whatsappOptIn} onCheckedChange={(on) => set({ whatsappOptIn: on })} className="mt-0.5" />
          <span>
            Agreed to get our messages
            <span className="block text-[13px] text-zinc-500">Needed for automatic sending. Meta requires the dealer&apos;s consent.</span>
          </span>
        </label>
        {form.optedOut && (
          <label className="flex items-start gap-3 text-[15px]">
            <Checkbox checked={form.optedOut} onCheckedChange={(on) => set({ optedOut: on })} className="mt-0.5" />
            <span>
              Replied STOP
              <span className="block text-[13px] text-zinc-500">Nobody sends to this dealer until this is unticked or they reply START.</span>
            </span>
          </label>
        )}
      </fieldset>

      {error.error && !error.field && <p role="alert" className="text-sm text-red-600">{error.error}</p>}

      <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-2 border-t border-line bg-white px-5 py-3">
        {dealer && (
          <Confirm
            title={`Delete ${dealer.name}?`}
            description="The dealer is removed from the list. Past messages in History keep the name and number."
            confirmLabel="Delete dealer"
            destructive
            onConfirm={() =>
              start(async () => {
                await deleteDealer(dealer.id);
                toast.success("Dealer deleted");
                onDone();
              })
            }
          >
            <Button type="button" variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800">
              <Trash2 /> Delete
            </Button>
          </Confirm>
        )}
        <Button type="submit" className="ml-auto" disabled={pending}>
          {pending ? "Saving…" : dealer ? "Save" : "Add dealer"}
        </Button>
      </div>
    </form>
  );
}
