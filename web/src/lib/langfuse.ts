// Langfuse tracing helpers (adapted from the trialscope copilot): each copilot question and each site search becomes
// one trace. Copilot traces hold a generation per model call (prompt, response, tokens) and, per tool call, a tool
// observation with a retriever observation for the exact GROQ query sent to Sanity. Without Langfuse keys every helper
// here just runs the code it wraps.
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { context, ROOT_CONTEXT } from "@opentelemetry/api";
import { propagateAttributes, startActiveObservation, type PropagateAttributesParams } from "@langfuse/tracing";
import { ensureLangfuse } from "./langfuse-setup";

export { flushLangfuse, langfuseEnabled } from "./langfuse-setup";

const dropEmpty = (m: Record<string, unknown>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v != null));

/** Run `fn` as the start of a new trace, with tags, session and metadata applied to everything inside it. */
export async function newTrace<T>(attributes: PropagateAttributesParams, fn: () => T): Promise<Awaited<T>> {
  void ensureLangfuse(); // a request that arrives before the exporter has loaded runs untraced
  const attrs = { ...attributes, ...(attributes.metadata ? { metadata: dropEmpty(attributes.metadata) as Record<string, string> } : {}) };
  return await context.with(ROOT_CONTEXT, () => propagateAttributes(attrs, fn));
}

/**
 * One GROQ query to Sanity, recorded as a retriever observation: the query, its parameters, the dataset and endpoint,
 * how long it took, and what came back (ids/slugs and scores).
 */
export async function tracedGroq<T>(
  name: string,
  call: { groq: string; params: Record<string, unknown>; dataset: string; endpoint: string; mode?: string },
  run: () => Promise<T>,
  summarize: (result: T) => unknown,
): Promise<T> {
  return startActiveObservation(name, async (obs) => {
    obs.update({ input: { groq: call.groq, params: call.params }, metadata: dropEmpty({ dataset: call.dataset, endpoint: call.endpoint, mode: call.mode }) });
    const t0 = performance.now();
    try {
      const result = await run();
      obs.update({ output: summarize(result), metadata: { ms: Math.round(performance.now() - t0) } });
      return result;
    } catch (e) {
      obs.update({ level: "ERROR", statusMessage: String((e as Error).message ?? e).slice(0, 500) });
      throw e;
    }
  }, { asType: "retriever" });
}

// ---- Anthropic messages → the chat format Langfuse renders (tool calls as cards, tool results as tool messages)

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ChatMessage = { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: ToolCall[]; tool_call_id?: string };

const textOf = (c: unknown) =>
  typeof c === "string" ? c : Array.isArray(c) ? c.flatMap((b) => (b?.type === "text" && b.text ? [b.text] : [])).join("\n") : "";

export function assistantMessage(content: string | (Anthropic.ContentBlock | Anthropic.ContentBlockParam)[]): ChatMessage {
  if (typeof content === "string") return { role: "assistant", content };
  const msg: ChatMessage = { role: "assistant", content: "" };
  const text: string[] = [];
  for (const b of content) {
    if (b.type === "text") text.push(b.text);
    else if (b.type === "tool_use") {
      (msg.tool_calls ??= []).push({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input) } });
    }
  }
  msg.content = text.join("\n");
  return msg;
}

export function promptOf(system: string, messages: Anthropic.MessageParam[], tools: Anthropic.Tool[]) {
  const out: ChatMessage[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (m.role === "assistant") out.push(assistantMessage(m.content));
    else if (typeof m.content === "string") out.push({ role: "user", content: m.content });
    else {
      for (const b of m.content) {
        if (b.type === "tool_result") out.push({ role: "tool", tool_call_id: b.tool_use_id, content: textOf(b.content) });
        else if (b.type === "text") out.push({ role: "user", content: b.text });
      }
    }
  }
  return {
    messages: out,
    tools: tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema } })),
  };
}

export const usageOf = (u: Anthropic.Usage) => ({
  usageDetails: {
    input: u.input_tokens, output: u.output_tokens,
    ...(u.cache_read_input_tokens ? { input_cache_read: u.cache_read_input_tokens } : {}),
    ...(u.cache_creation_input_tokens ? { input_cache_creation: u.cache_creation_input_tokens } : {}),
  },
});
