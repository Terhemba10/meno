import clsx from "clsx";

export type MenoState = "watching" | "waiting" | "paused";

const dot: Record<MenoState, { cls: string; label: string }> = {
  watching: { cls: "bg-ok-dot", label: "Watching fares" },
  waiting: { cls: "bg-wait-dot", label: "Waiting for you" },
  paused: { cls: "bg-idle-dot", label: "Paused" },
};

/** Meno mark: a plane path inside a rounded square, drawn with currentColor. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={clsx("size-8", className)}>
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path
        d="M8 21.5 L24 11.5 M24 11.5 L19.2 11.2 M24 11.5 L22.4 16"
        stroke="var(--accent-fg)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="8" cy="21.5" r="2" fill="var(--accent-fg)" />
    </svg>
  );
}

export function Logo({ state, className, tone = "sidebar" }: { state?: MenoState; className?: string; tone?: "sidebar" | "page" }) {
  return (
    <div className={clsx("flex items-center gap-2", className)}>
      <LogoMark />
      <span className={clsx("text-lg font-semibold tracking-tight", tone === "sidebar" ? "text-sidebar-fg" : "text-fg")}>Meno</span>
      {state && (
        <span className="ml-1 inline-flex items-center gap-1.5" title={dot[state].label}>
          <span className={clsx("size-2.5 rounded-full", dot[state].cls)} aria-hidden />
          <span className="sr-only">{dot[state].label}</span>
        </span>
      )}
    </div>
  );
}
