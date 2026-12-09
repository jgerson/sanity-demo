import { cacheLife, cacheTag } from "next/cache";
import { client } from "./client";
import {
  ARTICLE_QUERY,
  ARTICLE_SLUGS_QUERY,
  CATEGORIES_QUERY,
  CATEGORY_QUERY,
  CATEGORY_SLUGS_QUERY,
  RECENT_ARTICLES_QUERY,
  HYBRID_SEARCH_QUERY,
  SEARCH_QUERY,
  SEMANTIC_SEARCH_QUERY,
} from "./queries";

// Cached reads of published content. With `cacheComponents` enabled in
// next.config.ts, data is cached through "use cache" rather than fetch options.

export async function getHomeData() {
  "use cache";
  cacheLife("minutes");
  cacheTag("category", "article");
  const [categories, articles] = await Promise.all([
    client.fetch(CATEGORIES_QUERY),
    client.fetch(RECENT_ARTICLES_QUERY),
  ]);
  return { categories, articles };
}

export async function getCategory(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("category", "article");
  return client.fetch(CATEGORY_QUERY, { slug });
}

export async function getArticle(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("article");
  return client.fetch(ARTICLE_QUERY, { slug });
}

export type SearchMode = "keyword" | "semantic" | "hybrid";
export const SEARCH_MODES: SearchMode[] = ["keyword", "semantic", "hybrid"];

/** The GROQ query and parameters a search runs, so the page (and Langfuse) can show exactly what went to Sanity. */
export function searchPlan(query: string, mode: SearchMode) {
  if (mode === "semantic") return { groq: SEMANTIC_SEARCH_QUERY, params: { q: query } };
  if (mode === "hybrid") return { groq: HYBRID_SEARCH_QUERY, params: { q: query } };
  // Keyword: prefix-match every word, e.g. "verif email" -> "verif* email*"
  const term = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `${word.replace(/[*"]/g, "")}*`)
    .join(" ");
  return { groq: SEARCH_QUERY, params: { term } };
}

export async function searchArticles(query: string, mode: SearchMode = "keyword") {
  "use cache";
  cacheLife("minutes");
  cacheTag("article");
  if (!query.trim()) return [];
  if (mode === "semantic") return client.fetch(SEMANTIC_SEARCH_QUERY, { q: query });
  if (mode === "hybrid") return client.fetch(HYBRID_SEARCH_QUERY, { q: query });
  const { params } = searchPlan(query, "keyword");
  return client.fetch(SEARCH_QUERY, params as { term: string });
}

// Slugs for build-time prerendering. Uses the API directly (not the CDN)
// so newly published content is included.
export async function getArticleSlugs() {
  return client.withConfig({ useCdn: false }).fetch(ARTICLE_SLUGS_QUERY);
}

export async function getCategorySlugs() {
  return client.withConfig({ useCdn: false }).fetch(CATEGORY_SLUGS_QUERY);
}
