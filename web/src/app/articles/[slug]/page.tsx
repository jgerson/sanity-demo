import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PortableText } from "next-sanity";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SearchForm } from "@/components/SearchForm";
import { getArticle, getArticleSlugs } from "@/sanity/fetch";

export async function generateStaticParams() {
  const slugs = await getArticleSlugs();
  return slugs.filter((s): s is { slug: string } => Boolean(s.slug));
}

export async function generateMetadata(
  props: PageProps<"/articles/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const article = await getArticle(slug);
  if (!article) return {};
  const title = article.title ?? "Article";
  const description = article.summary ?? undefined;
  return {
    title,
    description,
    alternates: { canonical: `/articles/${slug}` },
    openGraph: { type: "article", title, description, url: `/articles/${slug}` },
  };
}

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

export default async function ArticlePage(props: PageProps<"/articles/[slug]">) {
  const { slug } = await props.params;
  const article = await getArticle(slug);
  if (!article) notFound();

  const crumbs = [
    ...(article.category?.slug
      ? [{ href: `/categories/${article.category.slug}`, label: article.category.title ?? "Category" }]
      : []),
    { label: article.title ?? "Article" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <Breadcrumbs items={crumbs} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <article className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 dark:border-zinc-800 dark:bg-zinc-900">
          <header className="border-b border-zinc-200 pb-6 dark:border-zinc-800">
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{article.title}</h1>
            {article.summary && (
              <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">{article.summary}</p>
            )}
            <p className="mt-4 text-sm text-zinc-500">
              Last updated {dateFormat.format(new Date(article._updatedAt))}
            </p>
          </header>

          {Array.isArray(article.body) && (
            <div className="prose prose-zinc mt-8 max-w-none dark:prose-invert prose-headings:tracking-tight prose-a:text-brand-600 prose-li:marker:text-brand-500">
              <PortableText value={article.body} />
            </div>
          )}

          {article.tags && article.tags.length > 0 && (
            <ul className="mt-10 flex flex-wrap gap-2 border-t border-zinc-200 pt-6 dark:border-zinc-800">
              {article.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    href={`/search?q=${encodeURIComponent(tag)}`}
                    className="inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-200 dark:hover:bg-brand-900"
                  >
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {article.related && article.related.length > 0 && (
            <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-sm font-semibold">Related articles</h2>
              <ul className="mt-3 space-y-2">
                {article.related.map((related) => (
                  <li key={related._id}>
                    <Link
                      href={`/articles/${related.slug}`}
                      className="block rounded-lg px-2 py-1.5 text-sm text-zinc-700 hover:bg-brand-50 hover:text-brand-700 dark:text-zinc-300 dark:hover:bg-brand-950 dark:hover:text-brand-200"
                    >
                      {related.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="rounded-2xl bg-brand-900 p-5 text-white">
            <h2 className="text-sm font-semibold">Still stuck?</h2>
            <p className="mt-1 text-sm text-brand-100">Try searching with different words.</p>
            <div className="mt-3">
              <SearchForm variant="page" />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
