"use client";

import { History, Images, LayoutDashboard, Megaphone, Menu, Settings, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { Sheet } from "./ui/dialog";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dealers", label: "Dealers", icon: Users },
  { href: "/reminders", label: "Payment Reminders", icon: Wallet },
  { href: "/marketing", label: "WhatsApp Marketing", icon: Megaphone },
  { href: "/campaigns", label: "Campaign History", icon: History },
  { href: "/media", label: "Media Library", icon: Images },
  { href: "/settings", label: "Settings", icon: Settings },
];

function ActiveNav({ onNavigate }: { onNavigate?: () => void }) {
  return <Nav pathname={usePathname()} onNavigate={onNavigate} />;
}

function Nav({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  return (
    <nav className="grid gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname !== null && (href === "/" ? pathname === "/" : pathname.startsWith(href));
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] font-medium transition-colors",
              active ? "bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900",
            )}
          >
            <Icon className={cn("size-4", active ? "text-zinc-900" : "text-zinc-400")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ switcher, userMenu, children }: { switcher: React.ReactNode; userMenu: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-5 p-3">
      <div className="hidden px-2 pt-1 lg:block">
        <Logo />
      </div>
      {switcher}
      {/* The URL is request data: the links prerender, the highlight streams in. */}
      <Suspense fallback={<Nav pathname={null} />}>
        <ActiveNav onNavigate={onNavigate} />
      </Suspense>
      <div className="mt-auto">{userMenu}</div>
    </div>
  );
  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-zinc-200 bg-zinc-50 lg:block">{sidebar()}</aside>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-zinc-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="-ml-1 rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <Logo />
      </header>
      <Sheet open={open} onOpenChange={setOpen} side="left" title="Menu" className="bg-zinc-50">
        {sidebar(() => setOpen(false))}
      </Sheet>
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
