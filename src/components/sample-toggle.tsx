"use client";

import { useTransition } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui";
import { sampleDataAction } from "@/app/(app)/actions";

/** Adds or removes clearly labelled sample trips, fares, bookings and activity. */
export function SampleToggle({ has }: { has: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="secondary" disabled={pending} onClick={() => start(() => sampleDataAction(!has))}>
      <FlaskConical aria-hidden className="size-4" />
      {pending ? "Working…" : has ? "Remove sample data" : "Add sample data"}
    </Button>
  );
}
