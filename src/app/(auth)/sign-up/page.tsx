import { EmailForm } from "../email-form";

export const metadata = { title: "Create your account" };

export default function SignUpPage() {
  return <EmailForm mode="sign-up" />;
}
