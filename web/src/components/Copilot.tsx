"use client";
// Copilot panel: streams Claude's answer, shows each Sanity search it runs, and turns [A1]-style tags into article links.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Source = { slug: string; title: string; category: string | null; summary: string | null };
type Step = { tool: string; input: Record<string, unknown>; results: number; ms: number;
  returned: { tag: string; title: string; score?: number }[]; method?: "hybrid" | "keyword";
  sanity: { endpoint: string; dataset: string; groq: string; params: Record<string, unknown>; fallbackReason?: string };
  reasoning?: string };
type Turn = { q: string; answer: string; steps: Step[]; cites: Record<string, Source>; pending: boolean;
  seconds?: number; error?: string; notice?: string; finished?: boolean };

const TAG_RE = /\[(A\d+)\]/g;
const SUGGESTIONS =
  process.env.NEXT_PUBLIC_SANITY_DATASET === "nextcloud"
    ? [
        "How do I share a folder with someone outside my company?",
        "My calendar doesn't show up on my iPhone. How do I fix it?",
        "I lost my phone with my 2FA app. How do I get back in?",
      ]
    : [
        "How do I set up Slack?",
        "I can't log in to my account. What should I do?",
        "What topics does this knowledge base cover?",
      ];

export const OPEN_COPILOT_EVENT = "open-copilot";

export function AskAiButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_COPILOT_EVENT))}
      className={`inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-200 ${className}`}
    >
      <Sparkle className="h-4 w-4" />
      Ask AI
    </button>
  );
}

function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
      <path d="M10 1.5l1.9 5.1 5.1 1.9-5.1 1.9L10 15.5l-1.9-5.1L3 8.5l5.1-1.9L10 1.5zM16 13l.8 2.2L19 16l-2.2.8L16 19l-.8-2.2L13 16l2.2-.8L16 13z" />
    </svg>
  );
}

export function Copilot() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const busy = turns.some((t) => t.pending);
  // Anonymous ID for this conversation; Langfuse groups its questions into one session. "New chat" starts a new one.
  const conversation = useRef("");
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener(OPEN_COPILOT_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener(OPEN_COPILOT_EVENT, onOpen); window.removeEventListener("keydown", onKey); };
  }, []);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [turns]);

  if (pathname.startsWith("/login")) return null;

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setInput("");
    const history = turns.filter((t) => !t.error && t.answer).flatMap((t) => [
      { role: "user", content: t.q }, { role: "assistant", content: t.answer },
    ]);
    const idx = turns.length;
    setTurns((ts) => [...ts, { q, answer: "", steps: [], cites: {}, pending: true }]);
    const update = (fn: (t: Turn) => Turn) => setTurns((ts) => ts.map((t, i) => (i === idx ? fn(t) : t)));
    try {
      if (!conversation.current || history.length === 0) conversation.current = crypto.randomUUID();
      const res = await fetch("/api/copilot", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...history, { role: "user", content: q }], conversationId: conversation.current }),
      });
      if (res.redirected || !res.headers.get("content-type")?.includes("ndjson")) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Your session expired. Reload the page and enter the password again.");
      }
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "text") update((t) => ({ ...t, answer: t.answer + ev.delta }));
          // Text written before a tool call is a preamble: clear it when the step arrives.
          else if (ev.type === "step") update((t) => ({ ...t, answer: "", steps: [...t.steps, ev] }));
          else if (ev.type === "citations") update((t) => ({ ...t, cites: ev.items }));
          else if (ev.type === "notice") update((t) => ({ ...t, notice: ev.message }));
          else if (ev.type === "error") update((t) => ({ ...t, error: ev.message }));
          else if (ev.type === "done") update((t) => ({ ...t, seconds: ev.seconds, finished: true }));
        }
      }
    } catch (e) {
      update((t) => ({ ...t, error: (e as Error).message }));
    } finally {
      update((t) => ({ ...t, pending: false,
        ...(!t.finished && !t.error ? { notice: "The answer stopped before it finished. Try asking again." } : {}) }));
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask AI"
          className="fixed right-5 bottom-5 z-30 inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-3 font-semibold text-white shadow-lg shadow-brand-900/25 hover:bg-brand-700 focus:outline-none focus:ring-4 focus:ring-brand-200"
        >
          <Sparkle className="h-5 w-5" />
          Ask AI
        </button>
      )}
      {open && (
        <section
          role="dialog"
          aria-label="Knowledge Base copilot"
          className="fixed inset-x-0 bottom-0 z-40 flex h-[85dvh] flex-col rounded-t-2xl border border-zinc-200 bg-white shadow-2xl sm:inset-auto sm:right-5 sm:bottom-5 sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[420px] sm:rounded-2xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <header className="flex items-center gap-2.5 rounded-t-2xl bg-brand-900 px-4 py-3 text-white">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10"><Sparkle className="h-4 w-4 text-sun" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">Ask the Knowledge Base</h2>
              <p className="text-xs text-brand-100">Claude · tools query Sanity with GROQ · answers cite articles</p>
            </div>
            {turns.length > 0 && !busy && (
              <button type="button" onClick={() => setTurns([])} className="rounded-md px-2 py-1 text-xs text-brand-100 hover:bg-white/10">
                New chat
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-md hover:bg-white/10">
              <svg viewBox="0 0 20 20" className="h-4 w-4" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>
            </button>
          </header>

          <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
            {!turns.length && (
              <div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Ask a question in your own words. I search the articles by meaning and keywords, and link every answer to its sources.
                </p>
                <div className="mt-4 space-y-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => ask(s)}
                      className="block w-full rounded-xl border border-zinc-200 px-3.5 py-2.5 text-left text-sm text-zinc-700 hover:border-brand-200 hover:bg-brand-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-brand-700 dark:hover:bg-brand-950">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((t, i) => (
              <div key={i}>
                <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2.5 text-sm text-white">{t.q}</div>
                {t.steps.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[11px] font-medium text-zinc-500">
                      Tool calls · Claude → Sanity ({t.steps.length}) <span className="text-zinc-400">· click a step for details</span>
                    </p>
                    <ol className="space-y-1.5">
                      {t.steps.map((s, j) => <StepRow key={j} step={s} index={j + 1} />)}
                    </ol>
                  </div>
                )}
                {t.pending && !t.answer && (
                  <p className="mt-3 inline-flex items-center gap-2 text-xs text-zinc-500">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                    {t.steps.length ? "Reading Sanity's results" : "Claude is choosing a tool"}
                  </p>
                )}
                {t.answer && <Answer text={t.answer} cites={t.cites} />}
                {t.error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">{t.error}</p>}
                {t.notice && <p className="mt-3 rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-700">{t.notice}</p>}
                {t.finished && <Sources answer={t.answer} cites={t.cites} seconds={t.seconds} />}
              </div>
            ))}
            <div ref={end} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="border-t border-zinc-200 p-3 dark:border-zinc-800">
            <div className="flex items-end gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200 dark:border-zinc-700 dark:bg-zinc-950">
              <textarea
                ref={field}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={1}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }}
                placeholder="Ask a question…"
                aria-label="Ask a question"
                className="max-h-32 min-h-6 flex-1 resize-none bg-transparent py-1 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
              />
              <button type="submit" aria-label="Send" disabled={busy || !input.trim()}
                className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:bg-zinc-300 dark:disabled:bg-zinc-700">
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
            <p className="mt-1.5 text-center text-[11px] text-zinc-400">AI answers can be wrong. Check the linked articles.</p>
          </form>
        </section>
      )}
    </>
  );
}

const TOOL_LABEL: Record<string, string> = {
  search_articles: "Search articles",
  read_article: "Read article",
  list_categories: "List categories",
};

function StepRow({ step, index }: { step: Step; index: number }) {
  const mode =
    step.tool === "search_articles"
      ? step.method === "keyword" ? "Keyword (BM25) fallback" : "Hybrid: semantic + BM25"
      : "GROQ lookup";
  const summary =
    step.tool === "search_articles" ? <>“{String(step.input.query)}”</>
    : step.tool === "read_article" ? <>{step.returned[0]?.title ?? String(step.input.slug)}</>
    : <>all categories</>;
  return (
    <li className="rounded-xl border border-zinc-200 bg-zinc-50 text-xs dark:border-zinc-800 dark:bg-zinc-950">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-md bg-brand-600 font-mono text-[10px] font-bold text-white">{index}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">{TOOL_LABEL[step.tool] ?? step.tool}</span>
              <span className="rounded bg-[#f03e2f]/10 px-1.5 py-px font-mono text-[10px] font-semibold text-[#d1301f] dark:text-[#ff8a7f]">Sanity · GROQ</span>
              <span className="rounded bg-brand-50 px-1.5 py-px text-[10px] font-medium text-brand-700 dark:bg-brand-950 dark:text-brand-200">{mode}</span>
            </span>
            <span className="mt-0.5 block truncate text-zinc-600 dark:text-zinc-400">{summary}</span>
            <span className="block tabular-nums text-zinc-400">
              {step.results} {step.results === 1 ? "result" : "results"} · {Math.round(step.ms)} ms · dataset {step.sanity.dataset}
            </span>
          </span>
          <span aria-hidden="true" className="mt-1 text-zinc-400 transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="space-y-3 border-t border-zinc-200 px-3 py-3 dark:border-zinc-800">
          {step.reasoning && (
            <Section title="Claude's note before calling the tool">
              <p className="whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{step.reasoning}</p>
            </Section>
          )}
          <Section title={`1 · Claude called the tool ${step.tool}`}>
            <Code>{JSON.stringify(step.input, null, 2)}</Code>
          </Section>
          <Section title="2 · Our server sent this GROQ query to Sanity">
            <p className="mb-1 break-all text-[11px] text-zinc-500">{step.sanity.endpoint}</p>
            <Code dark>{step.sanity.groq}</Code>
            <p className="mt-1.5 mb-1 text-[11px] text-zinc-500">Parameters</p>
            <Code>{JSON.stringify(step.sanity.params, null, 2)}</Code>
            {step.sanity.fallbackReason && (
              <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">Semantic search failed ({step.sanity.fallbackReason}), so this used keywords only.</p>
            )}
          </Section>
          {step.returned.length > 0 && (
            <Section title="3 · Sanity returned, and Claude read">
              <ul className="space-y-0.5">
                {step.returned.map((r, i) => (
                  <li key={r.tag || i} className="flex gap-2">
                    {r.tag && <span className="w-6 shrink-0 font-mono text-brand-600 dark:text-brand-200">{r.tag}</span>}
                    <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-300">{r.title}</span>
                    {typeof r.score === "number" && <span className="shrink-0 font-mono tabular-nums text-zinc-400">{r.score.toFixed(2)}</span>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </details>
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{title}</p>
      {children}
    </div>
  );
}

function Code({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <pre className={`overflow-x-auto rounded-lg p-2 font-mono text-[11px] leading-relaxed ${dark ? "bg-zinc-950 text-zinc-100" : "bg-white text-zinc-800 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-800"}`}>
      {children}
    </pre>
  );
}

// Turn [A1] tags into small numbered links to the cited article.
function withCitations(children: ReactNode, cites: Record<string, Source>): ReactNode {
  const walk = (node: ReactNode): ReactNode => {
    if (typeof node === "string") {
      const parts: ReactNode[] = [];
      let last = 0;
      for (const m of node.matchAll(TAG_RE)) {
        const src = cites[m[1]];
        parts.push(node.slice(last, m.index));
        parts.push(src ? (
          <Link key={`${m.index}-${m[1]}`} href={`/articles/${src.slug}`} title={src.title}
            className="mx-0.5 inline-block rounded bg-brand-50 px-1 font-mono text-[11px] font-semibold text-brand-700 no-underline hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-200">
            {m[1]}
          </Link>
        ) : m[0]);
        last = m.index + m[0].length;
      }
      parts.push(node.slice(last));
      return parts;
    }
    if (Array.isArray(node)) return node.map((n, i) => <span key={i}>{walk(n)}</span>);
    return node;
  };
  return walk(children);
}

function Answer({ text, cites }: { text: string; cites: Record<string, Source> }) {
  const cite = (children: ReactNode) => withCitations(children, cites);
  return (
    <div className="prose prose-sm prose-zinc mt-3 max-w-none dark:prose-invert prose-p:my-2 prose-ol:my-2 prose-ul:my-2 prose-a:text-brand-600">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p>{cite(children)}</p>,
          li: ({ children }) => <li>{cite(children)}</li>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Sources({ answer, cites, seconds }: { answer: string; cites: Record<string, Source>; seconds?: number }) {
  const used = [...new Set([...answer.matchAll(TAG_RE)].map((m) => m[1]))].filter((t) => cites[t]);
  return (
    <div className="mt-3">
      {used.length > 0 && (
        <ul className="space-y-1.5">
          {used.map((tag) => (
            <li key={tag}>
              <Link href={`/articles/${cites[tag].slug}`}
                className="flex gap-2.5 rounded-xl border border-zinc-200 px-3 py-2 hover:border-brand-200 hover:bg-brand-50 dark:border-zinc-700 dark:hover:border-brand-700 dark:hover:bg-brand-950">
                <span className="font-mono text-xs font-semibold text-brand-600 dark:text-brand-200">{tag}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">{cites[tag].title}</span>
                  {cites[tag].category && <span className="block text-xs text-zinc-500">{cites[tag].category}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {seconds != null && <p className="mt-2 text-[11px] text-zinc-400">Answered in {seconds.toFixed(1)} s</p>}
    </div>
  );
}
