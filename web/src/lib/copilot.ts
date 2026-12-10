// The copilot: Claude with three tools backed by Sanity, streamed to the browser as NDJSON events.
// Search uses Sanity Dataset Embeddings (text::semanticSimilarity) combined with keyword matching in one GROQ query.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getVercelOidcToken } from "@vercel/oidc";
import { defineQuery } from "next-sanity";
import { startActiveObservation, startObservation } from "@langfuse/tracing";
import { client } from "@/sanity/client";
import type { LIST_CATEGORIES_RESULT, READ_ARTICLE_RESULT } from "../../sanity.types";
import { assistantMessage, promptOf, tracedGroq, usageOf } from "./langfuse";

export type Source = { slug: string; title: string; category: string | null; summary: string | null };

export type CopilotEvent =
  | { type: "step"; tool: string; input: Record<string, unknown>; results: number; ms: number;
      returned: { tag: string; title: string; score?: number }[]; method?: "hybrid" | "keyword";
      // What actually went to Sanity, shown in the panel so every tool call is traceable.
      sanity: { endpoint: string; dataset: string; groq: string; params: Record<string, unknown>; fallbackReason?: string };
      // Text Claude wrote before deciding to call the tool, if any.
      reasoning?: string }
  | { type: "text"; delta: string }
  | { type: "citations"; items: Record<string, Source> }
  | { type: "notice"; message: string }
  | { type: "error"; message: string }
  | { type: "done"; seconds: number };

const MODEL =
  process.env.COPILOT_MODEL ?? (process.env.ANTHROPIC_API_KEY ? "claude-sonnet-5-5" : "anthropic/claude-sonnet-5.5");
const MAX_TOKENS = 2000;
const MAX_TURNS = 5;
const SOFT_DEADLINE_MS = 50_000;

export const copilotModel = MODEL;

export const copilotEnabled = Boolean(
  process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL,
);

// Direct to Anthropic when ANTHROPIC_API_KEY is set; otherwise Vercel AI Gateway with its key or the deployment's
// OIDC token (available automatically on Vercel), so no model key is needed on Vercel.
async function llm(): Promise<Anthropic> {
  if (process.env.ANTHROPIC_API_KEY) return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const authToken = process.env.AI_GATEWAY_API_KEY || (await getVercelOidcToken());
  return new Anthropic({ baseURL: "https://ai-gateway.vercel.sh", authToken, maxRetries: 1, timeout: 40_000 });
}

// ---- Sanity queries ----------------------------------------------------------------------------------------------

const PROJECTION = `{
  _score, "slug": slug.current, title, summary, "category": category->title, "text": pt::text(body)
}`;

// Meaning (dataset embeddings) plus keywords. Keyword hits are halved so short titles don't swamp semantic matches.
const HYBRID_SEARCH = defineQuery(`
  *[_type == "article" && defined(slug.current)]
  | score(
      boost([title, summary, pt::text(body), tags[]] match text::query($q), 0.5),
      text::semanticSimilarity($q)
    )
  | order(_score desc)[0...6] ${PROJECTION}
`);

// Fallback when semantic search is unavailable (for example, the monthly semantic-query quota is used up).
const KEYWORD_SEARCH = defineQuery(`
  *[_type == "article" && defined(slug.current) && [title, summary, pt::text(body), tags[]] match text::query($q)]
  | score(boost(title match text::query($q), 3), boost(tags[] match text::query($q), 2), pt::text(body) match text::query($q))
  | order(_score desc)[0...6] ${PROJECTION}
`);

const READ_ARTICLE = defineQuery(`
  *[_type == "article" && slug.current == $slug][0] {
    "slug": slug.current, title, summary, "category": category->title, tags, "text": pt::text(body),
    "related": relatedArticles[]->{ "slug": slug.current, title }
  }
`);

const LIST_CATEGORIES = defineQuery(`
  *[_type == "category" && defined(slug.current)] | order(title asc) {
    title, description,
    "articles": *[_type == "article" && references(^._id) && defined(slug.current)] | order(title asc) { "slug": slug.current, title }
  }
`);

type Row = { _score?: number; slug: string | null; title: string | null; summary: string | null; category: string | null; text: string | null };

const { projectId, dataset, apiVersion, useCdn } = client.config();
const ENDPOINT = `https://${projectId}.${useCdn ? "apicdn" : "api"}.sanity.io/v${apiVersion}/data/query/${dataset}`;
const tidy = (groq: string) => groq.replace(/^\n+|\s+$/g, "").replace(/^ {2}/gm, "");
const sanityCall = (groq: string, params: Record<string, unknown>, fallbackReason?: string) =>
  ({ endpoint: ENDPOINT, dataset: dataset ?? "", groq: tidy(groq), params, ...(fallbackReason ? { fallbackReason } : {}) });

// Every Sanity read goes through here: it runs the GROQ query and records it in Langfuse as a retriever observation.
function groq<T>(name: string, query: string, params: Record<string, unknown>, mode?: string): Promise<T> {
  const call = sanityCall(query, params);
  return tracedGroq(name, { ...call, mode }, () => client.fetch<T>(query, params), (r) =>
    Array.isArray(r)
      ? r.map((x) => ({ slug: x?.slug ?? undefined, title: x?.title ?? undefined, score: x?._score ?? undefined }))
      : r && typeof r === "object" ? { slug: (r as { slug?: string }).slug, title: (r as { title?: string }).title } : r);
}

async function searchArticles(q: string) {
  try {
    const rows = await groq<Row[]>("sanity-hybrid-search", HYBRID_SEARCH, { q }, "hybrid");
    return { rows, method: "hybrid" as const, sanity: sanityCall(HYBRID_SEARCH, { q }) };
  } catch (e) {
    const reason = String((e as Error).message ?? e).slice(0, 200);
    console.warn(JSON.stringify({ copilot: "semantic search failed, using keywords", error: reason }));
    const rows = await groq<Row[]>("sanity-keyword-search", KEYWORD_SEARCH, { q }, "keyword");
    return { rows, method: "keyword" as const, sanity: sanityCall(KEYWORD_SEARCH, { q }, reason) };
  }
}

// ---- Tools and prompt --------------------------------------------------------------------------------------------

const TOOLS: Anthropic.Tool[] = [
  {
    name: "search_articles",
    description:
      "Search the knowledge base. Hybrid search: matches by meaning (embeddings) and by keywords, so paraphrases work. " +
      "Returns up to 6 articles with a tag to cite, title, category, summary and the start of the body.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "What to look for, in natural language." } },
      required: ["query"],
    },
  },
  {
    name: "read_article",
    description: "Read one article in full by its slug, including its related articles.",
    input_schema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
  },
  {
    name: "list_categories",
    description: "List every category with the titles and slugs of its articles. Use it for overview questions.",
    input_schema: { type: "object", properties: {} },
  },
];

const SYSTEM = `You are the Knowledge Base copilot, a help-centre assistant on a small personal demo site.

Rules:
- Answer only from the articles your tools return. Search before answering any question about the product or how to do something.
- Cite every claim with the article's tag in square brackets, like [A1] or [A2][A3]. Only use tags your tools returned.
- If the articles don't cover the question, say plainly that the knowledge base doesn't have an article on it, and suggest the closest article if there is one. Never invent steps, settings or features.
- If search results look thin, try one more search with different words, or read the most promising article in full.
- Some articles are in German. Answer in the user's language, citing whichever articles fit.
- Keep answers short and practical: a sentence or two, then numbered steps when the user asks how to do something. Markdown is fine; no tables.`;

// ---- The agent loop ------------------------------------------------------------------------------------------------

export async function runCopilot(messages: Anthropic.MessageParam[], emit: (e: CopilotEvent) => void): Promise<void> {
  const last = messages.at(-1);
  const question = typeof last?.content === "string" ? last.content : "";
  return startActiveObservation("answer-copilot-question", async (agent) => {
    agent.update({ input: question, metadata: { model: MODEL, dataset, earlierMessages: messages.length - 1 } });
    const answer = await copilotLoop(messages, emit);
    agent.update({ output: answer || null });
  }, { asType: "agent" });
}

async function copilotLoop(messages: Anthropic.MessageParam[], emit: (e: CopilotEvent) => void): Promise<string> {
  const t0 = performance.now();
  let answer = "";
  const anthropic = await llm();
  const cites: Record<string, Source> = {};
  const tags = new Map<string, string>();
  const tagFor = (r: { slug: string | null; title: string | null; summary?: string | null; category?: string | null }) => {
    const slug = r.slug ?? "";
    if (!tags.has(slug)) {
      const tag = `A${tags.size + 1}`;
      tags.set(slug, tag);
      cites[tag] = { slug, title: r.title ?? slug, category: r.category ?? null, summary: r.summary ?? null };
    }
    return tags.get(slug)!;
  };

  async function runTool(name: string, input: Record<string, unknown>, reasoning?: string): Promise<string> {
    const t1 = performance.now();
    const step = (
      results: number, returned: { tag: string; title: string; score?: number }[],
      sanity: ReturnType<typeof sanityCall>, method?: "hybrid" | "keyword",
    ) => emit({ type: "step", tool: name, input, results, ms: performance.now() - t1, returned, method, sanity, reasoning });

    if (name === "search_articles") {
      const q = String(input.query ?? "").slice(0, 300);
      const { rows, method, sanity } = await searchArticles(q);
      const out = rows.filter((r) => r.slug).map((r) => ({ tag: tagFor(r), r }));
      step(out.length, out.map(({ tag, r }) => ({ tag, title: r.title ?? "", score: r._score })), sanity, method);
      if (!out.length) return "No articles found.";
      return out
        .map(({ tag, r }) =>
          `[${tag}] ${r.title} (category: ${r.category ?? "none"}, slug: ${r.slug})\nSummary: ${r.summary ?? "-"}\n${(r.text ?? "").slice(0, 600)}`)
        .join("\n\n");
    }
    if (name === "read_article") {
      const params = { slug: String(input.slug ?? "") };
      const a = await groq<READ_ARTICLE_RESULT>("sanity-read-article", READ_ARTICLE, params);
      if (!a?.slug) {
        step(0, [], sanityCall(READ_ARTICLE, params));
        return "No article with that slug.";
      }
      const tag = tagFor(a);
      step(1, [{ tag, title: a.title ?? "" }], sanityCall(READ_ARTICLE, params));
      const related = (a.related ?? []).map((r) => `${r.title} (slug: ${r.slug})`).join("; ");
      return `[${tag}] ${a.title} (category: ${a.category ?? "none"}, tags: ${(a.tags ?? []).join(", ") || "none"})\n` +
        `Summary: ${a.summary ?? "-"}\n\n${(a.text ?? "").slice(0, 6000)}\n\nRelated: ${related || "none"}`;
    }
    if (name === "list_categories") {
      const cats = await groq<LIST_CATEGORIES_RESULT>("sanity-list-categories", LIST_CATEGORIES, {});
      step(cats.length, cats.map((c) => ({ tag: "", title: `${c.title} (${c.articles.length})` })), sanityCall(LIST_CATEGORIES, {}));
      return cats
        .map((c) => `${c.title}: ${c.description ?? ""}\n${c.articles.map((a) => `- ${a.title} (slug: ${a.slug})`).join("\n") || "- (no articles)"}`)
        .join("\n\n");
    }
    return `Unknown tool ${name}.`;
  }

  const convo = [...messages];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (turn > 0 && performance.now() - t0 > SOFT_DEADLINE_MS) {
      emit({ type: "notice", message: "Stopped early to stay within the time limit. Try a narrower question." });
      break;
    }
    const gen = startObservation("generate-response", {
      model: MODEL, modelParameters: { max_tokens: MAX_TOKENS }, input: promptOf(SYSTEM, convo, TOOLS), metadata: { turn },
    }, { asType: "generation" });
    const stream = anthropic.messages.stream({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, tools: TOOLS, messages: [...convo] });
    stream.on("text", (delta) => emit({ type: "text", delta }));
    let msg: Anthropic.Message;
    try {
      msg = await stream.finalMessage();
    } catch (e) {
      gen.update({ level: "ERROR", statusMessage: String((e as Error).message).slice(0, 500) }).end();
      throw e;
    }
    gen.update({ output: assistantMessage(msg.content), ...usageOf(msg.usage), metadata: { turn, stopReason: msg.stop_reason } }).end();
    console.log(JSON.stringify({ copilot: "turn", turn, model: MODEL, stop: msg.stop_reason, in: msg.usage.input_tokens, out: msg.usage.output_tokens }));
    convo.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason !== "tool_use") {
      answer = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      if (msg.stop_reason === "max_tokens") emit({ type: "notice", message: "The answer hit the length limit. Ask a follow-up to continue." });
      break;
    }
    if (turn === MAX_TURNS - 1) {
      emit({ type: "notice", message: "Stopped after several searches without a final answer. Try a narrower question." });
      break;
    }
    const reasoning = msg.content.flatMap((b) => (b.type === "text" ? [b.text.trim()] : [])).filter(Boolean).join("\n") || undefined;
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of msg.content) {
      if (block.type !== "tool_use") continue;
      const input = block.input as Record<string, unknown>;
      const text = await startActiveObservation(block.name, async (obs) => {
        obs.update({ input, metadata: { toolCallId: block.id, turn } });
        let out: string;
        try {
          out = await runTool(block.name, input, reasoning);
        } catch (e) {
          out = `Tool error: ${(e as Error).message}`;
          obs.update({ level: "ERROR", statusMessage: out.slice(0, 500) });
        }
        obs.update({ output: out });
        return out;
      }, { asType: "tool" });
      results.push({ type: "tool_result", tool_use_id: block.id, content: text });
    }
    convo.push({ role: "user", content: results });
  }
  emit({ type: "citations", items: cites });
  emit({ type: "done", seconds: (performance.now() - t0) / 1000 });
  return answer;
}
