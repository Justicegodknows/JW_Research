import { NextResponse, type NextRequest } from "next/server";

import { ACCESS_COOKIE, accessRequired, hasAccess } from "@/lib/access";
import { PUBLIC_APP_PATHS } from "@/lib/pwa/app";

/*
 * The password gate (ENGINEERING_PLAN.md D9; lib/access.ts). With
 * JW_ACCESS_PASSWORD set, every page needs the sign-in cookie: a page request
 * without it goes to /login, an API request gets 401. Without the variable the
 * app is open. /api/chat checks the cookie itself as well.
 *
 * What installing the app needs passes without the cookie (lib/pwa/app.ts):
 * the manifest, the service worker, the offline page and the icons (.png). A
 * browser fetches the manifest without cookies, and none of these is private.
 */
export async function proxy(request: NextRequest) {
  if (!accessRequired()) return NextResponse.next();
  if (PUBLIC_APP_PATHS.includes(request.nextUrl.pathname)) return NextResponse.next();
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
  // Everything except the sign-in page, its form handler, static files and
  // what installing the app needs (PUBLIC_APP_PATHS; a matcher must be a literal).
  matcher: ["/((?!login|api/login|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest$|sw\\.js$|offline$|.*\\.(?:png|svg|ico|woff2?)$).*)"],
};
