import Link from "next/link";
import clsx from "clsx";
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  FlaskConical,
  Lock,
  PauseCircle,
  Sparkles,
  XCircle,
  FileCheck2,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/* ---------- Buttons ---------- */
type Variant = "primary" | "secondary" | "ghost" | "danger";
const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-10 px-4 whitespace-nowrap";
const btnVariant: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "bg-surface text-fg border border-border hover:bg-surface-2",
  ghost: "text-fg hover:bg-surface-2",
  danger: "bg-bad-bg text-bad-fg border border-bad-dot/40 hover:bg-bad-bg/70",
};

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={clsx(btnBase, btnVariant[variant], className)} {...p} />;
}

export function LinkButton({
  variant = "primary",
  className,
  ...p
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={clsx(btnBase, btnVariant[variant], className)} {...p} />;
}

/* ---------- Card ---------- */
export function Card({ className, ...p }: ComponentProps<"section">) {
  return <section className={clsx("rounded-xl border border-border bg-surface p-4 sm:p-6", className)} {...p} />;
}

export function CardHeader({ title, action, sub }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {sub && <p className="text-sm text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/* ---------- Status (colour + icon + label, always) ---------- */
export type Tone = "watch" | "wait" | "ok" | "bad" | "idle" | "accent";
const toneCls: Record<Tone, string> = {
  watch: "bg-watch-bg text-watch-fg",
  wait: "bg-wait-bg text-wait-fg",
  ok: "bg-ok-bg text-ok-fg",
  bad: "bg-bad-bg text-bad-fg",
  idle: "bg-idle-bg text-idle-fg",
  accent: "bg-accent-soft text-accent-soft-fg",
};

export function Badge({ tone = "idle", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", toneCls[tone], className)}>
      {Icon && <Icon aria-hidden className="size-3.5" />}
      {children}
    </span>
  );
}

export type StatusKey =
  | "watching"
  | "approval"
  | "booked"
  | "blocked"
  | "paused"
  | "denied"
  | "prepared"
  | "approved"
  | "great-deal";
const STATUS: Record<StatusKey, { tone: Tone; icon: LucideIcon; label: string }> = {
  watching: { tone: "watch", icon: Eye, label: "Watching" },
  approval: { tone: "wait", icon: Clock, label: "Needs approval" },
  booked: { tone: "ok", icon: CheckCircle2, label: "Booked" },
  blocked: { tone: "bad", icon: Ban, label: "Blocked" },
  paused: { tone: "idle", icon: PauseCircle, label: "Paused" },
  denied: { tone: "idle", icon: XCircle, label: "Denied" },
  prepared: { tone: "watch", icon: FileCheck2, label: "Prepared" },
  approved: { tone: "ok", icon: ThumbsUp, label: "Approved" },
  "great-deal": { tone: "accent", icon: Sparkles, label: "Great deal" },
};

export function StatusBadge({ status, label }: { status: StatusKey; label?: string }) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {label ?? s.label}
    </Badge>
  );
}

/* ---------- Labels ---------- */
export function SampleBadge() {
  return (
    <Badge tone="idle" icon={FlaskConical} className="border border-dashed border-border">
      Sample data
    </Badge>
  );
}

export function MockBadge({ what }: { what?: string }) {
  return (
    <Badge tone="wait" icon={FlaskConical}>
      MOCK{what ? ` · ${what}` : ""}
    </Badge>
  );
}

export function TrustBadge({ className }: { className?: string }) {
  return (
    <p className={clsx("inline-flex items-center gap-2 text-sm text-muted", className)}>
      <Lock aria-hidden className="size-4" />
      Meno never sees your card or password
    </p>
  );
}

/* ---------- Stat ---------- */
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <p className={clsx("text-2xl font-semibold tracking-tight", tone === "bad" && "text-bad-fg", tone === "ok" && "text-ok-fg", tone === "wait" && "text-wait-fg")}>
        {value}
      </p>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

/* ---------- Meter ---------- */
export function Meter({ value, max, label, tone = "watch" }: { value: number; max: number; label: string; tone?: Tone }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const bar = { watch: "bg-watch-dot", wait: "bg-wait-dot", ok: "bg-ok-dot", bad: "bg-bad-dot", idle: "bg-idle-dot", accent: "bg-accent" }[tone];
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
      <div className={clsx("h-full rounded-full", bar)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ---------- Empty / skeleton ---------- */
export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface px-6 py-12 text-center">
      <span className="mb-2 grid size-12 place-items-center rounded-full bg-accent-soft text-accent-soft-fg">
        <Icon aria-hidden className="size-6" />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("animate-pulse rounded-md bg-skeleton", className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-border bg-surface p-6">
            <Skeleton className="mb-3 h-4 w-24" />
            <Skeleton className="h-7 w-32" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-border bg-surface p-6">
        <Skeleton className="mb-4 h-5 w-40" />
        <Skeleton className="mb-2 h-4 w-full" />
        <Skeleton className="mb-2 h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

/* ---------- Page intro ---------- */
export function PageIntro({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
      <p className="max-w-2xl text-sm text-muted">{children}</p>
      {right}
    </div>
  );
}
