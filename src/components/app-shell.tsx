"use client";

import { History, Images, Send, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

const NAV = [
  { href: "/", label: "Send", icon: Send },
  { href: "/dealers", label: "Dealers", icon: Users },
  { href: "/media", label: "Files", icon: Images },
  { href: "/campaigns", label: "History", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
];

const isActive = (pathname: string | null, href: string) => pathname !== null && (href === "/" ? pathname === "/" : pathname.startsWith(href));

function SideNav({ pathname }: { pathname: string | null }) {
  return (
    <nav className="grid gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors",
              active ? "bg-brand-soft text-brand-dark" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
            )}
          >
            <Icon className="size-[18px]" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function TabBar({ pathname }: { pathname: string | null }) {
  return (
    <nav className="grid grid-cols-5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium", active ? "text-brand" : "text-zinc-500")}
          >
            <Icon className={cn("size-[22px]", active && "stroke-[2.25]")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveSideNav() {
  return <SideNav pathname={usePathname()} />;
}
function ActiveTabBar() {
  return <TabBar pathname={usePathname()} />;
}

/** Sidebar on computers, a bottom tab bar on phones. */
export function AppShell({ userMenu, children }: { userMenu: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-6 border-r border-line bg-white p-4 lg:flex">
        <div className="px-2 pt-1">
          <Logo />
        </div>
        {/* The URL is request data: the links prerender, the highlight streams in. */}
        <Suspense fallback={<SideNav pathname={null} />}>
          <ActiveSideNav />
        </Suspense>
        <div className="mt-auto">{userMenu}</div>
      </aside>
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">{children}</main>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <Suspense fallback={<TabBar pathname={null} />}>
          <ActiveTabBar />
        </Suspense>
      </div>
    </div>
  );
}
