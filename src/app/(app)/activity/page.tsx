import { Suspense } from "react";
import { PageIntro, PageSkeleton, SampleBadge } from "@/components/ui";
import { ActivityView } from "./activity-view";
import { activity, notifications } from "@/lib/sample-data";

export const metadata = { title: "Activity" };

async function Inner({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <ActivityView key={tab ?? "timeline"} items={activity} notes={notifications} initialTab={tab} />;
}

export default function ActivityPage(props: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <div>
      <PageIntro right={<SampleBadge />}>Every step Meno takes, newest first: x402 payments, Agent Vault sign-ins, limit blocks and approvals.</PageIntro>
      <Suspense fallback={<PageSkeleton />}>
        <Inner searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
