import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme";
import { TrustBadge } from "@/components/ui";
import { SiteFooter } from "@/components/site-footer";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Link href="/sign-in" aria-label="Meno home" className="rounded-lg">
          <Logo tone="page" />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center sm:pt-0">
        <div className="w-full max-w-md">
          {children}
          <TrustBadge className="mt-6 w-full justify-center" />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
