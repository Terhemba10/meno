import { PageIntro } from "@/components/ui";
import { ActivityView } from "./activity-view";
import { LiveRefresh } from "@/components/live-refresh";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { listActivity, listNotifications } from "@/server/repo";

export const metadata = { title: "Activity" };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const { tab } = await searchParams;
  return (
    <div>
      <LiveRefresh />
      <PageIntro>Every step Meno takes, newest first: x402 payments with Celoscan links, Agent Vault sign-ins, limit blocks and approvals.</PageIntro>
      <ActivityView
        key={tab ?? "timeline"}
        items={await listActivity((await db()), user.id, { limit: 300 })}
        notes={await listNotifications((await db()), user.id)}
        initialTab={tab}
        timeZone={user.timezone}
      />
    </div>
  );
}
