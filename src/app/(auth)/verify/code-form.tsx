"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, MockBadge } from "@/components/ui";

const LEN = 6;
const COOLDOWN = 60;

export function CodeForm({ email, next }: { email: string; next: string }) {
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(""));
  const [error, setError] = useState("");
  const [left, setLeft] = useState(COOLDOWN);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  function setAt(i: number, v: string) {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      // pasted the whole code
      const all = clean.slice(0, LEN).split("");
      setDigits(Array.from({ length: LEN }, (_, k) => all[k] ?? ""));
      refs.current[Math.min(all.length, LEN - 1)]?.focus();
      return;
    }
    setDigits((d) => d.map((x, k) => (k === i ? clean : x)));
    if (clean && i < LEN - 1) refs.current[i + 1]?.focus();
  }

  const code = digits.join("");

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
      <p className="mt-2 text-sm text-muted">
        We sent a 6-digit code to <span className="font-medium text-fg">{email || "your email"}</span>. It works once, for 10 minutes.
      </p>

      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length !== LEN) return setError("Enter all 6 digits.");
          setError("");
          // MOCK: Phase 3 checks a hashed, one-time code (5 tries max)
          router.push(next);
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Verification code</legend>
          <div className="flex justify-between gap-2">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                value={d}
                onChange={(e) => setAt(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus();
                }}
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={i === 0 ? LEN : 1}
                aria-label={`Digit ${i + 1}`}
                aria-invalid={!!error}
                className="h-14 w-full min-w-0 max-w-12 flex-1 rounded-lg border border-border bg-surface text-center font-mono text-xl text-fg focus-visible:outline-2 focus-visible:outline-ring"
              />
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-bad-fg">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full">
          Continue
        </Button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          disabled={left > 0}
          onClick={() => setLeft(COOLDOWN)}
          className="min-h-10 font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
        >
          {left > 0 ? `Resend code in ${left}s` : "Resend code"}
        </button>
        <Link href="/sign-in" className="min-h-10 content-center text-muted hover:text-fg">
          Use a different email
        </Link>
      </div>
      <div className="mt-4 flex justify-center">
        <MockBadge what="any 6 digits work until Phase 3" />
      </div>
    </Card>
  );
}
