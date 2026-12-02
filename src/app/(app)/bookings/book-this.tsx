"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, type Tone } from "@/components/ui";
import { Field, Input, inputCls } from "@/components/forms";
import { bookThisAction, cancelCheckoutAction, saveReferenceAction } from "../actions";
import { money } from "@/lib/format";

type Row = { id: string; kind: string; title: string; usd: number; stage: string; detail: string; reference: string | null; url: string };
const LABEL: Record<string, [string, Tone]> = {
  asked: ["Waiting for your yes", "wait"], open: ["Ready: book it yourself", "watch"], booked: ["Booked by you", "ok"], declined: ["Declined", "idle"], stopped: ["Closed", "idle"],
};

export function BookThis({ rows, max, start: pre }: { rows: Row[]; max: number | null; start?: { kind: string; url: string; title: string; usd: string } }) {
  const router = useRouter();
  const [kind, setKind] = useState(pre?.kind ?? "hotel");
  const [url, setUrl] = useState(pre?.url ?? "");
  const [title, setTitle] = useState(pre?.title ?? "");
  const [usd, setUsd] = useState(pre?.usd ?? "");
  const [msg, setMsg] = useState("");
  const [busy, go] = useTransition();
  return (
    <Card className="mb-6">
      <CardHeader title="Book this" sub="Meno checks your limit and asks you. After your yes you get the link, and you book and pay on the site yourself." />
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); go(async () => { setMsg((await bookThisAction({ kind, url, title, expectedUsd: Number(usd) })).message); router.refresh(); }); }}>
        <Field label="What" htmlFor="bt-kind">
          <select id="bt-kind" className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="hotel">Hotel</option>
            <option value="flight">Flight</option>
          </select>
        </Field>
        <Field label="Short name" htmlFor="bt-title">
          <Input id="bt-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Hotel in Doha, 1 night" />
        </Field>
        <Field label="Link to the deal" htmlFor="bt-url">
          <Input id="bt-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Total price in USD" htmlFor="bt-usd" hint={max === null ? "You have no max booking price. You can set one in Settings." : `Your max booking price is ${money(max)}.`}>
          <Input id="bt-usd" type="number" min={1} step="0.01" value={usd} onChange={(e) => setUsd(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={busy}>{busy ? "Asking…" : "Ask me to approve"}</Button>
          <span role="status" className="text-sm">{msg}</span>
        </div>
      </form>
      {rows.length > 0 && (
        <ul className="mt-6 divide-y divide-border border-t border-border">
          {rows.map((r) => <CheckoutLine key={r.id} r={r} />)}
        </ul>
      )}
    </Card>
  );
}

function CheckoutLine({ r }: { r: Row }) {
  const router = useRouter();
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, go] = useTransition();
  const [label, tone] = LABEL[r.stage] ?? [r.stage, "idle" as Tone];
  const cancel = ["asked", "open"].includes(r.stage);
  return (
    <li className="space-y-2 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{r.title} · {money(r.usd)}</p>
        <Badge tone={tone}>{label}</Badge>
      </div>
      {r.detail && <p className="text-sm text-muted">{r.detail}</p>}
      {r.reference && <p className="text-sm">Booking reference <span className="font-mono font-semibold">{r.reference}</span></p>}
      <div className="flex flex-wrap gap-3">
        {r.stage === "open" && <a className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-accent-fg hover:bg-accent-hover" href={r.url} target="_blank" rel="noreferrer">Open the page <ExternalLink aria-hidden className="size-4" /></a>}
        {cancel && <Button type="button" variant="secondary" disabled={busy} onClick={() => go(async () => { await cancelCheckoutAction(r.id); router.refresh(); })}>{busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Close</Button>}
      </div>
      {r.stage === "open" && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); go(async () => { setMsg((await saveReferenceAction(r.id, ref)).message); router.refresh(); }); }}>
          <Field label="Booked it? Enter the reference" htmlFor={`ref-${r.id}`}><Input id={`ref-${r.id}`} value={ref} maxLength={20} onChange={(e) => setRef(e.target.value)} /></Field>
          <Button type="submit" disabled={busy || !ref.trim()}>Save</Button>
          <span role="status" className="text-sm">{msg}</span>
        </form>
      )}
    </li>
  );
}
