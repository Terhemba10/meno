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
import clsx from "clsx";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Smartphone } from "lucide-react";
import { Button, MockBadge } from "@/components/ui";
import { Field, Select } from "@/components/forms";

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

function Simulate({ onClick, label = "Simulate success" }: { onClick: () => void; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-3">
      <MockBadge what="UI only" />
      <Button type="button" variant="secondary" onClick={onClick}>
        {label}
      </Button>
    </div>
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

/* ---------- 2. Self ID ---------- */
const EU = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"];
const COUNTRIES: [string, string][] = [
  ["NG", "Nigeria"], ["QA", "Qatar"], ["GH", "Ghana"], ["AE", "United Arab Emirates"], ["GB", "United Kingdom"], ["US", "United States"],
  ["IN", "India"], ["DE", "Germany"], ["FR", "France"], ["ES", "Spain"], ["IT", "Italy"], ["NL", "Netherlands"], ["KE", "Kenya"], ["ZA", "South Africa"],
];
/** Per Self docs: national ID cards = EU ID cards; India = Aadhaar. Everyone else: passport. */
export function idCardSupport(country: string): "eu-id" | "aadhaar" | null {
  if (EU.includes(country)) return "eu-id";
  if (country === "IN") return "aadhaar";
  return null;
}

export function SelfPanel({ done, onDone }: PanelProps) {
  const [doc, setDoc] = useState<"passport" | "id">("passport");
  const [country, setCountry] = useState("NG");
  const [qr, setQr] = useState(false);
  const support = idCardSupport(country);

  if (done) return <DoneLine>Verified human ✓. Your Self Agent ID is linked to Meno.</DoneLine>;

  return (
    <div className="space-y-4">
      <Field label="Country that issued your document" htmlFor="self-country">
        <Select id="self-country" value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map(([c, n]) => (
            <option key={c} value={c}>
              {n}
            </option>
          ))}
        </Select>
      </Field>
      <div role="radiogroup" aria-label="Document" className="grid gap-2 sm:grid-cols-2">
        {[
          ["passport", "Option A · Passport", "Any biometric passport with a chip"],
          ["id", "Option B · Government ID card", support === "aadhaar" ? "Aadhaar" : support === "eu-id" ? "EU national ID card with a chip" : "Only where Self supports it"],
        ].map(([v, t, s]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={doc === v}
            onClick={() => setDoc(v as "passport" | "id")}
            className={clsx("rounded-lg border p-3 text-left", doc === v ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-2")}
          >
            <span className={clsx("block text-sm font-semibold", doc === v && "text-accent-soft-fg")}>{t}</span>
            <span className={clsx("block text-sm", doc === v ? "text-accent-soft-fg" : "text-muted")}>{s}</span>
          </button>
        ))}
      </div>

      {doc === "id" && !support ? (
        <p className="flex items-start gap-2 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg" role="alert">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /> Not available for your country yet. Use your passport.
        </p>
      ) : !qr ? (
        <Button type="button" onClick={() => setQr(true)}>
          <Smartphone aria-hidden className="size-4" /> Verify with Self
        </Button>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="rounded-xl bg-white p-3 ring-1 ring-border" aria-label="Self QR code (MOCK)">
            {/* MOCK: the real QR comes from Self's registration session (session.deepLink) */}
            <QRCodeSVG value="https://self.xyz/MOCK-not-a-real-session" size={168} />
          </div>
          <div className="space-y-3">
            <Steps
              items={[
                "Open the Self app on your phone (free on the App Store and Google Play).",
                "Scan this QR code with the Self app.",
                `Hold your ${doc === "passport" ? "passport" : "ID card"} against the back of the phone so it can read the chip.`,
                "Keep this page open. It turns ✓ by itself.",
              ]}
            />
            <Waiting>Waiting for the Self app…</Waiting>
            <p className="text-sm text-muted">Meno never sees or stores your document, its number or its photo. It gets only Self&apos;s proof and your name for the passenger check.</p>
            <Simulate onClick={onDone} label="Simulate Self verified" />
          </div>
        </div>
      )}
    </div>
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
