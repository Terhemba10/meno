"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { checkBookingSignInAction, startBookingSignInAction } from "../actions";
import type { SignInView } from "@/server/agent/signin";

/** "Sign in to Booking.com": starts it, waits while the owner types the code in Agent Vault, continues by itself. */
export function BookingSignIn({ initial, enabled }: { initial: SignInView; enabled: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, start] = useTransition();
  const polling = useRef(false);
  const waiting = v.state === "waiting" || v.state === "starting";

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const n = await checkBookingSignInAction();
        // "none" means another tab or a run finished it: the Activity page has the result
        setV(n.state === "none" ? { state: "none", message: "Finished. See Activity for the result." } : n);
        if (n.state !== "waiting" && n.state !== "starting") router.refresh();
      } catch {
        /* offline for a moment: try again on the next tick */
      } finally {
        polling.current = false;
      }
    }, 4000);
    return () => clearInterval(t);
  }, [waiting, router]);

  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <KeyRound aria-hidden className="size-5 shrink-0" /> Booking.com sign-in
          </h2>
          <p className="mt-1 text-sm text-muted">Agent Vault fills your saved login. Meno never sees your email, password or code. No card is used.</p>
        </div>
        {!waiting && (
          <Button type="button" disabled={!enabled || busy} onClick={() => start(async () => setV(await startBookingSignInAction()))}>
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {busy ? "Signing in…" : "Sign in to Booking.com"}
          </Button>
        )}
      </div>
      <div aria-live="polite">
        {!enabled && <p className="mt-3 text-sm text-muted">Real sign-ins are switched off right now.</p>}
        {v.state === "starting" && <p className="mt-3 text-sm text-muted">{v.message}</p>}
        {v.state === "waiting" && (
          <div className="mt-4 rounded-lg bg-wait-bg p-4 text-sm text-wait-fg">
            <p className="flex items-center gap-2 font-medium">
              <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" /> Waiting for your Booking.com code
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Open the live page in Agent Vault.</li>
              <li>Type the code from Booking.com’s newest email. Don’t click the link in it.</li>
              <li>Press “I’m done, let my agent continue”.</li>
            </ol>
            <a href={v.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-accent-fg hover:bg-accent-hover">
              Open Agent Vault <ExternalLink aria-hidden className="size-4" />
            </a>
          </div>
        )}
        {v.state === "signed-in" && (
          <p className="mt-3 flex items-center gap-2 text-sm text-ok-fg">
            <CheckCircle2 aria-hidden className="size-4 shrink-0" /> {v.message}
          </p>
        )}
        {(v.state === "failed" || v.state === "expired") && <p className="mt-3 text-sm text-bad-fg">{v.message}</p>}
        {v.state === "none" && v.message && <p className="mt-3 text-sm text-muted">{v.message}</p>}
      </div>
    </Card>
  );
}
