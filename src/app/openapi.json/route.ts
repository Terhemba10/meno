import { NextResponse } from "next/server";
import { AGENTS, PURPOSE, SITE } from "@/lib/about";

const get = (summary: string, type: string) => ({ get: { summary, responses: { "200": { description: "OK", content: { [type]: {} } } } } });
export const GET = () =>
  NextResponse.json(
    {
      openapi: "3.1.0",
      info: { title: "Meno public information", version: "1.0.0", description: PURPOSE + " " + AGENTS },
      servers: [{ url: SITE }],
      paths: {
        "/api/public/info": get("What Meno is, prices and proof links", "application/json"),
        "/agent-registration.json": get("ERC-8004 registration file", "application/json"),
        "/.well-known/agent.json": get("Agent card", "application/json"),
        "/llms.txt": get("Plain text summary", "text/plain"),
      },
    },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
