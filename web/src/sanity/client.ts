import "server-only";
import { createClient } from "next-sanity";

// Server-only Sanity client. SANITY_API_READ_TOKEN (a Viewer token, never NEXT_PUBLIC_) lets the site read a private
// dataset; without it, reads are anonymous and only work while the dataset is public. Either way only published
// content is returned, and requests still go through Sanity's API CDN.
export const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
  apiVersion: "2026-12-08",
  useCdn: true,
  perspective: "published",
  token: process.env.SANITY_API_READ_TOKEN,
});
