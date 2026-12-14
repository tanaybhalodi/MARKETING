import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Skeleton } from "@/components/ui/misc";
import { UserMenu } from "@/components/user-menu";
import { requireUser } from "@/lib/auth";

async function User() {
  const user = await requireUser();
  return <UserMenu name={user.name} email={user.email} role={user.role} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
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
