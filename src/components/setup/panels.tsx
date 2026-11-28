"use client";

/**
 * Setup step panels, shared by Get started, My ID, Wallet and Settings.
 * PHASE 2 = UI only. Every "Simulate" button is MOCK and is replaced by real detection:
 *  - Self: @selfxyz/agent-sdk requestRegistration() QR + waitForCompletion() polling (Phase 6)
 *  - Agent Vault: OAuth sign-in, then get_token_catalog polling for cards/logins/wallets (Phase 4)
 *  - Telegram: t.me/<bot>?start=<one-time token>, linked by the bot webhook (Phase 5)
 */
import { useEffect, useState, type ReactNode } from "react";
import clsx from "clsx";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Loader2, Smartphone } from "lucide-react";
import { Button, MockBadge } from "@/components/ui";
import { Field, Select } from "@/components/forms";
import { AGENT_VAULT_DASHBOARD, USDT_FAUCET, USDT_FAUCET_CODE } from "@/lib/setup-steps";
import { usdt } from "@/lib/format";

export type PanelProps = { done: boolean; onDone: () => void };

function openPopup(url: string, name: string) {
  window.open(url, name, "popup,width=520,height=780,noopener=no");
}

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

/* ---------- 3. Agent Vault connection ---------- */
export function VaultPanel({ done, onDone }: PanelProps) {
  const [stage, setStage] = useState<"start" | "signing" | "access">("start");
  if (done) return <DoneLine>Agent Vault connected. Meno can see placeholders only.</DoneLine>;
  return (
    <div className="space-y-4">
      <Steps
        items={[
          "Click Connect. Agent Vault opens in a small window. Sign in or create a free account there.",
          <>Agent Vault then asks what Meno may use. Turn on your card, your booking-site login and <strong>Pay from the agent wallet</strong>.</>,
          "Close the window. Meno notices by itself.",
        ]}
      />
      {stage === "start" && (
        <Button
          type="button"
          onClick={() => {
            setStage("signing");
            // MOCK: Phase 4 starts Agent Vault's OAuth (PKCE) flow here
          }}
        >
          <ExternalLink aria-hidden className="size-4" /> Connect Agent Vault
        </Button>
      )}
      {stage === "signing" && (
        <>
          <Waiting>Waiting for you to sign in to Agent Vault…</Waiting>
          <Simulate onClick={() => setStage("access")} label="Simulate signed in" />
        </>
      )}
      {stage === "access" && (
        <>
          <Waiting>Signed in. Waiting for you to choose what Meno may use (Connected apps)…</Waiting>
          <Button type="button" variant="secondary" onClick={() => openPopup(AGENT_VAULT_DASHBOARD, "agentvault")}>
            Open Connected apps <ExternalLink aria-hidden className="size-4" />
          </Button>
          <Simulate onClick={onDone} label="Simulate access chosen" />
        </>
      )}
    </div>
  );
}

/* ---------- 4. Card + limits ---------- */
export function CardPanel({ done, onDone, tripMax = 1200 }: PanelProps & { tripMax?: number }) {
  const [opened, setOpened] = useState(false);
  const [limitsConfirmed, setLimitsConfirmed] = useState(false);
  const [cardSeen, setCardSeen] = useState(false);
  if (done) return <DoneLine>Card saved in Agent Vault (shown to Meno as AV-CARD-1 · Visa ••••). Limits set.</DoneLine>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent-soft-fg">
          Meno has no card form and never receives your card number or CVV. You type them into Agent Vault only.
        </p>
        <Steps
          items={[
            <>In Agent Vault, go to <strong>Vault → Cards</strong> and click <strong>Add card</strong>.</>,
            <>Then <strong>Workspace → Agent cards</strong>: set the limits below on the agent card Meno uses.</>,
            "Come back here. Meno checks for the card by itself.",
          ]}
        />
        <Button type="button" onClick={() => (openPopup(AGENT_VAULT_DASHBOARD, "agentvault"), setOpened(true))}>
          Open Agent Vault Cards <ExternalLink aria-hidden className="size-4" />
        </Button>
        {opened && !cardSeen && (
          <>
            <Waiting>Looking for a card in Agent Vault…</Waiting>
            <Simulate onClick={() => setCardSeen(true)} label="Simulate card found" />
          </>
        )}
        {cardSeen && <DoneLine>Card found: AV-CARD-1 · Visa ••••</DoneLine>}
      </div>
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm font-semibold">Suggested limits</p>
        <dl className="mt-3 space-y-3 text-sm">
          <div>
            <dt className="font-medium">Per transaction: your trip&apos;s max price (${tripMax.toLocaleString("en-US")})</dt>
            <dd className="text-muted">Nothing above your own budget can ever be paid, even if something goes wrong.</dd>
          </div>
          <div>
            <dt className="font-medium">Require confirmation above: $20</dt>
            <dd className="text-muted">Every flight then waits for your yes in Agent Vault. Meno can never pay a ticket without you.</dd>
          </div>
          <div>
            <dt className="font-medium">Practice mode: per transaction $40</dt>
            <dd className="text-muted">While testing, every real fare gets blocked, so you can see the block safely.</dd>
          </div>
        </dl>
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={limitsConfirmed} onChange={(e) => setLimitsConfirmed(e.target.checked)} />
          I&apos;ve set my limits in Agent Vault
        </label>
        <p className="mt-1 text-sm text-muted">Agent Vault doesn&apos;t let apps read limits, so you confirm this step yourself. Agent Vault still enforces your limits on every payment.</p>
        <Button type="button" className="mt-4" disabled={!cardSeen || !limitsConfirmed} onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

/* ---------- 5. Booking-site login ---------- */
export function LoginPanel({ done, onDone }: PanelProps) {
  const [opened, setOpened] = useState(false);
  if (done) return <DoneLine>booking.com login saved in Agent Vault (label “booking”). Meno sees placeholders only.</DoneLine>;
  return (
    <div className="space-y-4">
      <Steps
        items={[
          <>In Agent Vault, open <strong>Vault → Logins</strong> and click <strong>Add login</strong>.</>,
          <>Website: <span className="font-mono">booking.com</span>. Enter your Booking.com email and password there, never in Meno.</>,
          "Come back here. Meno checks for the login by itself.",
        ]}
      />
      <Button type="button" onClick={() => (openPopup(AGENT_VAULT_DASHBOARD, "agentvault"), setOpened(true))}>
        Open Agent Vault Logins <ExternalLink aria-hidden className="size-4" />
      </Button>
      {opened && (
        <>
          <Waiting>Looking for a booking.com login…</Waiting>
          <Simulate onClick={onDone} label="Simulate login found" />
        </>
      )}
    </div>
  );
}

/* ---------- 6. Telegram ---------- */
export function TelegramPanel({ done, onDone }: PanelProps) {
  const [opened, setOpened] = useState(false);
  if (done) return <DoneLine>Telegram connected. Email alerts go to your confirmed email.</DoneLine>;
  return (
    <div className="space-y-4">
      <Steps
        items={["Click Connect Telegram. Telegram opens the Meno bot.", "Tap Start. That's all: no codes to copy.", "This step turns ✓ by itself."]}
      />
      <Button
        type="button"
        onClick={() => {
          setOpened(true);
          // MOCK: Phase 5 opens https://t.me/<MenoBot>?start=<one-time link token>
        }}
      >
        Connect Telegram <ExternalLink aria-hidden className="size-4" />
      </Button>
      {opened && (
        <>
          <Waiting>Waiting for you to tap Start in Telegram…</Waiting>
          <Simulate onClick={onDone} label="Simulate Start tapped" />
        </>
      )}
    </div>
  );
}

/* ---------- 7. Wallet ---------- */
export function WalletPanel({ done, onDone, address, balance }: PanelProps & { address: string; balance: number }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-3 rounded-xl border-2 border-bad-dot bg-bad-bg p-4 text-base font-semibold text-bad-fg" role="alert">
        <AlertTriangle aria-hidden className="mt-0.5 size-6 shrink-0" />
        Send only USD₮, USDC or USA₮ on the CELO network. Anything else, or any other network, may be lost.
      </p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="self-start rounded-xl bg-white p-3 ring-1 ring-border" aria-label="Wallet address QR code">
          <QRCodeSVG value={address} size={152} />
        </div>
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-muted">Your Agent Vault wallet on Celo</p>
          <p className="break-all font-mono text-sm">{address}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              navigator.clipboard?.writeText(address).then(() => setCopied(true), () => setCopied(false));
            }}
          >
            <Copy aria-hidden className="size-4" /> {copied ? "Copied" : "Copy address"}
          </Button>
          <p className="text-sm">
            Balance <span className="font-semibold">{usdt(balance)}</span>
            {balance < 0.2 && <span className="ml-2 text-bad-fg">Low: add funds</span>}
          </p>
        </div>
      </div>
      <Steps
        items={[
          <>On an exchange, withdraw USD₮ and choose the <strong>Celo</strong> network. Send a tiny test amount first.</>,
          "Paste the address above as the destination. 1–2 USD₮ pays for about 40–80 fare checks.",
          <>
            Just testing? Claim 0.10 USD₮ from the{" "}
            <a href={USDT_FAUCET} target="_blank" rel="noreferrer" className="font-medium text-accent underline">
              hackathon faucet
            </a>{" "}
            with code <span className="font-mono">{USDT_FAUCET_CODE}</span>.
          </>,
        ]}
      />
      {!done && <Simulate onClick={onDone} label="Simulate funds arrived" />}
      {done && <DoneLine>Wallet funded.</DoneLine>}
    </div>
  );
}
