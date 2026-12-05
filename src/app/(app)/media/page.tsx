import { Suspense } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { PageSkeleton } from "@/components/page";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { categoryWithChildren, companiesAndCategories, param } from "@/lib/dealer-query";
import { getCompanyFilter } from "@/lib/settings";
import { MediaLibrary } from "./media-library";

export const metadata = { title: "Media Library" };

const TYPES: Record<string, Prisma.MediaFileWhereInput> = {
  image: { mimeType: { startsWith: "image/" } },
  pdf: { mimeType: "application/pdf" },
  excel: { mimeType: { in: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "text/csv"] } },
};

export default function MediaPage({ searchParams }: PageProps<"/media">) {
  return (
    <Suspense fallback={<PageSkeleton title="Media Library" />}>
      <Media searchParams={searchParams} />
    </Suspense>
  );
}

async function Media({ searchParams }: Pick<PageProps<"/media">, "searchParams">) {
  await requireUser();
  const sp = await searchParams;
  const companyId = await getCompanyFilter();
  const q = param(sp, "q");
  const type = param(sp, "type");
  const categoryId = param(sp, "category");
  const and: Prisma.MediaFileWhereInput[] = [];
  // A company view shows that company's files plus files shared by all companies.
  if (companyId) and.push({ OR: [{ companyId }, { companyId: null }] });
  if (categoryId) and.push({ categoryId: { in: await categoryWithChildren(categoryId) } });
  if (type && TYPES[type]) and.push(TYPES[type]);
  if (q) and.push({ OR: [{ title: { contains: q, mode: "insensitive" } }, { fileName: { contains: q, mode: "insensitive" } }] });
  const [files, { companies, categories }] = await Promise.all([
    db.mediaFile.findMany({ where: { AND: and }, orderBy: { createdAt: "desc" }, take: 500, include: { _count: { select: { campaigns: true } } } }),
    companiesAndCategories(),
  ]);
  return (
    <MediaLibrary
      files={files.map(({ _count, ...f }) => ({ ...f, campaignCount: _count.campaigns }))}
      companies={companies}
      categories={categories}
      companyFilter={companyId ?? ""}
      filtered={and.length > 0}
    />
  );
}
