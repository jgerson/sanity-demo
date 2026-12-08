import Link from "next/link";
import { getHomeData } from "@/sanity/fetch";

export default async function Home() {
  const { categories, articles } = await getHomeData();

  return (
    <div className="space-y-12">
      <section>
        <h1 className="text-3xl font-semibold tracking-tight">Knowledge Base</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Browse by category or start with a recent article.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Categories</h2>
        {categories.length === 0 ? (
          <p className="text-zinc-500">
            No categories yet. Add some in the Studio at http://localhost:3333.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {categories.map((category) => (
              <li key={category._id}>
                <Link
                  href={`/categories/${category.slug}`}
                  className="block rounded-lg border border-zinc-200 p-4 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600"
                >
                  <span className="font-medium">{category.title}</span>
                  <span className="ml-2 text-sm text-zinc-500">
                    {category.articleCount} articles
                  </span>
                  {category.description && (
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {category.description}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Recent articles</h2>
        {articles.length === 0 ? (
          <p className="text-zinc-500">No articles yet.</p>
        ) : (
          <ul className="space-y-4">
            {articles.map((article) => (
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
        )}
      </section>
    </div>
  );
}
