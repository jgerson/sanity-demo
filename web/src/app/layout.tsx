import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100">
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-4">
            <Link href="/" className="font-semibold">
              Knowledge Base
            </Link>
            <SearchForm compact />
          </div>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
          {children}
        </main>
        <footer className="border-t border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto max-w-3xl px-6 py-4 text-sm text-zinc-500">
            Content managed in{" "}
            <a href={studioUrl} className="underline hover:text-zinc-700 dark:hover:text-zinc-300">
              Sanity Studio
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
