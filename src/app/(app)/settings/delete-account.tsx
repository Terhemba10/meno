"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, CardHeader } from "@/components/ui";
import { Field, Input } from "@/components/forms";
import { deleteAccountAction } from "../actions";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <Card className="border-bad-dot/40">
      <CardHeader
        title="Delete my account"
        sub="Permanently removes your profile, trips, settings, bookings, activity and Self proofs from Meno. This can't be undone. Your Agent Vault account is separate."
      />
      {!open ? (
        <Button type="button" variant="danger" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden className="size-4" /> Delete my account
        </Button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await deleteAccountAction(text); // redirects on success
              if (r && !r.ok) setErr(r.message ?? "Couldn't delete the account.");
            });
          }}
        >
          <Field label="Type DELETE to confirm" htmlFor="del-confirm" error={err}>
            <Input id="del-confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="max-w-xs" aria-invalid={!!err} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={pending || text.trim() !== "DELETE"}>
              {pending ? "Deleting…" : "Delete everything permanently"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => (setOpen(false), setText(""), setErr(""))}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
