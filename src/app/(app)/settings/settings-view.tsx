"use client";

import { CHECK_EVERY } from "@/lib/check-every";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Circle, CircleDashed, Pause, Play, Send } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { Field, Input, Select, Switch } from "@/components/forms";
import { ThemeSelect } from "@/components/theme";
import { SampleToggle } from "@/components/sample-toggle";
import { EVENTS, type EventKind } from "@/lib/events";
import { SETUP_STEPS, type StepKey } from "@/lib/setup-steps";
import { ERC8004_REGISTER_TX, MENO_AGENT_WALLET } from "@/lib/celo";
import { disconnectTelegramAction, sendSummaryNowAction, sendTestNotificationAction, setNotificationPrefAction, setPausedAction, updateSettingsAction } from "../actions";

type Prefs = Record<string, { telegram: boolean; email: boolean }>;
export type SettingsUser = {
  name: string;
  email: string;
  timezone: string;
  display_currency: string;
  paused: boolean;
  check_every_min: number;
  x402_daily_cap: number;
  approval_timer_min: number;
  summary_time: string;
  send_everything: boolean;
  daily_summary: boolean;
  llm_provider: string;
  telegram: boolean;
  auto_checks_per_day: number;
  max_booking_usd: number | null;
  emailOk: boolean;
};

const CURRENCIES = ["USD", "QAR", "NGN", "GBP", "EUR", "AED", "GHS", "KES", "ZAR", "INR", "CAD"];

function useSaver() {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<"" | "saved" | "error">("");
  const save = (patch: Record<string, unknown>) =>
    start(async () => {
      const r = await updateSettingsAction(patch);
      setStatus(r.ok ? "saved" : "error");
    });
  return { pending, status, save };
}

export function SettingsView({
  user,
  prefs,
  setup,
  hasSample,
  erc8004Id,
}: {
  user: SettingsUser;
  prefs: Prefs;
  setup: Record<StepKey, "done" | "skipped" | "todo">;
  hasSample: boolean;
  erc8004Id: string | null;
}) {
  const s = useSaver();
  const [everything, setEverything] = useState(user.send_everything);
  const [daily, setDaily] = useState(user.daily_summary);
  const [perEvent, setPerEvent] = useState<Record<string, { telegram: boolean; email: boolean }>>(() =>
    Object.fromEntries(EVENTS.map((e) => [e.kind, prefs[e.kind] ?? { telegram: true, email: true }])),
  );
  const [paused, setPaused] = useState(user.paused);
  const [pausing, startPause] = useTransition();
  const [tested, setTested] = useState("");
  const [testing, startTest] = useTransition();
  const groups = [...new Set(EVENTS.map((e) => e.group))];

  return (
    <div className="space-y-6">
      <p aria-live="polite" className="min-h-5 text-sm">
        {s.pending ? <span className="text-muted">Saving…</span> : s.status === "saved" ? <span className="text-ok-fg">Saved</span> : s.status === "error" ? <span className="text-bad-fg">That value wasn&apos;t accepted.</span> : null}
      </p>

      <Card id="setup">
        <CardHeader title="Setup" sub="The same steps as Get started. Open any step to finish or redo it." />
        <ul className="divide-y divide-border">
          {SETUP_STEPS.map((st) => (
            <li key={st.key}>
              <Link href={`/get-started?step=${st.key}`} className="flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-surface-2">
                {setup[st.key] === "done" ? (
                  <CheckCircle2 aria-hidden className="size-5 text-ok-fg" />
                ) : setup[st.key] === "skipped" ? (
                  <CircleDashed aria-hidden className="size-5 text-wait-fg" />
                ) : (
                  <Circle aria-hidden className="size-5 text-muted" />
                )}
                <st.icon aria-hidden className="size-4 text-muted" />
                <span className="flex-1 text-sm font-medium">{st.label}</span>
                <span className="text-sm text-muted">{setup[st.key] === "done" ? "Done" : setup[st.key] === "skipped" ? "Skipped" : "To do"}</span>
                <ChevronRight aria-hidden className="size-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Profile" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" htmlFor="name">
            <Input id="name" defaultValue={user.name} maxLength={80} onBlur={(e) => e.target.value !== user.name && s.save({ name: e.target.value })} />
          </Field>
          <Field label={user.emailOk ? "Email (alerts go here)" : "Email"} htmlFor="email">
            <Input id="email" value={user.email} readOnly aria-readonly />
          </Field>
          <Field label="Time zone" htmlFor="tz" hint="Used for the daily summary and times in Meno.">
            <Input id="tz" defaultValue={user.timezone} onBlur={(e) => e.target.value !== user.timezone && s.save({ timezone: e.target.value.trim() })} />
          </Field>
          <Field label="Display currency" htmlFor="dcur">
            <Select id="dcur" defaultValue={user.display_currency} onChange={(e) => s.save({ display_currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Appearance" sub="Saved on your account, so it follows you to every device." />
        <ThemeSelect />
      </Card>

      <Card id="notifications">
        <CardHeader
          title="Notifications"
          sub={user.emailOk ? "Important alerts arrive at once with sound. Routine ones arrive silently on Telegram, and by email in the daily summary." : "Important alerts arrive on Telegram at once with sound. Routine ones arrive silently."}
        />
        <div className="space-y-4">
          {!user.emailOk && <p className="rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">Email alerts need a verified domain – use Telegram.</p>}
          {user.telegram ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ok-bg p-3 text-sm text-ok-fg">
              <span>Telegram connected (@MenoFlightBot). Commands there: /status, /pause, /resume.</span>
              <button type="button" className="min-h-9 font-medium underline" onClick={() => startTest(() => disconnectTelegramAction())}>
                Disconnect
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
              Telegram isn&apos;t connected yet. <Link href="/get-started?step=telegram" className="font-medium underline">Connect Telegram</Link> for instant alerts.
            </p>
          )}
          <div className="flex items-center justify-between gap-4 rounded-lg bg-surface-2 p-3">
            <label htmlFor="everything" className="text-sm">
              <span className="block font-medium">{user.emailOk ? "Send everything instantly on both channels" : "Send everything on Telegram with sound"}</span>
              <span className="text-muted">{user.emailOk ? "Off by default. Routine events then skip the daily summary." : "Off by default."}</span>
            </label>
            <Switch
              id="everything"
              checked={everything}
              onChange={(v) => {
                setEverything(v);
                s.save({ send_everything: v });
              }}
              label={user.emailOk ? "Send everything instantly on both channels" : "Send everything on Telegram with sound"}
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg bg-surface-2 p-3">
            <label htmlFor="daily" className="text-sm">
              <span className="block font-medium">Daily summary: {daily ? "on" : "off"}</span>
              <span className="text-muted">{user.emailOk ? "One email and one short Telegram message a day" : "One short Telegram message a day"} with your fare checks and alerts, even on a quiet day.</span>
            </label>
            <Switch
              id="daily"
              checked={daily}
              onChange={(v) => {
                setDaily(v);
                s.save({ daily_summary: v });
              }}
              label="Daily summary"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Daily summary at" htmlFor="summary" hint={`Your local time (${user.timezone}). It goes out with the next hourly run.`}>
              <Input id="summary" type="time" defaultValue={user.summary_time} onChange={(e) => e.target.value && s.save({ summary_time: e.target.value })} />
            </Field>
            <div className="flex flex-wrap items-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={testing}
                onClick={() =>
                  startTest(async () => {
                    const r = await sendTestNotificationAction();
                    setTested(`Telegram: ${r.telegram} · Email: ${r.email}`);
                  })
                }
              >
                <Send aria-hidden className="size-4" /> {testing ? "Sending…" : "Send test notification"}
              </Button>
              {user.emailOk && <Button
                type="button"
                variant="ghost"
                disabled={testing}
                onClick={() =>
                  startTest(async () => {
                    setTested((await sendSummaryNowAction()).message);
                  })
                }
              >
                Email me today&apos;s summary now
              </Button>}
            </div>
          </div>
          {tested && (
            <p role="status" className="text-sm text-muted">
              {tested}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-2 font-medium">Event</th>
                  <th className="py-2 font-medium">Priority</th>
                  <th className="py-2 text-center font-medium">Telegram</th>
                  {user.emailOk && <th className="py-2 text-center font-medium">Email</th>}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g}>
                  <tr>
                    <th colSpan={user.emailOk ? 4 : 3} className="pb-1 pt-4 text-left text-xs font-semibold uppercase text-muted">
                      {g}
                    </th>
                  </tr>
                  {EVENTS.filter((e) => e.group === g).map((e) => (
                    <tr key={e.kind} className="border-b border-border last:border-0">
                      <td className="py-2">{e.label}</td>
                      <td className="py-2">
                        <Badge tone={e.priority === "important" ? "wait" : "idle"}>{e.priority === "important" ? "Important" : "Routine"}</Badge>
                      </td>
                      {(user.emailOk ? (["telegram", "email"] as const) : (["telegram"] as const)).map((ch) => (
                        <td key={ch} className="py-2 text-center">
                          <Switch
                            checked={perEvent[e.kind][ch]}
                            onChange={(v) => {
                              setPerEvent((p) => ({ ...p, [e.kind]: { ...p[e.kind], [ch]: v } }));
                              void setNotificationPrefAction(e.kind as EventKind, ch, v);
                            }}
                            label={`${e.label} on ${ch}`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Fare checks" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Check every" htmlFor="interval" hint="Free checks on Kiwi.com, up to 60 a day across your trips. You get an alert only when something changes.">
            <Select id="interval" defaultValue={String(user.check_every_min)} onChange={(e) => s.save({ check_every_min: Number(e.target.value) })}>
              {CHECK_EVERY.map((c) => (
                <option key={c.min} value={c.min}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Daily x402 cap (USD₮)" htmlFor="cap" hint="0 to 1. Each check costs 0.023 USD₮.">
            <Input id="cap" inputMode="decimal" defaultValue={user.x402_daily_cap.toFixed(2)} onBlur={(e) => Number(e.target.value) !== user.x402_daily_cap && s.save({ x402_daily_cap: Number(e.target.value) })} />
          </Field>
          <Field label="Approval timer" htmlFor="timer" hint="After this, Meno re-checks the price">
            <Select id="timer" defaultValue={String(user.approval_timer_min)} onChange={(e) => s.save({ approval_timer_min: Number(e.target.value) })}>
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">60 minutes</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Automatic paid checks per day" htmlFor="auto" hint="0 to 10. With 0, Meno asks you before every paid check. Paid only from your own Agent Vault wallet.">
            <Input
              id="auto"
              inputMode="numeric"
              defaultValue={String(user.auto_checks_per_day)}
              onBlur={(e) => e.target.value.trim() !== String(user.auto_checks_per_day) && s.save({ auto_checks_per_day: e.target.value.trim() })}
            />
          </Field>
          <Field label="Max booking price (USD)" htmlFor="maxbook" hint="Meno never asks to book anything above this. Empty: only each trip's own max counts.">
            <Input
              id="maxbook"
              inputMode="decimal"
              defaultValue={user.max_booking_usd ?? ""}
              onBlur={(e) => e.target.value.trim() !== String(user.max_booking_usd ?? "") && s.save({ max_booking_usd: e.target.value.trim() })}
            />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="AI provider" sub="The model that runs Meno's agent loop." />
        <Field label="Provider" htmlFor="llm">
          <Select id="llm" defaultValue={user.llm_provider} className="max-w-xs" onChange={(e) => s.save({ llm_provider: e.target.value })}>
            <option value="gemini">Google Gemini</option>
            <option value="anthropic">Anthropic Claude</option>
          </Select>
        </Field>
      </Card>

      <Card id="agent-vault">
        <CardHeader title="Connections" />
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Agent Vault</dt>
            <dd className="mt-1">
              {setup.vault === "done" ? (
                <Badge tone="ok" icon={CheckCircle2}>
                  Connected
                </Badge>
              ) : (
                <Badge tone="idle">Not connected yet</Badge>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Meno&apos;s ERC-8004 identity (Celo)</dt>
            <dd className="mt-1 space-y-1">
              {erc8004Id ? (
                <>
                  <Badge tone="ok" icon={CheckCircle2}>
                    Registered · Agent #{erc8004Id}
                  </Badge>
                  <p className="flex flex-wrap gap-x-3 text-sm">
                    <a href={`https://celoscan.io/tx/${ERC8004_REGISTER_TX}`} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center text-accent underline">
                      Registration on Celoscan
                    </a>
                    <a href="/agent-registration.json" target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center text-accent underline">
                      Registration file
                    </a>
                  </p>
                  <p className="text-sm text-muted">
                    Owner and agent wallet <span className="font-mono">{MENO_AGENT_WALLET.slice(0, 6)}…{MENO_AGENT_WALLET.slice(-4)}</span> · registry{" "}
                    <span className="font-mono">0x8004…a432</span>
                  </p>
                </>
              ) : (
                <Badge tone="idle">Not registered yet</Badge>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <CardHeader title="Sample data" sub="Adds clearly labelled example trips, fares, bookings and activity so you can see how Meno works. It never invents payments." />
        <SampleToggle has={hasSample} />
      </Card>

      <Card className={paused ? "border-wait-dot/50" : undefined}>
        <CardHeader title={paused ? "Meno is paused" : "Pause Meno"} sub="Stops every fare check and booking until you resume. No x402 payments while paused." />
        <Button
          type="button"
          variant={paused ? "primary" : "danger"}
          disabled={pausing}
          onClick={() => {
            const next = !paused;
            setPaused(next);
            startPause(() => setPausedAction(next));
          }}
        >
          {paused ? (
            <>
              <Play aria-hidden className="size-4" /> Resume Meno
            </>
          ) : (
            <>
              <Pause aria-hidden className="size-4" /> Pause Meno
            </>
          )}
        </Button>
      </Card>
    </div>
  );
}
