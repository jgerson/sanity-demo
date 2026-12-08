export function SearchForm({
  defaultValue,
  compact = false,
}: {
  defaultValue?: string;
  compact?: boolean;
}) {
  return (
    <form action="/search" role="search" className="flex gap-2">
      <label htmlFor={compact ? "header-search" : "search"} className="sr-only">
        Search articles
      </label>
      <input
        id={compact ? "header-search" : "search"}
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder="Search articles…"
        className={`rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900 ${compact ? "w-40 sm:w-56" : "w-full"}`}
      />
      {!compact && (
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Search
        </button>
      )}
    </form>
  );
}
