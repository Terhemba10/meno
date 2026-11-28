import { AppShell } from "@/components/shell/app-shell";
import { bookings, notifications, sampleUser } from "@/lib/sample-data";

// MOCK: values come from sample data until Phase 3 (database + accounts).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const approvals = bookings.filter((b) => b.status === "approval").length;
  const unread = notifications.filter((n) => n.priority === "important").length;
  return (
    <AppShell state={approvals ? "waiting" : "watching"} approvals={approvals} unread={unread} profile={sampleUser}>
      {children}
    </AppShell>
  );
}
