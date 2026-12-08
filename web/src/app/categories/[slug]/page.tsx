import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCategory } from "@/sanity/fetch";

async function Category({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{category.title}</h1>
        {category.description && (
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            {category.description}
          </p>
        )}
      </div>
      {category.articles.length === 0 ? (
        <p className="text-zinc-500">No articles in this category yet.</p>
      ) : (
        <ul className="space-y-4">
          {category.articles.map((article) => (
            <li key={article._id}>
              <Link
                href={`/articles/${article.slug}`}
                className="font-medium hover:underline"
              >
                {article.title}
              </Link>
              {article.summary && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {article.summary}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function CategoryPage(props: PageProps<"/categories/[slug]">) {
  return (
    <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
      <Category params={props.params} />
    </Suspense>
  );
}
