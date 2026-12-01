// Private access to the whole app (ENGINEERING_PLAN.md D9). Vercel's own
// password protection is not on the Hobby plan, so the app asks for one shared
// password, set in Vercel as JW_ACCESS_PASSWORD. Until it is set the app is
// open, as before.
//
// The sign-in cookie holds an HMAC of a fixed label keyed by the password:
// it reveals nothing about the password, and changing the password signs
// everyone out. Comparisons take constant time.

export const ACCESS_COOKIE = "jw_access";
export const ACCESS_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const LABEL = "jw-research access v1";

export function accessPassword(): string | undefined {
  const value = (process.env.JW_ACCESS_PASSWORD || "").trim();
  return value ? value : undefined;
}

export function accessRequired(): boolean {
  return accessPassword() !== undefined;
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The cookie value for a password. */
export async function accessToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(LABEL)));
}

export function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** True when no password is set, or the cookie matches the current one. */
export async function hasAccess(cookieValue: string | undefined): Promise<boolean> {
  const password = accessPassword();
  if (!password) return true;
  if (!cookieValue) return false;
  return constantTimeEqual(cookieValue, await accessToken(password));
}

/** Checks a submitted password against JW_ACCESS_PASSWORD. */
export async function passwordMatches(input: string): Promise<boolean> {
  const password = accessPassword();
  // An empty key cannot be an HMAC key, and is never the password.
  if (!password || !input) return false;
  return constantTimeEqual(await accessToken(input), await accessToken(password));
}

/** The sign-in cookie's value from a request's Cookie header. */
export function accessCookieFrom(cookieHeader: string | null): string | undefined {
  for (const part of (cookieHeader || "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === ACCESS_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** A same-site path to return to after signing in; anything else is "/". */
export function safeNext(raw: string | null | undefined): string {
  const value = (raw || "").trim();
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/";
}
