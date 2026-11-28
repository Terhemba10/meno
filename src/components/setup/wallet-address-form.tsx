"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { updateSettingsAction } from "@/app/(app)/actions";

/** "Paste it once": the Agent Vault wallet address is public; Agent Vault doesn't share it with apps. */
export function WalletAddressForm({ initial }: { initial?: string | null }) {
  const [v, setV] = useState(initial ?? "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const a = v.trim();
        if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return setErr("That doesn't look like a wallet address (0x followed by 40 characters).");
        setErr("");
        start(async () => {
          const r = await updateSettingsAction({ wallet_address: a });
          if (!r.ok) setErr("Couldn't save that address.");
        });
      }}
    >
      <Field
        label="Your Agent Vault wallet address"
        htmlFor="wallet-addr"
        error={err}
        hint="Copy it from Agent Vault → Vault → Wallet → Address. It's public (like a bank account number for receiving), not a password."
      >
        <Input id="wallet-addr" value={v} onChange={(e) => setV(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" className="font-mono" aria-invalid={!!err} />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save address"}
      </Button>
    </form>
  );
}
