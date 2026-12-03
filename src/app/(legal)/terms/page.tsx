import Link from "next/link";
import { H1, H2, Mail, P, UL, Updated } from "../legal-text";

export const metadata = { title: "Terms of service", description: "The simple rules for using Meno." };

export default function TermsPage() {
  return (
    <>
      <H1>Terms of service</H1>
      <Updated />
      <P>By using Meno you agree to these terms. They&apos;re short on purpose.</P>

      <H2>A hackathon project</H2>
      <P>
        Meno was built for Celo&apos;s “Agents Open for Business” hackathon. It&apos;s provided as is, without guarantees, and some parts may change. Please don&apos;t rely on it as your only reminder for important travel.
      </P>

      <H2>You approve every payment</H2>
      <UL>
        <li>Meno never pays for a flight. It asks you first, and you book and pay on the site yourself.</li>
        <li>A paid fare check needs your approval, or fits inside the daily allowance you set (0 by default).</li>
        <li>A payment to Nigeria always needs your approval. Blockchain payments can&apos;t be reversed, so check the wallet address first.</li>
        <li><strong>Agent Vault</strong>&apos;s spending limits apply on top of Meno&apos;s for payments from your Agent Vault wallet.</li>
        <li>You&apos;re responsible for checking the details (names, dates, times, price, address) before you approve.</li>
      </UL>

      <H2>Fares can change</H2>
      <P>
        Airline prices and seat availability change all the time. A fare Meno found may be gone or more expensive by the time you approve. Meno re-checks the price
        if you take a while to approve, but we can&apos;t promise any price or seat.
      </P>

      <H2>Fare-check fees</H2>
      <P>
        Checks on Kiwi.com are free. A check on Buy flight search costs 0.023 USD₮, paid from your own Agent Vault wallet on Celo, and can&apos;t be refunded. See <Link href="/pricing" className="font-medium text-accent underline">pricing</Link>.
      </P>

      <H2>Fair use</H2>
      <P>Use Meno for your own trips or trips you book for family and friends. Don&apos;t misuse it, try to access other people&apos;s data, or break the law.</P>

      <H2>Bookings and airlines</H2>
      <P>
        Tickets are sold by the airline or booking site, under their own terms. Changes, refunds and cancellations are between you and them. Meno isn&apos;t a travel
        agent and isn&apos;t responsible for airline or booking-site decisions.
      </P>

      <H2>Your account</H2>
      <P>
        You can stop using Meno and delete your account at any time in Settings. See the <Link href="/privacy" className="font-medium text-accent underline">privacy policy</Link> for what we
        store.
      </P>

      <H2>Contact</H2>
      <P>
        <Mail />
      </P>
    </>
  );
}
