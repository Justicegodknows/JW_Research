import { NextResponse } from "next/server";

import { ACCESS_COOKIE } from "@/lib/access";

export const runtime = "nodejs";

/** Signs this browser out. */
export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  res.cookies.set(ACCESS_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
