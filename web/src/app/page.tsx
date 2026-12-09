import Link from "next/link";
import { ArticleCard } from "@/components/ArticleCard";
import { CategoryBadge } from "@/components/CategoryBadge";
import { SearchForm } from "@/components/SearchForm";
import { getHomeData } from "@/sanity/fetch";

export default async function Home() {
  const { categories, articles } = await getHomeData();

  return (
    <>
      <section className="relative overflow-hidden bg-brand-900 text-white">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(60rem_30rem_at_85%_-10%,rgba(242,165,65,0.25),transparent),radial-gradient(40rem_25rem_at_0%_120%,rgba(31,122,128,0.6),transparent)]"
        />
        <div className="relative mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 sm:py-24">
          <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
            How can we help?
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-brand-100">
            Guides, how-tos and fixes for common problems. Search or browse by topic.
          </p>
          <div className="mx-auto mt-8 max-w-xl">
            <SearchForm variant="hero" />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <section aria-labelledby="topics">
          <h2 id="topics" className="text-2xl font-bold tracking-tight">
            Browse by topic
          </h2>
          {categories.length === 0 ? (
            <p className="mt-4 text-zinc-500">No categories yet. Add some in the Studio.</p>
          ) : (
            <ul
              className={`mt-6 grid gap-4 sm:grid-cols-2 ${categories.length % 3 === 0 ? "lg:grid-cols-3" : ""}`}
            >
              {categories.map((category) => (
                <li key={category._id}>
                  <Link
                    href={`/categories/${category.slug}`}
                    className="group flex h-full gap-4 rounded-2xl border border-zinc-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-brand-900/5 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-brand-700"
                  >
                    <CategoryBadge title={category.title} slug={category.slug} />
                    <div className="min-w-0">
                      <h3 className="font-semibold group-hover:text-brand-700 dark:group-hover:text-brand-200">
                        {category.title}
                      </h3>
                      {category.description && (
                        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                          {category.description}
                        </p>
                      )}
                      <p className="mt-3 text-xs font-medium text-zinc-500">
                        {category.articleCount} {category.articleCount === 1 ? "article" : "articles"}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="recent" className="mt-14">
          <h2 id="recent" className="text-2xl font-bold tracking-tight">
            Recently published
          </h2>
          {articles.length === 0 ? (
            <p className="mt-4 text-zinc-500">No articles yet.</p>
          ) : (
            <ul className="mt-6 grid gap-3 md:grid-cols-2">
              {articles.map((article) => (
                <li key={article._id}>
                  <ArticleCard {...article} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
