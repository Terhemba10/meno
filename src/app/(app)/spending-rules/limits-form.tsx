"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { updateSettingsAction } from "../actions";

type Def = { field: string; label: string; hint?: string; value: number | null; step?: string };

/** The user records the limits they set in Agent Vault (Agent Vault doesn't let apps read them). */
export function LimitsForm({ defs, confirmField }: { defs: Def[]; confirmField?: string }) {
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(defs.map((d) => [d.field, d.value === null ? "" : String(d.value)])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const patch: Record<string, unknown> = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, v.trim() === "" ? null : Number(v)]));
          if (confirmField) patch[confirmField] = true;
          const r = await updateSettingsAction(patch);
          setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: "Some values weren't valid. Use plain numbers." });
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {defs.map((d) => (
          <Field key={d.field} label={d.label} htmlFor={d.field} hint={d.hint}>
            <Input id={d.field} inputMode="decimal" value={vals[d.field]} onChange={(e) => setVals((p) => ({ ...p, [d.field]: e.target.value }))} placeholder="not set" />
          </Field>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving…" : "Save the values I set in Agent Vault"}
        </Button>
        {msg && (
          <p role="status" className={msg.ok ? "text-sm text-ok-fg" : "text-sm text-bad-fg"}>
            {msg.text}
          </p>
        )}
      </div>
    </form>
  );
}
