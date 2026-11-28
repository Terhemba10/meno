"use client";

/**
 * Setup step panels, shared by Get started, My ID, Wallet and Settings.
 * PHASE 2 = UI only. Every "Simulate" button is MOCK and is replaced by real detection:
 *  - Self: @selfxyz/agent-sdk requestRegistration() QR + waitForCompletion() polling (Phase 6)
 *  - Agent Vault: OAuth sign-in, then get_token_catalog polling for cards/logins/wallets (Phase 4)
 */
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createTelegramLinkAction } from "@/app/(app)/actions";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";

export type PanelProps = { done: boolean; onDone: () => void };

export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3 text-sm">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-fg">{i + 1}</span>
          <span className="pt-0.5">{it}</span>
        </li>
      ))}
    </ol>
  );
}

export function DoneLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-ok-bg px-4 py-3 text-sm font-medium text-ok-fg" role="status">
      <CheckCircle2 aria-hidden className="size-5" /> {children}
    </p>
  );
}

function Waiting({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted" role="status">
      <Loader2 aria-hidden className="size-4 animate-spin" /> {children}
    </p>
  );
}

/* ---------- 1. Email ---------- */
export function EmailPanel({ done }: PanelProps) {
  return done ? (
    <DoneLine>Email confirmed. Alerts go to this address.</DoneLine>
  ) : (
    <p className="text-sm text-muted">Sign in with your email and the 6-digit code we send you.</p>
  );
}

/* ---------- 6. Telegram ---------- */
/** Real: opens t.me/MenoFlightBot?start=<one-time token>; the bot links the chat; this page notices by itself. */
export function TelegramPanel({ done }: { done: boolean }) {
  const router = useRouter();
  const [opened, setOpened] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!opened || done) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [opened, done, router]);
  if (done) return <DoneLine>Telegram connected. Alerts arrive instantly; email alerts go to your confirmed email.</DoneLine>;
  return (
    <div className="space-y-4">
      <Steps items={["Click Connect Telegram. Telegram opens the Meno bot (@MenoFlightBot).", "Tap Start. That's all: no codes to copy.", "This step turns ✓ by itself."]} />
      <Button
        type="button"
        onClick={async () => {
          setErr("");
          const w = window.open("", "_blank");
          try {
            const { url } = await createTelegramLinkAction();
            if (w) w.location.href = url;
            else window.location.href = url;
            setOpened(true);
          } catch {
            w?.close();
            setErr("Couldn't create a link. Try again.");
          }
        }}
      >
        Connect Telegram <ExternalLink aria-hidden className="size-4" />
      </Button>
      {err && <p role="alert" className="text-sm text-bad-fg">{err}</p>}
      {opened && <Waiting>Waiting for you to tap Start in Telegram… (the link works once, for 30 minutes)</Waiting>}
    </div>
  );
}
