"use client";

import { useState, useTransition } from "react";
import { Button, Card, CardHeader } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { saveSellerCapAction } from "../actions";

/** Owner only: how many fresh checks other agents may trigger per day. */
export function SellerCap({ cap, usedToday, sold }: { cap: number; usedToday: number; sold: number }) {
  const [n, setN] = useState(String(cap));
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <Card>
      <CardHeader title="Selling fare checks to agents" sub="Other agents pay you 0.03 USD₮. Answers are reused for 15 minutes. A fresh check costs you 0.023 USD₮ from your Agent Vault wallet." />
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => setMsg((await saveSellerCapAction(Number(n))).message)); }}>
        <Field label="Fresh checks per day for other agents" htmlFor="seller-cap" hint="0 = never. Only saved answers are sold. Highest 20. Free checks count too.">
          <Input id="seller-cap" type="number" min={0} max={20} step={1} value={n} onChange={(e) => setN(e.target.value)} className="max-w-32" />
        </Field>
        <p className="text-sm text-muted">Used today: {usedToday} of {cap}. Sold so far: {sold}.</p>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          <span role="status" className="text-sm">{msg}</span>
        </div>
      </form>
    </Card>
  );
}
