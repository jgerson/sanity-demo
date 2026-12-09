import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-20 text-center sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        That page doesn&apos;t exist. Try searching, or head back to the home page.
      </p>
      <Link href="/" className="inline-block rounded-xl bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-700">
        ← Back to the Knowledge Base
      </Link>
    </div>
  );
}
