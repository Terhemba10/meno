"use client";

/* eslint-disable @next/next/no-img-element -- Self's QR is a remote PNG URL */
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AlertTriangle, ExternalLink, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui";
import { Field, Select } from "@/components/forms";
import { DoneLine, Steps } from "./panels";
import { startSelfAction } from "@/app/(app)/actions";

const EU = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"];
const COUNTRIES: [string, string][] = [
  ["NG", "Nigeria"], ["QA", "Qatar"], ["GH", "Ghana"], ["AE", "United Arab Emirates"], ["GB", "United Kingdom"], ["US", "United States"], ["IN", "India"],
  ["DE", "Germany"], ["FR", "France"], ["ES", "Spain"], ["IT", "Italy"], ["NL", "Netherlands"], ["KE", "Kenya"], ["ZA", "South Africa"], ["OTHER", "Another country"],
];
/** Per Self's docs: national ID cards = EU ID cards; India = Aadhaar. Everyone else: passport. */
export function idCardSupport(country: string): "eu-id" | "aadhaar" | null {
  if (EU.includes(country)) return "eu-id";
  if (country === "IN") return "aadhaar";
  return null;
}

/** Real Self Agent ID registration: QR → Self app → chip scan → Meno polls until verified. */
export function SelfPanel({ verified }: { verified: boolean }) {
  const router = useRouter();
  const [doc, setDoc] = useState<"passport" | "id">("passport");
  const [country, setCountry] = useState("NG");
  const [session, setSession] = useState<{ scanUrl: string; deepLink: string; expiresAt: string } | null>(null);
  const [stage, setStage] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const support = idCardSupport(country);

  useEffect(() => {
    if (!session) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = (await (await fetch("/api/self/status", { cache: "no-store" })).json()) as { stage: string; verified: boolean; message?: string };
        if (stop) return;
        setStage(r.stage);
        if (r.message) setMsg(r.message);
        if (r.stage === "completed") {
          setSession(null);
          router.refresh();
        }
        if (r.stage === "expired" || r.stage === "failed") setSession(null);
      } catch {
        /* keep polling */
      }
    };
    const t = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [session, router]);

  if (verified) return <DoneLine>Verified human owner ✓. Your Self Agent ID is linked to Meno.</DoneLine>;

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
      ) : !session ? (
        <>
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setMsg("");
                const r = await startSelfAction();
                if (r.ok) setSession(r);
                else setMsg(r.message);
              })
            }
          >
            <Smartphone aria-hidden className="size-4" /> {pending ? "Starting…" : "Verify with Self"}
          </Button>
          {msg && (
            <p role="alert" className="text-sm text-bad-fg">
              {msg}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="self-start rounded-xl bg-white p-2 ring-1 ring-border">
            <img src={session.scanUrl} alt="QR code to scan with the Self app" width={176} height={176} />
          </div>
          <div className="space-y-3">
            <Steps
              items={[
                "Open the Self app on your phone (free on the App Store and Google Play).",
                "Scan this QR code with the Self app. On this phone? Use the button below.",
                `Hold your ${doc === "passport" ? "passport" : "ID card"} against the back of the phone so it can read the chip.`,
                "Keep this page open. It turns ✓ by itself.",
              ]}
            />
            <a href={session.deepLink} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-2">
              Open in the Self app <ExternalLink aria-hidden className="size-4" />
            </a>
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <Loader2 aria-hidden className="size-4 animate-spin" /> Waiting for the Self app… {stage && stage !== "initialized" ? `(${stage.replace(/_/g, " ")})` : ""}
            </p>
            <p className="text-sm text-muted">Meno never sees or stores your document, its number or its photo. It keeps only Self&apos;s proof and your name for the passenger check.</p>
          </div>
        </div>
      )}
    </div>
  );
}
