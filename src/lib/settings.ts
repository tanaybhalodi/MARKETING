import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

export async function getSetting<T extends object>(key: string, defaults: T): Promise<T> {
  const row = await db.appSetting.findUnique({ where: { key } });
  return row ? { ...defaults, ...(row.value as object) } : defaults;
}

export async function saveSetting(key: string, value: object) {
  const json = value as Prisma.InputJsonValue;
  await db.appSetting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
}

// Secrets typed into Settings are stored AES-256-GCM encrypted with SECRET_KEY; environment variables win.
function secretKey() {
  if (!process.env.SECRET_KEY) throw new Error("Set SECRET_KEY in the server environment before saving secrets.");
  return createHash("sha256").update(process.env.SECRET_KEY).digest();
}

export function encryptSecret(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

function decryptSecret(payload: string) {
  try {
    const [iv, tag, data] = payload.split(".").map((s) => Buffer.from(s, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return ""; // SECRET_KEY changed or missing: treat as not set, Settings asks to save it again
  }
}

export type WhatsAppStored = {
  phoneNumberId: string;
  wabaId: string;
  verifyToken: string;
  accessToken?: string;
  appSecret?: string;
  perSecond: number;
  dailyLimit: number;
};

export const WHATSAPP_DEFAULTS: WhatsAppStored = { phoneNumberId: "", wabaId: "", verifyToken: "", perSecond: 10, dailyLimit: 250 };

export type SecretSource = "env" | "app" | "none";

export async function getWhatsAppConfig() {
  const s = await getSetting("whatsapp", WHATSAPP_DEFAULTS);
  const secret = (env: string | undefined, saved?: string): [string, SecretSource] =>
    env ? [env, "env"] : saved ? [decryptSecret(saved), "app"] : ["", "none"];
  const [accessToken, accessTokenSource] = secret(process.env.WHATSAPP_ACCESS_TOKEN, s.accessToken);
  const [appSecret, appSecretSource] = secret(process.env.WHATSAPP_APP_SECRET, s.appSecret);
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || s.phoneNumberId;
  return {
    phoneNumberId,
    wabaId: process.env.WHATSAPP_WABA_ID || s.wabaId,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || s.verifyToken,
    accessToken,
    accessTokenSource,
    appSecret,
    appSecretSource,
    perSecond: s.perSecond,
    dailyLimit: s.dailyLimit,
    ready: Boolean(phoneNumberId && accessToken),
  };
}

export type SheetPrefs = {
  mapping: Record<string, string>; // field key -> header text
  companyId?: string;
  customerType?: "EXISTING" | "MARKET";
  companyIds?: string[];
  categoryIds?: string[];
  optIn?: boolean;
};

export type ImportSettings = {
  dealerMode: "fill" | "overwrite" | "skip";
  outstandingMode: "full" | "partial";
  sheets: Record<string, SheetPrefs>; // "dealers:ELECTRIC" -> what was chosen last time
};

export const IMPORT_DEFAULTS: ImportSettings = { dealerMode: "fill", outstandingMode: "full", sheets: {} };

/** The global company switcher: a company id, or null for "All companies". */
export async function getCompanyFilter() {
  const v = (await cookies()).get("company")?.value;
  return v && v !== "all" ? v : null;
}
