import { NextResponse } from "next/server";

import { ACCESS_COOKIE, ACCESS_MAX_AGE_SECONDS, accessRequired, accessToken, passwordMatches, safeNext } from "@/lib/access";

export const runtime = "nodejs";

/** The sign-in form's handler: sets the cookie on the right password. */
export async function POST(req: Request) {
  const form = await req.formData();
  const next = safeNext(String(form.get("next") ?? "/"));
  const password = String(form.get("password") ?? "");

  if (!accessRequired()) return NextResponse.redirect(new URL(next, req.url), 303);

  if (!(await passwordMatches(password))) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 800));
    const back = new URL("/login", req.url);
    back.searchParams.set("error", "1");
    back.searchParams.set("next", next);
    return NextResponse.redirect(back, 303);
  }

  const res = NextResponse.redirect(new URL(next, req.url), 303);
  res.cookies.set(ACCESS_COOKIE, await accessToken(password), {
    httpOnly: true,
    secure: new URL(req.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_MAX_AGE_SECONDS,
  });
  return res;
}
