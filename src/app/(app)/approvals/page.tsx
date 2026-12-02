import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck } from "lucide-react";
import { Badge, Card, EmptyState, PageIntro, TrustBadge } from "@/components/ui";
import { ApprovalTimer } from "@/components/approval-timer";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { listBookings } from "@/server/repo";
import { dateOnly, money, timeOnly } from "@/lib/format";
import { AGENT_VAULT_APPROVALS, WHY_AGENT_VAULT } from "@/lib/setup-steps";
import { MockAnswer } from "./mock-answer";
import { AskCards } from "./ask-cards";
import { overMaxBooking } from "@/server/user-limits";
import { openApprovals } from "@/server/approvals";
import { BookingSignIn } from "./booking-signin";
import { signInAllowed, signInView } from "@/server/agent/signin";
import { LiveRefresh } from "@/components/live-refresh";

export const metadata = { title: "Approvals" };

// Agent Vault emails a one-time approval link and shows a banner on its dashboard.
// Its docs give no per-request URL, so the button opens the dashboard.
export default async function ApprovalsPage() {
  const user = await requireUser();
  const d = await db();
  const pending = (await listBookings(d, user.id, "approval")).filter((b) => !overMaxBooking(user, b.total_usd));
  const signIn = await signInView(d, user.id);
  const asks = (await openApprovals(d, user.id)).filter((a) => a.kind !== "booking" || !a.payload || !overMaxBooking(user, (JSON.parse(a.payload) as { totalUsd: number }).totalUsd));
  return (
    <div>
      <LiveRefresh />
      <PageIntro>Meno prepared these up to the payment step. Approving in Agent Vault is the payment. Meno never sees your card.</PageIntro>

      <AskCards items={asks.map((a) => ({ id: a.id, title: a.title, body: a.body, expires: timeOnly(a.expires_at, user.timezone) }))} />
      <BookingSignIn initial={signIn} enabled={signInAllowed() && !!user.av_access_token_enc} />

      {pending.length === 0 && asks.length > 0 ? null : pending.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Nothing to approve" body="When Meno finds a fare that fits, it appears here and on Telegram right away." />
      ) : (
        <ul className="space-y-4">
          {pending.map((b) => (
            <li key={b.id}>
              <Card className="border-wait-dot/50">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-wait-fg">
                  Approval needed {b.sample ? <Badge tone="idle">Sample data</Badge> : null}
                </p>
                <p className="mt-1 text-xl font-semibold">{b.route}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-muted">Date</dt>
                    <dd className="font-medium">{b.depart ? dateOnly(b.depart, b.tz ?? "UTC") : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Departs (local)</dt>
                    <dd className="font-medium">{b.depart ? timeOnly(b.depart, b.tz ?? "UTC") : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Airline</dt>
                    <dd className="font-medium">
                      {b.airline} {b.flight}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Total</dt>
                    <dd className="font-semibold">{money(b.total_usd)}</dd>
                  </div>
                </dl>
                <p className="mt-3 flex items-start gap-2 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
                  <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0" />
                  Waiting for you to confirm payment in Agent Vault (enter CVV). Your CVV is typed there, live, and never stored.
                </p>
                <div className="mt-3">{b.approval_deadline && <ApprovalTimer deadline={b.approval_deadline} startedAt={b.prepared_at} />}</div>
                <a
                  href={AGENT_VAULT_APPROVALS}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-base font-semibold text-accent-fg hover:bg-accent-hover"
                >
                  <ShieldCheck aria-hidden className="size-5" /> Open approval in Agent Vault <ExternalLink aria-hidden className="size-4" />
                </a>
                <p className="mt-2 text-center text-sm text-muted">{WHY_AGENT_VAULT} You can deny it there too; then Meno books nothing.</p>
                {(b as typeof b & { mock?: number }).mock ? <MockAnswer bookingId={b.id} /> : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <TrustBadge className="mt-6" />
    </div>
  );
}
