import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme";
import { SiteFooter } from "@/components/site-footer";

/** Public pages: no sign-in needed. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Link href="/sign-in" aria-label="Meno home" className="rounded-lg">
          <Logo tone="page" />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-8 sm:px-6">
        <article className="rounded-xl border border-border bg-surface p-6 sm:p-10">{children}</article>
      </main>
      <SiteFooter />
    </div>
  );
}
