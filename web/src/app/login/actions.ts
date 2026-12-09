"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, passwordToken, safeNextPath } from "@/lib/site-auth";

export async function login(formData: FormData) {
  const expected = process.env.SITE_PASSWORD;
  const next = safeNextPath(formData.get("next"));
  const given = formData.get("password");

  if (expected && given !== expected) {
    const params = new URLSearchParams({ error: "1" });
    if (next !== "/") params.set("next", next);
    redirect(`/login?${params}`);
  }

  if (expected) {
    (await cookies()).set(AUTH_COOKIE, await passwordToken(expected), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  redirect(next);
}
