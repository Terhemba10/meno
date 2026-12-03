import { NextResponse } from "next/server";
import { AGENTS, PURPOSE, SITE, publicInfo } from "@/lib/about";

export const GET = () => {
  const i = publicInfo();
  return NextResponse.json(
    { name: i.name, description: PURPOSE, url: SITE, documentationUrl: SITE + "/llms.txt", info: SITE + "/api/public/info", openapi: SITE + "/openapi.json", erc8004Registration: SITE + "/agent-registration.json", celo: i.celo, agentAccess: AGENTS, actions: [] },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
};
