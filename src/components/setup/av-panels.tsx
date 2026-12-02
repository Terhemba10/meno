"use client";

/**
 * Agent Vault setup steps with REAL detection (read-only get_token_catalog through the user's own
 * connection). Meno has no card or password form: users type those into Agent Vault only.
 */
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { DoneLine, Steps } from "./panels";
import { AGENT_VAULT_DASHBOARD } from "@/lib/setup-steps";
import { updateSettingsAction } from "@/app/(app)/actions";

type Status = { connected: boolean; accessChosen: boolean; card: string | null; login: string | null; wallet: boolean; note?: string; error?: string; accessUrl?: string };

function popup(url: string) {
  window.open(url, "agentvault", "popup,width=520,height=780");
}

/** Polls the read-only status while `active`; refreshes the page when something new appears. */
function useAvStatus(active: boolean) {
  const router = useRouter();
  const [s, setS] = useState<Status | null>(null);
  const [checking, start] = useTransition();
  const check = useCallback(
    () =>
      start(async () => {
        const r = await fetch("/api/agentvault/status", { cache: "no-store" });
        const j = (await r.json()) as Status;
        setS((prev) => {
          if (!prev || prev.accessChosen !== j.accessChosen || prev.card !== j.card || prev.login !== j.login || prev.wallet !== j.wallet) router.refresh();
          return j;
        });
      }),
    [router],
  );
  useEffect(() => {
    if (!active) return;
    check();
    const t = setInterval(check, 5000);
    const onMsg = (e: MessageEvent) => e.origin === window.location.origin && (e.data as { type?: string })?.type === "meno-agentvault" && check();
    window.addEventListener("message", onMsg);
    return () => {
      clearInterval(t);
      window.removeEventListener("message", onMsg);
    };
  }, [active, check]);
  return { s, check, checking };
}

function Checking({ checking, onCheck, text }: { checking: boolean; onCheck: () => void; text: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted" role="status">
      <RefreshCw aria-hidden className={checking ? "size-4 animate-spin" : "size-4"} /> {text}
      <button type="button" onClick={onCheck} className="font-medium text-accent underline">
        Check now
      </button>
    </p>
  );
}

/* ---------- 3. Connect Agent Vault ---------- */
export function VaultPanel({ connected, accessChosen }: { connected: boolean; accessChosen: boolean }) {
  const [started, setStarted] = useState(false);
  const { s, check, checking } = useAvStatus(started || (connected && !accessChosen));
  const chosen = s?.accessChosen ?? accessChosen;
  if (connected && chosen) return <DoneLine>Agent Vault connected. Meno sees placeholders only, never your card or passwords.</DoneLine>;
  return (
    <div className="space-y-4">
      <Steps
        items={[
          "Click Connect. The Agent Vault sign-in page opens in a small window. Sign in there (Meno never sees your password).",
          <>Agent Vault then shows what Meno may use: turn on your card, your Booking.com login and <strong>Pay from the agent wallet</strong>, and save.</>,
          "Close the window. This step turns ✓ by itself.",
        ]}
      />
      <Button
        type="button"
        onClick={() => {
          popup("/api/agentvault/connect");
          setStarted(true);
        }}
      >
        <ExternalLink aria-hidden className="size-4" /> {connected ? "Reconnect Agent Vault" : "Connect Agent Vault"}
      </Button>
      {(started || connected) && (
        <>
          {(s?.connected ?? connected) && !chosen && (
            <div className="space-y-2 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
              <p>
                Signed in ✓. One more step in Agent Vault: choose what Meno may use. Turn on your card, your Booking.com login and <strong>Pay from the agent wallet</strong>,
                then save and close that window.
              </p>
              <Button type="button" variant="secondary" disabled={!s?.accessUrl} onClick={() => s?.accessUrl && popup(s.accessUrl)}>
                {s?.accessUrl ? "Choose what Meno may use" : "Checking…"} <ExternalLink aria-hidden className="size-4" />
              </Button>
            </div>
          )}
          <Checking checking={checking} onCheck={check} text="Waiting for Agent Vault…" />
          {s?.note && <p className="text-sm text-muted">{s.note}</p>}
        </>
      )}
    </div>
  );
}

/* ---------- 4. Card + limits ---------- */
export function CardPanel({ cardLabel, limitsConfirmed, connected, tripMax = 1200 }: { cardLabel: string | null; limitsConfirmed: boolean; connected: boolean; tripMax?: number }) {
  const router = useRouter();
  const [opened, setOpened] = useState(false);
  const { s, check, checking } = useAvStatus(opened && !cardLabel);
  const card = s?.card ?? cardLabel;
  const [confirm, setConfirm] = useState(limitsConfirmed);
  const [saving, start] = useTransition();
  if (card && limitsConfirmed) return <DoneLine>Card saved in Agent Vault (Meno sees {card}). Limits set.</DoneLine>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <p className="rounded-lg bg-accent-soft p-3 text-sm text-accent-soft-fg">Meno has no card form and never receives your card number or CVV. You type them into Agent Vault only.</p>
        {!connected && <p className="text-sm text-wait-fg">Connect Agent Vault first (step 3), so Meno can see that your card is there.</p>}
        <Steps
          items={[
            <>In Agent Vault, go to <strong>Vault → Cards</strong> and click <strong>Add card</strong>.</>,
            <>Then <strong>Workspace → Agent cards</strong>: set the limits shown here on the agent card Meno uses.</>,
            "Come back here. Meno checks for the card by itself.",
          ]}
        />
        <Button type="button" onClick={() => (popup(AGENT_VAULT_DASHBOARD), setOpened(true))}>
          Open Agent Vault Cards <ExternalLink aria-hidden className="size-4" />
        </Button>
        {card ? <DoneLine>Card found: {card}</DoneLine> : opened && <Checking checking={checking} onCheck={check} text="Looking for a card in your Agent Vault…" />}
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
            <dd className="text-muted">Every flight then waits for your yes in Agent Vault. Meno can never pay for a ticket without you.</dd>
          </div>
          <div>
            <dt className="font-medium">Practice mode: per transaction $40</dt>
            <dd className="text-muted">While testing, every real fare gets blocked, so you can see the block safely.</dd>
          </div>
        </dl>
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I&apos;ve set my limits in Agent Vault
        </label>
        <p className="mt-1 text-sm text-muted">
          Agent Vault doesn&apos;t let apps read limits, so you confirm this yourself; Agent Vault still enforces them. Record the values on{" "}
          <a href="/spending-rules" className="font-medium text-accent underline">Spending rules</a>.
        </p>
        <Button
          type="button"
          className="mt-4"
          disabled={!confirm || saving}
          onClick={() =>
            start(async () => {
              await updateSettingsAction({ av_limits_confirmed: true });
              router.refresh();
            })
          }
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

/* ---------- 5. Booking-site login ---------- */
export function LoginPanel({ loginLabel, connected }: { loginLabel: string | null; connected: boolean }) {
  const [opened, setOpened] = useState(false);
  const { s, check, checking } = useAvStatus(opened && !loginLabel);
  const login = s?.login ?? loginLabel;
  if (login) return <DoneLine>booking.com login saved in Agent Vault (label “{login}”). Meno sees placeholders only.</DoneLine>;
  return (
    <div className="space-y-4">
      {!connected && <p className="text-sm text-wait-fg">Connect Agent Vault first (step 3), so Meno can see the login.</p>}
      <Steps
        items={[
          <>In Agent Vault, open <strong>Vault → Logins</strong> and click <strong>Add login</strong>.</>,
          <>Website: <span className="font-mono">booking.com</span>. Enter your Booking.com email and password there, never in Meno.</>,
          "Come back here. Meno checks for the login by itself.",
        ]}
      />
      <Button type="button" onClick={() => (popup(AGENT_VAULT_DASHBOARD), setOpened(true))}>
        Open Agent Vault Logins <ExternalLink aria-hidden className="size-4" />
      </Button>
      {opened && <Checking checking={checking} onCheck={check} text="Looking for a booking.com login…" />}
    </div>
  );
}
