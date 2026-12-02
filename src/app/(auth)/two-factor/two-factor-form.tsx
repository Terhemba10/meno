"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { sendSecondFactorEmailAction, verifySecondFactorAction } from "../actions";

export function TwoFactorForm({ factors, maskedEmail }: { factors: { totp: boolean; email: boolean }; maskedEmail: string }) {
  const [mode, setMode] = useState<"totp" | "email" | "backup">(factors.totp ? "totp" : "email");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [wait, setWait] = useState(0);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const pick = (m: typeof mode) => {
    setMode(m);
    setCode("");
    setError("");
    setInfo("");
  };
  const link = "min-h-10 text-left font-medium text-accent hover:underline disabled:text-muted disabled:no-underline";
  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-2xl font-semibold">One more step</h1>
      <p className="mt-2 text-sm text-muted">
        {mode === "totp" ? "Enter the 6-digit code from your authenticator app." : mode === "email" ? `We can email a 6-digit code to ${maskedEmail}.` : "Enter one of your backup codes. Each code works once."}
      </p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          start(async () => {
            const r = await verifySecondFactorAction(code); // redirects on success
            if (r && !r.ok) {
              setError(r.message ?? "That didn't work.");
              setCode("");
            }
          });
        }}
      >
        {mode === "email" && (
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={pending || wait > 0}
            onClick={() =>
              start(async () => {
                setError("");
                const r = await sendSecondFactorEmailAction();
                if (r.ok) setInfo("Code sent. It works for 10 minutes.");
                else setError(r.message ?? "Couldn't send the email.");
                setWait(r.ok ? 60 : Math.min(r.retryInSec ?? 0, 600));
              })
            }
          >
            {wait > 0 ? `Send again in ${wait}s` : "Email me a code"}
          </Button>
        )}
        <Field label={mode === "backup" ? "Backup code" : "6-digit code"} htmlFor="code2" error={error || undefined}>
          <Input
            id="code2"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode={mode === "backup" ? "text" : "numeric"}
            autoComplete="one-time-code"
            maxLength={mode === "backup" ? 14 : 7}
            autoFocus
          />
        </Field>
        {info && (
          <p role="status" className="text-sm text-ok-fg">
            {info}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending || code.trim().length < 6}>
          {pending ? "Checking…" : "Continue"}
        </Button>
      </form>
      <div className="mt-4 flex flex-col items-start text-sm">
        {factors.totp && mode !== "totp" && (
          <button type="button" className={link} onClick={() => pick("totp")}>
            Use my authenticator app
          </button>
        )}
        {factors.email && mode !== "email" && (
          <button type="button" className={link} onClick={() => pick("email")}>
            Email me a code instead
          </button>
        )}
        {factors.totp && mode !== "backup" && (
          <button type="button" className={link} onClick={() => pick("backup")}>
            Use a backup code
          </button>
        )}
        <Link href="/sign-in" className="min-h-10 content-center text-muted hover:text-fg">
          Start again
        </Link>
      </div>
    </Card>
  );
}
