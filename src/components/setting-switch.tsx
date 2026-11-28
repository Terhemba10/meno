"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/forms";
import { updateSettingsAction } from "@/app/(app)/actions";

/** A switch row that saves one boolean user setting immediately. */
export function SettingSwitch({ field, initial, label, hint }: { field: string; initial: boolean; label: string; hint?: string }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const id = `s-${field}`;
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg bg-surface-2 p-3">
      <label htmlFor={id} className="text-sm">
        <span className="block font-medium">{label}</span>
        {hint && <span className="text-muted">{hint}</span>}
        {err && <span className="block text-bad-fg" role="alert">{err}</span>}
      </label>
      <Switch
        id={id}
        checked={on}
        disabled={pending}
        label={label}
        onChange={(v) => {
          setOn(v);
          start(async () => {
            const r = await updateSettingsAction({ [field]: v });
            if (!r.ok) {
              setOn(!v);
              setErr("Couldn't save. Try again.");
            } else setErr("");
          });
        }}
      />
    </div>
  );
}
