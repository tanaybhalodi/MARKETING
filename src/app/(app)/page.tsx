import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/page";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { locationOptions } from "@/lib/dealer-query";
import { getWhatsAppConfig } from "@/lib/settings";
import { SendScreen } from "./_send/send-screen";

export const metadata = { title: "Send" };

export default function SendPage() {
  return (
    <>
      <PageHeader title="Send a message" description="Choose dealers, write your message and send it on WhatsApp." />
      <Suspense fallback={<PageSkeleton title="" rows={4} />}>
        <Loader />
      </Suspense>
    </>
  );
}

async function Loader() {
  await requireUser();
  const [companies, categories, cities, wa, templates, media] = await Promise.all([
    db.company.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, shortName: true, signature: true } }),
    db.productCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    locationOptions("city"),
    getWhatsAppConfig(),
    db.whatsAppTemplate.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, language: true, category: true, components: true } }),
    db.mediaFile.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, title: true, mimeType: true, companyId: true, categoryId: true } }),
  ]);
  return <SendScreen companies={companies} categories={categories} cities={cities} apiReady={wa.ready} templates={templates} media={media} />;
}
