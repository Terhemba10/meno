import Link from "next/link";

/** Footer with the public legal links (also linked from the Google consent screen). */
export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`flex flex-wrap items-center justify-center gap-x-4 py-6 text-sm text-muted ${className}`}>
      <span>© 2026 Meno · a hackathon project</span>
      <Link href="/about" className="inline-flex min-h-9 items-center hover:text-fg hover:underline">
        About
      </Link>
      <Link href="/pricing" className="inline-flex min-h-9 items-center hover:text-fg hover:underline">
        Pricing
      </Link>
      <Link href="/privacy" className="inline-flex min-h-9 items-center hover:text-fg hover:underline">
        Privacy
      </Link>
      <Link href="/terms" className="inline-flex min-h-9 items-center hover:text-fg hover:underline">
        Terms
      </Link>
      <a href="mailto:alumoterhemba@gmail.com" className="inline-flex min-h-9 items-center hover:text-fg hover:underline">
        Contact
      </a>
    </footer>
  );
}
