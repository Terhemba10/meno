"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, FileSignature, Unlink } from "lucide-react";
import { Button, Card, CardHeader } from "@/components/ui";
import { SelfPanel } from "@/components/setup/self-panel";
import { disconnectSelfAction, signedTestRequestAction } from "../actions";

export function SelfIdCard({ verified }: { verified: boolean }) {
  return (
    <Card>
      <CardHeader title={verified ? "Verified with Self" : "Verify with Self"} sub={verified ? undefined : "Takes about a minute with the Self app and your passport or ID card."} />
      <SelfPanel verified={verified} />
    </Card>
  );
}

/** Proves the signing works: Meno signs a request with the Self Agent ID; the public verifier checks it on-chain. */
export function SignedRequestTest() {
  const [res, setRes] = useState<{ valid: boolean; detail: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => setRes(await signedTestRequestAction()))}>
        <FileSignature aria-hidden className="size-4" /> {pending ? "Signing and verifying…" : "Send a signed test request"}
      </Button>
      {res && (
        <p role="status" className={`flex items-center gap-2 text-sm ${res.valid ? "text-ok-fg" : "text-bad-fg"}`}>
          {res.valid && <BadgeCheck aria-hidden className="size-4" />} {res.detail}
        </p>
      )}
    </div>
  );
}

export function DisconnectSelf() {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return confirm ? (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad-fg" role="alert">
      Disconnect your Self ID? Meno stops signing with it.
      <button type="button" disabled={pending} onClick={() => start(() => disconnectSelfAction())} className="min-h-9 font-semibold underline">
        Disconnect
      </button>
      <button type="button" onClick={() => setConfirm(false)} className="min-h-9">
        Keep
      </button>
    </span>
  ) : (
    <Button type="button" variant="danger" onClick={() => setConfirm(true)}>
      <Unlink aria-hidden className="size-4" /> Disconnect Self ID
    </Button>
  );
}
