"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import clsx from "clsx";
import { MapPin, Building2 } from "lucide-react";
import { searchAirports, type Airport } from "@/lib/sample-airports";

export const inputCls =
  "w-full min-h-10 rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-ring";

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={clsx(inputCls, className)} {...p} />;
}

export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select className={clsx(inputCls, className)} {...p} />;
}

export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors", checked ? "bg-accent" : "bg-surface-2 ring-1 ring-inset ring-border")}
    >
      <span className={clsx("inline-block size-5 rounded-full bg-surface shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

/** Airport autocomplete: city, airport name or IATA code; city-level "all airports". ARIA combobox. */
export function AirportInput({ label, value, onChange }: { label: string; value: Airport | null; onChange: (a: Airport | null) => void }) {
  const id = useId();
  const [q, setQ] = useState(value ? `${value.city} (${value.code})` : "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = open ? searchAirports(q) : [];

  function pick(a: Airport) {
    onChange(a);
    setQ(`${a.city} (${a.code})`);
    setOpen(false);
  }

  return (
    <div className="relative space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={results.length ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        placeholder="City, airport or code"
        className={inputCls}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
          onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!results.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          }
          if (e.key === "Enter") {
            e.preventDefault();
            pick(results[active]);
          }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-border bg-surface p-1 shadow-lg">
          {results.map((a, i) => (
            <li
              key={a.code + (("all" in a && a.all) ? "-all" : "")}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => (e.preventDefault(), pick(a))}
              className={clsx("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm", i === active && "bg-surface-2")}
            >
              {"all" in a && a.all ? <Building2 aria-hidden className="size-4 text-muted" /> : <MapPin aria-hidden className="size-4 text-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {a.city} · {a.name}
                </span>
                <span className="block text-muted">{a.country}</span>
              </span>
              <span className="font-mono text-sm font-semibold">{a.code}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
