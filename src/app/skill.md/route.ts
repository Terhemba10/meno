import { llmsText } from "@/lib/about";

export const GET = () => new Response("---\nname: meno\ndescription: What Meno is, what it costs and how to check it. Read only.\n---\n\n" + llmsText(), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });
