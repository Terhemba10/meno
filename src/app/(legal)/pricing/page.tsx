import Link from "next/link";
import { H1, P } from "../legal-text";
import { PRICES, UPDATED } from "@/lib/about";

export const metadata = { title: "Pricing", description: "What Meno costs: free to use, and the exact price of paid fare checks and payments." };

export default function PricingPage() {
  return (
    <>
      <H1>Pricing</H1>
      <P>Meno is free to use. You only pay what the services behind it charge, and only with your approval or a limit you set.</P>
      <dl className="mt-6 space-y-4">
        {PRICES.map((p) => (
          <div key={p.what} className="rounded-lg border border-border p-4">
            <dt className="font-semibold">{p.what}</dt>
            <dd className="mt-1 text-lg">{p.price}</dd>
            <dd className="mt-1 text-sm text-muted">{p.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-muted">Updated {UPDATED} · <Link href="/about" className="font-medium text-accent underline">What is Meno?</Link></p>
    </>
  );
}
