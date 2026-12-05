"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CheckboxLabel } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { saveDealer } from "./actions";
import { type CategoryRef, type CompanyRef, CUSTOMER_TYPES, type DealerRow, sortCategories } from "./types";

type Props = { companies: CompanyRef[]; categories: CategoryRef[] };

const blank = {
  name: "", mobile: "", altMobile: "", city: "", area: "", state: "", dealerType: "",
  customerType: "EXISTING" as "EXISTING" | "MARKET", companyIds: [] as string[], categoryIds: [] as string[],
  whatsappOptIn: false, optedOut: false,
};

const fromDealer = (d?: DealerRow | null) =>
  d
    ? { ...d, altMobile: d.altMobile ?? "", city: d.city ?? "", area: d.area ?? "", state: d.state ?? "", dealerType: d.dealerType ?? "" }
    : blank;

const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

export function DealerDialog({ open, onOpenChange, dealer, companies, categories }: Props & { open: boolean; onOpenChange: (o: boolean) => void; dealer?: DealerRow | null }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader title={dealer ? "Edit dealer" : "Add dealer"} description="The mobile number is the dealer's Customer ID, so it must be unique." />
        {/* Keyed so reopening for another dealer starts from that dealer's values. */}
        <DealerForm key={dealer?.id ?? "new"} dealer={dealer} companies={companies} categories={categories} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function DealerForm({ dealer, companies, categories, onDone }: Props & { dealer?: DealerRow | null; onDone: () => void }) {
  const [form, setForm] = useState(() => fromDealer(dealer));
  const [error, setError] = useState<{ error?: string; field?: string }>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const text = (key: "name" | "mobile" | "altMobile" | "city" | "area" | "state" | "dealerType") => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value }),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await saveDealer({ ...form, id: dealer?.id });
      if (res.error) setError(res);
      else {
        toast.success(dealer ? "Dealer updated" : "Dealer added");
        onDone();
      }
    });
  }

  const fieldError = (f: string) => (error.field === f ? error.error : undefined);
  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Dealer / party name *">
          <Input {...text("name")} required autoFocus />
        </Field>
        <Field label="Mobile number (Customer ID) *" error={fieldError("mobile")}>
          <Input {...text("mobile")} inputMode="tel" placeholder="98250 12345" required aria-invalid={!!fieldError("mobile")} />
        </Field>
        <Field label="Alternate mobile" error={fieldError("altMobile")}>
          <Input {...text("altMobile")} inputMode="tel" />
        </Field>
        <Field label="Dealer type" hint="For example Retailer or Wholesaler">
          <Input {...text("dealerType")} />
        </Field>
        <Field label="City">
          <Input {...text("city")} />
        </Field>
        <Field label="Area">
          <Input {...text("area")} />
        </Field>
        <Field label="State">
          <Input {...text("state")} />
        </Field>
        <Field label="Customer type">
          <Select value={form.customerType} onValueChange={(v) => set({ customerType: v as "EXISTING" | "MARKET" })} options={CUSTOMER_TYPES} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium text-zinc-700">Companies</legend>
          {companies.map((c) => (
            <CheckboxLabel key={c.id} checked={form.companyIds.includes(c.id)} onCheckedChange={(on) => set({ companyIds: toggle(form.companyIds, c.id, on === true) })}>
              {c.name}
            </CheckboxLabel>
          ))}
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium text-zinc-700">Product categories</legend>
          {sortCategories(categories).map((c) => (
            <CheckboxLabel
              key={c.id}
              className={c.parentId ? "pl-6" : undefined}
              checked={form.categoryIds.includes(c.id)}
              onCheckedChange={(on) => set({ categoryIds: toggle(form.categoryIds, c.id, on === true) })}
            >
              {c.name}
            </CheckboxLabel>
          ))}
        </fieldset>
      </div>
      <div className="grid gap-2 rounded-lg bg-zinc-50 p-3">
        <CheckboxLabel checked={form.whatsappOptIn} onCheckedChange={(on) => set({ whatsappOptIn: on === true })}>
          Agreed to receive WhatsApp messages (needed for WhatsApp API sending)
        </CheckboxLabel>
        <CheckboxLabel checked={form.optedOut} onCheckedChange={(on) => set({ optedOut: on === true })}>
          Opted out (replied STOP): never send this dealer any message
        </CheckboxLabel>
      </div>
      {error.error && !error.field && (
        <p className="text-sm text-red-600" role="alert">
          {error.error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : dealer ? "Save changes" : "Add dealer"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AddDealerButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Add dealer
      </Button>
      <DealerDialog open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}
