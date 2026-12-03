import { Card, EmptyState, PageIntro } from "@/components/ui";
import { Banknote } from "lucide-react";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { dailyLimit, isOwner, listPayouts, listRecipients, paymentsPaused, payoutsOn, show, usedToday } from "@/server/payout/payout";
import { payBalances } from "@/server/payout/wallet";
import { PayNigeria } from "./pay-nigeria";

export const metadata = { title: "Pay in Nigeria" };
export const maxDuration = 60;

export default async function PayNigeriaPage() {
  const user = await requireUser();
  if (!isOwner(user)) return <EmptyState icon={Banknote} title="Not open yet" body="Only the owner can send for now. Nobody else's money is used." />;
  const d = await db();
  const [paused, bal, people, pays, limit, used] = await Promise.all([paymentsPaused(d), payBalances(), listRecipients(d, user.id), listPayouts(d, user.id), dailyLimit(d), usedToday(d, user.id)]);
  return (
    <div>
      <PageIntro>Pay someone in Nigeria in digital naira (cNGN). Meno asks you first, swaps your USD₮ on Textile FX, then sends the naira.</PageIntro>
      {!payoutsOn() && <Card className="mb-6"><p className="text-sm text-muted">Real payments are switched off right now. You can save people and see prices.</p></Card>}
      <PayNigeria
        available={bal ? show(bal.usdt) : null}
        on={payoutsOn() && !paused}
        live={payoutsOn()}
        paused={paused}
        limit={limit}
        used={show(used)}
        people={people.map((p) => ({ id: p.id, name: p.name, address: p.address, note: p.note }))}
        pays={pays.map((p) => ({ id: p.id, name: p.name, stage: p.stage, detail: p.detail, sell: show(p.sell ?? p.max_sell), buy: show(p.buy ?? p.min_buy), approveTx: p.approve_tx, swapTx: p.swap_tx, sendTx: p.send_tx, token: p.stage === "done" ? p.token : null }))}
      />
    </div>
  );
}
