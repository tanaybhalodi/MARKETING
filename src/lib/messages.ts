import { daysBetween, formatBillDate, todayIST } from "./dates";
import { formatAmount } from "./money";

/** Bills older than this (or past their due date) are marked overdue, as in the current reminder sheet. */
export const OVERDUE_DAYS = 30;

const LINE = "—————————————";

/** Mirrors the reminder the ledger sheet sends today; editable per company in Settings. */
export const DEFAULT_REMINDER_TEMPLATE = `Hello {dealer_name},

This is a gentle reminder that the following invoice payment is due.

Your outstanding bills are:

{bills}

${LINE}
💰Total Outstanding: ₹{amount}
${LINE}
We kindly request you to arrange the payment at your earliest convenience.

🙏🏻Thank you for your continued support.

{signature}`;

export const REMINDER_PLACEHOLDERS = ["{dealer_name}", "{company_name}", "{amount}", "{bills}", "{signature}"];
export const MARKETING_PLACEHOLDERS = ["{dealer_name}", "{city}", "{company_name}"];

export type BillLike = { billNo: string | null; billDate: Date | null; dueDate: Date | null; amount: number };

export function isOverdue(bill: BillLike, today = todayIST()) {
  if (bill.dueDate) return today > bill.dueDate;
  return !!bill.billDate && daysBetween(bill.billDate, today) > OVERDUE_DAYS;
}

/** The numbered bill list used by {bills}; empty for party-wise balances. */
export function billsText(bills: BillLike[], today = todayIST()) {
  return bills
    .map((b, i) => {
      const lines = [`${i + 1})`, `Bill - ${b.billNo || "-"}${isOverdue(b, today) ? " (🚨OVERDUE)" : ""}`];
      if (b.billDate) lines.push(`Date - ${formatBillDate(b.billDate)}`);
      lines.push(`Amount - ₹${formatAmount(b.amount)}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

/** Single-line bill summary for template variables, which can't hold line breaks and have a length limit. */
export function billsInline(bills: BillLike[], maxLength = 600) {
  const parts = bills.map((b) => `${b.billNo || "-"}${b.billDate ? ` (${formatBillDate(b.billDate)})` : ""} ₹${formatAmount(b.amount)}`);
  let text = "";
  for (const [i, part] of parts.entries()) {
    const next = text ? `${text}; ${part}` : part;
    if (next.length > maxLength) return `${text}; +${parts.length - i} more`;
    text = next;
  }
  return text;
}

/** Replaces {placeholders}; unknown ones are left as typed so the user can spot them. */
export function renderMessage(template: string, vars: Record<string, string>) {
  return template
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Reminders greet the party by its ledger name, as the current sheet does; combined parties fall back to the dealer name. */
export const greetingName = (partyName: string, dealerName: string) => (partyName && !partyName.includes(" + ") ? partyName : dealerName);

export function reminderVars(r: { dealerName: string; companyName: string; signature: string; amount: number; bills: BillLike[] }) {
  return {
    dealer_name: r.dealerName,
    company_name: r.companyName,
    amount: formatAmount(r.amount),
    bills: billsText(r.bills),
    signature: r.signature,
  };
}

export const waLink = (mobile: string, text: string) => `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`;
