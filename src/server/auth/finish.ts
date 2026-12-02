import "server-only";
import { cookies } from "next/headers";
import { db } from "../db";
import { logAndNotify } from "../events";
import { startSession } from "./current";
import type { UserRow } from "./sessions";
import { createChallenge, needsSecondFactor, purgeChallenges } from "./twofa";

export const CHALLENGE_COOKIE = "meno_2fa";
export const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/");

async function signedIn(userId: string, how: string, isNew: boolean, ua: string | null) {
  await startSession(userId, ua);
  await logAndNotify(
    await db(),
    userId,
    { kind: "account_new_signin", title: isNew ? "Account created" : "New sign-in", detail: `Signed in with ${how}`, tone: "idle" },
    { title: isNew ? "Welcome to Meno" : "New sign-in to Meno", body: `Someone signed in to your Meno account with ${how}. If this wasn't you, sign out everywhere and contact us.`, link: `${process.env.APP_URL ?? ""}/activity` },
  );
}

/** Every way in (Google, email code) ends here: a session only exists after the second step, when it is on. Returns where to go. */
export async function finishFirstFactor(user: UserRow, opts: { isNew: boolean; how: string; ua: string | null; next: string }): Promise<string> {
  const to = opts.isNew ? "/get-started" : safeNext(opts.next);
  if (!needsSecondFactor(user)) {
    await signedIn(user.id, opts.how, opts.isNew, opts.ua);
    return to;
  }
  const d = await db();
  await purgeChallenges(d);
  const token = await createChallenge(d, user.id, { next: to, how: opts.how, isNew: opts.isNew });
  (await cookies()).set(CHALLENGE_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return "/two-factor";
}

export async function finishSecondFactor(userId: string, how: string, used: "totp" | "email" | "backup", isNew: boolean, ua: string | null) {
  await signedIn(userId, `${how} and ${used === "totp" ? "an authenticator code" : used === "email" ? "an email code" : "a backup code"}`, isNew, ua);
  (await cookies()).delete(CHALLENGE_COOKIE);
}
