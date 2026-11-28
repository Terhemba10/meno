"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Live activity by polling: refreshes the server-rendered page every few seconds while the tab is visible. */
export function LiveRefresh({ everyMs = 8000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [router, everyMs]);
  return null;
}
