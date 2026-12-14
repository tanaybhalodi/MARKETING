import { CATEGORY_ALIASES } from "../categories";
import { nameKey } from "../names";
import { extractMobiles, normalizeMobile } from "../phone";

export type CustomerType = "EXISTING" | "MARKET";
export type UpdateMode = "fill" | "overwrite" | "skip";

/** Choices made per sheet in the wizard; they apply to every row of that sheet. */
export type DealerSheetIn = { name: string; customerType: CustomerType; companyIds: string[]; categoryIds: string[]; optIn: boolean };

export type DealerRowIn = {
  sheet: string;
  row: number;
  name?: string;
  mobile?: string;
  altMobile?: string;
  city?: string;
  area?: string;
  state?: string;
  dealerType?: string;
  customerType?: string;
  companies?: string;
  categories?: string;
  optIn?: string;
};

export type ExistingDealer = {
  id: string;
  mobile: string;
  name: string;
  altMobile: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  dealerType: string | null;
  customerType: CustomerType;
  whatsappOptIn: boolean;
  companyIds: string[];
  categoryIds: string[];
};

type Ref = { id: string; name: string; shortName?: string };
export type RowRef = { sheet: string; row: number };

const TEXT_FIELDS = ["name", "altMobile", "city", "area", "state", "dealerType"] as const;
type TextField = (typeof TEXT_FIELDS)[number];
const LABELS: Record<string, string> = {
  name: "Name", altMobile: "Alternate mobile", city: "City", area: "Area", state: "State",
  dealerType: "Dealer type", customerType: "Customer type", whatsappOptIn: "WhatsApp opt-in",
};

export type NewDealer = {
  mobile: string;
  name: string;
  altMobile: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  dealerType: string | null;
  customerType: CustomerType;
  whatsappOptIn: boolean;
};

export type Change = { field: string; label: string; from: string; to: string };

export type DealerPlan = {
  creates: (NewDealer & { companyIds: string[]; categoryIds: string[]; rows: RowRef[] })[];
  updates: { dealerId: string; name: string; mobile: string; data: Partial<NewDealer>; addCompanyIds: string[]; addCategoryIds: string[]; changes: Change[]; rows: RowRef[] }[];
  unchanged: { dealerId: string; name: string; mobile: string; rows: RowRef[] }[];
  duplicates: { row: RowRef; name: string; mobile: string; mergedInto: RowRef }[];
  invalid: { row: RowRef; name: string; value: string; reason: string }[];
  unknownNames: string[]; // company / category names in the sheet that matched nothing
};

export function parseCustomerType(v?: string): CustomerType | null {
  const s = (v ?? "").toLowerCase();
  if (/exist|current|regular|active/.test(s)) return "EXISTING";
  if (/market|potential|prospect|lead|new/.test(s)) return "MARKET";
  return null;
}

export function parseYesNo(v?: string): boolean | null {
  const s = (v ?? "").trim().toLowerCase();
  if (/^(y|yes|true|1|opted in|opt-in|agreed|done)$/.test(s)) return true;
  if (/^(n|no|false|0|opted out)$/.test(s)) return false;
  return null;
}

/** Turns "VK, AHA Clock" or "LED / Clock" into ids; also accepts the start of a name, a longer form ("LED Lighting" -> "LED") or an old word ("Power Strip" -> "Electric"). */
export function matchRefs(cell: string | undefined, refs: Ref[], unknown: Set<string>) {
  const ids: string[] = [];
  for (const token of (cell ?? "").split(/[,;/|]/).map((t) => t.trim()).filter(Boolean)) {
    const k = nameKey(token);
    const exact = refs.filter((r) => nameKey(r.name) === k || (r.shortName && nameKey(r.shortName) === k));
    const alias = CATEGORY_ALIASES[k];
    const found =
      exact.length === 1
        ? exact
        : alias
          ? refs.filter((r) => r.name === alias)
          : refs.filter((r) => nameKey(r.name).startsWith(k) || (k.length > 3 && k.startsWith(nameKey(r.name))));
    if (found.length === 1) ids.push(found[0].id);
    else unknown.add(token);
  }
  return ids;
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
const clean = (v?: string) => (v ?? "").trim() || null;

/**
 * Decides what an import would do, without touching the database: rows with the same mobile are merged
 * (all their companies and categories kept), then each dealer is created, updated or left alone.
 */
export function planDealerImport(
  input: { sheets: DealerSheetIn[]; rows: DealerRowIn[] },
  ctx: { existing: Map<string, ExistingDealer>; companies: Ref[]; categories: Ref[]; mode: UpdateMode },
): DealerPlan {
  const plan: DealerPlan = { creates: [], updates: [], unchanged: [], duplicates: [], invalid: [], unknownNames: [] };
  const unknown = new Set<string>();
  const sheets = new Map(input.sheets.map((s) => [s.name, s]));
  type Merged = NewDealer & { companyIds: string[]; categoryIds: string[]; rows: RowRef[]; explicitOptIn: boolean };
  const merged = new Map<string, Merged>();

  for (const r of input.rows) {
    const ref = { sheet: r.sheet, row: r.row };
    const sheet = sheets.get(r.sheet);
    const name = clean(r.name);
    const mobiles = extractMobiles(r.mobile);
    if (!sheet) {
      plan.invalid.push({ row: ref, name: name ?? "", value: r.sheet, reason: "Unknown sheet" });
      continue;
    }
    if (!name) {
      plan.invalid.push({ row: ref, name: "", value: r.mobile ?? "", reason: "Name is missing" });
      continue;
    }
    if (!mobiles.length) {
      plan.invalid.push({ row: ref, name, value: r.mobile ?? "", reason: r.mobile?.trim() ? "Not a valid Indian mobile number" : "Mobile number is missing" });
      continue;
    }
    const mobile = mobiles[0];
    const alt = normalizeMobile(r.altMobile) ?? mobiles[1] ?? null;
    const rowType = parseCustomerType(r.customerType);
    const rowOptIn = parseYesNo(r.optIn);
    const d: Merged = {
      mobile,
      name,
      altMobile: alt && alt !== mobile ? alt : null,
      city: clean(r.city),
      area: clean(r.area),
      state: clean(r.state),
      dealerType: clean(r.dealerType),
      customerType: rowType ?? sheet.customerType,
      whatsappOptIn: rowOptIn ?? sheet.optIn,
      companyIds: union(sheet.companyIds, matchRefs(r.companies, ctx.companies, unknown)),
      categoryIds: union(sheet.categoryIds, matchRefs(r.categories, ctx.categories, unknown)),
      rows: [ref],
      explicitOptIn: rowOptIn !== null || sheet.optIn,
    };
    const first = merged.get(mobile);
    if (!first) {
      merged.set(mobile, d);
      continue;
    }
    // Same dealer listed again (another sheet, or twice in one): keep the first values, fill gaps, join links.
    plan.duplicates.push({ row: ref, name, mobile, mergedInto: first.rows[0] });
    for (const f of ["altMobile", "city", "area", "state", "dealerType"] as const) first[f] ??= d[f];
    if (d.customerType === "EXISTING") first.customerType = "EXISTING";
    first.whatsappOptIn ||= d.whatsappOptIn;
    first.explicitOptIn ||= d.explicitOptIn;
    first.companyIds = union(first.companyIds, d.companyIds);
    first.categoryIds = union(first.categoryIds, d.categoryIds);
    first.rows.push(ref);
  }

  for (const d of merged.values()) {
    const ex = ctx.existing.get(d.mobile);
    const { rows, companyIds, categoryIds, explicitOptIn, ...fields } = d;
    if (!ex) {
      plan.creates.push({ ...fields, companyIds, categoryIds, rows });
      continue;
    }
    if (ctx.mode === "skip") {
      plan.unchanged.push({ dealerId: ex.id, name: ex.name, mobile: ex.mobile, rows });
      continue;
    }
    const data: Partial<NewDealer> = {};
    const changes: Change[] = [];
    const change = <K extends keyof NewDealer>(field: K, to: NewDealer[K], from: unknown) => {
      data[field] = to;
      changes.push({ field, label: LABELS[field], from: from == null || from === "" ? "—" : String(from), to: String(to) });
    };
    for (const f of TEXT_FIELDS) {
      const to = fields[f];
      if (!to || to === ex[f as TextField]) continue;
      if (ctx.mode === "overwrite" || !ex[f]) change(f, to, ex[f]);
    }
    // An existing dealer is never turned back into a market dealer unless the user chose overwrite.
    if (fields.customerType !== ex.customerType && (ctx.mode === "overwrite" || fields.customerType === "EXISTING")) {
      change("customerType", fields.customerType, ex.customerType);
    }
    if (explicitOptIn && fields.whatsappOptIn !== ex.whatsappOptIn && (ctx.mode === "overwrite" || fields.whatsappOptIn)) {
      change("whatsappOptIn", fields.whatsappOptIn, ex.whatsappOptIn);
    }
    const addCompanyIds = companyIds.filter((id) => !ex.companyIds.includes(id));
    const addCategoryIds = categoryIds.filter((id) => !ex.categoryIds.includes(id));
    if (changes.length || addCompanyIds.length || addCategoryIds.length) {
      plan.updates.push({ dealerId: ex.id, name: ex.name, mobile: ex.mobile, data, addCompanyIds, addCategoryIds, changes, rows });
    } else plan.unchanged.push({ dealerId: ex.id, name: ex.name, mobile: ex.mobile, rows });
  }
  plan.unknownNames = [...unknown];
  return plan;
}
