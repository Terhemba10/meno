import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../db";
import { SESSION_COOKIE, SESSION_TTL_MS, createSession, deleteSession, userForToken, type UserRow } from "./sessions";

/** Data Access Layer entry point: the signed-in user for this request, or null. */
export const getCurrentUser = cache(async (): Promise<UserRow | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userForToken(await db(), token);
});

/** For pages, actions and routes that need a user. Redirects to sign-in otherwise. */
export async function requireUser(): Promise<UserRow> {
  const u = await getCurrentUser();
  if (!u) redirect("/sign-in");
  return u;
}

export async function startSession(userId: string, userAgent?: string | null) {
  const { token } = await createSession(await db(), userId, userAgent);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function endSession() {
  const jar = await cookies();
  await deleteSession(await db(), jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
}
