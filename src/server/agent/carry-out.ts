import "server-only";
import { one, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { takeApproval, type Approval } from "../approvals";
import { openForUser } from "./checkout";
import { startRun } from "./runner";

/** Does the one approved action. A fare check uses its approval inside the run, right before paying. */
export async function carryOut(db: DB, a: Approval): Promise<string> {
  const user = await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [a.user_id]);
  if (!user || user.paused) return "Meno is paused.";
  if (a.kind === "fare_check") return (await startRun(db, user, { trigger: "manual", budgetMs: 45_000, llm: null, tripIds: [a.trip_id] })).summary;
  if (a.kind === "payout") {
    if (!(await takeApproval(db, user.id, "payout", a.trip_id))) return "That approval was already used.";
    const { advancePayout, approvePayout } = await import("../payout/payout");
    const bad = await approvePayout(db, user, a.trip_id);
    if (bad) return bad;
    const p = await advancePayout(db, (await import("../payout/live")).livePayoutPort(), a.trip_id);
    return p?.detail || "The payment is moving. See Pay in Nigeria.";
  }
  if (a.kind !== "checkout") return "Meno no longer books on websites for you.";
  if (!(await takeApproval(db, user.id, "checkout", a.trip_id))) return "That approval was already used.";
  return openForUser(db, user, a.trip_id);
}
