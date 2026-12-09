// The copilot: Claude with three tools backed by Sanity, streamed to the browser as NDJSON events.
// Search uses Sanity Dataset Embeddings (text::semanticSimilarity) combined with keyword matching in one GROQ query.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getVercelOidcToken } from "@vercel/oidc";
import { defineQuery } from "next-sanity";
import { client } from "@/sanity/client";

export type Source = { slug: string; title: string; category: string | null; summary: string | null };

export type CopilotEvent =
  | { type: "step"; tool: string; input: Record<string, unknown>; results: number; ms: number;
      returned: { tag: string; title: string }[]; method?: "hybrid" | "keyword" }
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
  "slug": slug.current, title, summary, "category": category->title, "text": pt::text(body)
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

type Row = { slug: string | null; title: string | null; summary: string | null; category: string | null; text: string | null };

async function searchArticles(q: string): Promise<{ rows: Row[]; method: "hybrid" | "keyword" }> {
  try {
    return { rows: await client.fetch<Row[]>(HYBRID_SEARCH, { q }), method: "hybrid" };
  } catch (e) {
    console.warn(JSON.stringify({ copilot: "semantic search failed, using keywords", error: String(e).slice(0, 300) }));
    return { rows: await client.fetch<Row[]>(KEYWORD_SEARCH, { q }), method: "keyword" };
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
  const t0 = performance.now();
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

  async function runTool(name: string, input: Record<string, unknown>): Promise<string> {
    const t1 = performance.now();
    const step = (results: number, returned: { tag: string; title: string }[], method?: "hybrid" | "keyword") =>
      emit({ type: "step", tool: name, input, results, ms: performance.now() - t1, returned, method });

    if (name === "search_articles") {
      const q = String(input.query ?? "").slice(0, 300);
      const { rows, method } = await searchArticles(q);
      const out = rows.filter((r) => r.slug).map((r) => ({ tag: tagFor(r), r }));
      step(out.length, out.map(({ tag, r }) => ({ tag, title: r.title ?? "" })), method);
      if (!out.length) return "No articles found.";
      return out
        .map(({ tag, r }) =>
          `[${tag}] ${r.title} (category: ${r.category ?? "none"}, slug: ${r.slug})\nSummary: ${r.summary ?? "-"}\n${(r.text ?? "").slice(0, 600)}`)
        .join("\n\n");
    }
    if (name === "read_article") {
      const a = await client.fetch(READ_ARTICLE, { slug: String(input.slug ?? "") });
      if (!a?.slug) {
        step(0, []);
        return "No article with that slug.";
      }
      const tag = tagFor(a);
      step(1, [{ tag, title: a.title ?? "" }]);
      const related = (a.related ?? []).map((r) => `${r.title} (slug: ${r.slug})`).join("; ");
      return `[${tag}] ${a.title} (category: ${a.category ?? "none"}, tags: ${(a.tags ?? []).join(", ") || "none"})\n` +
        `Summary: ${a.summary ?? "-"}\n\n${(a.text ?? "").slice(0, 6000)}\n\nRelated: ${related || "none"}`;
    }
    if (name === "list_categories") {
      const cats = await client.fetch(LIST_CATEGORIES);
      step(cats.length, []);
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
    const stream = anthropic.messages.stream({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, tools: TOOLS, messages: convo });
    stream.on("text", (delta) => emit({ type: "text", delta }));
    const msg = await stream.finalMessage();
    console.log(JSON.stringify({ copilot: "turn", turn, model: MODEL, stop: msg.stop_reason, in: msg.usage.input_tokens, out: msg.usage.output_tokens }));
    convo.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason !== "tool_use") {
      if (msg.stop_reason === "max_tokens") emit({ type: "notice", message: "The answer hit the length limit. Ask a follow-up to continue." });
      break;
    }
    if (turn === MAX_TURNS - 1) {
      emit({ type: "notice", message: "Stopped after several searches without a final answer. Try a narrower question." });
      break;
    }
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of msg.content) {
      if (block.type !== "tool_use") continue;
      let text: string;
      try {
        text = await runTool(block.name, block.input as Record<string, unknown>);
      } catch (e) {
        text = `Tool error: ${(e as Error).message}`;
      }
      results.push({ type: "tool_result", tool_use_id: block.id, content: text });
    }
    convo.push({ role: "user", content: results });
  }
  emit({ type: "citations", items: cites });
  emit({ type: "done", seconds: (performance.now() - t0) / 1000 });
}
