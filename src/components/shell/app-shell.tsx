"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Menu, RefreshCw, X } from "lucide-react";
import { Sidebar, type ProfileInfo } from "./sidebar";
import { ThemeAccountSync, ThemeToggle } from "@/components/theme";
import { checkFaresNowAction, saveThemeAction, updateSettingsAction } from "@/app/(app)/actions";
import { useRouter } from "next/navigation";
import { titleFor } from "@/lib/nav";
import { SiteFooter } from "@/components/site-footer";
import { isOldPage } from "@/lib/stale";
import type { MenoState } from "@/components/logo";

export function AppShell({
  children,
  state,
  approvals,
  unread,
  profile,
  accountTheme,
  accountTz,
}: {
  children: ReactNode;
  accountTheme: string;
  accountTz: string;
  state: MenoState;
  approvals: number;
  unread: number;
  profile: ProfileInfo;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState("");
  const menuBtn = useRef<HTMLButtonElement>(null);

  // New accounts start on UTC: adopt the browser time zone once, so the 21:00 summary is the user's own 21:00.
  useEffect(() => {
    if (accountTz !== "UTC") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== "UTC") void updateSettingsAction({ timezone: tz });
  }, [accountTz]);

  // close the mobile drawer on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuBtn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const router = useRouter();
  function checkNow() {
    setChecking(true);
    setMsg("");
    checkFaresNowAction()
      .then((r) => setMsg(`${r.mode === "mock" ? "MOCK run (no payment made): " : ""}${r.summary}`))
      .catch((e) => setMsg(isOldPage(e) ? "Meno was updated. Reload this page, then try again. Nothing was started." : "Couldn't run the check. Look at Activity before you try again."))
      .finally(() => {
        setChecking(false);
        router.refresh();
      });
  }

  const title = titleFor(pathname);

  return (
    <div className="min-h-dvh">
      <ThemeAccountSync accountTheme={accountTheme} save={saveThemeAction} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">
        Skip to content
      </a>

      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">
        <Sidebar state={state} approvals={approvals} profile={profile} />
      </aside>

      {/* mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-overlay" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            <Sidebar state={state} approvals={approvals} profile={profile} onNavigate={() => setOpen(false)} />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="absolute right-2 top-3 grid size-10 place-items-center rounded-lg text-sidebar-fg hover:bg-sidebar-hover"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-1 border-b sm:gap-2 border-border bg-bg/90 px-4 backdrop-blur sm:px-6">
          <button
            ref={menuBtn}
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            className="grid size-10 place-items-center rounded-lg hover:bg-surface-2 lg:hidden"
          >
            <Menu aria-hidden className="size-5" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold sm:text-xl">{title}</h1>

          <ThemeToggle />
          <Link
            href="/activity?tab=notifications"
            aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            className="relative grid size-10 place-items-center rounded-lg hover:bg-surface-2"
          >
            <Bell aria-hidden className="size-5" />
            {unread > 0 && <span aria-hidden className="absolute right-2 top-2 size-2.5 rounded-full bg-bad-dot ring-2 ring-bg" />}
          </Link>
          <button
            type="button"
            onClick={checkNow}
            disabled={checking || state === "paused"}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60 sm:px-4"
          >
            <RefreshCw aria-hidden className={checking ? "size-4 animate-spin" : "size-4"} />
            <span className="hidden sm:inline">{checking ? "Checking…" : "Check fares now"}</span>
            <span className="sm:hidden">{checking ? "…" : "Check"}</span>
          </button>
        </header>

        <div aria-live="polite" className="px-4 sm:px-6">
          {msg && (
            <p className="mt-4 rounded-lg border border-wait-dot/40 bg-wait-bg px-4 py-2 text-sm text-wait-fg">{msg}</p>
          )}
        </div>

        <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          {children}
        </main>
        <SiteFooter className="border-t border-border" />
      </div>
    </div>
  );
}
