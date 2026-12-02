"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { BadgeCheck, LogOut, Fingerprint } from "lucide-react";
import { NAV, SETTINGS_NAV, isActive, type NavItem } from "@/lib/nav";
import { Logo, type MenoState } from "@/components/logo";
import { shortHash } from "@/lib/format";
import { signOutAction } from "@/app/(auth)/actions";
import { ERC8004_AGENT_ID, ERC8004_REGISTER_TX } from "@/lib/celo";

export type ProfileInfo = {
  name: string;
  email: string;
  verifiedHuman: boolean;
  selfAgentId?: string;
  erc8004Registered: boolean;
};

function NavLink({ item, pathname, count, onNavigate }: { item: NavItem; pathname: string; count?: number; onNavigate?: () => void }) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium",
        active ? "bg-sidebar-active text-sidebar-fg" : "text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-fg",
      )}
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      <span className="flex-1">{item.label}</span>
      {count ? (
        <span className="grid min-w-5 place-items-center rounded-full bg-count-bg px-1.5 text-xs font-semibold text-count-fg" aria-label={`${count} pending`}>
          {count}
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({
  state,
  approvals,
  profile,
  onNavigate,
}: {
  state: MenoState;
  approvals: number;
  profile: ProfileInfo;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-fg">
      <div className="flex h-16 items-center px-4">
        <Link href="/" onClick={onNavigate} className="rounded-lg" aria-label="Meno overview">
          <Logo state={state} />
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {NAV.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} count={item.badge === "approvals" ? approvals : undefined} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="space-y-1 border-t border-sidebar-border px-3 py-3">
        <NavLink item={SETTINGS_NAV} pathname={pathname} onNavigate={onNavigate} />
      </div>

      <div className="border-t border-sidebar-border p-4">
        <p className="truncate text-sm font-semibold">{profile.name}</p>
        <p className="truncate text-sm text-sidebar-muted">{profile.email}</p>
        <ul className="mt-2 space-y-1 text-xs">
          <li className="flex items-center gap-1.5">
            <BadgeCheck aria-hidden className={clsx("size-4", profile.verifiedHuman ? "text-ok-dot" : "text-sidebar-muted")} />
            {profile.verifiedHuman ? (
              <span>
                Verified human ✓{" "}
                {profile.selfAgentId && <span className="font-mono text-sidebar-muted">{shortHash(profile.selfAgentId)}</span>}
              </span>
            ) : (
              <span className="text-sidebar-muted">Unverified owner</span>
            )}
          </li>
          <li className="flex items-center gap-1.5">
            <Fingerprint aria-hidden className={clsx("size-4", profile.erc8004Registered ? "text-ok-dot" : "text-sidebar-muted")} />
            {profile.erc8004Registered ? (
              <a
                href={`https://celoscan.io/tx/${ERC8004_REGISTER_TX}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-6 items-center hover:underline"
                title="Meno's ERC-8004 registration on Celo (Celoscan)"
              >
                Meno · ERC-8004 #{ERC8004_AGENT_ID} ✓
              </a>
            ) : (
              <span className="text-sidebar-muted">Meno · ERC-8004 not registered yet</span>
            )}
          </li>
        </ul>
        <form action={signOutAction}>
          <button
            type="submit"
            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-fg"
          >
            <LogOut aria-hidden className="size-4" /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
