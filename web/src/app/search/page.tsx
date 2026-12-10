import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { ArticleCard } from "@/components/ArticleCard";
import { SearchForm } from "@/components/SearchForm";
import { flushLangfuse, newTrace, tracedGroq } from "@/lib/langfuse";
import { client } from "@/sanity/client";
import { SEARCH_MODES, searchArticles, searchPlan, type SearchMode } from "@/sanity/fetch";

export const metadata: Metadata = {
  title: "Search",
  robots: { index: false },
};

const MODE_INFO: Record<SearchMode, { label: string; help: string }> = {
  keyword: {
    label: "Keyword (BM25)",
    help: "Matches the words you type (prefix matching, so “sync” finds “synchronizing”), ranked by BM25 relevance with titles weighted 3× and tags 2×. Only articles containing your words are returned.",
  },
  semantic: {
    label: "Semantic",
    help: "Ranks every article by meaning using Sanity Dataset Embeddings, so paraphrases work. It never filters: you always get the 10 closest articles, even for unrelated queries. Counts against Sanity's monthly semantic-query quota.",
  },
  hybrid: {
    label: "Hybrid",
    help: "Meaning and BM25 keyword relevance combined in one score (keyword weight 0.5). This is what the Ask AI copilot uses. Counts against the semantic-query quota.",
  },
};

const tidy = (groq: string) => groq.replace(/^\n+|\s+$/g, "").replace(/^ {2}/gm, "");

// One Langfuse trace per search (when keys are set): a retriever observation with the exact GROQ and the results.
async function runSearch(query: string, mode: SearchMode) {
  // Tracing creates random span IDs, so this must render per request, never during prerendering.
  await connection();
  const visit = (await cookies()).get("kb_visit")?.value;
  const sessionId = visit && /^[0-9a-f-]{36}$/i.test(visit) ? `visit-${visit}` : undefined;
  const plan = searchPlan(query, mode);
  const { dataset, projectId, apiVersion } = client.config();
  const endpoint = `https://${projectId}.apicdn.sanity.io/v${apiVersion}/data/query/${dataset}`;
  after(flushLangfuse);
  const t0 = performance.now();
  const results = await newTrace({ tags: ["site-search", mode], sessionId, metadata: { dataset } }, () =>
    tracedGroq(`site-search-${mode}`, { groq: tidy(plan.groq), params: plan.params, dataset: dataset ?? "", endpoint, mode },
      () => searchArticles(query, mode),
      (rows) => rows.map((r) => ({ slug: r.slug, title: r.title, score: r._score }))),
  );
  return { plan, dataset, endpoint, results, ms: Math.round(performance.now() - t0) };
}

function ModeSwitch({ query, mode }: { query: string; mode: SearchMode }) {
  return (
    <nav aria-label="Search mode" className="flex flex-wrap gap-2">
      {SEARCH_MODES.map((m) => (
        <Link
          key={m}
          href={`/search?${new URLSearchParams({ q: query, mode: m })}`}
          aria-current={m === mode ? "page" : undefined}
          className={
            m === mode
              ? "rounded-full bg-brand-600 px-3.5 py-1.5 text-sm font-semibold text-white"
              : "rounded-full border border-zinc-300 px-3.5 py-1.5 text-sm text-zinc-700 hover:border-brand-500 hover:text-brand-700 dark:border-zinc-700 dark:text-zinc-300"
          }
        >
          {MODE_INFO[m].label}
        </Link>
      ))}
    </nav>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const { q, mode: rawMode } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const modeParam = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const mode: SearchMode = SEARCH_MODES.includes(modeParam as SearchMode) ? (modeParam as SearchMode) : "keyword";

  if (!query) {
    return (
      <>
        <SearchForm />
        <p className="text-zinc-500">Type a word or phrase to search all articles.</p>
      </>
    );
  }

  const { plan, dataset, endpoint, results, ms } = await runSearch(query, mode);

  return (
    <>
      <SearchForm defaultValue={query} mode={mode} />
      <ModeSwitch query={query} mode={mode} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{MODE_INFO[mode].help}</p>
      <p className="text-sm text-zinc-500">
        {results.length === 0
          ? `No articles match “${query}”.`
          : `${results.length} result${results.length === 1 ? "" : "s"} for “${query}” · ${ms} ms`}
      </p>
      <ul className="grid gap-3">
        {results.map((article) => (
          <li key={article._id} className="relative">
            <ArticleCard {...article} />
            {typeof article._score === "number" && (
              <span className="pointer-events-none absolute top-3 right-10 font-mono text-[11px] text-zinc-400">
                score {article._score.toFixed(2)}
              </span>
            )}
          </li>
        ))}
      </ul>
      <details className="rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <summary className="cursor-pointer font-medium">
          <span className="mr-2 rounded bg-brand-50 px-1.5 py-0.5 font-mono text-xs text-brand-700 dark:bg-brand-950 dark:text-brand-200">Sanity · GROQ</span>
          The query this search sent to Sanity
        </summary>
        <p className="mt-3 text-xs text-zinc-500">
          Dataset <code>{dataset}</code> · {endpoint}
        </p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100">{tidy(plan.groq)}</pre>
        <p className="mt-2 text-xs text-zinc-500">Parameters</p>
        <pre className="mt-1 overflow-x-auto rounded-lg bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800">{JSON.stringify(plan.params, null, 2)}</pre>
      </details>
    </>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight">Search</h1>
      <Suspense fallback={<SearchForm />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
