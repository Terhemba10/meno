"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth/current";
import { logActivity } from "@/server/repo";
import { codeEmail, sendEmail } from "@/server/email";
import { beginTotp, checkSecondFactor, closeChallenge, confirmTotp, dropEmailCode, manageChallenge, newBackupCodes, newEmailCode, setEmailFactor, turnOffTotp } from "@/server/auth/twofa";

/* Turning anything on or off always needs a fresh code. Codes and keys are never logged. */

export async function beginTotpAction() {
  const u = await requireUser();
  if (u.totp_on) throw new Error("already on");
  return beginTotp(await db(), u);
}

export async function confirmTotpAction(code: string): Promise<{ ok: true; codes: string[] } | { ok: false; message: string }> {
  const u = await requireUser();
  const d = await db();
  if (u.totp_on) return { ok: false, message: "It's already on." };
  const codes = await confirmTotp(d, u, String(code));
  if (!codes) return { ok: false, message: "That code isn't right. Check the time on your phone and try the next code." };
  await logActivity(d, u.id, { kind: "settings_changed", title: "Two-factor sign-in on · authenticator app", tone: "ok" });
  revalidatePath("/settings");
  return { ok: true, codes };
}

export async function sendManageCodeAction(): Promise<{ ok: boolean; message: string }> {
  const u = await requireUser();
  const d = await db();
  const c = await manageChallenge(d, u.id);
  const r = await newEmailCode(d, c);
  if (!r.ok) return { ok: false, message: `Please wait ${r.retryInSec} seconds before asking for another code.` };
  const sent = await sendEmail({ to: u.email, ...codeEmail(r.code, "security") });
  if (sent.ok) return { ok: true, message: "Code sent. It works for 10 minutes." };
  await dropEmailCode(d, c);
  return { ok: false, message: sent.reason === "sender-test-mode" ? "Meno can't email this address yet. Use an authenticator app instead." : "We couldn't send the email. Try again in a minute." };
}

export async function manageTwoFactorAction(job: "email-on" | "email-off" | "totp-off" | "backup-new", code: string): Promise<{ ok: boolean; message: string; codes?: string[] }> {
  const u = await requireUser();
  const d = await db();
  if (!["email-on", "email-off", "totp-off", "backup-new"].includes(job)) return { ok: false, message: "Unknown change." };
  if (job !== "email-on" && !u.totp_on && !u.email2fa_on) return { ok: false, message: "Two-factor sign-in is off." };
  const c = await manageChallenge(d, u.id);
  // turning email codes on must prove the email works; an emailed code only confirms other changes when that factor is on
  const allow = job === "email-on" ? { email: true } : { totp: true, backup: true, email: !!u.email2fa_on };
  const r = await checkSecondFactor(d, c, String(code), allow);
  if (!r.ok)
    return { ok: false, message: r.reason === "locked" ? "Too many wrong codes. Try again in 15 minutes." : r.reason === "expired" ? "Too many tries. Wait 10 minutes and try again." : "That code isn't right." };
  await closeChallenge(d, c);
  let codes: string[] | undefined;
  if (job === "email-on") await setEmailFactor(d, u.id, true);
  if (job === "email-off") await setEmailFactor(d, u.id, false);
  if (job === "totp-off") await turnOffTotp(d, u.id);
  if (job === "backup-new") codes = await newBackupCodes(d, u.id);
  const what = { "email-on": "Email codes are on", "email-off": "Email codes are off", "totp-off": "Authenticator app is off", "backup-new": "New backup codes made" }[job];
  await logActivity(d, u.id, { kind: "settings_changed", title: `Two-factor sign-in · ${what}`, tone: job.endsWith("off") ? "wait" : "ok" });
  revalidatePath("/settings");
  return { ok: true, message: `${what}.`, codes };
}
