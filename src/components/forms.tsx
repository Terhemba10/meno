"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import clsx from "clsx";
import { MapPin, Building2, Loader2 } from "lucide-react";

export const inputCls =
  "w-full min-h-10 rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-ring aria-[invalid=true]:border-bad-dot";

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-bad-fg" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-sm text-muted">{hint}</p>
      )}
    </div>
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={clsx(inputCls, className)} {...p} />;
}

export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select className={clsx(inputCls, className)} {...p} />;
}

export function Switch({ checked, onChange, label, id, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
        checked ? "bg-accent" : "bg-surface-2 ring-1 ring-inset ring-border",
      )}
    >
      <span className={clsx("inline-block size-5 rounded-full bg-surface shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

export type AirportHit = { code: string; name: string; city: string; country: string; tz: string; airports: string[]; all: boolean };

/** Airport autocomplete (city, airport name or IATA code; city "all airports"). ARIA combobox backed by /api/airports. */
export function AirportInput({ label, value, onChange, error }: { label: string; value: AirportHit | null; onChange: (a: AirportHit | null) => void; error?: string }) {
  const id = useId();
  const [q, setQ] = useState(value ? `${value.city} (${value.code})` : "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<AirportHit[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!open || q.trim().length < 2 || value) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/airports?q=${encodeURIComponent(q.trim())}`);
        const j = (await r.json()) as { results?: AirportHit[] };
        if (n === seq.current) {
          setResults(j.results ?? []);
          setActive(0);
        }
      } finally {
        if (n === seq.current) setLoading(false);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [q, open, value]);

  const shown = open && !value && q.trim().length >= 2 ? results : [];

  function pick(a: AirportHit) {
    onChange(a);
    setQ(a.all ? `${a.city} · all airports (${a.code})` : `${a.city} (${a.code})`);
    setOpen(false);
  }

  return (
    <div className="relative space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-invalid={!!error}
          aria-activedescendant={shown.length ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          placeholder="City, airport or code"
          className={inputCls}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!shown.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, shown.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            }
            if (e.key === "Enter") {
              e.preventDefault();
              pick(shown[active]);
            }
            if (e.key === "Escape") setOpen(false);
          }}
        />
        {loading && <Loader2 aria-hidden className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
      </div>
      {error && (
        <p className="text-sm text-bad-fg" role="alert">
          {error}
        </p>
      )}
      {shown.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-border bg-surface p-1 shadow-lg">
          {shown.map((a, i) => (
            <li
              key={a.code + (a.all ? "-all" : "")}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(a);
              }}
              className={clsx("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm", i === active && "bg-surface-2")}
            >
              {a.all ? <Building2 aria-hidden className="size-4 text-muted" /> : <MapPin aria-hidden className="size-4 text-muted" />}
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
      {open && !value && q.trim().length >= 2 && !loading && results.length === 0 && (
        <p className="absolute z-10 mt-1 w-full rounded-lg border border-border bg-surface p-3 text-sm text-muted shadow-lg">No airport matches “{q}”.</p>
      )}
    </div>
  );
}
