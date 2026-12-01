import { NextResponse, type NextRequest } from "next/server";

import { ACCESS_COOKIE, accessRequired, hasAccess } from "@/lib/access";

/*
 * The password gate (ENGINEERING_PLAN.md D9; lib/access.ts). With
 * JW_ACCESS_PASSWORD set, every page needs the sign-in cookie: a page request
 * without it goes to /login, an API request gets 401. Without the variable the
 * app is open. /api/chat checks the cookie itself as well.
 */
export async function proxy(request: NextRequest) {
  if (!accessRequired()) return NextResponse.next();
  if (await hasAccess(request.cookies.get(ACCESS_COOKIE)?.value)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in to use JW Research." }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the sign-in page, its form handler and static files.
  matcher: ["/((?!login|api/login|_next/static|_next/image|favicon\\.ico|.*\\.(?:png|svg|ico|woff2?)$).*)"],
};
