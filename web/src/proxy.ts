import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, passwordToken } from "@/lib/site-auth";

// Anonymous per-visit ID: Langfuse groups a visitor's site searches into one session. It expires after 30 minutes
// without a page view and identifies no one.
export const VISIT_COOKIE = "kb_visit";
const VISIT_IDLE_SECONDS = 30 * 60;

function withVisit(request: NextRequest) {
  const visit = request.cookies.get(VISIT_COOKIE)?.value || crypto.randomUUID();
  // Make the ID visible to this same request (a new visitor's first page), then refresh the idle expiry.
  request.cookies.set(VISIT_COOKIE, visit);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(VISIT_COOKIE, visit, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: VISIT_IDLE_SECONDS,
  });
  return response;
}

export async function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return withVisit(request);

  const cookie = request.cookies.get(AUTH_COOKIE)?.value;
  if (cookie && cookie === (await passwordToken(password))) {
    return withVisit(request);
  }

  const login = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the login page, Next.js internals and static files.
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
