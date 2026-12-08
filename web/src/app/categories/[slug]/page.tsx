import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategory, getCategorySlugs } from "@/sanity/fetch";

export async function generateStaticParams() {
  const slugs = await getCategorySlugs();
  return slugs.filter((s): s is { slug: string } => Boolean(s.slug));
}

export async function generateMetadata(
  props: PageProps<"/categories/[slug]">,
): Promise<Metadata> {
  const { slug } = await props.params;
  const category = await getCategory(slug);
  if (!category) return {};
  const title = category.title ?? "Category";
  const description = category.description ?? undefined;
  return {
    title,
    description,
    alternates: { canonical: `/categories/${slug}` },
    openGraph: { title, description, url: `/categories/${slug}` },
  };
}

export default async function CategoryPage(props: PageProps<"/categories/[slug]">) {
  const { slug } = await props.params;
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
