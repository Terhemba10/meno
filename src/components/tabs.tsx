"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";

export type TabDef = { key: string; label: ReactNode; count?: number; content: ReactNode };

/** Accessible tabs (arrow keys, Home/End). */
export function Tabs({ tabs, initial, label }: { tabs: TabDef[]; initial?: string; label: string }) {
  const id = useId();
  const [active, setActive] = useState(initial ?? tabs[0]?.key);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function move(i: number) {
    const n = (i + tabs.length) % tabs.length;
    setActive(tabs[n].key);
    refs.current[n]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t, i) => {
          const on = t.key === active;
          return (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              id={`${id}-tab-${t.key}`}
              aria-selected={on}
              aria-controls={`${id}-panel-${t.key}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(t.key)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") move(i + 1);
                if (e.key === "ArrowLeft") move(i - 1);
                if (e.key === "Home") move(0);
                if (e.key === "End") move(tabs.length - 1);
              }}
              className={clsx(
                "-mb-px inline-flex min-h-10 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium",
                on ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
              )}
            >
              {t.label}
              {t.count !== undefined && <span className="rounded-full bg-surface-2 px-1.5 text-xs">{t.count}</span>}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${id}-panel-${t.key}`} aria-labelledby={`${id}-tab-${t.key}`} hidden={t.key !== active} className="pt-6">
          {t.content}
        </div>
      ))}
    </div>
  );
}
