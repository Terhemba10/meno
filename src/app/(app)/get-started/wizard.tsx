"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleDashed, ExternalLink } from "lucide-react";
import { Button, Card, Meter, MockBadge, TrustBadge } from "@/components/ui";
import { CardPanel, DoneLine, EmailPanel, LoginPanel, SelfPanel, Steps, TelegramPanel, VaultPanel, WalletPanel } from "@/components/setup/panels";
import { TripForm } from "../trips/new/trip-form";
import { AGENT_VAULT_DASHBOARD, SETUP_STEPS, type StepKey } from "@/lib/setup-steps";
import { wallet } from "@/lib/sample-data";

type State = "done" | "skipped" | "todo";
const KEY = "meno-setup-mock"; // MOCK: Phase 3 stores progress on the account

const defaults = () =>
  Object.fromEntries(SETUP_STEPS.map((s) => [s.key, s.key === "email" ? "done" : "todo"])) as Record<StepKey, State>;

// Saved progress as an external store: the server snapshot is "{}", so server and client HTML match.
const listeners = new Set<() => void>();
const store = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    window.addEventListener("storage", cb);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", cb);
    };
  },
  get() {
    try {
      return localStorage.getItem(KEY) ?? "{}";
    } catch {
      return "{}";
    }
  },
  server: () => "{}",
};

function parse(raw: string): Record<StepKey, State> {
  try {
    return { ...defaults(), ...JSON.parse(raw) };
  } catch {
    return defaults();
  }
}

export function Wizard({ initial }: { initial?: StepKey }) {
  const raw = useSyncExternalStore(store.subscribe, store.get, store.server);
  const s = useMemo(() => parse(raw), [raw]);
  const [chosen, setCurrent] = useState<StepKey | undefined>(initial);
  const [walletReady, setWalletReady] = useState(false);
  const current: StepKey = chosen ?? SETUP_STEPS.find((x) => s[x.key] !== "done")?.key ?? "trip";

  function set(k: StepKey, v: State) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...parse(store.get()), [k]: v }));
    } catch {}
    listeners.forEach((l) => l());
  }
  const idx = SETUP_STEPS.findIndex((x) => x.key === current);
  const step = SETUP_STEPS[idx];
  const done = SETUP_STEPS.filter((x) => s[x.key] === "done").length;

  function next() {
    const after = SETUP_STEPS.slice(idx + 1).find((x) => s[x.key] !== "done") ?? SETUP_STEPS.find((x) => s[x.key] !== "done");
    if (after) setCurrent(after.key);
  }
  const complete = (k: StepKey) => () => {
    set(k, "done");
    setTimeout(next, 600);
  };

  const panels: Record<StepKey, React.ReactNode> = {
    email: <EmailPanel done={s.email === "done"} onDone={complete("email")} />,
    self: <SelfPanel done={s.self === "done"} onDone={complete("self")} />,
    vault: <VaultPanel done={s.vault === "done"} onDone={complete("vault")} />,
    card: <CardPanel done={s.card === "done"} onDone={complete("card")} />,
    login: <LoginPanel done={s.login === "done"} onDone={complete("login")} />,
    telegram: <TelegramPanel done={s.telegram === "done"} onDone={complete("telegram")} />,
    wallet:
      s.wallet !== "done" && !walletReady ? (
        <div className="space-y-4">
          <p className="text-sm">First, turn on your Agent Vault wallet. It&apos;s free.</p>
          <Steps
            items={[
              <>In Agent Vault, open <strong>Vault → Wallet</strong>.</>,
              <>Tick <strong>I understand and accept these terms</strong> and click <strong>Set up wallet</strong>.</>,
              "Come back here. Meno checks by itself.",
            ]}
          />
          <Button type="button" onClick={() => window.open(AGENT_VAULT_DASHBOARD, "agentvault", "popup,width=520,height=780")}>
            Open Agent Vault Wallet <ExternalLink aria-hidden className="size-4" />
          </Button>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-3">
            <MockBadge what="UI only" />
            <Button type="button" variant="secondary" onClick={() => setWalletReady(true)}>
              Simulate wallet set up
            </Button>
          </div>
        </div>
      ) : (
        <WalletPanel done={s.wallet === "done"} onDone={complete("wallet")} address={wallet.address} balance={s.wallet === "done" ? wallet.balanceUsdt : 0} />
      ),
    trip: s.trip === "done" ? <DoneLine>Your first trip is being watched.</DoneLine> : <TripForm compact onDone={complete("trip")} />,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-sm text-muted">
          Everything happens here, step by step. Skip any step and come back later. Meno never asks for your card number, CVV, site passwords or keys.
        </p>
        <MockBadge what="progress saved in this browser only" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit p-4">
          <p className="text-sm font-medium">
            {done} of {SETUP_STEPS.length} done
          </p>
          <div className="mt-2">
            <Meter value={done} max={SETUP_STEPS.length} label="Setup progress" tone="ok" />
          </div>
          <ol className="mt-4 space-y-1">
            {SETUP_STEPS.map((x, i) => {
              const st = s[x.key];
              const on = x.key === current;
              return (
                <li key={x.key}>
                  <button
                    type="button"
                    onClick={() => setCurrent(x.key)}
                    aria-current={on ? "step" : undefined}
                    className={clsx("flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm", on ? "bg-accent-soft font-semibold text-accent-soft-fg" : "hover:bg-surface-2")}
                  >
                    {st === "done" ? (
                      <CheckCircle2 aria-hidden className="size-5 shrink-0 text-ok-fg" />
                    ) : st === "skipped" ? (
                      <CircleDashed aria-hidden className="size-5 shrink-0 text-wait-fg" />
                    ) : (
                      <Circle aria-hidden className="size-5 shrink-0 text-muted" />
                    )}
                    <span className="flex-1">
                      {i + 1}. {x.short}
                    </span>
                    <span className="sr-only">{st === "done" ? "done" : st === "skipped" ? "skipped" : "to do"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card>
          <div className="mb-4 flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-fg">
              <step.icon aria-hidden className="size-5" />
            </span>
            <div>
              <p className="text-sm text-muted">
                Step {idx + 1} of {SETUP_STEPS.length}
              </p>
              <h2 className="text-xl font-semibold">{step.label}</h2>
              <p className="text-sm text-muted">{step.why}</p>
            </div>
          </div>

          {panels[current]}

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" disabled={idx === 0} onClick={() => setCurrent(SETUP_STEPS[idx - 1].key)}>
              <ChevronLeft aria-hidden className="size-4" /> Back
            </Button>
            <span className="flex-1" />
            {s[current] !== "done" && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  set(current, "skipped");
                  next();
                }}
              >
                Skip for now
              </Button>
            )}
            {done === SETUP_STEPS.length ? (
              <Link href="/" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover">
                Go to Overview
              </Link>
            ) : (
              idx < SETUP_STEPS.length - 1 && (
                <Button type="button" variant={s[current] === "done" ? "primary" : "ghost"} onClick={() => setCurrent(SETUP_STEPS[idx + 1].key)}>
                  Next <ChevronRight aria-hidden className="size-4" />
                </Button>
              )
            )}
          </div>
        </Card>
      </div>
      <TrustBadge />
    </div>
  );
}
