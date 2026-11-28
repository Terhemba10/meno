"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { cancelCode, requestCode, verifyCode } from "@/server/auth/codes";
import { upsertUser } from "@/server/auth/sessions";
import { endSession, startSession } from "@/server/auth/current";
import { codeEmail, sendEmail } from "@/server/email";
import { logActivity } from "@/server/repo";
import { describeAgent } from "@/server/ua";

export type CodeRequestState = { ok: boolean; message?: string; retryInSec?: number; googleHint?: boolean };

export async function requestCodeAction(email: string): Promise<CodeRequestState> {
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
  await startSession(user.id, ua);
  await logActivity((await db()), user.id, {
    kind: "account_new_signin",
    title: isNew ? "Account created" : "New sign-in",
    detail: `Signed in with an email code${ua ? ` · ${describeAgent(ua)}` : ""}`,
    tone: "idle",
  });
  redirect(isNew ? "/get-started" : safeNext(next));
}

export async function signOutAction() {
  await endSession();
  redirect("/sign-in");
}

function safeNext(n: string) {
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

