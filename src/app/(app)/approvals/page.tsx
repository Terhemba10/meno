import { CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";
import { Card, EmptyState, PageIntro, SampleBadge, TrustBadge } from "@/components/ui";
import { ApprovalTimer } from "@/components/approval-timer";
import { bookings, toCurrency, trips } from "@/lib/sample-data";
import { dateOnly, money, timeOnly } from "@/lib/format";

export const metadata = { title: "Approvals" };

// Agent Vault emails a one-time approval link and shows a banner on its dashboard.
// The docs don't give a per-request URL, so the button opens the dashboard.
const AGENT_VAULT_DASHBOARD = "https://app.agentvault.io/dashboard";

export default function ApprovalsPage() {
  const pending = bookings.filter((b) => b.status === "approval");
  return (
    <div>
      <PageIntro right={<SampleBadge />}>
        Meno prepared these up to the payment step. Approving in Agent Vault is the payment. Meno never sees your card.
      </PageIntro>

      {pending.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Nothing to approve" body="When Meno finds a fare that fits, it'll appear here and on Telegram right away." />
      ) : (
        <ul className="space-y-4">
          {pending.map((b) => {
            const trip = trips.find((t) => t.id === b.tripId);
            return (
              <li key={b.id}>
                <Card className="border-wait-dot/50">
                  <p className="text-sm font-medium text-wait-fg">Approval needed</p>
                  <p className="mt-1 text-xl font-semibold">{b.route}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-muted">Date</dt>
                      <dd className="font-medium">{dateOnly(b.depart, b.tz)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Departs (local)</dt>
                      <dd className="font-medium">{timeOnly(b.depart, b.tz)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Airline</dt>
                      <dd className="font-medium">
                        {b.airline} {b.flight}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Total</dt>
                      <dd className="font-semibold">
                        {money(b.totalUsd)}
                        {trip && trip.currency !== "USD" && <span className="block font-normal text-muted">{money(toCurrency(b.totalUsd, trip.currency), trip.currency)}</span>}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    {b.approvalDeadline && <ApprovalTimer deadline={b.approvalDeadline} startedAt={b.preparedAt} sampleNow="2026-11-28T20:52:00Z" />}
                  </div>
                  <a
                    href={AGENT_VAULT_DASHBOARD}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-base font-semibold text-accent-fg hover:bg-accent-hover"
                  >
                    <ShieldCheck aria-hidden className="size-5" /> Approve in Agent Vault <ExternalLink aria-hidden className="size-4" />
                  </a>
                  <p className="mt-2 text-center text-sm text-muted">You can deny it there too. If you deny it, Meno stops and books nothing.</p>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <TrustBadge className="mt-6" />
    </div>
  );
}
