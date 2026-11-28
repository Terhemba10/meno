import "server-only";

/**
 * Small LLM adapter with tool calling. Providers: Google Gemini (default) and Anthropic.
 * Plain REST, no SDKs. The model never sees secrets: tools receive/return only trip,
 * fare and status data, and Agent Vault placeholder tokens.
 */
export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id: string; name: string; args: Record<string, unknown> };
export type Msg =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolCalls?: ToolCall[]; raw?: unknown }
  | { role: "tool"; results: { id: string; name: string; result: unknown }[] };
/** `raw`: the provider's own reply parts, sent back verbatim next turn (Gemini 3 requires its thought signatures). */
export type LlmReply = { text: string; toolCalls: ToolCall[]; raw?: unknown };
export type Llm = { name: string; chat(system: string, messages: Msg[], tools: ToolSpec[]): Promise<LlmReply> };

const TIMEOUT = 25_000;

export function geminiLlm(apiKey: string, model = process.env.LLM_MODEL || "gemini-3.5-flash-lite"): Llm {
  return {
    name: `gemini:${model}`,
    async chat(system, messages, tools) {
      const contents = messages.map((m) => {
        if (m.role === "user") return { role: "user", parts: [{ text: m.text }] };
        if (m.role === "assistant" && Array.isArray(m.raw)) return { role: "model", parts: m.raw };
        if (m.role === "assistant")
          return {
            role: "model",
            parts: [...(m.text ? [{ text: m.text }] : []), ...(m.toolCalls ?? []).map((c) => ({ functionCall: { name: c.name, args: c.args } }))],
          };
        return { role: "user", parts: m.results.map((r) => ({ functionResponse: { name: r.name, response: { result: r.result } } })) };
      });
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }],
          toolConfig: { functionCallingConfig: { mode: "AUTO" } },
          generationConfig: { temperature: 0 },
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }[] } }[] };
      const parts = j.candidates?.[0]?.content?.parts ?? [];
      return {
        text: parts.map((p) => p.text ?? "").join("").trim(),
        toolCalls: parts.filter((p) => p.functionCall).map((p, i) => ({ id: `g${Date.now()}_${i}`, name: p.functionCall!.name, args: p.functionCall!.args ?? {} })),
        raw: parts,
      };
    },
  };
}

export function anthropicLlm(apiKey: string, model = process.env.LLM_MODEL || "claude-sonnet-5-5"): Llm {
  return {
    name: `anthropic:${model}`,
    async chat(system, messages, tools) {
      const msgs = messages.map((m) => {
        if (m.role === "user") return { role: "user", content: m.text };
        if (m.role === "assistant")
          return {
            role: "assistant",
            content: [...(m.text ? [{ type: "text", text: m.text }] : []), ...(m.toolCalls ?? []).map((c) => ({ type: "tool_use", id: c.id, name: c.name, input: c.args }))],
          };
        return { role: "user", content: m.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: JSON.stringify(r.result) })) };
      });
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: 1024, system, messages: msgs, tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
      const j = (await res.json()) as { content: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] };
      return {
        text: j.content.filter((c) => c.type === "text").map((c) => c.text).join("").trim(),
        toolCalls: j.content.filter((c) => c.type === "tool_use").map((c) => ({ id: c.id!, name: c.name!, args: c.input ?? {} })),
      };
    },
  };
}

/** The configured provider for a user, or null when no key is set. */
export function llmFor(provider: string): Llm | null {
  if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) return anthropicLlm(process.env.ANTHROPIC_API_KEY);
  if (process.env.GEMINI_API_KEY) return geminiLlm(process.env.GEMINI_API_KEY);
  return null;
}

/** Test double: replies with a fixed script of tool calls, one turn at a time. */
export function scriptedLlm(script: (string | { name: string; args?: Record<string, unknown> }[])[]): Llm {
  let i = 0;
  return {
    name: "scripted",
    async chat() {
      const step = script[i++];
      if (step === undefined || typeof step === "string") return { text: typeof step === "string" ? step : "done", toolCalls: [] };
      return { text: "", toolCalls: step.map((s, k) => ({ id: `s${i}_${k}`, name: s.name, args: s.args ?? {} })) };
    },
  };
}
