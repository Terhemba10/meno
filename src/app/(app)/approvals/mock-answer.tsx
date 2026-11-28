"use client";

import { useTransition } from "react";
import { Button, MockBadge } from "@/components/ui";
import { simulateApprovalAction } from "../actions";

/** Only for MOCK bookings: simulates your answer in Agent Vault (nothing real exists to pay). */
export function MockAnswer({ bookingId }: { bookingId: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-3">
      <MockBadge what="no real payment" />
      <Button type="button" variant="secondary" disabled={pending} onClick={() => start(() => simulateApprovalAction(bookingId, "approve"))}>
        Simulate approve
      </Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={() => start(() => simulateApprovalAction(bookingId, "deny"))}>
        Simulate deny
      </Button>
    </div>
  );
}
