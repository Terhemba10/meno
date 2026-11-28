import { redirect } from "next/navigation";
import { EmailForm } from "../email-form";
import { getCurrentUser } from "@/server/auth/current";
import { googleConfigured } from "@/server/auth/google";

export const metadata = { title: "Create your account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;
  return <EmailForm mode="sign-up" error={error} googleReady={googleConfigured()} />;
}
