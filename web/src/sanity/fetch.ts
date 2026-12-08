import { cacheLife, cacheTag } from "next/cache";
import { client } from "./client";
import {
  ARTICLE_QUERY,
  CATEGORIES_QUERY,
  CATEGORY_QUERY,
  RECENT_ARTICLES_QUERY,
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
