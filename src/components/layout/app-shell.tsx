"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LogOut, Plus, ReceiptText, UserRound, UsersRound, WalletCards } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Logo } from "./brand";

const NAV = [
  { href: "/dashboard", label: "Beranda", icon: Home, match: ["/dashboard"] },
  { href: "/groups", label: "Kegiatan", icon: UsersRound, match: ["/groups", "/events", "/transactions", "/join"] },
  { href: "/settlements", label: "Tagihan", icon: ReceiptText, match: ["/settlements"] },
  { href: "/settings", label: "Profil", icon: UserRound, match: ["/settings", "/profile"] },
];

function isActive(pathname: string, match: string[]) {
  return match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

export function AppShell({
  children,
  user,
  pendingCount,
}: {
  children: ReactNode;
  user: { id: string; name: string; email: string; anonymous: boolean };
  pendingCount: number;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Lewati ke konten
      </a>

      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="px-6 py-6">
          <Link href="/dashboard" aria-label="Beranda">
            <Logo />
          </Link>
        </div>
        <div className="px-4">
          <Link
            href="/events/new"
            className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-medium text-white transition-colors hover:bg-[#33322d]"
          >
            <Plus className="size-4" aria-hidden /> Kegiatan baru
          </Link>
        </div>
        <nav aria-label="Navigasi utama" className="mt-6 flex-1 space-y-1 px-3">
          {NAV.map((item) => {
            const active = isActive(pathname, item.match);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                  active ? "bg-ink/[0.06] font-medium text-ink" : "text-ink-soft hover:bg-ink/[0.04] hover:text-ink",
                )}
              >
                <Icon className={cn("size-[18px]", active ? "text-ink" : "text-muted")} strokeWidth={1.75} aria-hidden />
                {item.label}
                {item.href === "/settlements" && pendingCount > 0 ? (
                  <span className="tabular ml-auto rounded-[5px] bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                    {pendingCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
          <Link
            href="/profile/payment-methods"
            aria-current={pathname.startsWith("/profile") ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors",
              pathname.startsWith("/profile")
                ? "bg-ink/[0.06] font-medium text-ink"
                : "text-ink-soft hover:bg-ink/[0.04] hover:text-ink",
            )}
          >
            <WalletCards
              className={cn("size-[18px]", pathname.startsWith("/profile") ? "text-ink" : "text-muted")}
              strokeWidth={1.75}
              aria-hidden
            />
            Rekening & QRIS
          </Link>
        </nav>
        <div className="border-t border-line p-4">
          <div className="flex items-center gap-3">
            <Avatar id={user.id} name={user.name} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.anonymous ? "Tersimpan di browser ini" : user.email}</div>
            </div>
            {user.anonymous ? null : (
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                aria-label="Keluar"
                className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
              >
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
            )}
          </div>
        </div>
      </aside>

      {/* Header mobile */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line/60 bg-canvas/85 px-4 backdrop-blur-md lg:hidden">
        <Link href="/dashboard" aria-label="Beranda">
          <Logo />
        </Link>
        <Link href="/settings" aria-label="Profil" className="rounded-md">
          <Avatar id={user.id} name={user.name} size="sm" />
        </Link>
      </header>

      <main id="main" className="px-4 pb-32 pt-5 sm:px-6 lg:ml-64 lg:px-10 lg:pb-16 lg:pt-10">
        <div className="mx-auto max-w-4xl">{children}</div>
      </main>

      {/* Navigasi bawah mobile */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "var(--safe-bottom)" }}
      >
        <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
          {NAV.map((item) => {
            const active = isActive(pathname, item.match);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-1 text-[11px] transition-colors",
                    active ? "font-medium text-ink" : "text-muted",
                  )}
                >
                  {active ? <span className="absolute inset-x-6 top-0 h-0.5 rounded-b bg-ink" aria-hidden /> : null}
                  <Icon className="size-5" strokeWidth={active ? 2 : 1.75} aria-hidden />
                  {item.label}
                  {item.href === "/settlements" && pendingCount > 0 ? (
                    <span className="tabular absolute right-[24%] top-2 flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-coral-500 px-1 text-[10px] font-medium text-white">
                      {pendingCount}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
