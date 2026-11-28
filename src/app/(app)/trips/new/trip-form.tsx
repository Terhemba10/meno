"use client";

import { useState } from "react";
import { Info, Moon } from "lucide-react";
import { Button, Card, CardHeader, LinkButton, MockBadge } from "@/components/ui";
import { AirportInput, Field, Input, Select, Switch } from "@/components/forms";
import type { Airport } from "@/lib/sample-airports";

export function TripForm({ onDone, compact = false }: { onDone?: () => void; compact?: boolean }) {
  const [from, setFrom] = useState<Airport | null>(null);
  const [to, setTo] = useState<Airport | null>(null);
  const [round, setRound] = useState(false);
  const [overnight, setOvernight] = useState(false);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [saved, setSaved] = useState(false);

  const minN = Number(min), maxN = Number(max);
  const rangeError = min && max && minN >= maxN ? "The minimum must be lower than the maximum." : "";

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (rangeError || !from || !to) return;
        setSaved(true); // MOCK: saved to the database in Phase 3
        onDone?.();
      }}
    >
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-2xl text-sm text-muted">Any route in the world. Meno checks it on your schedule and never raises your budget by itself.</p>
          <MockBadge what="not saved until Phase 3" />
        </div>
      )}

      <Card>
        <CardHeader title="Route" />
        <div className="grid gap-4 sm:grid-cols-2">
          <AirportInput label="From" value={from} onChange={setFrom} />
          <AirportInput label="To" value={to} onChange={setTo} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Trip type">
          {[
            ["One-way", false],
            ["Round trip", true],
          ].map(([label, v]) => (
            <button
              key={String(label)}
              type="button"
              role="radio"
              aria-checked={round === v}
              onClick={() => setRound(v as boolean)}
              className={`min-h-10 rounded-lg border px-4 text-sm font-medium ${round === v ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border bg-surface hover:bg-surface-2"}`}
            >
              {label as string}
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="When" sub="A flexible range: Meno looks at every day in it." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Depart between" htmlFor="d1">
            <Input id="d1" type="date" required />
          </Field>
          <Field label="and" htmlFor="d2">
            <Input id="d2" type="date" required />
          </Field>
          {round && (
            <>
              <Field label="Return between" htmlFor="r1">
                <Input id="r1" type="date" required />
              </Field>
              <Field label="and" htmlFor="r2">
                <Input id="r2" type="date" required />
              </Field>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Travellers and rules" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Adults" htmlFor="adults">
            <Input id="adults" type="number" min={1} max={9} defaultValue={1} />
          </Field>
          <Field label="Cabin" htmlFor="cabin">
            <Select id="cabin" defaultValue="Economy">
              <option>Economy</option>
              <option>Premium economy</option>
              <option>Business</option>
              <option>First</option>
            </Select>
          </Field>
          <Field label="Max stops" htmlFor="stops">
            <Select id="stops" defaultValue="1">
              <option value="0">Direct only</option>
              <option value="1">Up to 1</option>
              <option value="2">Up to 2</option>
            </Select>
          </Field>
          <Field label="Max layover" htmlFor="layover">
            <Select id="layover" defaultValue="8">
              {[2, 4, 6, 8, 10, 12].map((h) => (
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
          <Switch id="overnight" checked={overnight} onChange={setOvernight} label="Allow overnight airport changes" />
        </div>
      </Card>

      <Card>
        <CardHeader title="Night flights" sub={`In ${from ? `${from.city} (${from.code})` : "the departure airport's"} local time, even if you're somewhere else.`} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Departs after" htmlFor="n1">
            <Input id="n1" type="time" defaultValue="20:00" />
          </Field>
          <Field label="Departs before" htmlFor="n2" hint="An end time earlier than the start runs past midnight.">
            <Input id="n2" type="time" defaultValue="02:00" />
          </Field>
        </div>
        <p className="mt-3 inline-flex items-center gap-2 text-sm text-muted">
          <Moon aria-hidden className="size-4" /> Leave empty to accept any departure time.
        </p>
      </Card>

      <Card>
        <CardHeader title="Budget" sub="Total price per booking, including bags and fees." />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency" htmlFor="cur" hint="Fares are converted with a live rate before comparing.">
            <Select id="cur" defaultValue="USD">
              {["USD", "QAR", "NGN", "GBP", "EUR", "AED"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Great deal at or below" htmlFor="min">
            <Input id="min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="e.g. 850" required />
          </Field>
          <Field label="Never above" htmlFor="max">
            <Input id="max" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="e.g. 1200" required aria-invalid={!!rangeError} />
          </Field>
        </div>
        {rangeError && <p className="mt-2 text-sm text-bad-fg" role="alert">{rangeError}</p>}
        <ul className="mt-4 space-y-1 text-sm text-muted">
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> Above your max: ignored and logged as “over budget”.</li>
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> At or below your min: flagged as a great deal.</li>
          <li className="flex gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0" /> In between: Meno prepares the booking and asks you to approve.</li>
        </ul>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!!rangeError}>Save trip</Button>
        {!compact && <LinkButton href="/trips" variant="secondary">Cancel</LinkButton>}
        {saved && <p role="status" className="text-sm text-ok-fg">MOCK: looks good. Saving comes in Phase 3.</p>}
      </div>
    </form>
  );
}
