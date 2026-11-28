"use client";

import { useState, useTransition } from "react";
import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { LinkButton } from "@/components/ui";
import { deleteTripAction, toggleTripPauseAction } from "../actions";

export function TripActions({ id, paused }: { id: string; paused: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <LinkButton href={`/trips/${id}/edit`} variant="secondary">
        <Pencil aria-hidden className="size-4" /> Edit
      </LinkButton>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => toggleTripPauseAction(id))}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-2 disabled:opacity-60"
      >
        {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />} {paused ? "Resume" : "Pause"}
      </button>
      {confirm ? (
        <span className="inline-flex items-center gap-2 rounded-lg bg-bad-bg px-2 py-1 text-sm text-bad-fg" role="alert">
          Delete this trip and its history?
          <button type="button" disabled={pending} onClick={() => start(() => deleteTripAction(id))} className="min-h-9 rounded-md px-2 font-semibold underline">
            Delete
          </button>
          <button type="button" onClick={() => setConfirm(false)} className="min-h-9 rounded-md px-2">
            Keep
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium text-bad-fg hover:bg-bad-bg">
          <Trash2 aria-hidden className="size-4" /> Delete
        </button>
      )}
    </div>
  );
}
