import { CloseButton } from "./close-button";

export const metadata = { title: "Agent Vault" };

/** Landing page inside the Connect popup. Tells the opener to refresh, then offers to close. */
export default async function AgentVaultConnected({ searchParams }: { searchParams: Promise<{ ok?: string; access?: string; error?: string }> }) {
  const { ok, access, error } = await searchParams;
  return (
    <div className="space-y-4 text-center">
      <h1 className="text-2xl font-semibold">{ok ? "Agent Vault connected" : "Couldn't connect Agent Vault"}</h1>
      <p className="text-muted">
        {ok
          ? access === "pending"
            ? "One more step in Agent Vault: open Connected apps and choose what Meno may use (your card, your Booking.com login, and Pay from the agent wallet)."
            : "Meno can now see placeholders for your card, logins and wallet. Never the real details."
          : error === "denied" ? "You didn't allow the connection. Close this window to go back." : "The connection didn't finish. Close this window and try again."}
      </p>
      <CloseButton ok={!!ok} />
    </div>
  );
}
