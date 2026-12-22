"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Price over time (USD) with the trip's budget lines, also in USD. With no budget (no exchange rate) the lines are left out. */
export function FareChart({ data, min, max, label }: { data: { day: string; usd: number }[]; min: number | null; max: number | null; label: string }) {
  const lines = min !== null && max !== null ? { min, max } : null;
  const prices = data.map((d) => d.usd);
  const lo = Math.floor((Math.min(...(lines ? [lines.min] : []), ...prices) * 0.95) / 50) * 50;
  const hi = Math.ceil((Math.max(...(lines ? [lines.max] : []), ...prices) * 1.03) / 50) * 50;
  return (
    <figure className="h-64 w-full" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="day" minTickGap={24} stroke="var(--muted)" tick={{ fill: "var(--muted)", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
          <YAxis domain={[lo, hi]} allowDecimals={false} tickCount={6} tickFormatter={(v: number) => `$${Math.round(v)}`} stroke="var(--muted)" tick={{ fill: "var(--muted)", fontSize: 12 }} tickLine={false} axisLine={false} width={56} />
          <Tooltip
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--fg)" }}
            labelStyle={{ color: "var(--muted)" }}
            formatter={(v) => [`$${v}`, "Cheapest valid total"]}
          />
          {lines && <ReferenceLine y={lines.max} stroke="var(--chart-max)" strokeDasharray="6 4" label={{ value: `Max $${Math.round(lines.max)}`, fill: "var(--bad-fg)", fontSize: 12, position: "insideTopRight" }} />}
          {lines && <ReferenceLine y={lines.min} stroke="var(--chart-min)" strokeDasharray="6 4" label={{ value: `Great deal $${Math.round(lines.min)}`, fill: "var(--ok-fg)", fontSize: 12, position: "insideBottomRight" }} />}
          <Line type="monotone" dataKey="usd" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--chart-1)" }} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {label}. Latest {data.at(-1)?.usd} US dollars.{lines ? ` Budget about ${Math.round(lines.min)} to ${Math.round(lines.max)} US dollars.` : ""}
      </figcaption>
    </figure>
  );
}
