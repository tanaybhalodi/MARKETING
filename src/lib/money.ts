const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Parses amounts as accounting exports write them: 12345, "1,23,456.00", "12,345 Dr", "₹ 1,000", "Rs. 500".
 * "Cr" and brackets mean credit, returned as a negative number. Returns null when it is not an amount.
 */
export function parseAmount(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? round2(input) : null;
  if (input == null) return null;
  let s = String(input).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/\s*cr\.?$/i.test(s)) {
    negative = !negative;
    s = s.replace(/\s*cr\.?$/i, "");
  } else s = s.replace(/\s*dr\.?$/i, "");
  s = s.replace(/₹|rs\.?|inr|[,\s]/gi, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = round2(Number(s));
  return negative && n !== 0 ? -n : n;
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** 176514 -> "1,76,514" (Indian grouping, no symbol). */
export const formatAmount = (n: number) => inr.format(n);

/** Credit balances (negative) read as "₹500 Cr". */
export const formatINR = (n: number) => (n < 0 ? `₹${inr.format(-n)} Cr` : `₹${inr.format(n)}`);
