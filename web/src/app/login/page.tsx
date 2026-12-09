import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/site-auth";
import { login } from "./actions";

export const metadata: Metadata = {
  title: "Enter password",
  robots: { index: false, follow: false },
};

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const error = params.error === "1";

  return (
    <form action={login} className="mt-8 space-y-4 text-left">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="password" className="block text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          aria-invalid={error || undefined}
          aria-describedby={error ? "password-error" : undefined}
          className="mt-1.5 w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-zinc-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />
        {error && (
          <p id="password-error" role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">
            That password isn&apos;t right. Try again.
          </p>
        )}
      </div>
      <button
        type="submit"
        className="w-full rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white hover:bg-brand-700 focus:outline-none focus:ring-2 focus:ring-sun"
      >
        Continue
      </button>
    </form>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-sm px-4 py-20 text-center sm:py-28">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6" aria-hidden="true">
          <rect x="4" y="9" width="12" height="8" rx="2" />
          <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
        </svg>
      </span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight">This site is password protected</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Enter the password to view the knowledge base.</p>
      <Suspense>
        <LoginForm searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
