import Link from "next/link";

export function ArticleCard({
  slug,
  title,
  summary,
  category,
}: {
  slug: string | null;
  title: string | null;
  summary?: string | null;
  category?: { title: string | null } | null;
}) {
  return (
    <Link
      href={`/articles/${slug}`}
      className="group flex items-start justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md hover:shadow-brand-900/5 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-brand-700"
    >
      <div className="min-w-0">
        {category?.title && (
          <p className="mb-1 text-xs font-medium text-brand-600 dark:text-brand-200">
            {category.title}
          </p>
        )}
        <h3 className="font-semibold text-zinc-900 group-hover:text-brand-700 dark:text-zinc-100 dark:group-hover:text-brand-200">
          {title}
        </h3>
        {summary && (
          <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{summary}</p>
        )}
      </div>
      <span
        aria-hidden="true"
        className="mt-1 shrink-0 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500"
      >
        →
      </span>
    </Link>
  );
}
