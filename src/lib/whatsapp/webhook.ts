import { createHmac, timingSafeEqual } from "node:crypto";

/** Meta signs every webhook body with the app secret (X-Hub-Signature-256: sha256=<hex>). */
export function verifySignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const RANK: Record<string, number> = { ACCEPTED: 1, SENT: 2, DELIVERED: 3, READ: 4 };

/**
 * Status webhooks can arrive out of order ("read" before "delivered"). Only move forward;
 * a failure counts unless the message was already delivered or read.
 */
export function nextStatus(current: string, incoming: string): "SENT" | "DELIVERED" | "READ" | "FAILED" | null {
  const target = incoming.toUpperCase();
  if (target === "FAILED") return (RANK[current] ?? 0) >= RANK.DELIVERED ? null : "FAILED";
  if (!(target in RANK) || target === "ACCEPTED") return null;
  if (current === "FAILED") return target === "DELIVERED" || target === "READ" ? (target as "DELIVERED" | "READ") : null;
  return (RANK[target] ?? 0) > (RANK[current] ?? 0) ? (target as "SENT" | "DELIVERED" | "READ") : null;
}

/** Inbound replies that change consent. */
export function consentKeyword(text: string): "STOP" | "START" | null {
  const t = text.trim().toLowerCase();
  if (/^(stop|unsubscribe|stop promotions|stop all)$/.test(t)) return "STOP";
  if (/^(start|subscribe|resume)$/.test(t)) return "START";
  return null;
}
