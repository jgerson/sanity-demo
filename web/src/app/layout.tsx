import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AskAiButton, Copilot } from "@/components/Copilot";
import { SearchForm } from "@/components/SearchForm";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const studioUrl =
  process.env.NEXT_PUBLIC_SANITY_STUDIO_URL ?? "https://jeremy-kb.sanity.studio";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Knowledge Base",
    template: "%s | Knowledge Base",
  },
  description: "Articles, how-to guides and troubleshooting tips.",
  openGraph: {
    siteName: "Knowledge Base",
    type: "website",
  },
};

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4.5 w-4.5" aria-hidden="true">
          <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H15v12H5.5A1.5 1.5 0 0 0 4 16.5v-12Z" strokeLinejoin="round" />
          <path d="M4 16.5A1.5 1.5 0 0 0 5.5 18H15v-3" strokeLinejoin="round" />
          <path d="M7.5 7h4M7.5 10h3" strokeLinecap="round" />
        </svg>
      </span>
      <span>Knowledge Base</span>
    </Link>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/85">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Logo />
            <div className="ml-auto hidden items-center gap-3 sm:flex">
              <SearchForm variant="header" />
              <AskAiButton />
            </div>
            <Link
              href="/search"
              aria-label="Search"
              className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 sm:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" />
                <path d="m13 13 4 4" strokeLinecap="round" />
              </svg>
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <Copilot />
        <footer className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="space-y-1">
              <p>Knowledge Base · a personal Sanity + Next.js project</p>
              {dataset === "nextcloud" && (
                <p className="max-w-xl text-xs">
                  Articles adapted from the{" "}
                  <a href="https://docs.nextcloud.com/server/latest/user_manual/en/" className="underline hover:text-brand-600">
                    Nextcloud User Manual
                  </a>
                  , © Nextcloud contributors,{" "}
                  <a href="https://creativecommons.org/licenses/by/3.0/" className="underline hover:text-brand-600">
                    CC BY 3.0
                  </a>
                  . Not affiliated with or endorsed by Nextcloud.
                </p>
              )}
            </div>
            <p>
              Content managed in{" "}
              <a href={studioUrl} className="font-medium text-brand-600 hover:underline dark:text-brand-200">
                Sanity Studio
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
