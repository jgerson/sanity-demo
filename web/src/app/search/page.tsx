import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchForm } from "@/components/SearchForm";
import { searchArticles } from "@/sanity/fetch";

export const metadata: Metadata = {
  title: "Search",
  robots: { index: false },
};

async function Results({
  searchParams,
}: {
  searchParams: PageProps<"/search">["searchParams"];
}) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";

  if (!query) {
    return (
      <>
        <SearchForm />
        <p className="text-zinc-500">Type a word or phrase to search all articles.</p>
      </>
    );
  }

  const results = await searchArticles(query);

  return (
    <>
      <SearchForm defaultValue={query} />
      <p className="text-sm text-zinc-500">
        {results.length === 0
          ? `No articles match “${query}”.`
          : `${results.length} result${results.length === 1 ? "" : "s"} for “${query}”`}
      </p>
      <ul className="space-y-4">
        {results.map((article) => (
          <li key={article._id}>
            <Link
              href={`/articles/${article.slug}`}
              className="font-medium hover:underline"
            >
              {article.title}
            </Link>
            {article.category?.title && (
              <span className="ml-2 text-sm text-zinc-500">
                in {article.category.title}
              </span>
            )}
            {article.summary && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {article.summary}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Search</h1>
      <Suspense fallback={<SearchForm />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
