import Link from "next/link";
import { H1, H2, Mail, P, UL, Updated } from "../legal-text";

export const metadata = { title: "Privacy policy", description: "What Meno stores, what it never stores, and how to delete your account." };

export default function PrivacyPage() {
  return (
    <>
      <H1>Privacy policy</H1>
      <Updated />
      <P>
        Meno is a flight-fare assistant built for a hackathon. It watches fares for trips you set, prepares a booking when it finds the cheapest fare in your budget,
        and asks you to approve the payment. This page explains, in plain English, what we keep and what we don&apos;t.
      </P>

      <H2>What we store</H2>
      <UL>
        <li>
          <strong>Your name and email address</strong>, from your Google account or the email you sign in with. Email alerts go there when email is available for your account.
        </li>
        <li>
          <strong>Your trips and settings</strong>: routes, dates, budgets, preferences, notification choices, and the fares and bookings Meno finds for them, plus a
          log of what Meno did.
        </li>
        <li>
          <strong>Self proofs</strong>, if you choose to verify with Self: the proof that you&apos;re a real, unique person, your Self Agent ID, and the name Self confirms
          (used only to check the passenger name before booking).
        </li>
        <li>
          <strong>Your public wallet address</strong>, if you add it, so we can show its balance. It&apos;s a public address, not a key.
        </li>
        <li>
          <strong>Your two-factor sign-in key</strong>, if you turn it on, stored encrypted. Backup codes are stored only as hashes.
        </li>
        <li>
          <strong>Your Telegram chat ID</strong>, if you connect Telegram, so we can send you alerts there.
        </li>
      </UL>

      <H2>What we never store</H2>
      <UL>
        <li>Card numbers or CVV codes.</li>
        <li>Passwords for airline or booking sites.</li>
        <li>Private keys or seed phrases.</li>
        <li>Photos of your passport or ID, document numbers, or raw passport data. Self reads your document on your own phone and sends us only a proof.</li>
      </UL>
      <P>
        Sign-in codes and session tokens are stored only in a scrambled (hashed) form. Meno has no form that asks for card or password details.
      </P>

      <H2>Payments are held by Agent Vault</H2>
      <P>
        Your card and booking-site logins are saved with <strong>Agent Vault</strong>, not with Meno. When Meno prepares a booking it only sees placeholder tokens,
        never the real details. Every payment waits for your approval in Agent Vault. Small fare-check fees are paid from your Agent Vault wallet on the Celo
        blockchain; those payments are public on the blockchain, like any Celo transaction.
      </P>

      <H2>Alerts</H2>
      <P>We use Telegram and email only to send you alerts about your trips, bookings and account (for example, a new sign-in). We don&apos;t send marketing.</P>

      <H2>Who else is involved</H2>
      <UL>
        <li>Google, if you choose “Continue with Google” (name and email only).</li>
        <li>Self, if you verify your identity.</li>
        <li>Agent Vault, which holds your payment details and logins.</li>
        <li>Resend (email delivery) and Telegram (messages).</li>
        <li>Vercel (hosting) and Turso (database).</li>
        <li>An AI model provider (Google Gemini) that helps run fare checks. It receives trip and fare details, never payment details.</li>
      </UL>
      <P>We don&apos;t sell your data or use it for advertising.</P>

      <H2>Deleting your account</H2>
      <P>
        You can delete your account at any time in <Link href="/settings" className="font-medium text-accent underline">Settings → Delete my account</Link>. This
        permanently removes your profile, trips, settings, bookings, activity log and Self proofs from Meno. Blockchain transactions can&apos;t be erased by anyone.
        Your Agent Vault account is separate; manage or delete it with Agent Vault. You can also ask us by email.
      </P>

      <H2>Contact</H2>
      <P>
        Questions or requests: <Mail />.
      </P>
    </>
  );
}
