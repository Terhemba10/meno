import { CreditCard, ExternalLink, Lock, ShieldCheck, Wallet } from "lucide-react";
import { Card, CardHeader, Meter, PageIntro, TrustBadge } from "@/components/ui";
import { LimitsForm } from "./limits-form";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { x402SpentToday } from "@/server/repo";
import { AGENT_VAULT_DASHBOARD } from "@/lib/setup-steps";
import { FLIGHTS_X402_PRICE } from "@/lib/celo";
import { usdt } from "@/lib/format";

export const metadata = { title: "Spending rules" };

export default async function SpendingRulesPage() {
  const u = await requireUser();
  const spent = await x402SpentToday((await db()), u.id);
  const open = (
    <a href={AGENT_VAULT_DASHBOARD} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover">
      Open Agent Vault dashboard <ExternalLink aria-hidden className="size-4" />
    </a>
  );
  return (
    <div className="space-y-6">
      <PageIntro right={open}>
        Meno has its own daily cap, and Agent Vault limits the wallet that pays for fare checks. Meno doesn&apos;t use your card: you book and pay for flights yourself. Agent Vault doesn&apos;t let apps read your limits, so record the values you set there below.
      </PageIntro>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <CreditCard aria-hidden className="size-5" /> Card limits in Agent Vault
            </span>
          }
          sub={`${u.av_card_label ?? "Your default agent card"} · Meno doesn't use this card`}
        />
        <LimitsForm
          confirmField="av_limits_confirmed"
          defs={[
            { field: "av_limit_per_tx", label: "Per transaction ($)", value: u.av_limit_per_tx, hint: "Above this, blocked" },
            { field: "av_limit_confirm_above", label: "Confirm above ($)", value: u.av_limit_confirm_above, hint: "Waits for your yes" },
            { field: "av_limit_daily", label: "Daily ($)", value: u.av_limit_daily },
            { field: "av_limit_weekly", label: "Weekly ($)", value: u.av_limit_weekly },
            { field: "av_limit_monthly", label: "Monthly ($)", value: u.av_limit_monthly },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Wallet aria-hidden className="size-5" /> x402 wallet card (fare checks)
            </span>
          }
          sub={`${u.av_x402_card_label ?? "Wallet-only agent card"} · pays for paid fare checks, never flights`}
        />
        <LimitsForm
          defs={[
            { field: "av_x402_per_payment", label: "Per payment ($)", value: u.av_x402_per_payment, hint: `A check costs $${FLIGHTS_X402_PRICE}` },
            { field: "av_x402_daily", label: "Daily ($)", value: u.av_x402_daily },
            { field: "av_x402_weekly", label: "Weekly ($)", value: u.av_x402_weekly },
            { field: "av_x402_monthly", label: "Monthly ($)", value: u.av_x402_monthly },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck aria-hidden className="size-5" /> Meno&apos;s own daily x402 cap
            </span>
          }
          sub="Paid fare checks stop for the day when this is reached, and you get an alert. Change it in Settings."
        />
        <div className="flex flex-wrap items-end gap-6">
          <div>
            <p className="text-sm text-muted">Spent today</p>
            <p className="text-2xl font-semibold">{usdt(spent)}</p>
          </div>
          <div>
            <p className="text-sm text-muted">Daily cap</p>
            <p className="text-2xl font-semibold">{usdt(u.x402_daily_cap)}</p>
          </div>
          <div>
            <p className="text-sm text-muted">Per fare check</p>
            <p className="text-2xl font-semibold">{usdt(FLIGHTS_X402_PRICE)}</p>
          </div>
        </div>
        <div className="mt-4">
          <Meter value={spent} max={u.x402_daily_cap || 0.25} label="x402 spend today against cap" />
        </div>
        <p className="mt-2 text-sm text-muted">{Math.max(0, Math.floor((u.x402_daily_cap - spent) / FLIGHTS_X402_PRICE))} checks left today.</p>
      </Card>

      <p className="flex items-center gap-2 text-sm text-muted">
        <Lock aria-hidden className="size-4" /> You book and pay for flights yourself. Meno never pays for them.
      </p>
      <TrustBadge />
    </div>
  );
}
