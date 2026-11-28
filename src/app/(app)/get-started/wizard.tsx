"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleDashed, ExternalLink } from "lucide-react";
import { Button, Card, Meter, MockBadge, TrustBadge } from "@/components/ui";
import { DoneLine, SelfPanel, Steps, TelegramPanel } from "@/components/setup/panels";
import { CardPanel, LoginPanel, VaultPanel } from "@/components/setup/av-panels";
import { WalletFunding, type BalancesView } from "@/components/setup/wallet-card";
import { WalletAddressForm } from "@/components/setup/wallet-address-form";
import { TripForm } from "../trips/new/trip-form";
import { AGENT_VAULT_DASHBOARD, SETUP_STEPS, type StepKey } from "@/lib/setup-steps";
import { skipStepAction } from "../actions";

type State = "done" | "skipped" | "todo";

/** Steps whose detection is still simulated in this phase (labelled MOCK in their panels). */
const LATER: Partial<Record<StepKey, string>> = { self: "soon", telegram: "soon" };

export function Wizard({
  initial,
  state,
  email,
  wallet,
  balances,
  tripMax,
  av,
}: {
  av: { connected: boolean; accessChosen: boolean; card: string | null; login: string | null; limitsConfirmed: boolean };
  initial?: StepKey;
  state: Record<StepKey, State>;
  email: string;
  wallet: string | null;
  balances: BalancesView;
  tripMax: number | null;
}) {
  const firstOpen = SETUP_STEPS.find((x) => state[x.key] === "todo")?.key ?? SETUP_STEPS.find((x) => state[x.key] !== "done")?.key ?? "trip";
  const [current, setCurrent] = useState<StepKey>(initial ?? firstOpen);
  // UI-only progress for steps that are simulated until their phase (never written to the database)
  const [simulated, setSimulated] = useState<Partial<Record<StepKey, boolean>>>({});
  const [pending, start] = useTransition();

  const st = (k: StepKey): State => (state[k] === "done" || simulated[k] ? "done" : state[k]);
  const idx = SETUP_STEPS.findIndex((x) => x.key === current);
  const step = SETUP_STEPS[idx];
  const done = SETUP_STEPS.filter((x) => st(x.key) === "done").length;

  const go = (k: StepKey) => setCurrent(k);
  function next() {
    const after = SETUP_STEPS.slice(idx + 1).find((x) => st(x.key) !== "done") ?? SETUP_STEPS.find((x) => st(x.key) !== "done");
    if (after) go(after.key);
  }
  const simulate = (k: StepKey) => () => {
    setSimulated((p) => ({ ...p, [k]: true }));
    setTimeout(next, 500);
  };

  const panels: Record<StepKey, React.ReactNode> = {
    email: <DoneLine>Email confirmed: {email}. Email alerts go here.</DoneLine>,
    self: <SelfPanel done={st("self") === "done"} onDone={simulate("self")} />,
    vault: <VaultPanel connected={av.connected} accessChosen={av.accessChosen} />,
    card: <CardPanel cardLabel={av.card} limitsConfirmed={av.limitsConfirmed} connected={av.accessChosen} tripMax={tripMax ?? 1200} />,
    login: <LoginPanel loginLabel={av.login} connected={av.accessChosen} />,
    telegram: <TelegramPanel done={st("telegram") === "done"} onDone={simulate("telegram")} />,
    wallet: wallet ? (
      <div className="space-y-4">
        {st("wallet") === "done" && <DoneLine>Wallet funded. Fare checks can be paid.</DoneLine>}
        <WalletFunding address={wallet} balances={balances} />
        {st("wallet") !== "done" && <p className="text-sm text-muted">This step turns ✓ when Meno sees a balance on Celo. Reload the page after sending.</p>}
      </div>
    ) : (
      <div className="space-y-4">
        <Steps
          items={[
            <>In Agent Vault, open <strong>Vault → Wallet</strong>. If it&apos;s new, tick <strong>I understand and accept these terms</strong> and click <strong>Set up wallet</strong>.</>,
            <>Copy the wallet <strong>Address</strong> and paste it below, once.</>,
          ]}
        />
        <Button type="button" variant="secondary" onClick={() => window.open(AGENT_VAULT_DASHBOARD, "agentvault", "popup,width=520,height=780")}>
          Open Agent Vault Wallet <ExternalLink aria-hidden className="size-4" />
        </Button>
        <WalletAddressForm />
      </div>
    ),
    trip: st("trip") === "done" ? <DoneLine>Your first trip is being watched.</DoneLine> : <TripForm compact redirectTo="/get-started" />,
  };

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted">
        Everything happens here, step by step. Skip any step and come back later. Meno never asks for your card number, CVV, site passwords or keys.
      </p>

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
              const s = st(x.key);
              const on = x.key === current;
              return (
                <li key={x.key}>
                  <button
                    type="button"
                    onClick={() => go(x.key)}
                    aria-current={on ? "step" : undefined}
                    className={clsx("flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm", on ? "bg-accent-soft font-semibold text-accent-soft-fg" : "hover:bg-surface-2")}
                  >
                    {s === "done" ? (
                      <CheckCircle2 aria-hidden className="size-5 shrink-0 text-ok-fg" />
                    ) : s === "skipped" ? (
                      <CircleDashed aria-hidden className="size-5 shrink-0 text-wait-fg" />
                    ) : (
                      <Circle aria-hidden className="size-5 shrink-0 text-muted" />
                    )}
                    <span className="flex-1">
                      {i + 1}. {x.short}
                    </span>
                    <span className="sr-only">{s === "done" ? "done" : s === "skipped" ? "skipped" : "to do"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card>
          <div className="mb-4 flex flex-wrap items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-fg">
              <step.icon aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">
                Step {idx + 1} of {SETUP_STEPS.length}
              </p>
              <h2 className="text-xl font-semibold">{step.label}</h2>
              <p className="text-sm text-muted">{step.why}</p>
            </div>
            {LATER[current] && <MockBadge what="automatic detection coming soon" />}
          </div>

          {panels[current]}

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" disabled={idx === 0} onClick={() => go(SETUP_STEPS[idx - 1].key)}>
              <ChevronLeft aria-hidden className="size-4" /> Back
            </Button>
            <span className="flex-1" />
            {st(current) !== "done" && (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await skipStepAction(current, true);
                    next();
                  })
                }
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
                <Button type="button" variant={st(current) === "done" ? "primary" : "ghost"} onClick={() => go(SETUP_STEPS[idx + 1].key)}>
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
