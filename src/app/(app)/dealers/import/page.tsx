import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { companiesAndCategories } from "@/lib/dealer-query";
import { getSetting, IMPORT_DEFAULTS } from "@/lib/settings";
import { DealerImport } from "./dealer-import";

export const metadata = { title: "Import dealers" };

export default function DealerImportPage() {
  return (
    <>
      <PageHeader
        title="Import dealers"
        description="Add or update dealers from your dealer and market dealer Excel sheets. The mobile number identifies each dealer, so nobody is added twice."
        actions={
          <Button variant="ghost" asChild>
            <Link href="/dealers">
              <ChevronLeft /> Dealers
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
  const [{ companies, categories }, settings] = await Promise.all([companiesAndCategories(), getSetting("import", IMPORT_DEFAULTS)]);
  const saved = Object.fromEntries(Object.entries(settings.sheets).flatMap(([k, v]) => (k.startsWith("dealers:") ? [[k.slice(8), v]] : [])));
  return <DealerImport companies={companies} categories={categories} saved={saved} defaultMode={settings.dealerMode} />;
}
