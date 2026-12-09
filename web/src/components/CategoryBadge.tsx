const palettes = [
  "bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200",
  "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-200",
  "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-200",
];

// Stable colour per category, derived from its slug.
function pick(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palettes[h % palettes.length];
}

export function CategoryBadge({
  title,
  slug,
  size = "md",
}: {
  title: string | null;
  slug: string | null;
  size?: "md" | "lg";
}) {
  const initials = (title ?? "?")
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const dims = size === "lg" ? "h-14 w-14 text-lg" : "h-11 w-11 text-sm";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl font-bold ${dims} ${pick(slug ?? title ?? "")}`}
    >
      {initials}
    </span>
  );
}
