import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, one } from "@/server/db";
import { CHALLENGE_COOKIE } from "@/server/auth/finish";
import { factorsOf, openChallenge } from "@/server/auth/twofa";
import type { UserRow } from "@/server/auth/sessions";
import { TwoFactorForm } from "./two-factor-form";

export const metadata = { title: "Second step" };
export const dynamic = "force-dynamic";

export default async function TwoFactorPage() {
  const d = await db();
  const c = await openChallenge(d, (await cookies()).get(CHALLENGE_COOKIE)?.value);
  const u = c ? await one<UserRow>(d, "SELECT * FROM users WHERE id = ?", [c.user_id]) : null;
  if (!c || !u) redirect("/sign-in?error=two-factor-expired");
  const [name, host] = u.email.split("@");
  return <TwoFactorForm factors={factorsOf(u)} maskedEmail={`${name.slice(0, 2)}•••@${host}`} />;
}
