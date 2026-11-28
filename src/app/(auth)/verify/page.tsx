import { CodeForm } from "./code-form";

export const metadata = { title: "Enter your code" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string; mode?: string; next?: string }> }) {
  const { email = "", next = "/" } = await searchParams;
  return <CodeForm email={email} next={next} />;
}
