import { BadgeCheck, EyeOff, Globe, ShieldAlert, Unlink } from "lucide-react";
import { Badge, Button, Card, CardHeader, PageIntro } from "@/components/ui";
import { SelfIdCard } from "./self-id-card";
import { SettingSwitch } from "@/components/setting-switch";
import { requireUser } from "@/server/auth/current";
import { shortHash } from "@/lib/format";

export const metadata = { title: "My ID" };

export default async function MyIdPage() {
  const user = await requireUser();
  const verified = !!user.self_verified;
  return (
    <div className="space-y-6">
      <PageIntro>
        Self checks your passport or ID chip on your phone and sends Meno a proof, never the document. Verified owners get “Verified human owner ✓”, signed requests and a
        passenger-name check before every booking.
      </PageIntro>

      {verified ? (
        <Card>
          <CardHeader title="Verified human owner ✓" sub={`Verified with Self${user.self_document ? ` · ${user.self_document}` : ""}`} />
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Self Agent ID</dt>
              <dd className="font-mono" title={user.self_agent_id ?? ""}>
                {user.self_agent_id ? shortHash(user.self_agent_id, 8, 6) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Verified name (for the passenger check)</dt>
              <dd className="font-medium">{user.self_verified_name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Network</dt>
              <dd>Celo mainnet</dd>
            </div>
          </dl>
          <div className="mt-4 border-t border-border pt-4">
            <Button type="button" variant="danger" disabled title="Arrives with the Self integration (Phase 6)">
              <Unlink aria-hidden className="size-4" /> Disconnect Self ID
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="wait" icon={ShieldAlert}>
              Unverified owner
            </Badge>
            <p className="text-sm text-muted">Bookings still work. Verifying is recommended: it lets Meno prove a real human stands behind it.</p>
          </div>
        </Card>
      )}

      <SelfIdCard />

      <Card>
        <CardHeader title="Booking rule" />
        <SettingSwitch
          field="only_book_verified"
          initial={!!user.only_book_verified}
          label="Only book when I'm Self-verified"
          hint="If on, Meno stops before payment unless you're verified and the passenger name matches."
        />
      </Card>

      <Card>
        <CardHeader title="Which documents work?" />
        <ul className="space-y-2 text-sm">
          <li className="flex gap-2">
            <Globe aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            <span>
              <strong>Passports:</strong> biometric (chip) passports from many countries. Coverage changes, so check your country on{" "}
              <a href="https://map.self.xyz" target="_blank" rel="noreferrer" className="font-medium text-accent underline">
                Self&apos;s coverage map
              </a>
              . If the Self app says “not supported”, it isn&apos;t yet.
            </span>
          </li>
          <li className="flex gap-2">
            <Globe aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            <span>
              <strong>National ID cards:</strong> EU ID cards with a chip, and Aadhaar (India). Other countries: use your passport.
            </span>
          </li>
        </ul>
      </Card>

      <Card>
        <CardHeader title="What Meno keeps" />
        <ul className="space-y-2 text-sm">
          <li className="flex gap-2">
            <BadgeCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok-fg" /> Self&apos;s proof that you&apos;re a real, unique human, your Self Agent ID, and your name for the passenger check.
          </li>
          <li className="flex gap-2">
            <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" /> Never your ID photos, document number or raw passport data. They stay on your phone.
          </li>
        </ul>
      </Card>
    </div>
  );
}
