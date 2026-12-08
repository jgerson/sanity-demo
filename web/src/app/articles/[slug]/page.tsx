import Link from "next/link";
import { notFound } from "next/navigation";
import { PortableText } from "next-sanity";
import { Suspense } from "react";
import { getArticle } from "@/sanity/fetch";

async function Article({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();

  return (
    <article className="space-y-6">
      <div>
        {article.category?.slug && (
          <Link
            href={`/categories/${article.category.slug}`}
            className="text-sm text-zinc-500 hover:underline"
          >
            {article.category.title}
          </Link>
        )}
        <h1 className="text-3xl font-semibold tracking-tight">{article.title}</h1>
        {article.summary && (
          <p className="mt-2 text-lg text-zinc-600 dark:text-zinc-400">
            {article.summary}
          </p>
        )}
      </div>

      {Array.isArray(article.body) && (
        <div className="prose-like space-y-4 leading-7">
          <PortableText value={article.body} />
        </div>
      )}

      {article.tags && article.tags.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {article.tags.map((tag) => (
            <li
              key={tag}
              className="rounded-full bg-zinc-200 px-3 py-1 text-xs dark:bg-zinc-800"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}

      {article.related && article.related.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Related articles</h2>
          <ul className="list-disc pl-5">
            {article.related.map((related) => (
              <li key={related._id}>
                <Link href={`/articles/${related.slug}`} className="hover:underline">
                  {related.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-zinc-500">
        Last updated {new Date(article._updatedAt).toLocaleDateString("en-US")}
      </p>
    </article>
  );
}

export default function ArticlePage(props: PageProps<"/articles/[slug]">) {
  return (
    <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
      <Article params={props.params} />
    </Suspense>
  );
}
