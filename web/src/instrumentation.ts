// Runs once when a server instance starts: begins loading Langfuse tracing in the background (a no-op without
// LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY). See src/lib/langfuse-setup.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureLangfuse } = await import("./lib/langfuse-setup");
    void ensureLangfuse();
  }
}
