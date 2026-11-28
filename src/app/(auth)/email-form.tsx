"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { Button, Card, MockBadge } from "@/components/ui";
import { Field, Input } from "@/components/forms";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

export function EmailForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const signUp = mode === "sign-up";

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">{signUp ? "Never forget to book a flight again" : "Welcome back"}</h1>
      <p className="mt-2 text-sm text-muted">
        {signUp
          ? "Meno watches fares for you, finds the cheapest one in your budget and asks you to approve. One tap, and it's booked."
          : "Sign in with a one-time code. No password to remember."}
      </p>

      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          // MOCK: Phase 3 emails a real 6-digit code via Resend
          router.push(`/verify?email=${encodeURIComponent(email)}&mode=${mode}`);
        }}
      >
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          <Mail aria-hidden className="size-4" /> {busy ? "Sending…" : "Email me a code"}
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="secondary" className="w-full" onClick={() => router.push(signUp ? "/get-started" : "/")}>
        <GoogleIcon /> Continue with Google
      </Button>
      <div className="mt-3 flex justify-center">
        <MockBadge what="no real sign-in until Phase 3" />
      </div>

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
