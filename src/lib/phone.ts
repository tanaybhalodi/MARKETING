/** Normalizes one Indian mobile number to its 10 digits ("+91 98250-12345" -> "9825012345"), or null. */
export function normalizeMobile(input: unknown): string | null {
  if (input == null) return null;
  const raw = String(input).trim();
  // An STD code followed by a separator is a landline ("079-20000000"), not a mobile with a leading 0.
  if (/^0\d{2,4}[-\s]/.test(raw)) return null;
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 14 && d.startsWith("0091")) d = d.slice(4);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** A cell can hold several numbers ("9825012345 / 9427012345"); returns the valid ones in order. */
export function extractMobiles(input: unknown): string[] {
  if (input == null) return [];
  const out: string[] = [];
  for (const part of String(input).split(/[/,;|&\n]|\bor\b/i)) {
    const m = normalizeMobile(part);
    if (m && !out.includes(m)) out.push(m);
  }
  return out;
}

export const formatMobile = (m: string) => `${m.slice(0, 5)} ${m.slice(5)}`;
