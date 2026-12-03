"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, CardHeader, type Tone } from "@/components/ui";
import { Field, Input, inputCls } from "@/components/forms";
import { addRecipientAction, advancePayoutAction, cancelPayoutAction, pausePaymentsAction, quoteAction, removeRecipientAction, requestPayoutAction, savePayoutLimitAction } from "../actions";

type Person = { id: string; name: string; address: string; note: string };
type Pay = { id: string; name: string; stage: string; detail: string; sell: string; buy: string; approveTx: string | null; swapTx: string | null; sendTx: string | null; token: string | null };
const LABEL: Record<string, [string, Tone]> = {
  asked: ["Waiting for your yes", "wait"], approved: ["Starting", "watch"], approving: ["Preparing the swap", "watch"], ready: ["Getting the price", "watch"], swapping: ["Swapping", "watch"],
  swapped: ["Swapped", "watch"], sending: ["Sending naira", "watch"], done: ["Paid", "ok"], declined: ["Declined", "idle"], stopped: ["Stopped", "idle"], check: ["Needs your eyes", "bad"],
};
const RUN = ["approved", "approving", "ready", "swapping", "swapped", "sending"];

export function PayNigeria({ available, on, live, paused, limit, used, people, pays }: { on: boolean; limit: number; used: string; people: Person[]; pays: Pay[]; available: string | null; live: boolean; paused: boolean }) {
  const router = useRouter();
  const [who, setWho] = useState("");
  const [kind, setKind] = useState("NGN");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState("");
  const [msg, setMsg] = useState("");
  const [lim, setLim] = useState(String(limit));
  const [limMsg, setLimMsg] = useState("");
  const [p, setP] = useState({ name: "", address: "", note: "" });
  const [pMsg, setPMsg] = useState("");
  const [pauseMsg, setPauseMsg] = useState("");
  const [busy, go] = useTransition();
  const running = pays.find((x) => RUN.includes(x.stage))?.id;
  const waiting = pays.some((x) => x.stage === "asked");
  const lock = useRef(false);
  useEffect(() => {
    if (!running && !waiting) return;
    const t = setInterval(async () => {
      if (lock.current) return;
      lock.current = true;
      try {
        if (running) await advancePayoutAction(running);
        router.refresh();
      } catch {
        /* offline for a moment */
      } finally {
        lock.current = false;
      }
    }, 6000);
    return () => clearInterval(t);
  }, [running, waiting, router]);
  const name = people.find((x) => x.id === who)?.name ?? "They";
  return (
    <div className="space-y-6">
      {live && (
        <Card className={paused ? "border-wait-dot/50" : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-semibold">Payments <Badge tone={paused ? "wait" : "ok"}>{paused ? "Paused" : "On"}</Badge></p>
              <p className="mt-1 text-sm text-muted">{paused ? "Nothing can be sent until you resume." : "You approve every payment. A payment that has already swapped will still finish."}</p>
            </div>
            <Button type="button" variant={paused ? "primary" : "danger"} disabled={busy} onClick={() => go(async () => { setPauseMsg((await pausePaymentsAction(!paused)).message); router.refresh(); })}>{paused ? "Resume payments" : "Pause payments"}</Button>
          </div>
          <p role="status" className="text-sm">{pauseMsg}</p>
        </Card>
      )}
      <Card>
        <CardHeader title="Send a payment" action={<p className="text-sm font-semibold">{available === null ? "Balance not read" : `Available: ${available} USD₮`}</p>} sub={`Used today: ${used} of ${limit} USD₮.`} />
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); go(async () => { setMsg((await requestPayoutAction({ recipientId: who, kind, amount })).message); router.refresh(); }); }}>
          <Field label="Who" htmlFor="pn-who">
            <select id="pn-who" className={inputCls} value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Choose a person</option>
              {people.map((x) => <option key={x.id} value={x.id}>{x.name}{x.note ? ` (${x.note})` : ""}</option>)}
            </select>
          </Field>
          <Field label="Amount in" htmlFor="pn-kind">
            <select id="pn-kind" className={inputCls} value={kind} onChange={(e) => { setKind(e.target.value); setQuote(""); }}>
              <option value="NGN">Naira they get</option>
              <option value="USDT">USD₮ you spend</option>
            </select>
          </Field>
          <Field label="Amount" htmlFor="pn-amount" hint="The smallest payment is about 1 USD₮.">
            <Input id="pn-amount" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setQuote(""); }} placeholder={kind === "NGN" ? "2000" : "2"} />
          </Field>
          <div className="flex flex-wrap items-end gap-3">
            <Button type="button" variant="secondary" disabled={busy || !amount} onClick={() => go(async () => { const q = await quoteAction(kind, amount); setQuote("error" in q ? q.error : `${q.sell} USD₮ → ₦${q.buy}. ${name} gets about ₦${q.buy}. The price can move up to 1%.`); })}>Show live price</Button>
            <Button type="submit" disabled={busy || !who || !amount || !on}>{busy ? "Working…" : "Ask me to approve"}</Button>
          </div>
          <p role="status" className="text-sm sm:col-span-2">{quote} {msg}</p>
        </form>
      </Card>

      {pays.length > 0 && (
        <Card>
          <CardHeader title="Payments" />
          <ul className="divide-y divide-border">
            {pays.map((x) => {
              const [label, tone] = LABEL[x.stage] ?? [x.stage, "idle" as Tone];
              return (
                <li key={x.id} className="space-y-1 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{x.name} · ₦{x.buy} <span className="font-normal text-muted">for {x.sell} USD₮</span></p>
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                  {x.detail && <p className="text-sm text-muted">{x.detail}</p>}
                  <p className="flex flex-wrap gap-x-4 text-sm">
                    {([["Approval", x.approveTx], ["Swap", x.swapTx], ["Transfer", x.sendTx]] as const).map(([t, h]) => h && <a key={t} className="inline-flex min-h-9 items-center text-accent underline" href={`https://celoscan.io/tx/${h}`} target="_blank" rel="noreferrer">{t} on Celoscan</a>)}
                    {x.token && <a className="inline-flex min-h-9 items-center text-accent underline" href={`/r/${x.token}`}>Receipt to share</a>}
                  </p>
                  {x.stage === "asked" && <Button type="button" variant="ghost" disabled={busy} onClick={() => go(async () => { await cancelPayoutAction(x.id); router.refresh(); })}>Cancel</Button>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="People" sub="Their wallet must be on Celo, like MiniPay or Valora. Check every letter: payments can't be undone." />
        {people.length > 0 && (
          <ul className="mb-4 divide-y divide-border">
            {people.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><span className="font-medium">{x.name}</span> {x.note && <span className="text-muted">({x.note})</span>}<span className="block break-all font-mono text-xs text-muted">{x.address}</span></span>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => go(async () => { await removeRecipientAction(x.id); router.refresh(); })}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); go(async () => { const r = await addRecipientAction(p); setPMsg(r.message); if (r.ok) setP({ name: "", address: "", note: "" }); router.refresh(); }); }}>
          <Field label="Name" htmlFor="pn-name"><Input id="pn-name" value={p.name} maxLength={60} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
          <Field label="Note" htmlFor="pn-note"><Input id="pn-note" value={p.note} maxLength={60} placeholder="Mum, airport driver" onChange={(e) => setP({ ...p, note: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Celo wallet address" htmlFor="pn-addr"><Input id="pn-addr" value={p.address} maxLength={60} placeholder="0x…" autoComplete="off" onChange={(e) => setP({ ...p, address: e.target.value })} /></Field></div>
          <div className="flex items-center gap-3 sm:col-span-2"><Button type="submit" disabled={busy || !p.name || !p.address}>Save person</Button><span role="status" className="text-sm">{pMsg}</span></div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Daily limit" sub="The most USD₮ that can be sent in one day (UTC). Highest 50. 0 stops all payments." />
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); go(async () => { setLimMsg((await savePayoutLimitAction(Number(lim))).message); router.refresh(); }); }}>
          <Field label="USD₮ per day" htmlFor="pn-lim"><Input id="pn-lim" type="number" min={0} max={50} step={1} value={lim} onChange={(e) => setLim(e.target.value)} className="max-w-32" /></Field>
          <Button type="submit" disabled={busy || lim === ""}>Save</Button>
          <span role="status" className="text-sm">{limMsg}</span>
        </form>
      </Card>
    </div>
  );
}
