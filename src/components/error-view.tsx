"use client";

import { RefreshCw, RotateCcw, TriangleAlert } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import { isOldPage } from "@/lib/stale";

export function ErrorView({ error, reset }: { error: Error; reset: () => void }) {
  if (isOldPage(error))
    return (
      <EmptyState
        icon={RefreshCw}
        title="Meno was updated"
        body="This page is out of date, so your last click was not saved. Reload the page and try again."
        action={
          <Button type="button" onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden className="size-4" /> Reload page
          </Button>
        }
      />
    );
  return (
    <EmptyState
      icon={TriangleAlert}
      title="Something went wrong on this page"
      body="Check Activity to see what Meno did before you try again."
      action={
        <Button type="button" onClick={reset}>
          <RotateCcw aria-hidden className="size-4" /> Try again
        </Button>
      }
    />
  );
}
