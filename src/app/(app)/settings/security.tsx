"use client";

import { useState, useTransition } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { beginTotpAction, confirmTotpAction, manageTwoFactorAction, sendManageCodeAction } from "./security-actions";

type Job = "email-on" | "email-off" | "totp-off" | "backup-new";

/** Settings → Security: authenticator app, backup codes and email codes. Every change needs a fresh code. */
export function Security({ totp, email, backupLeft, emailOk }: { totp: boolean; email: boolean; backupLeft: number; emailOk: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const reset = () => {
    setSetup(null);
    setJob(null);
    setCode("");
  };
  const open = (j: Job) => {
    reset();
    setMsg(null);
    setJob(j);
  };
  const canEmail = job === "email-on" || (email && job !== null);

  return (
    <Card id="security">
      <CardHeader title="Security" sub="Add a second step to your sign-in. It's optional, and you can use both." />
      <div className="divide-y divide-border">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium">
              Authenticator app <Badge tone={totp ? "ok" : "idle"}>{totp ? "On" : "Off"}</Badge>
            </p>
            <p className="text-sm text-muted">Google Authenticator, Microsoft Authenticator or any similar app.{totp ? ` Backup codes left: ${backupLeft}.` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {totp ? (
              <>
                <Button type="button" variant="secondary" onClick={() => open("backup-new")}>
                  New backup codes
                </Button>
                <Button type="button" variant="ghost" onClick={() => open("totp-off")}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    reset();
                    setMsg(null);
                    setSetup(await beginTotpAction());
                  })
                }
              >
                Set up
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium">
              Email code <Badge tone={email ? "ok" : "idle"}>{email ? "On" : "Off"}</Badge>
            </p>
            <p className="text-sm text-muted">{emailOk ? "We email a code after you sign in. Best with Google sign-in." : "Email codes need a verified domain. Use an authenticator app."}</p>
          </div>
          <Button type="button" disabled={!emailOk && !email} variant={email ? "ghost" : "secondary"} onClick={() => open(email ? "email-off" : "email-on")}>
            {email ? "Turn off" : "Set up"}
          </Button>
        </div>
      </div>

      {setup && (
        <form
          className="mt-4 space-y-4 rounded-lg bg-surface-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await confirmTotpAction(code);
              if (r.ok) {
                reset();
                setCodes(r.codes);
                setMsg({ ok: true, text: "Authenticator app is on." });
                router.refresh();
              } else setMsg({ ok: false, text: r.message });
            });
          }}
        >
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Scan this with your authenticator app.</li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-lg bg-white p-3">
              <QRCodeSVG value={setup.uri} size={144} title="Authenticator setup code" />
            </div>
            <p className="min-w-0 text-sm text-muted">
              Can&apos;t scan? Type this key in the app:
              <span className="mt-1 block break-all font-mono text-fg">{setup.secret.match(/.{1,4}/g)?.join(" ")}</span>
            </p>
          </div>
          <Field label="6-digit code" htmlFor="totp-code">
            <Input id="totp-code" className="max-w-xs" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || code.replace(/\s/g, "").length !== 6}>
              Turn on
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {job && (
        <form
          className="mt-4 space-y-4 rounded-lg bg-surface-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await manageTwoFactorAction(job, code);
              setCode("");
              if (r.ok) {
                reset();
                if (r.codes) setCodes(r.codes);
                if (job === "totp-off") setCodes(null);
                setMsg({ ok: true, text: r.message });
                router.refresh();
              } else setMsg({ ok: false, text: r.message });
            });
          }}
        >
          <p className="text-sm">{job === "email-on" ? "Enter the code we email you to turn this on." : "Enter a code to confirm it's you."}</p>
          {canEmail && (
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await sendManageCodeAction();
                  setMsg({ ok: r.ok, text: r.message });
                })
              }
            >
              Email me a code
            </Button>
          )}
          <Field label={totp && job !== "email-on" ? "Code from your app, email or backup list" : "6-digit code"} htmlFor="manage-code">
            <Input id="manage-code" className="max-w-xs" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" maxLength={14} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || code.trim().length < 6}>
              Confirm
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {codes && (
        <div className="mt-4 rounded-lg bg-wait-bg p-4 text-sm text-wait-fg">
          <p className="font-medium">Save these backup codes now. You won&apos;t see them again.</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 font-mono sm:max-w-sm">
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <Button type="button" variant="secondary" className="mt-3" onClick={() => setCodes(null)}>
            I saved them
          </Button>
        </div>
      )}
      {msg && (
        <p role="status" className={`mt-3 text-sm ${msg.ok ? "text-ok-fg" : "text-bad-fg"}`}>
          {msg.text}
        </p>
      )}
    </Card>
  );
}
