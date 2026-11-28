import Link from "next/link";
import { BadgeCheck } from "lucide-react";

/** Shown to owners who haven't verified with Self. Bookings still work (unless they opt in to verified-only). */
export function SelfBanner() {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft p-4 text-accent-soft-fg">
      <BadgeCheck aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">Verify with Self (recommended).</span> Prove a real human owns this Meno. Meno then signs its requests with your Self Agent ID
        and checks the passenger name before booking.
      </p>
      <Link href="/my-id" className="inline-flex min-h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover">
        Verify with Self
      </Link>
    </div>
  );
}
