"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { decideByLinkAction } from "./actions";

export function DecideForm({ link }: { link: { id: string; d: string; e: string; s: string } }) {
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();
  const yes = link.d === "approve";
  if (done)
    return (
      <p role="status" className="mt-5 text-sm font-medium">
        {done}
      </p>
    );
  return (
    <Button type="button" className="mt-5 w-full" variant={yes ? "primary" : "secondary"} disabled={pending} onClick={() => start(async () => setDone(await decideByLinkAction(link)))}>
      {pending ? "Saving…" : yes ? "Yes, approve this once" : "Decline"}
    </Button>
  );
}
