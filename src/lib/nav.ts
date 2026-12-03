import {
Banknote,   Activity,
  BadgeCheck,
  CalendarCheck,
  CheckCircle2,
  LayoutDashboard,
  LineChart,
  Plane,
  Settings,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  title: string;
  icon: LucideIcon;
  badge?: "approvals";
};

export const NAV: NavItem[] = [
  { href: "/", label: "Overview", title: "Overview", icon: LayoutDashboard },
  { href: "/trips", label: "Trips", title: "Trips", icon: Plane },
  { href: "/fare-watch", label: "Fare watch", title: "Fare watch", icon: LineChart },
  { href: "/bookings", label: "Bookings", title: "Bookings", icon: CalendarCheck },
  { href: "/approvals", label: "Approvals", title: "Approvals", icon: CheckCircle2, badge: "approvals" },
  { href: "/my-id", label: "My ID", title: "My ID", icon: BadgeCheck },
  { href: "/activity", label: "Activity", title: "Activity", icon: Activity },
  { href: "/spending-rules", label: "Spending rules", title: "Spending rules", icon: ShieldCheck },
  { href: "/pay-nigeria", label: "Pay in Nigeria", title: "Pay in Nigeria", icon: Banknote },
  { href: "/wallet", label: "Wallet", title: "Wallet", icon: Wallet },
];

export const SETTINGS_NAV: NavItem = { href: "/settings", label: "Settings", title: "Settings", icon: Settings };

export function titleFor(pathname: string): string {
  if (pathname === "/trips/new") return "New trip";
  if (/^\/trips\/[^/]+\/edit$/.test(pathname)) return "Edit trip";
  if (pathname === "/get-started") return "Get started";
  const all = [...NAV, SETTINGS_NAV];
  const hit = all
    .filter((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return hit?.title ?? "Meno";
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}
