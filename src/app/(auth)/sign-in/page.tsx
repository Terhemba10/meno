import { EmailForm } from "../email-form";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return <EmailForm mode="sign-in" />;
}
