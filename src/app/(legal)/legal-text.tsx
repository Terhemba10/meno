import type { ReactNode } from "react";

export function H1({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{children}</h1>;
}
export function Updated() {
  return <p className="mt-2 text-sm text-muted">Last updated 28 November 2026</p>;
}
export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-8 text-lg font-semibold">{children}</h2>;
}
export function P({ children }: { children: ReactNode }) {
  return <p className="mt-3 leading-relaxed">{children}</p>;
}
export function UL({ children }: { children: ReactNode }) {
  return <ul className="mt-3 list-disc space-y-2 pl-6 leading-relaxed">{children}</ul>;
}
export const CONTACT = "alumoterhemba@gmail.com";
export function Mail() {
  return (
    <a href={`mailto:${CONTACT}`} className="font-medium text-accent underline">
      {CONTACT}
    </a>
  );
}
