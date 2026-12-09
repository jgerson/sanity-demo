// Simple shared-password gate for the whole site.
// The password lives only in the SITE_PASSWORD environment variable (Vercel
// project settings, or web/.env.local for local dev). If it is not set, the
// site is open. The cookie stores a hash of the password, never the password.

export const AUTH_COOKIE = "kb_auth";

export async function passwordToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`knowledge-base:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeNextPath(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}
