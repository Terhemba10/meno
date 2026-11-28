"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";

export function CloseButton({ ok }: { ok: boolean }) {
  const router = useRouter();
  useEffect(() => {
    try {
      window.opener?.postMessage({ type: "meno-agentvault", ok }, window.location.origin);
    } catch {}
  }, [ok]);
  return <Button onClick={() => (window.opener ? window.close() : router.push("/get-started?step=vault"))}>Close this window</Button>;
}
