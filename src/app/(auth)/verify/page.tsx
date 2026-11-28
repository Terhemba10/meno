import { Suspense } from "react";
import { CodeForm } from "./code-form";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Enter your code" };

async function Inner({ searchParams }: { searchParams: Promise<{ email?: string; mode?: string }> }) {
  const { email = "", mode } = await searchParams;
  return <CodeForm email={email} next={mode === "sign-up" ? "/get-started" : "/"} />;
}

export default function VerifyPage(props: { searchParams: Promise<{ email?: string; mode?: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <Inner searchParams={props.searchParams} />
    </Suspense>
  );
}
