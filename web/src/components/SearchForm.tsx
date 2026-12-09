export function SearchForm({
  defaultValue,
  variant = "page",
  mode,
}: {
  defaultValue?: string;
  variant?: "page" | "header" | "hero";
  /** Keeps the chosen search mode when searching again from the results page. */
  mode?: string;
}) {
  const id = `search-${variant}`;
  const input = {
    header:
      "w-56 rounded-full border border-zinc-200 bg-zinc-50 py-1.5 pl-9 pr-3 text-sm placeholder:text-zinc-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-900",
    page: "w-full rounded-xl border border-zinc-300 bg-white py-3 pl-11 pr-4 text-base text-zinc-900 shadow-sm placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 dark:border-zinc-700 dark:bg-zinc-900",
    hero: "w-full rounded-2xl border-0 bg-white py-4 pl-12 pr-32 text-base text-zinc-900 shadow-lg shadow-brand-950/20 placeholder:text-zinc-400 focus:outline-none focus:ring-4 focus:ring-sun/60 sm:text-lg",
  }[variant];
  const icon =
    variant === "header" ? "left-3 h-4 w-4" : variant === "hero" ? "left-4 h-5 w-5" : "left-4 h-5 w-5";

  return (
    <form action="/search" role="search" className="relative flex w-full items-center">
      <label htmlFor={id} className="sr-only">
        Search articles
      </label>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className={`pointer-events-none absolute text-zinc-400 ${icon}`}
      >
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" strokeLinecap="round" />
      </svg>
      {mode && <input type="hidden" name="mode" value={mode} />}
      <input
        id={id}
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder={variant === "hero" ? "Search for answers…" : "Search articles…"}
        className={input}
      />
      {variant === "hero" && (
        <button
          type="submit"
          className="absolute right-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-sun"
        >
          Search
        </button>
      )}
    </form>
  );
}
