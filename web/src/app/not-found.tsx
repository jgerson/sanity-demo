import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        That page doesn&apos;t exist. Try searching, or head back to the home page.
      </p>
      <Link href="/" className="font-medium hover:underline">
        ← Back to the Knowledge Base
      </Link>
    </div>
  );
}
