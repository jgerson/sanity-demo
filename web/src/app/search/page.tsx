import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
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
      <ul className="grid gap-3">
        {results.map((article) => (
          <li key={article._id}>
            <ArticleCard {...article} />
          </li>
        ))}
      </ul>
    </>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight">Search</h1>
      <Suspense fallback={<SearchForm />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
