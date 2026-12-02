import { redirect } from "next/navigation";
import { EmailForm } from "../email-form";
import { getCurrentUser } from "@/server/auth/current";
import { emailTestMode } from "@/server/email";
import { googleConfigured } from "@/server/auth/google";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; with?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error, with: how } = await searchParams;
  // while the test sender is used, email codes only reach the owner (who opens /sign-in?with=email)
  const emailOpen = !googleConfigured() || !emailTestMode() || how === "email";
  return <EmailForm mode="sign-in" error={error} googleReady={googleConfigured()} emailOpen={emailOpen} />;
}
