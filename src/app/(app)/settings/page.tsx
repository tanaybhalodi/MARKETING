import { headers } from "next/headers";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { param } from "@/lib/dealer-query";
import { getSetting, getWhatsAppConfig, IMPORT_DEFAULTS } from "@/lib/settings";
import { templateInfo } from "@/lib/whatsapp/templates";
import { AccountSettings, SettingsTabs } from "./settings-forms";

export const metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <Suspense fallback={<PageSkeleton title="Settings" rows={5} />}>
      <Settings searchParams={searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  const user = await requireUser();
  if (user.role !== "ADMIN") {
    return (
      <>
        <PageHeader title="Settings" description="Only an admin can change company, WhatsApp and user settings." />
        <AccountSettings />
      </>
    );
  }
  const sp = await searchParams;
  const h = await headers();
  const origin = process.env.APP_URL?.replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const [companies, wa, templates, users, imports] = await Promise.all([
    db.company.findMany({ orderBy: { sortOrder: "asc" } }),
    getWhatsAppConfig(),
    db.whatsAppTemplate.findMany({ orderBy: [{ status: "asc" }, { name: "asc" }] }),
    db.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, role: true, active: true, createdAt: true } }),
    getSetting("import", IMPORT_DEFAULTS),
  ]);
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsTabs
        tab={param(sp, "tab") ?? "companies"}
        me={user.id}
        companies={companies.map((c) => ({ id: c.id, name: c.name, shortName: c.shortName, signature: c.signature, reminderTemplate: c.reminderTemplate, hasLogo: !!c.logoKey, logoVersion: c.logoKey ?? "" }))}
        whatsapp={{
          phoneNumberId: wa.phoneNumberId,
          wabaId: wa.wabaId,
          verifyToken: wa.verifyToken,
          perSecond: wa.perSecond,
          dailyLimit: wa.dailyLimit,
          accessTokenSource: wa.accessTokenSource,
          appSecretSource: wa.appSecretSource,
          envLocked: {
            phoneNumberId: !!process.env.WHATSAPP_PHONE_NUMBER_ID,
            wabaId: !!process.env.WHATSAPP_WABA_ID,
            verifyToken: !!process.env.WHATSAPP_VERIFY_TOKEN,
          },
          canSaveSecrets: !!process.env.SECRET_KEY,
          webhookUrl: `${origin}/api/webhooks/whatsapp`,
          ready: wa.ready,
        }}
        templates={templates.map((t) => {
          const info = templateInfo(t.components);
          return { id: t.id, name: t.name, language: t.language, category: t.category, status: t.status, vars: info.vars.length, header: info.headerFormat, unsupported: info.unsupported, syncedAt: t.syncedAt };
        })}
        users={users}
        imports={{ dealerMode: imports.dealerMode, outstandingMode: imports.outstandingMode, sheets: Object.entries(imports.sheets).map(([key, v]) => ({ key, mapping: v.mapping, companyId: v.companyId ?? null })) }}
      />
    </>
  );
}
