import clsx from "clsx";

export type MenoState = "watching" | "waiting" | "paused";

const dot: Record<MenoState, { cls: string; label: string }> = {
  watching: { cls: "bg-ok-dot", label: "Watching fares" },
  waiting: { cls: "bg-wait-dot", label: "Waiting for you" },
  paused: { cls: "bg-idle-dot", label: "Paused" },
};

/** The Meno icon: a fare line that turns into a plane, in a navy square (same in light and dark). */
export function LogoMark({ className, alt = "" }: { className?: string; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a tiny SVG needs no image optimiser
  return <img src="/meno-logo.svg" width={32} height={32} alt={alt} className={clsx("block size-7 shrink-0 sm:size-8", className)} />;
}

export function Logo({ state, className, tone = "sidebar" }: { state?: MenoState; className?: string; tone?: "sidebar" | "page" }) {
  return (
    <div className={clsx("flex items-center gap-2.5", className)}>
      <LogoMark alt="Meno" />
      <span aria-hidden className={clsx("text-xl font-bold leading-none tracking-[-0.02em]", tone === "sidebar" ? "text-sidebar-fg" : "text-fg")}>Meno</span>
      {state && (
        <span className="ml-1 inline-flex items-center gap-1.5" title={dot[state].label}>
          <span className={clsx("size-2.5 rounded-full", dot[state].cls)} aria-hidden />
          <span className="sr-only">{dot[state].label}</span>
        </span>
      )}
    </div>
  );
}
