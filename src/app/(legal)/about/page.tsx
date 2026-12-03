import Link from "next/link";
import { H1, H2, P, UL } from "../legal-text";
import { AGENTS, AI, CHECK_YOURSELF, EXAMPLE, FILES, HOW, NOT_PROVABLE, PRICES, PRIMARY_ACTION, PROOF, PURPOSE, REPO, SITE, SUMMARY, UPDATED, WHY_ZERO } from "@/lib/about";

export const metadata = { title: "What is Meno?", description: SUMMARY };
const A = "font-medium text-accent underline break-words";
const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Meno", url: SITE, applicationCategory: "TravelApplication", operatingSystem: "Web", description: PURPOSE, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, codeRepository: REPO }).replace(/</g, "\\u003c");

/** The public front page: a signed-out visitor at "/" sees this. */
export default function AboutPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <H1>Meno</H1>
      <P>{PURPOSE}</P>
      <p className="mt-5 flex flex-wrap gap-3">
        <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 font-semibold text-accent-fg hover:bg-accent-hover">Sign in</Link>
        <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-lg border border-border px-5 font-semibold">Pricing</Link>
      </p>
      <P>{PRIMARY_ACTION}</P>

      <H2>How it works</H2>
      <UL>
        {HOW.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </UL>
      <P>{EXAMPLE}</P>

      <H2>What it costs</H2>
      <UL>
        {PRICES.map((x) => (
          <li key={x.what}><strong>{x.what}:</strong> {x.price}. {x.note}</li>
        ))}
      </UL>

      <H2>The AI part</H2>
      <P>{AI}</P>

      <H2>Proof on Celo</H2>
      <UL>
        {PROOF.map((x) => (
          <li key={x.url}><a className={A} href={x.url} target="_blank" rel="noreferrer">{x.label}</a></li>
        ))}
      </UL>
      <P>{WHY_ZERO}</P>

      <H2>Check the claims yourself</H2>
      <UL>
        {CHECK_YOURSELF.map((x) => (
          <li key={x.url}><a className={A} href={x.url} target="_blank" rel="noreferrer">{x.claim}</a></li>
        ))}
      </UL>
      <P>What you can&apos;t prove from outside:</P>
      <UL>
        {NOT_PROVABLE.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </UL>

      <H2>For agents</H2>
      <P>{AGENTS}</P>
      <UL>
        {FILES.map((x) => (
          <li key={x}><a className={A} href={x}>{x}</a></li>
        ))}
      </UL>
      <p className="mt-6 text-sm text-muted">Updated {UPDATED} · <a className={A} href={REPO}>Source code</a> · Built for a Celo hackathon.</p>
    </>
  );
}
