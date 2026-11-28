"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Circle, Pause, Play, Send } from "lucide-react";
import { Badge, Button, Card, CardHeader, MockBadge, SampleBadge } from "@/components/ui";
import { Field, Input, Select, Switch } from "@/components/forms";
import { ThemeSelect } from "@/components/theme";
import { EVENTS, type EventKind } from "@/lib/events";
import { SETUP_STEPS } from "@/lib/setup-steps";
import { onboarding, spend } from "@/lib/sample-data";

type Channels = { telegram: boolean; email: boolean };

export function SettingsView() {
  const [everything, setEverything] = useState(false);
  const [perEvent, setPerEvent] = useState<Record<EventKind, Channels>>(
    () => Object.fromEntries(EVENTS.map((e) => [e.kind, { telegram: true, email: true }])) as Record<EventKind, Channels>,
  );
  const [paused, setPaused] = useState(false);
  const [tested, setTested] = useState(false);
  const status = Object.fromEntries(onboarding.map((o) => [o.key, o.done]));
  const groups = [...new Set(EVENTS.map((e) => e.group))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Changes here are not saved yet (Phase 3).</p>
        <MockBadge what="not saved" />
      </div>

      <Card id="setup">
        <CardHeader title="Setup" sub="The same steps as Get started. Open any step to finish or redo it." action={<SampleBadge />} />
        <ul className="divide-y divide-border">
          {SETUP_STEPS.map((s) => (
            <li key={s.key}>
              <Link href={`/get-started?step=${s.key}`} className="flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-surface-2">
                {status[s.key] ? <CheckCircle2 aria-hidden className="size-5 text-ok-fg" /> : <Circle aria-hidden className="size-5 text-muted" />}
                <s.icon aria-hidden className="size-4 text-muted" />
                <span className="flex-1 text-sm font-medium">{s.label}</span>
                <span className="text-sm text-muted">{status[s.key] ? "Done" : "To do"}</span>
                <ChevronRight aria-hidden className="size-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Appearance" sub="Saved in this browser now, and on your account from Phase 3." />
        <ThemeSelect />
      </Card>

      <Card id="notifications">
        <CardHeader title="Notifications" sub="Important alerts arrive at once with sound. Routine ones arrive silently on Telegram and in one daily summary email." />
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg bg-surface-2 p-3">
            <label htmlFor="everything" className="text-sm">
              <span className="block font-medium">Send everything instantly on both channels</span>
              <span className="text-muted">Off by default. Routine events then skip the daily summary.</span>
            </label>
            <Switch id="everything" checked={everything} onChange={setEverything} label="Send everything instantly on both channels" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Daily summary email at" htmlFor="summary" hint="Your local time">
              <Input id="summary" type="time" defaultValue="21:00" />
            </Field>
            <div className="flex items-end">
              <Button type="button" variant="secondary" onClick={() => setTested(true)}>
                <Send aria-hidden className="size-4" /> Send test notification
              </Button>
            </div>
          </div>
          {tested && <p role="status" className="text-sm text-wait-fg">MOCK: nothing was sent. Real Telegram and email arrive in Phase 5.</p>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-2 font-medium">Event</th>
                  <th className="py-2 font-medium">Priority</th>
                  <th className="py-2 text-center font-medium">Telegram</th>
                  <th className="py-2 text-center font-medium">Email</th>
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g}>
                  <tr>
                    <th colSpan={4} className="pb-1 pt-4 text-left text-xs font-semibold uppercase tracking-wide text-muted">
                      {g}
                    </th>
                  </tr>
                  {EVENTS.filter((e) => e.group === g).map((e) => (
                    <tr key={e.kind} className="border-b border-border last:border-0">
                      <td className="py-2">{e.label}</td>
                      <td className="py-2">
                        <Badge tone={e.priority === "important" ? "wait" : "idle"}>{e.priority === "important" ? "Important" : "Routine"}</Badge>
                      </td>
                      {(["telegram", "email"] as const).map((ch) => (
                        <td key={ch} className="py-2 text-center">
                          <Switch
                            checked={perEvent[e.kind][ch]}
                            onChange={(v) => setPerEvent((p) => ({ ...p, [e.kind]: { ...p[e.kind], [ch]: v } }))}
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
          <Field label="Check every" htmlFor="interval">
            <Select id="interval" defaultValue="3">
              <option value="1">1 hour</option>
              <option value="3">3 hours</option>
              <option value="6">6 hours</option>
            </Select>
          </Field>
          <Field label="Daily x402 cap (USD₮)" htmlFor="cap" hint={`${spend.perCallUsdt} USD₮ per check`}>
            <Input id="cap" inputMode="decimal" defaultValue={spend.capUsdt.toFixed(2)} />
          </Field>
          <Field label="Approval timer" htmlFor="timer" hint="After this, Meno re-checks the price">
            <Select id="timer" defaultValue="30">
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">60 minutes</option>
            </Select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="AI provider" sub="The model that runs Meno's agent loop." />
        <Field label="Provider" htmlFor="llm">
          <Select id="llm" defaultValue="gemini" className="max-w-xs">
            <option value="gemini">Google Gemini</option>
            <option value="anthropic">Anthropic Claude</option>
          </Select>
        </Field>
      </Card>

      <Card id="agent-vault">
        <CardHeader title="Connections" action={<SampleBadge />} />
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Agent Vault</dt>
            <dd className="mt-1">
              <Badge tone="ok" icon={CheckCircle2}>
                Connected
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-muted">Meno&apos;s ERC-8004 identity (Celo)</dt>
            <dd className="mt-1">
              <Badge tone="idle">Not registered yet (Phase 8)</Badge>
            </dd>
          </div>
        </dl>
      </Card>

      <Card className={paused ? "border-wait-dot/50" : undefined}>
        <CardHeader title={paused ? "Meno is paused" : "Pause Meno"} sub="Stops every fare check and booking until you resume. No x402 payments while paused." />
        <Button type="button" variant={paused ? "primary" : "danger"} onClick={() => setPaused((p) => !p)}>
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
