import { redirect } from "next/navigation";
import { EmailForm } from "../email-form";
import { getCurrentUser } from "@/server/auth/current";
import { googleConfigured } from "@/server/auth/google";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;
  return <EmailForm mode="sign-in" error={error} googleReady={googleConfigured()} />;
}
