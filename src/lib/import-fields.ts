import { nameKey } from "./names";

export type FieldDef = {
  key: string;
  label: string;
  required?: boolean;
  /** Normalized header names, best first. */
  synonyms: string[];
  /** When no header matches, take the first column whose values are mostly text (ledgers title it with the company name). */
  textFallback?: boolean;
};

const MOBILE = [
  "mobile", "mobileno", "mobilenumber", "number", "phone", "phoneno", "phonenumber", "contact", "contactno",
  "contactnumber", "whatsapp", "whatsappno", "whatsappnumber", "mob", "mobno", "cell", "customerid",
];

export const DEALER_FIELDS: FieldDef[] = [
  {
    key: "name", label: "Dealer / party name", required: true, textFallback: true,
    synonyms: ["dealername", "partyname", "shopfirmname", "firmname", "shopname", "accountname", "customername", "name", "party", "particulars", "ledgername", "customer"],
  },
  { key: "mobile", label: "Mobile number", required: true, synonyms: MOBILE },
  { key: "altMobile", label: "Alternate mobile", synonyms: ["alternatemobile", "altmobile", "alternatenumber", "alternatemobilenumber", "mobile2", "phone2", "othermobile", "secondmobile"] },
  { key: "city", label: "City", synonyms: ["city", "cityname", "district", "town"] },
  { key: "area", label: "Area", synonyms: ["area", "locality", "town", "zone", "market"] },
  { key: "state", label: "State", synonyms: ["state", "branch", "province"] },
  { key: "dealerType", label: "Dealer type", synonyms: ["dealertype", "partytype"] },
  { key: "customerType", label: "Customer type", synonyms: ["customertype"] },
  { key: "companies", label: "Companies", synonyms: ["company", "companies", "division"] },
  { key: "categories", label: "Product categories", synonyms: ["category", "categories", "productcategory", "product", "products"] },
  { key: "optIn", label: "WhatsApp opt-in", synonyms: ["optin", "whatsappoptin", "consent"] },
];

export const OUTSTANDING_FIELDS: FieldDef[] = [
  {
    key: "party", label: "Party name", required: true, textFallback: true,
    synonyms: ["partyname", "partysname", "party", "particulars", "dealername", "customername", "name", "customer", "ledgername", "accountname"],
  },
  { key: "mobile", label: "Mobile number", synonyms: MOBILE },
  {
    key: "amount", label: "Outstanding amount", required: true,
    synonyms: ["outstanding", "outstandingamount", "totaloutstanding", "pendingamount", "pending", "balance", "closingbalance", "netbalance", "dueamount", "amount", "totaldue", "debit"],
  },
  { key: "billNo", label: "Bill number", synonyms: ["billno", "billnumber", "invoiceno", "invoicenumber", "refno", "vchno", "voucherno", "bill", "invoice"] },
  { key: "billDate", label: "Bill date", synonyms: ["billdate", "invoicedate", "date", "vchdate", "voucherdate"] },
  { key: "dueDate", label: "Due date", synonyms: ["duedate", "dueon"] },
];

/** Field key -> column index; -1 means "not in this file". */
export type Mapping = Record<string, number>;

const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const looksNumeric = (c: string) => /^[\d\s,.+\-/()₹]+$/.test(c);

/** Excel cells arrive as numbers, dates or text; the import works on text. */
export function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  if (typeof v === "number") return Number.isInteger(v) ? v.toFixed(0) : String(v);
  return String(v).trim();
}

/** Index of the row (among the first 20) that looks most like the header row. */
export function detectHeaderRow(rows: string[][], fields: FieldDef[]): number {
  const synonyms = new Set(fields.flatMap((f) => f.synonyms));
  let best = 0;
  let bestScore = -1;
  rows.slice(0, 20).forEach((row, i) => {
    const filled = row.filter((c) => c.trim());
    const score = filled.filter((c) => synonyms.has(headerKey(c))).length * 3 + filled.filter((c) => !looksNumeric(c)).length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

/** Picks a column for every field: the header saved last time, then known header names, then the text fallback. */
export function autoMap(headers: string[], sample: string[][], fields: FieldDef[], saved?: Record<string, string>): Mapping {
  const keys = headers.map(headerKey);
  const used = new Set<number>();
  const map: Mapping = {};
  for (const f of fields) {
    const want = saved?.[f.key];
    const i = want ? headers.findIndex((h, j) => !used.has(j) && h.trim() === want) : -1;
    if (i >= 0) {
      map[f.key] = i;
      used.add(i);
    }
  }
  for (const f of fields) {
    if (map[f.key] !== undefined) continue;
    let found = -1;
    for (const s of f.synonyms) {
      found = keys.findIndex((k, j) => k === s && !used.has(j));
      if (found >= 0) break;
    }
    if (found < 0 && f.textFallback) {
      found = headers.findIndex((_, j) => {
        if (used.has(j)) return false;
        const values = sample.map((r) => r[j] ?? "").filter(Boolean);
        return values.length > 0 && values.filter((v) => /[a-z]/i.test(v)).length / values.length >= 0.6;
      });
    }
    map[f.key] = found;
    if (found >= 0) used.add(found);
  }
  return map;
}

/** Guesses the company a sheet belongs to from its title cell or sheet name ("VK ASSOCIATES", "AHMEDABAD HOME APPLIANCES (CLOCK)"). */
export function suggestCompany(candidates: string[], companies: { id: string; name: string; shortName: string }[]) {
  for (const text of candidates) {
    const t = nameKey(text);
    if (!t) continue;
    const exact = companies.find((c) => nameKey(c.name) === t || nameKey(c.shortName) === t);
    if (exact) return exact.id;
    const longer = companies.filter((c) => nameKey(c.name).startsWith(t));
    if (longer.length === 1) return longer[0].id;
  }
  return null;
}
