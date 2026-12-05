import { parseDate } from "../dates";
import { parseAmount } from "../money";
import { areaFromName, nameKey } from "../names";
import { extractMobiles } from "../phone";

/** billWise: the sheet has a bill number or bill date column, so each row is one bill of the party. */
export type OutstandingSheetIn = { name: string; companyId: string; billWise: boolean };

export type OutstandingRowIn = {
  sheet: string;
  row: number;
  party?: string;
  mobile?: string;
  amount?: string;
  billNo?: string;
  billDate?: string;
  dueDate?: string;
};

/** What to do with a party that matches no dealer. */
export type Resolution = { action: "create" } | { action: "skip" } | { action: "link"; dealerId: string };

export type PlanBill = { billNo: string | null; billDate: Date | null; dueDate: Date | null; amount: number };
export type RowRef = { sheet: string; row: number };

export type PlannedBalance = {
  companyId: string;
  dealerId: string | null; // null: the dealer is created from newDealer
  newDealer: { name: string; mobile: string; altMobile: string | null; area: string | null } | null;
  dealerName: string;
  mobile: string;
  partyNames: string[]; // more than one: several ledger parties share this dealer's mobile
  amount: number;
  bills: PlanBill[];
  status: "new" | "updated" | "unchanged";
  oldAmount: number | null;
  matchedBy: "mobile" | "alias" | "name" | "link" | "create";
  rows: RowRef[];
};

export type UnmatchedParty = { key: string; companyId: string; partyName: string; mobiles: string[]; amount: number; billCount: number; rows: RowRef[] };

export type OutstandingPlan = {
  balances: PlannedBalance[];
  unmatched: UnmatchedParty[];
  duplicates: { row: RowRef; partyName: string; reason: string }[];
  invalid: { row: RowRef; partyName: string; value: string; reason: string }[];
  zeroed: { companyId: string; dealerId: string; dealerName: string; oldAmount: number }[];
  totals: { file: number; imported: number; notImported: number };
};

type DealerLite = { id: string; name: string; mobile: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
const cents = (n: number) => Math.round(n * 100);

/** The key the wizard uses to say how an unmatched party should be handled. */
export const partyKey = (companyId: string, party: string) => `${companyId}|${nameKey(party)}`;

/**
 * Decides what an outstanding import would do, without touching the database.
 * Rows are grouped per party per company (a party is one ledger account), each group is matched to a dealer
 * by mobile, then by a remembered party-name link, then by exact name. Balances of different companies are
 * never added together; parties that share one mobile within a company become one balance.
 */
export function planOutstandingImport(
  input: { sheets: OutstandingSheetIn[]; rows: OutstandingRowIn[] },
  ctx: {
    dealers: DealerLite[];
    aliases: Map<string, string>; // party name key -> dealer id
    balances: { dealerId: string; companyId: string; amount: number }[];
    mode: "full" | "partial";
    resolutions: Record<string, Resolution>;
  },
): OutstandingPlan {
  const plan: OutstandingPlan = { balances: [], unmatched: [], duplicates: [], invalid: [], zeroed: [], totals: { file: 0, imported: 0, notImported: 0 } };
  const sheets = new Map(input.sheets.map((s) => [s.name, s]));
  const byMobile = new Map(ctx.dealers.map((d) => [d.mobile, d]));
  const byId = new Map(ctx.dealers.map((d) => [d.id, d]));
  const byName = new Map<string, DealerLite | null>(); // null: two dealers share the name, so it can't decide
  for (const d of ctx.dealers) {
    const k = nameKey(d.name);
    if (k) byName.set(k, byName.has(k) ? null : d);
  }

  type Group = { key: string; companyId: string; partyName: string; billWise: boolean; mobiles: string[]; bills: PlanBill[]; rows: RowRef[]; seen: Map<string, number> };
  const groups = new Map<string, Group>();
  for (const r of input.rows) {
    const ref = { sheet: r.sheet, row: r.row };
    const sheet = sheets.get(r.sheet);
    const party = (r.party ?? "").trim();
    const amount = parseAmount(r.amount);
    if (!sheet?.companyId) {
      plan.invalid.push({ row: ref, partyName: party, value: r.sheet, reason: "No company chosen for this sheet" });
      continue;
    }
    // A name with no letters or digits ("-") has no key, and would lump unrelated rows into one party.
    if (!nameKey(party)) {
      plan.invalid.push({ row: ref, partyName: party, value: r.amount ?? "", reason: "Party name is missing" });
      continue;
    }
    if (amount === null) {
      plan.invalid.push({ row: ref, partyName: party, value: r.amount ?? "", reason: r.amount?.trim() ? "Amount is not a number" : "Amount is missing" });
      continue;
    }
    const key = partyKey(sheet.companyId, party);
    let g = groups.get(key);
    if (g && !sheet.billWise) {
      plan.duplicates.push({ row: ref, partyName: party, reason: `Party already listed in row ${g.rows[0].row}` });
      continue;
    }
    g ??= { key, companyId: sheet.companyId, partyName: party, billWise: sheet.billWise, mobiles: [], bills: [], rows: [], seen: new Map() };
    groups.set(key, g);
    const signature = `${(r.billNo ?? "").trim()}|${(r.billDate ?? "").trim()}|${amount}`;
    const earlier = g.seen.get(signature);
    if (sheet.billWise && earlier) {
      plan.duplicates.push({ row: ref, partyName: party, reason: `Same bill as row ${earlier}` });
      continue;
    }
    g.seen.set(signature, r.row);
    for (const m of extractMobiles(r.mobile)) if (!g.mobiles.includes(m)) g.mobiles.push(m);
    g.bills.push({ billNo: r.billNo?.trim() || null, billDate: parseDate(r.billDate ?? ""), dueDate: parseDate(r.dueDate ?? ""), amount });
    g.rows.push(ref);
    plan.totals.file += amount;
  }

  const byTarget = new Map<string, PlannedBalance>();
  for (const g of groups.values()) {
    const amount = round2(g.bills.reduce((s, b) => s + b.amount, 0));
    let dealer: DealerLite | undefined;
    let matchedBy: PlannedBalance["matchedBy"] = "mobile";
    dealer = g.mobiles.map((m) => byMobile.get(m)).find(Boolean);
    if (!dealer) {
      const id = ctx.aliases.get(nameKey(g.partyName));
      dealer = id ? byId.get(id) : undefined;
      matchedBy = "alias";
    }
    if (!dealer) {
      dealer = byName.get(nameKey(g.partyName)) ?? undefined;
      matchedBy = "name";
    }
    let newDealer: PlannedBalance["newDealer"] = null;
    if (!dealer) {
      const res = ctx.resolutions[g.key] ?? { action: g.mobiles.length ? "create" : "skip" };
      if (res.action === "link" && byId.has(res.dealerId)) {
        dealer = byId.get(res.dealerId);
        matchedBy = "link";
      } else if (res.action === "create" && g.mobiles.length) {
        newDealer = { name: g.partyName, mobile: g.mobiles[0], altMobile: g.mobiles[1] ?? null, area: areaFromName(g.partyName) };
        matchedBy = "create";
      } else {
        plan.unmatched.push({ key: g.key, companyId: g.companyId, partyName: g.partyName, mobiles: g.mobiles, amount, billCount: g.bills.length, rows: g.rows });
        plan.totals.notImported += amount;
        continue;
      }
    }
    const target = `${g.companyId}|${dealer ? dealer.id : `new:${newDealer!.mobile}`}`;
    const bills = g.billWise ? g.bills : [];
    const same = byTarget.get(target);
    if (same) {
      same.amount = round2(same.amount + amount);
      same.bills.push(...bills);
      same.partyNames.push(g.partyName);
      same.rows.push(...g.rows);
      continue;
    }
    byTarget.set(target, {
      companyId: g.companyId,
      dealerId: dealer?.id ?? null,
      newDealer,
      dealerName: dealer?.name ?? newDealer!.name,
      mobile: dealer?.mobile ?? newDealer!.mobile,
      partyNames: [g.partyName],
      amount,
      bills,
      status: "new",
      oldAmount: null,
      matchedBy,
      rows: [...g.rows],
    });
  }

  const previous = new Map(ctx.balances.map((b) => [`${b.companyId}|${b.dealerId}`, b.amount]));
  for (const p of byTarget.values()) {
    const old = p.dealerId ? previous.get(`${p.companyId}|${p.dealerId}`) : undefined;
    if (old !== undefined) {
      p.oldAmount = old;
      p.status = cents(old) === cents(p.amount) ? "unchanged" : "updated";
    }
    plan.balances.push(p);
    plan.totals.imported += p.amount;
  }

  if (ctx.mode === "full") {
    // A paid-up dealer drops off the ledger; leaving the old balance would send them a wrong reminder.
    const companies = new Set(input.sheets.map((s) => s.companyId));
    for (const b of ctx.balances) {
      if (companies.has(b.companyId) && b.amount !== 0 && !byTarget.has(`${b.companyId}|${b.dealerId}`)) {
        plan.zeroed.push({ companyId: b.companyId, dealerId: b.dealerId, dealerName: byId.get(b.dealerId)?.name ?? "", oldAmount: b.amount });
      }
    }
  }
  plan.totals = { file: round2(plan.totals.file), imported: round2(plan.totals.imported), notImported: round2(plan.totals.notImported) };
  return plan;
}
