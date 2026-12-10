import type Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { copilotEnabled, runCopilot, type CopilotEvent } from "@/lib/copilot";
import { flushLangfuse, newTrace } from "@/lib/langfuse";

// The password gate in src/proxy.ts runs before this route, so only signed-in visitors reach it.
export const maxDuration = 60;

const MAX_MESSAGES = 12;
const MAX_CHARS = 4000;

export async function POST(req: Request) {
  if (!copilotEnabled) {
    return Response.json({ error: "The copilot is off on this deployment." }, { status: 503 });
  }
  const body = (await req.json().catch(() => null)) as { messages?: unknown; conversationId?: unknown } | null;
  // Groups a conversation's questions into one Langfuse session. Only a UUID is accepted; it identifies no one.
  const sessionId =
    typeof body?.conversationId === "string" && /^[0-9a-f-]{36}$/i.test(body.conversationId) ? `copilot-${body.conversationId}` : undefined;
  const raw = Array.isArray(body?.messages) ? body.messages : [];
  // Plain text turns only, recent ones, capped in length: the browser can't inject tool results or huge prompts.
  const messages: Anthropic.MessageParam[] = raw
    .filter((m): m is { role: "user" | "assistant"; content: string } =>
      !!m && typeof m === "object" && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "")
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages.at(-1)?.role !== "user") {
    return Response.json({ error: "Ask a question." }, { status: 400 });
  }

  // Send the Langfuse trace once the streamed response has finished, before the function is frozen.
  after(flushLangfuse);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: CopilotEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await newTrace({ tags: ["copilot"], sessionId, metadata: { dataset: process.env.NEXT_PUBLIC_SANITY_DATASET } }, () => runCopilot(messages, emit));
      } catch (e) {
        console.error(JSON.stringify({ copilot: "error", error: String(e).slice(0, 500) }));
        emit({ type: "error", message: "The copilot ran into a problem. Please try again." });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
