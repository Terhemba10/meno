import "server-only";
import { one, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { takeApproval, type Approval } from "../approvals";
import { agentVaultFor, startRun } from "./runner";
import { startSignIn, type PreparedBooking } from "./signin";

/** Does the one approved action. A fare check uses its approval inside the run, right before paying. */
export async function carryOut(db: DB, a: Approval): Promise<string> {
  const user = await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [a.user_id]);
  if (!user || user.paused) return "Meno is paused.";
  if (a.kind === "fare_check") return (await startRun(db, user, { trigger: "manual", budgetMs: 45_000, llm: null, tripIds: [a.trip_id] })).summary;
  const av = await agentVaultFor(db, user, "live");
  if (!av) return "Agent Vault needs reconnecting.";
  if (!(await takeApproval(db, user.id, "booking", a.trip_id))) return "That approval was already used.";
  return (await startSignIn(db, user.id, av, a.payload ? (JSON.parse(a.payload) as PreparedBooking) : null)).message;
}
