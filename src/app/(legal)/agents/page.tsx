import { H1, H2, P, UL } from "../legal-text";
import { paymentsOpen } from "@/server/seller/seller";

export const metadata = { title: "For agents", description: "Buy flight price analysis from Meno with x402 on Celo." };
export const dynamic = "force-dynamic";

const CURL = `curl -i -X POST https://meno-sand.vercel.app/api/x402/fare-check \\
  -H "content-type: application/json" \\
  -d '{"from":"DOH","to":"LOS","date":"2026-12-20"}'`;

function Code({ children }: { children: string }) {
  return (
    <pre tabIndex={0} className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-4 text-sm">
      <code>{children}</code>
    </pre>
  );
}

export default function AgentsPage() {
  return (
    <>
      <H1>Fare checks for agents</H1>
      <P>Send a route and a date. Get Meno’s analysis: the cheapest flight by total price, and how the price is moving.</P>
      {!paymentsOpen() && <p className="mt-4 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">Payments aren’t open yet. Nobody is charged.</p>}
      <H2>What it costs</H2>
      <UL>
        <li>
          <strong>Every caller:</strong> 0.03 USD₮ for each answer, up to 60 paid requests an hour.
        </li>
        <li>
          <strong>No fares found:</strong> no charge.
        </li>
      </UL>
      <H2>How to call it</H2>
      <P>
        <code>POST /api/x402/fare-check</code> with <code>from</code>, <code>to</code> (airport codes) and <code>date</code>. This call answers 402 with the price:
      </P>
      <Code>{CURL}</Code>
      <P>To pay, sign the x402 payment (exact, USD₮ on Celo, eip155:42220) and send it in the PAYMENT-SIGNATURE header. Any x402 v2 client does this.</P>
      <H2>The answer</H2>
      <UL>
        <li>
          <code>pick</code> is the cheapest of all fares compared. <code>compared</code> is how many there were.
        </li>
        <li>
          <code>lowestIn14Days</code>, <code>droppedUsd</code> and <code>roseUsd</code> show how the price is moving.
        </li>
        <li>
          <code>credit</code> names the source: MrScraper flight data, bought through Buy. The list of fares isn’t sold.
        </li>
        <li>
          <code>total</code> is fare + bags + seats, when the source lists them.
        </li>
        <li>
          <code>feesKnown: false</code> means bags and seats may cost extra.
        </li>
        <li>
          <code>warnings</code> covers long or overnight layovers and possible self-transfers.
        </li>
        <li>Answers are up to 15 minutes old. Fresh checks are limited each day.</li>
      </UL>
      <H2>Error codes</H2>
      <UL>
        <li>400: the route or date isn’t right. 402: payment needed.</li>
        <li>403: an earlier payment from this wallet failed. 409: no fares, or the payment was already used. 413: too large.</li>
        <li>429: too many requests. 502: the payment result is unknown. 503: not available now.</li>
      </UL>
    </>
  );
}
