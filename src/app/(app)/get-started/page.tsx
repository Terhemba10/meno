import { Suspense } from "react";
import { Wizard } from "./wizard";
import { PageSkeleton } from "@/components/ui";
import { SETUP_STEPS, type StepKey } from "@/lib/setup-steps";

export const metadata = { title: "Get started" };

async function Inner({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const { step } = await searchParams;
  const initial = SETUP_STEPS.some((s) => s.key === step) ? (step as StepKey) : undefined;
  return <Wizard key={initial ?? "auto"} initial={initial} />;
}

export default function GetStartedPage(props: { searchParams: Promise<{ step?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Inner searchParams={props.searchParams} />
    </Suspense>
  );
}
