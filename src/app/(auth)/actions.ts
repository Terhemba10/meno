"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, one } from "@/server/db";
import { cancelCode, requestCode, verifyCode } from "@/server/auth/codes";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { endSession } from "@/server/auth/current";
import { CHALLENGE_COOKIE, finishFirstFactor, finishSecondFactor, safeNext } from "@/server/auth/finish";
import { checkSecondFactor, closeChallenge, dropEmailCode, newEmailCode, openChallenge } from "@/server/auth/twofa";
import { codeEmail, emailBlocked, sendEmail } from "@/server/email";
import { describeAgent } from "@/server/ua";

export type CodeRequestState = { ok: boolean; message?: string; retryInSec?: number; googleHint?: boolean };

export async function requestCodeAction(email: string): Promise<CodeRequestState> {
  if (emailBlocked(email)) return { ok: false, googleHint: true, message: "Email sign-in isn't open yet. Use Continue with Google." };
  const r = await requestCode((await db()), email);
  if (!r.ok) {
    if (r.reason === "invalid-email") return { ok: false, message: "Enter a valid email address." };
    if (r.reason === "cooldown") return { ok: false, message: `Please wait ${r.retryInSec}s before asking for a new code.`, retryInSec: r.retryInSec };
    const mins = Math.ceil((r.retryInSec ?? 900) / 60);
    return { ok: false, message: `Too many codes for this email. Try again in ${mins} min.`, retryInSec: r.retryInSec };
  }
  const sent = await sendEmail({ to: email.trim().toLowerCase(), ...codeEmail(r.code) });
  if (!sent.ok) {
    await cancelCode((await db()), email); // a code nobody received can never be used
    if (sent.reason === "sender-test-mode")
      return {
        ok: false,
        googleHint: true,
        message: "Meno can't email this address yet: its email sender is still in test mode. Use Continue with Google instead.",
      };
    if (sent.reason === "not-configured") return { ok: false, googleHint: true, message: "Email sign-in isn't set up on this server. Use Continue with Google." };
    return { ok: false, message: "We couldn't send the email just now. Try again in a minute." };
  }
  return { ok: true };
}

export type VerifyState = { ok: boolean; message?: string };

export async function verifyCodeAction(email: string, code: string, next: string): Promise<VerifyState> {
  const r = await verifyCode((await db()), email, code);
  if (!r.ok) {
    const msg = {
      invalid: "Enter the 6-digit code from the email.",
      wrong: `That code isn't right. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? "try" : "tries"} left.`,
      expired: "This code has expired or was already used. Ask for a new one.",
      "too-many-attempts": "Too many wrong tries. Ask for a new code.",
    }[r.reason];
    return { ok: false, message: msg };
  }
  const [user, isNew] = await upsertUser((await db()), r.email);
  const ua = (await headers()).get("user-agent");
  redirect(await finishFirstFactor(user, { isNew, how: `an email code${ua ? ` · ${describeAgent(ua)}` : ""}`, ua, next }));
}

/** The second step: emails a code for this sign-in only. */
export async function sendSecondFactorEmailAction(): Promise<CodeRequestState> {
  const d = await db();
  const c = await openChallenge(d, (await cookies()).get(CHALLENGE_COOKIE)?.value);
  const u = c ? await one<UserRow>(d, "SELECT * FROM users WHERE id = ?", [c.user_id]) : null;
  if (!c || !u) redirect("/sign-in?error=two-factor-expired");
  if (!u.email2fa_on) return { ok: false, message: "Email codes are off for this account." };
  const r = await newEmailCode(d, c);
  if (!r.ok) return { ok: false, message: r.reason === "cooldown" ? `Please wait ${r.retryInSec}s before asking for a new code.` : "Too many codes. Start again.", retryInSec: r.retryInSec };
  const sent = await sendEmail({ to: u.email, ...codeEmail(r.code, "security") });
  if (sent.ok) return { ok: true };
  await dropEmailCode(d, c);
  return { ok: false, message: "We couldn't send the email just now. Try again in a minute." };
}

export async function verifySecondFactorAction(code: string): Promise<VerifyState> {
  const d = await db();
  const c = await openChallenge(d, (await cookies()).get(CHALLENGE_COOKIE)?.value);
  const u = c ? await one<UserRow>(d, "SELECT * FROM users WHERE id = ?", [c.user_id]) : null;
  if (!c || !u) redirect("/sign-in?error=two-factor-expired");
  const r = await checkSecondFactor(d, c, String(code), { totp: true, backup: true, email: !!u.email2fa_on });
  if (!r.ok) {
    if (r.reason === "expired") redirect("/sign-in?error=two-factor-expired");
    if (r.reason === "locked") return { ok: false, message: "Too many wrong codes. Try again in 15 minutes." };
    return { ok: false, message: r.left ? `That code isn't right. ${r.left} ${r.left === 1 ? "try" : "tries"} left.` : "That code isn't right. Start again." };
  }
  if (!(await closeChallenge(d, c))) redirect("/sign-in?error=two-factor-expired");
  await finishSecondFactor(u.id, c.how, r.used, !!c.is_new, (await headers()).get("user-agent"));
  redirect(safeNext(c.next));
}

export async function signOutAction() {
  await endSession();
  redirect("/sign-in");
}
