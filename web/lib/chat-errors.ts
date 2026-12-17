/**
 * A chat error in plain words. `/api/chat` answers a failure with JSON such
 * as {"error": "...", "detail": "...", "hint": "..."}, and a stream can fail
 * with a sentence; neither should reach the reader as raw text.
 */
export function friendlyChatError(raw: string | undefined | null): string {
  const text = (raw || "").trim();
  let detail = text;
  try {
    const parsed = JSON.parse(text) as { error?: string; detail?: string };
    detail = `${parsed.error ?? ""} ${parsed.detail ?? ""}`.trim() || text;
  } catch {
    // Not JSON: use the text as it is.
  }
  const lower = detail.toLowerCase();
  // Only the app's own 401 means the reader's password cookie is gone. Vlincta's
  // gateway also says "sign in again" when JW Research's API key is refused;
  // signing in to JW Research cannot fix that, so say what it is.
  if (lower.includes("sign in to use jw research")) return "Your sign-in has expired. Reload the page and sign in again.";
  if (/no valid credentials|unauthenticated|authentication_error|invalid api key|\b401\b/.test(lower) && !lower.includes("qdrant"))
    return "JW Research's key for the AI service was refused. The key needs renewing; signing in again won't help.";
  if (lower.includes("embedding") && (lower.includes("timed out") || lower.includes("timeout") || lower.includes("504")))
    return "The publications search is busy and didn't answer in time. Try again in a moment.";
  if (lower.includes("timed out") || lower.includes("timeout") || lower.includes("504"))
    return "The answer took too long to start. Try again in a moment.";
  if (lower.includes("qdrant")) return "The publications index couldn't be reached. Try again in a moment.";
  return "The answer could not be fetched. Try again in a moment.";
}
