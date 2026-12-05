import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSetting, IMPORT_DEFAULTS } from "@/lib/settings";
import { OutstandingImport } from "./outstanding-import";

export const metadata = { title: "Import outstanding" };

export default function OutstandingImportPage() {
  return (
    <>
      <PageHeader
        title="Import outstanding"
        description="Upload the ledger (debtors) workbook. Each sheet is imported for its own company, so balances of different companies are never mixed."
        actions={
          <Button variant="ghost" asChild>
            <Link href="/reminders">
              <ChevronLeft /> Payment reminders
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-48 rounded-xl" />}>
        <Loader />
      </Suspense>
    </>
  );
}

async function Loader() {
  await requireUser();
  const [companies, settings] = await Promise.all([
    db.company.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, shortName: true } }),
    getSetting("import", IMPORT_DEFAULTS),
  ]);
  const saved = Object.fromEntries(Object.entries(settings.sheets).flatMap(([k, v]) => (k.startsWith("outstanding:") ? [[k.slice(12), v]] : [])));
  return <OutstandingImport companies={companies} saved={saved} defaultMode={settings.outstandingMode} />;
}
