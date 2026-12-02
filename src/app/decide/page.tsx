import { Card } from "@/components/ui";
import { Logo } from "@/components/logo";
import { approvalById, linkValid } from "@/server/approvals";
import { db } from "@/server/db";
import { DecideForm } from "./decide-form";

export const metadata = { title: "Your answer", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Opening the link only SHOWS the question: mail scanners open links too. The button gives the answer. */
export default async function DecidePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { id = "", d = "", e = "", s = "" } = await searchParams;
  const ok = linkValid(id, d, e, s);
  const a = ok ? await approvalById(await db(), id) : null;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <Logo tone="page" />
      <Card>
        {a && a.status === "pending" ? (
          <>
            <h1 className="text-xl font-semibold">{a.title}</h1>
            <p className="mt-2 text-sm text-muted">{a.body}</p>
            <DecideForm link={{ id, d, e, s }} />
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">{a ? "Already answered" : "This link has run out"}</h1>
            <p className="mt-2 text-sm text-muted">{a ? "Each link works once. See Activity in Meno for the result." : "Links work for 30 minutes. Meno will ask again when it needs you."}</p>
          </>
        )}
      </Card>
    </main>
  );
}
