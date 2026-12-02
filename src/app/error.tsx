"use client";

import { ErrorView } from "@/components/error-view";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorView error={error} reset={reset} />;
}
