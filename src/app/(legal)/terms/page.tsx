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
        Meno was built for Celo&apos;s “Agents Open for Business” hackathon. It&apos;s provided as is, without guarantees, and some features are still being built
        (they&apos;re marked “coming soon”). Please don&apos;t rely on it as your only reminder for important travel.
      </P>

      <H2>You approve every payment</H2>
      <UL>
        <li>Meno never pays for a flight by itself. It prepares a booking and asks you to approve it.</li>
        <li>Your approval happens in <strong>Agent Vault</strong>, which holds your card. Approving there is the payment; if you deny it, nothing is booked.</li>
        <li>Agent Vault&apos;s spending limits apply on top of everything Meno does. You set them, and you can change them at any time.</li>
        <li>You&apos;re responsible for checking the booking details (names, dates, times, price) before you approve.</li>
      </UL>

      <H2>Fares can change</H2>
      <P>
        Airline prices and seat availability change all the time. A fare Meno found may be gone or more expensive by the time you approve. Meno re-checks the price
        if you take a while to approve, but we can&apos;t promise any price or seat.
      </P>

      <H2>Fare-check fees</H2>
      <P>
        Live fare checks cost a few cents each, paid from your own Agent Vault wallet on Celo, within the daily cap you set. These small payments can&apos;t be refunded.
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
