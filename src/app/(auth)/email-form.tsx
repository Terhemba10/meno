"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Mail } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { requestCodeAction } from "./actions";

function GoogleIcon() {
  // Google's brand mark keeps its official colours (the only fixed colours in the UI)
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

const ERRORS: Record<string, string> = {
  "google-not-configured": "Google sign-in isn't set up on this server yet. Use your email instead.",
  "two-factor-expired": "That second step ran out. Please sign in again.",
  "google-failed": "Google sign-in didn't complete. Please try again.",
  "account-deleted": "Your account and all its data were deleted. Thanks for trying Meno.",
};

export function EmailForm({ mode, error, googleReady, emailOpen }: { mode: "sign-in" | "sign-up"; error?: string; googleReady: boolean; emailOpen: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ text: string; google?: boolean } | null>(error && ERRORS[error] ? { text: ERRORS[error] } : null);
  const [pending, start] = useTransition();
  const signUp = mode === "sign-up";

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-2xl font-semibold">{signUp ? "Never forget to book a flight again" : "Welcome back"}</h1>
      <p className="mt-2 text-sm text-muted">
        {signUp
          ? "Tired after work, busy with exams, or booking for your mum? Meno watches fares, finds the cheapest one in your budget and asks you to approve. One tap, and it's booked."
          : emailOpen ? "Sign in with Google or a one-time code. No password to remember." : "Sign in with your Google account. No password to remember."}
      </p>

      {googleReady && (
        <>
          <a
            href="/api/auth/google/start"
            className="mt-6 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-2"
          >
            <GoogleIcon /> Continue with Google
          </a>
          {emailOpen && (
            <div className="my-6 flex items-center gap-3 text-sm text-muted">
              <span className="h-px flex-1 bg-border" /> or use your email <span className="h-px flex-1 bg-border" />
            </div>
          )}
        </>
      )}

      {!emailOpen && msg && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /> {msg.text}
        </p>
      )}
      {emailOpen && <form
        className={googleReady ? "space-y-4" : "mt-6 space-y-4"}
        onSubmit={(e) => {
          e.preventDefault();
          setMsg(null);
          start(async () => {
            const r = await requestCodeAction(email);
            if (r.ok) router.push(`/verify?email=${encodeURIComponent(email.trim().toLowerCase())}&mode=${mode}`);
            else setMsg({ text: r.message ?? "Something went wrong.", google: r.googleHint });
          });
        }}
      >
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        {msg && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {msg.text}
              {msg.google && !googleReady && " (Google sign-in is being set up.)"}
            </span>
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          <Mail aria-hidden className="size-4" /> {pending ? "Sending…" : "Email me a code"}
        </Button>
      </form>}

      <p className="mt-6 text-center text-sm text-muted">
        {signUp ? (
          <>
            Already have an account?{" "}
            <Link href="/sign-in" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to Meno?{" "}
            <Link href="/sign-up" className="font-medium text-accent hover:underline">
              Create an account
            </Link>
          </>
        )}
      </p>
    </Card>
  );
}
