"use server";

import path from "node:path";
import { refresh } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { hashPassword, requireAdmin, requireUser, verifyPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { encryptSecret, getSetting, getWhatsAppConfig, IMPORT_DEFAULTS, saveSetting, WHATSAPP_DEFAULTS } from "@/lib/settings";
import { contentMatches, deleteFile, MEDIA_TYPES, newKey, putFile } from "@/lib/storage";
import { listTemplates, phoneInfo, WhatsAppError } from "@/lib/whatsapp/api";

const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : "Something went wrong." });

export async function saveCompany(input: { id: string; name: string; shortName: string; signature: string; reminderTemplate: string }) {
  await requireAdmin();
  const d = z
    .object({
      id: z.string(),
      name: z.string().trim().min(1).max(120),
      shortName: z.string().trim().min(1).max(20),
      signature: z.string().trim().max(500),
      reminderTemplate: z.string().trim().min(1, "The reminder message can't be empty.").max(4096),
    })
    .parse(input);
  try {
    await db.company.update({ where: { id: d.id }, data: d });
  } catch {
    return { error: "Another company already has this name." };
  }
  refresh();
  return {};
}

export async function uploadLogo(form: FormData) {
  await requireAdmin();
  const id = String(form.get("companyId"));
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Choose an image." };
  const type = MEDIA_TYPES[path.extname(file.name).toLowerCase()];
  const data = new Uint8Array(await file.arrayBuffer());
  if (!type?.startsWith("image/") || !contentMatches(type, data)) return { error: "The logo must be a PNG or JPG image." };
  if (file.size > 1024 * 1024) return { error: "The logo must be 1 MB or smaller." };
  const key = newKey(file.name);
  await putFile(key, data, type);
  const old = await db.company.findUniqueOrThrow({ where: { id }, select: { logoKey: true } });
  await db.company.update({ where: { id }, data: { logoKey: key } });
  if (old.logoKey) await deleteFile(old.logoKey);
  refresh();
  return {};
}

const WhatsAppInput = z.object({
  phoneNumberId: z.string().trim().max(40),
  wabaId: z.string().trim().max(40),
  verifyToken: z.string().trim().max(200),
  accessToken: z.string().trim().max(1000).optional(), // blank keeps the saved one
  appSecret: z.string().trim().max(200).optional(),
  clearAccessToken: z.boolean().optional(),
  clearAppSecret: z.boolean().optional(),
  perSecond: z.number().int().min(1).max(80),
  dailyLimit: z.number().int().min(1).max(1_000_000),
});

export async function saveWhatsApp(input: z.input<typeof WhatsAppInput>) {
  await requireAdmin();
  const d = WhatsAppInput.parse(input);
  try {
    const current = await getSetting("whatsapp", WHATSAPP_DEFAULTS);
    await saveSetting("whatsapp", {
      ...current,
      phoneNumberId: d.phoneNumberId,
      wabaId: d.wabaId,
      verifyToken: d.verifyToken,
      perSecond: d.perSecond,
      dailyLimit: d.dailyLimit,
      accessToken: d.clearAccessToken ? undefined : d.accessToken ? encryptSecret(d.accessToken) : current.accessToken,
      appSecret: d.clearAppSecret ? undefined : d.appSecret ? encryptSecret(d.appSecret) : current.appSecret,
    });
  } catch (e) {
    return fail(e);
  }
  refresh();
  return {};
}

export async function testWhatsApp() {
  await requireAdmin();
  const cfg = await getWhatsAppConfig();
  if (!cfg.ready) return { error: "Add the phone number ID and access token first." };
  try {
    const info = await phoneInfo(cfg);
    return { phone: info.display_phone_number ?? "", name: info.verified_name ?? "", quality: info.quality_rating ?? "" };
  } catch (e) {
    return fail(e instanceof WhatsAppError ? new Error(e.failure.message) : e);
  }
}

/** Copies the templates from WhatsApp Manager; ones deleted there are kept as DELETED for campaign history. */
export async function syncTemplates() {
  await requireAdmin();
  const cfg = await getWhatsAppConfig();
  if (!cfg.accessToken || !cfg.wabaId) return { error: "Add the WhatsApp Business Account ID and access token first." };
  try {
    const remote = await listTemplates(cfg);
    for (const t of remote) {
      const data = { category: t.category, status: t.status, components: t.components as Prisma.InputJsonValue };
      await db.whatsAppTemplate.upsert({ where: { name_language: { name: t.name, language: t.language } }, create: { name: t.name, language: t.language, ...data }, update: data });
    }
    await db.whatsAppTemplate.updateMany({
      where: { NOT: { OR: remote.map((t) => ({ name: t.name, language: t.language })) } },
      data: { status: "DELETED" },
    });
    refresh();
    return { count: remote.length, approved: remote.filter((t) => t.status === "APPROVED").length };
  } catch (e) {
    return fail(e instanceof WhatsAppError ? new Error(e.failure.message) : e);
  }
}

/** Never leave the app without an active admin. */
async function keepAnAdmin(changingId: string, next: { role?: string; active?: boolean }) {
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  const remaining = admins.filter((a) => a.id !== changingId || ((next.role ?? "ADMIN") === "ADMIN" && next.active !== false));
  if (!remaining.length) throw new Error("At least one active admin is needed.");
}

const Password = z.string().min(8, "Passwords need at least 8 characters.").max(200);

export async function createUser(input: { name: string; email: string; password: string; role: "ADMIN" | "STAFF" }) {
  await requireAdmin();
  const p = z.object({ name: z.string().trim().min(1).max(80), email: z.email().transform((e) => e.toLowerCase()), password: Password, role: z.enum(["ADMIN", "STAFF"]) }).safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  if (await db.user.findUnique({ where: { email: p.data.email } })) return { error: "A user with this email already exists." };
  await db.user.create({ data: { name: p.data.name, email: p.data.email, role: p.data.role, passwordHash: await hashPassword(p.data.password) } });
  refresh();
  return {};
}

export async function updateUser(input: { id: string; role?: "ADMIN" | "STAFF"; active?: boolean }) {
  await requireAdmin();
  const d = z.object({ id: z.string(), role: z.enum(["ADMIN", "STAFF"]).optional(), active: z.boolean().optional() }).parse(input);
  try {
    await keepAnAdmin(d.id, d);
  } catch (e) {
    return fail(e);
  }
  await db.user.update({ where: { id: d.id }, data: { role: d.role, active: d.active } });
  if (d.active === false) await db.session.deleteMany({ where: { userId: d.id } });
  refresh();
  return {};
}

export async function resetPassword(input: { id: string; password: string }) {
  await requireAdmin();
  const p = Password.safeParse(input.password);
  if (!p.success) return { error: p.error.issues[0].message };
  await db.user.update({ where: { id: input.id }, data: { passwordHash: await hashPassword(p.data) } });
  await db.session.deleteMany({ where: { userId: input.id } });
  return {};
}

export async function changeOwnPassword(input: { current: string; next: string }) {
  const user = await requireUser();
  const p = Password.safeParse(input.next);
  if (!p.success) return { error: p.error.issues[0].message };
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(input.current, row.passwordHash))) return { error: "The current password is wrong." };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(p.data) } });
  return {};
}

export async function saveImportDefaults(input: { dealerMode: "fill" | "overwrite" | "skip"; outstandingMode: "full" | "partial" }) {
  await requireAdmin();
  const d = z.object({ dealerMode: z.enum(["fill", "overwrite", "skip"]), outstandingMode: z.enum(["full", "partial"]) }).parse(input);
  await saveSetting("import", { ...(await getSetting("import", IMPORT_DEFAULTS)), ...d });
  refresh();
  return {};
}

export async function forgetSheet(key: string) {
  await requireAdmin();
  const settings = await getSetting("import", IMPORT_DEFAULTS);
  delete settings.sheets[key];
  await saveSetting("import", settings);
  refresh();
}
