import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CategoryBadge } from "@/components/CategoryBadge";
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
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <Breadcrumbs items={[{ label: category.title ?? "Category" }]} />
      <header className="flex items-start gap-4">
        <CategoryBadge title={category.title} slug={slug} size="lg" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{category.title}</h1>
          {category.description && (
            <p className="mt-2 text-lg text-zinc-600 dark:text-zinc-400">{category.description}</p>
          )}
          <p className="mt-2 text-sm text-zinc-500">
            {category.articles.length} {category.articles.length === 1 ? "article" : "articles"}
          </p>
        </div>
      </header>
      {category.articles.length === 0 ? (
        <p className="mt-10 text-zinc-500">No articles in this category yet.</p>
      ) : (
        <ul className="mt-10 grid gap-3">
          {category.articles.map((article) => (
            <li key={article._id}>
              <ArticleCard {...article} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
