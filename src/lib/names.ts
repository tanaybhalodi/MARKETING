/** Matching key for party names: case, spaces, punctuation and a leading "M/s." are ignored. Letters of any script count (Gujarati names too). */
export const nameKey = (name: string) =>
  name
    .normalize("NFC")
    .toLowerCase()
    .replace(/^\s*m\s*\/\s*s\.?\s*/, "")
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");

