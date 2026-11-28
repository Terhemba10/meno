import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { shellCounts } from "@/server/repo";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { approvals, unread } = await shellCounts((await db()), user.id);
  const state = user.paused ? "paused" : approvals ? "waiting" : "watching";
  return (
    <AppShell
      state={state}
      approvals={approvals}
      unread={unread}
      accountTheme={user.theme}
      accountTz={user.timezone}
      profile={{
        name: user.name || user.email.split("@")[0],
        email: user.email,
        verifiedHuman: !!user.self_verified,
        selfAgentId: user.self_agent_id ?? undefined,
        erc8004Registered: !!process.env.MENO_ERC8004_AGENT_ID,
      }}
    >
      {children}
    </AppShell>
  );
}
export const maxDuration = 60; // "Check fares now" runs the agent inside this segment
