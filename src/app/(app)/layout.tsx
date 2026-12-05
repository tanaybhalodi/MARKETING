import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { CompanySwitcher } from "@/components/company-switcher";
import { Skeleton } from "@/components/ui/misc";
import { UserMenu } from "@/components/user-menu";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCompanyFilter } from "@/lib/settings";

async function Switcher() {
  await requireUser();
  const [value, companies] = await Promise.all([
    getCompanyFilter(),
    db.company.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  return <CompanySwitcher value={value ?? ""} companies={companies} />;
}

async function User() {
  const user = await requireUser();
  return <UserMenu name={user.name} email={user.email} role={user.role} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      switcher={
        <Suspense fallback={<Skeleton className="h-[52px] w-full" />}>
          <Switcher />
        </Suspense>
      }
      userMenu={
        <Suspense fallback={<Skeleton className="h-12 w-full" />}>
          <User />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
