"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      icon={TriangleAlert}
      title="Something went wrong on this page"
      body="Nothing was paid or booked. Try again. If it keeps happening, the Activity page has the details."
      action={
        <Button onClick={reset}>
          <RotateCcw aria-hidden className="size-4" /> Try again
        </Button>
      }
    />
  );
}
