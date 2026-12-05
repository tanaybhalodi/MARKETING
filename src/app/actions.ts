"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { db } from "@/lib/db";

// shortcut: failed-login counter lives in this process, so it resets on restart and is per server; move it to the database if you run several app servers.
const failures = new Map<string, { count: number; since: number }>();
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
let dummyHash: Promise<string> | undefined;

export async function login(_: { error?: string } | undefined, form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const key = `${ip}|${email}`;
  const prev = failures.get(key);
  const recent = prev && Date.now() - prev.since < WINDOW_MS ? prev : undefined;
  if (recent && recent.count >= MAX_FAILURES) return { error: "Too many failed attempts. Try again in 15 minutes." };

  const user = email ? await db.user.findUnique({ where: { email } }) : null;
  // Hash even when the email is unknown so response time does not reveal which emails exist.
  const valid = await verifyPassword(password, user?.passwordHash ?? (await (dummyHash ??= hashPassword("x"))));
  if (!user || !user.active || !valid) {
    failures.set(key, { count: (recent?.count ?? 0) + 1, since: recent?.since ?? Date.now() });
    return { error: "Wrong email or password." };
  }
  failures.delete(key);
  await createSession(user.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** The global company switcher. Setting a cookie in an action re-renders the current page. */
export async function setCompanyFilter(companyId: string) {
  (await cookies()).set("company", companyId || "all", { path: "/", sameSite: "lax", maxAge: 365 * 24 * 3600 });
}
