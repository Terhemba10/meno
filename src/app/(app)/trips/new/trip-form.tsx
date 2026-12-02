"use client";

import { useState, useTransition } from "react";
import { Info, Moon } from "lucide-react";
import { Button, Card, CardHeader, LinkButton } from "@/components/ui";
import { AirportInput, Field, Input, Select, Switch, type AirportHit } from "@/components/forms";
import { saveTripAction, type TripFormData } from "../../actions";

const CURRENCIES = ["USD", "QAR", "NGN", "GBP", "EUR", "AED", "GHS", "KES", "ZAR", "INR", "CAD"];

export type TripFormInitial = Partial<TripFormData> & { fromHit?: AirportHit | null; toHit?: AirportHit | null };

export function TripForm({ tripId = null, initial = {}, compact = false, redirectTo }: { tripId?: string | null; initial?: TripFormInitial; compact?: boolean; redirectTo?: string }) {
  const [from, setFrom] = useState<AirportHit | null>(initial.fromHit ?? null);
  const [to, setTo] = useState<AirportHit | null>(initial.toHit ?? null);
  const [f, setF] = useState({
    name: initial.name ?? "",
    tripType: initial.tripType ?? ("one-way" as "one-way" | "round"),
    dateFrom: initial.dateFrom ?? "",
    dateTo: initial.dateTo ?? "",
    returnFrom: initial.returnFrom ?? "",
    returnTo: initial.returnTo ?? "",
    adults: initial.adults ?? 1,
    cabin: initial.cabin ?? "Economy",
    maxStops: initial.maxStops ?? 1,
    maxLayoverH: initial.maxLayoverH ?? 8,
    allowOvernightChange: initial.allowOvernightChange ?? false,
    nightFrom: initial.nightFrom ?? "20:00",
    nightTo: initial.nightTo ?? "02:00",
    minPrice: initial.minPrice ? String(initial.minPrice) : "",
    maxPrice: initial.maxPrice ? String(initial.maxPrice) : "",
    currency: initial.currency ?? "USD",
    passengerName: initial.passengerName ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveTripAction(tripId, {
            ...f,
            from: from?.code ?? "",
            to: to?.code ?? "",
            adults: Number(f.adults),
            maxStops: Number(f.maxStops),
            maxLayoverH: Number(f.maxLayoverH),
            minPrice: Number(f.minPrice.replace(/,/g, "")),
            maxPrice: Number(f.maxPrice.replace(/,/g, "")),
          }, redirectTo);
          if (r && !r.ok) {
            setErrors(r.errors);
            document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
          }
        });
      }}
    >
      {!compact && <p className="max-w-2xl text-sm text-muted">Any route in the world. Meno checks it on your schedule and never raises your budget by itself.</p>}
      {errors.form && (
        <p role="alert" className="rounded-lg bg-bad-bg p-3 text-sm text-bad-fg">
          {errors.form}
        </p>
      )}

      <Card>
        <CardHeader title="Route" />
        <div className="grid gap-4 sm:grid-cols-2">
          <AirportInput label="From" value={from} onChange={setFrom} error={errors.from} />
          <AirportInput label="To" value={to} onChange={setTo} error={errors.to} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Trip name (optional)" htmlFor="tname" error={errors.name} hint="e.g. “Mum to Dubai”">
            <Input id="tname" value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={80} />
          </Field>
          <div className="space-y-1">
            <p className="text-sm font-medium">Trip type</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Trip type">
              {(["one-way", "round"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={f.tripType === v}
                  onClick={() => set("tripType", v)}
                  className={`min-h-10 rounded-lg border px-4 text-sm font-medium ${f.tripType === v ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border bg-surface hover:bg-surface-2"}`}
                >
                  {v === "one-way" ? "One-way" : "Round trip"}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="When" sub="A flexible range: Meno looks at every day in it." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Depart between" htmlFor="d1" error={errors.dates}>
            <Input id="d1" type="date" min={today} value={f.dateFrom} onChange={(e) => set("dateFrom", e.target.value)} aria-invalid={!!errors.dates} />
          </Field>
          <Field label="and" htmlFor="d2">
            <Input id="d2" type="date" min={f.dateFrom || today} value={f.dateTo} onChange={(e) => set("dateTo", e.target.value)} />
          </Field>
          {f.tripType === "round" && (
            <>
              <Field label="Return between" htmlFor="r1" error={errors.returnDates}>
                <Input id="r1" type="date" min={f.dateFrom || today} value={f.returnFrom} onChange={(e) => set("returnFrom", e.target.value)} aria-invalid={!!errors.returnDates} />
              </Field>
              <Field label="and" htmlFor="r2">
                <Input id="r2" type="date" min={f.returnFrom || today} value={f.returnTo} onChange={(e) => set("returnTo", e.target.value)} />
              </Field>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Travellers and rules" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Adults" htmlFor="adults" error={errors.adults}>
            <Input id="adults" type="number" min={1} max={9} value={f.adults} onChange={(e) => set("adults", Number(e.target.value))} />
          </Field>
          <Field label="Cabin" htmlFor="cabin">
            <Select id="cabin" value={f.cabin} onChange={(e) => set("cabin", e.target.value)}>
              {["Economy", "Premium economy", "Business", "First"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Max stops" htmlFor="stops">
            <Select id="stops" value={f.maxStops} onChange={(e) => set("maxStops", Number(e.target.value))}>
              <option value={0}>Direct only</option>
              <option value={1}>Up to 1</option>
              <option value={2}>Up to 2</option>
            </Select>
          </Field>
          <Field label="Max layover" htmlFor="layover">
            <Select id="layover" value={f.maxLayoverH} onChange={(e) => set("maxLayoverH", Number(e.target.value))}>
              {[2, 4, 6, 8, 10, 12, 16, 24].map((h) => (
                <option key={h} value={h}>
                  {h} hours
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg bg-surface-2 p-3">
          <label htmlFor="overnight" className="text-sm">
            Allow changing airports overnight during a layover
          </label>
          <Switch id="overnight" checked={f.allowOvernightChange} onChange={(v) => set("allowOvernightChange", v)} label="Allow overnight airport changes" />
        </div>
        <div className="mt-4">
          <Field label="Passenger name (as on the passport)" htmlFor="pname" error={errors.passengerName} hint="Leave empty if it's you. If you're Self-verified, Meno checks this matches before booking.">
            <Input id="pname" value={f.passengerName} onChange={(e) => set("passengerName", e.target.value)} autoComplete="name" maxLength={100} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Night flights" sub={`In ${from ? `${from.city} (${from.code})` : "the departure airport's"} local time${from ? ` · ${from.tz}` : ""}, even if you're somewhere else.`} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Departs after" htmlFor="n1" error={errors.night}>
            <Input id="n1" type="time" value={f.nightFrom} onChange={(e) => set("nightFrom", e.target.value)} />
          </Field>
          <Field label="Departs before" htmlFor="n2" hint="An end time earlier than the start runs past midnight.">
            <Input id="n2" type="time" value={f.nightTo} onChange={(e) => set("nightTo", e.target.value)} />
          </Field>
        </div>
        <button
          type="button"
          className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 hover:text-fg"
          onClick={() => setF((p) => ({ ...p, nightFrom: "", nightTo: "" }))}
        >
          <Moon aria-hidden className="size-4" /> Any departure time (clear the window)
        </button>
      </Card>

      <Card>
        <CardHeader title="Budget" sub="Total price for the whole booking, including bags and fees." />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency" htmlFor="cur" hint="Fares are converted with a live rate before comparing." error={errors.currency}>
            <Select id="cur" value={f.currency} onChange={(e) => set("currency", e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Great deal at or below" htmlFor="min" error={errors.price}>
            <Input id="min" inputMode="decimal" value={f.minPrice} onChange={(e) => set("minPrice", e.target.value)} placeholder="e.g. 850" aria-invalid={!!errors.price} />
          </Field>
          <Field label="Never above" htmlFor="max">
            <Input id="max" inputMode="decimal" value={f.maxPrice} onChange={(e) => set("maxPrice", e.target.value)} placeholder="e.g. 1200" />
          </Field>
        </div>
        <ul className="mt-4 space-y-1 text-sm text-muted">
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> Above your max: ignored and logged as “over budget”.</li>
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> At or below your great-deal price: flagged as a great deal.</li>
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> In between: Meno asks you. After your yes, you book it yourself.</li>
        </ul>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : tripId ? "Save changes" : "Save trip"}
        </Button>
        {!compact && (
          <LinkButton href="/trips" variant="secondary">
            Cancel
          </LinkButton>
        )}
        {Object.keys(errors).length > 0 && (
          <p role="alert" className="text-sm text-bad-fg">
            Please fix the highlighted fields.
          </p>
        )}
      </div>
    </form>
  );
}
