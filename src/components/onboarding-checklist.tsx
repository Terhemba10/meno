import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, Circle, ChevronRight } from "lucide-react";
import { Card, CardHeader, Meter } from "@/components/ui";

export type Step = { key: string; label: string; done: boolean; href: string; hint?: string };

export function OnboardingChecklist({ steps, title = "Get Meno ready" }: { steps: readonly Step[]; title?: string }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <Card>
      <CardHeader
        title={title}
        sub={`${done} of ${steps.length} done. Meno can book only when every step is done.`}
        action={
          <Link href="/get-started" className="inline-flex min-h-9 items-center rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg hover:bg-accent-hover">
            Continue setup
          </Link>
        }
      />
      <Meter value={done} max={steps.length} label="Setup progress" tone="ok" />
      <ol className="mt-4 divide-y divide-border">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link href={s.href} className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">
              {s.done ? (
                <CheckCircle2 aria-hidden className="size-5 shrink-0 text-ok-fg" />
              ) : (
                <Circle aria-hidden className="size-5 shrink-0 text-muted" />
              )}
              <span className="min-w-0 flex-1">
                <span className={clsx("block text-sm font-medium", s.done && "text-muted line-through decoration-1")}>
                  {i + 1}. {s.label}
                </span>
                {s.hint && <span className="block text-sm text-muted">{s.hint}</span>}
              </span>
              <span className="sr-only">{s.done ? "Done" : "To do"}</span>
              <ChevronRight aria-hidden className="size-4 text-muted" />
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
