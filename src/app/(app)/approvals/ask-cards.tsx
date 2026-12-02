"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui";
import { decideInAppAction } from "../actions";

/** Meno's own questions (one action each). Agent Vault's approvals are separate. */
export function AskCards({ items }: { items: { id: string; title: string; body: string; expires: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const answer = (id: string, d: "approve" | "decline") =>
    start(async () => {
      setMsg(await decideInAppAction(id, d));
      router.refresh();
    });
  return (
    <>
      {items.map((a) => (
        <Card key={a.id} className="mb-6 border-wait-dot/50">
          <p className="text-sm font-medium text-wait-fg">Meno is asking you</p>
          <h2 className="mt-1 text-base font-semibold">{a.title}</h2>
          <p className="mt-1 text-sm text-muted">{a.body}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" disabled={pending} onClick={() => answer(a.id, "approve")}>
              Approve once
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => answer(a.id, "decline")}>
              Decline
            </Button>
            <span className="text-sm text-muted">Open until {a.expires}</span>
          </div>
        </Card>
      ))}
      {msg && (
        <p role="status" className="mb-6 text-sm font-medium">
          {msg}
        </p>
      )}
    </>
  );
}
