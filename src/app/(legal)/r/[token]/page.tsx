import { notFound } from "next/navigation";
import { H1, P } from "../../legal-text";
import { db } from "@/server/db";
import { payoutByToken, show } from "@/server/payout/payout";

export const metadata = { title: "Payment receipt", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Shareable: no names and no notes. The Celoscan links are public anyway. */
export default async function ReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const p = await payoutByToken(await db(), (await params).token);
  if (!p) notFound();
  return (
    <>
      <H1>Payment receipt</H1>
      <p className="mt-4 text-4xl font-semibold">₦{show(p.buy!)}</p>
      <P>Sent in cNGN on Celo, {new Date(p.updated_at).toUTCString()}.</P>
      <P>
        <a className="text-accent underline" href={`https://celoscan.io/tx/${p.swap_tx}`}>Swap on Celoscan</a> · <a className="text-accent underline" href={`https://celoscan.io/tx/${p.send_tx}`}>Transfer on Celoscan</a>
      </P>
    </>
  );
}
