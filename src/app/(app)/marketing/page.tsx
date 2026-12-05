import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { companiesAndCategories, locationOptions } from "@/lib/dealer-query";
import { getCompanyFilter, getWhatsAppConfig } from "@/lib/settings";
import { CampaignBuilder } from "./campaign-builder";

export const metadata = { title: "WhatsApp Marketing" };

export default function MarketingPage() {
  return (
    <>
      <PageHeader title="WhatsApp Marketing" description="Pick dealers by company, category, type and location, then send a message with price lists or product images." />
      <Suspense fallback={<PageSkeleton title="" rows={4} />}>
        <Builder />
      </Suspense>
    </>
  );
}

async function Builder() {
  await requireUser();
  const [{ companies, categories }, cities, areas, states, wa, templates, media, companyId] = await Promise.all([
    companiesAndCategories(),
    locationOptions("city"),
    locationOptions("area"),
    locationOptions("state"),
    getWhatsAppConfig(),
    db.whatsAppTemplate.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, language: true, category: true, components: true } }),
    db.mediaFile.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, title: true, mimeType: true, size: true, companyId: true, categoryId: true } }),
    getCompanyFilter(),
  ]);
  return (
    <CampaignBuilder
      companies={companies}
      categories={categories}
      locations={{ cities, areas, states }}
      apiReady={wa.ready}
      templates={templates}
      media={media}
      defaultCompany={companyId ?? ""}
    />
  );
}
