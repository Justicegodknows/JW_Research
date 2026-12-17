/*
 * Book passages as sources (plan item 5.1). Book chunks (`indexer.ingest_files`)
 * carry only their EPUB's file name: title and publication "w_E_202507", url
 * "file://w_E_202507.epub". Here they get the EPUB's own title (read from each
 * file's OPF `dc:title` into `book-titles.json`, publication names only) and a
 * jw.org link built from the publication code, which jw.org's finder resolves:
 * `finder?wtlocale=E&pub=lff` → the book's page, `&pub=w&issue=202507` → that
 * magazine issue.
 */
import titles from "./book-titles.json";

const BOOK_TITLES = titles as Record<string, string>;

export const BOOK_PUBLICATION_LABEL = "Downloaded publication";

/** "w_E_202507.epub" or "file://w_E_202507.epub" → "w_E_202507". */
function stem(fileOrUrl: string): string {
  return fileOrUrl.replace(/^file:\/\//, "").replace(/^.*\//, "").replace(/\.epub$/i, "");
}

/** The EPUB's title, or its file name when it is not in the table. */
export function bookTitle(fileOrUrl: string): string {
  const s = stem(fileOrUrl);
  return BOOK_TITLES[s] || s;
}

/** jw.org's page for the publication, from a stem like "lff_E" or "w_E_202507"; undefined if it does not parse. */
export function bookUrl(fileOrUrl: string): string | undefined {
  const m = /^([a-z0-9-]+)_([A-Z]+)(?:_(\d{6}))?$/.exec(stem(fileOrUrl));
  if (!m) return undefined;
  const [, pub, locale, issue] = m;
  const params = new URLSearchParams({ wtlocale: locale, pub });
  if (issue) params.set("issue", issue);
  return `https://www.jw.org/finder?${params.toString()}`;
}

type Passage = { title: string; publication: string; url: string; source?: string; sourceFile?: string };

/** Whether a retrieved passage comes from a downloaded book or magazine. */
export function isBookPassage(c: Passage): boolean {
  return c.source === "book" || Boolean(String(c.sourceFile || "").trim()) || String(c.url || "").startsWith("file://");
}

/** A book passage with a readable title and a jw.org link; anything else unchanged. */
export function labelBookPassage<T extends Passage>(c: T): T {
  if (!isBookPassage(c)) return c;
  const file = String(c.sourceFile || "").trim() || c.url;
  return { ...c, title: bookTitle(file), publication: BOOK_PUBLICATION_LABEL, url: bookUrl(file) ?? c.url };
}
