import { BadgeCheck, EyeOff, Unlink } from "lucide-react";
import { Button, Card, CardHeader, PageIntro, SampleBadge } from "@/components/ui";
import { SelfIdCard } from "./self-id-card";
import { sampleUser } from "@/lib/sample-data";
import { shortHash } from "@/lib/format";

export const metadata = { title: "My ID" };

export default function MyIdPage() {
  return (
    <div className="space-y-6">
      <PageIntro right={<SampleBadge />}>
        Meno books only for a verified human. Self checks your passport or ID chip on your phone and sends Meno a proof, never the document.
      </PageIntro>

      {sampleUser.verifiedHuman ? (
        <Card>
          <CardHeader title="Verified human owner ✓" sub={`Verified with Self · ${sampleUser.selfDocument}`} />
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Self Agent ID</dt>
              <dd className="font-mono" title={sampleUser.selfAgentId}>
                {shortHash(sampleUser.selfAgentId, 8, 6)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Verified name (for the passenger check)</dt>
              <dd className="font-medium">{sampleUser.name}</dd>
            </div>
            <div>
              <dt className="text-muted">Network</dt>
              <dd>Celo mainnet</dd>
            </div>
          </dl>
          <p className="mt-4 inline-flex items-center gap-2 text-sm text-ok-fg">
            <BadgeCheck aria-hidden className="size-4" /> Bookings allowed when the passenger name matches.
          </p>
          <div className="mt-4 border-t border-border pt-4">
            <Button type="button" variant="danger">
              <Unlink aria-hidden className="size-4" /> Disconnect Self ID
            </Button>
            <p className="mt-2 text-sm text-muted">Meno stops booking until you verify again.</p>
          </div>
        </Card>
      ) : null}

      <SelfIdCard />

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
