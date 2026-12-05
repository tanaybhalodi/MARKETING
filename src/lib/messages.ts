export const MARKETING_PLACEHOLDERS = ["{dealer_name}", "{city}", "{company_name}", "{signature}"];

/** Replaces {placeholders}; unknown ones are left as typed so the user can spot them. */
export function renderMessage(template: string, vars: Record<string, string>) {
  return template
    .replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const waLink = (mobile: string, text: string) => `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`;
