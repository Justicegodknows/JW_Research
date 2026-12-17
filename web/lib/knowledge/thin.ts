/*
 * Thin passages: crawled pages that match a question well but say nothing
 * about it, and so take numbered source slots from real articles (plan item
 * 11.5). Measured on production 2026-12-17: for "jehovah", 8 of the top 25
 * crawled hits were Publications Index entries and 13 were footnotes; for the
 * birthdays question the top 6 were "Similar Material" lists.
 *
 * - wol "Similar Material" pages (`/wol/sim/`): lists of article titles.
 * - Publications Index entries: citation lists ("Jehovah: w65 361-362; …").
 * - Footnotes (`/wol/fn/`) under FOOTNOTE_MIN_CHARS: fragments such as
 *   "Or “The Divine One, God, Jehovah.”"; longer ones carry real content.
 * - Any other crawled passage under SHORT_MIN_CHARS (e.g. "El Salvador"),
 *   except Bible verses, which are short by nature.
 *
 * Books and live-ingested pages are never thin. JW_THIN_FILTER=false turns
 * the filter off.
 */
import type { Chunk } from "../qdrant";

export const FOOTNOTE_MIN_CHARS = 200;
export const SHORT_MIN_CHARS = 80;

type Passage = Pick<Chunk, "url" | "text" | "publication" | "source" | "sourceFile">;

export function thinFilterEnabled(): boolean {
  return !["false", "0", "no", "off"].includes((process.env.JW_THIN_FILTER || "").trim().toLowerCase());
}

function isBibleVerse(c: Passage): boolean {
  return (
    /^New World Translation/i.test(c.publication || "") ||
    /wol\.jw\.org\/[^/]+\/wol\/(b|bc)\//.test(c.url) ||
    /jw\.org\/[^/]+\/library\/bible\//.test(c.url)
  );
}

export function isThinPassage(c: Passage): boolean {
  if (c.source === "book" || c.source === "live" || String(c.sourceFile || "").trim()) return false;
  const url = String(c.url || "");
  const length = String(c.text || "").trim().length;
  if (/\/wol\/sim\//.test(url)) return true;
  if (/^Watch Tower Publications Index/i.test(c.publication || "")) return true;
  if (/\/wol\/fn\//.test(url)) return length < FOOTNOTE_MIN_CHARS;
  return length < SHORT_MIN_CHARS && !isBibleVerse(c);
}

/** The passages that are not thin; all of them when every one is (so a search never comes back empty because of this). */
export function dropThin<T extends Passage>(passages: T[]): T[] {
  if (!thinFilterEnabled()) return passages;
  const kept = passages.filter((c) => !isThinPassage(c));
  return kept.length > 0 ? kept : passages;
}
