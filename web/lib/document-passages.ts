/*
 * The parts of an attached document that go with a question (pure; no file
 * parsing here, see document-extract.ts).
 *
 * A short document goes whole. A long one is split into paragraph-sized
 * chunks, each scored by the question's words it contains (rarer words in the
 * document count more), and the best chunks are kept up to the budget, in
 * their original order, so a question about page 200 of a book still reaches
 * page 200.
 */

export const DOCUMENT_BUDGET_CHARS = 24_000;
const CHUNK_CHARS = 1_500;

const STOPWORDS = new Set(
  "the and for are but not you all any can her was one our out his has had how its may new now old see who did get him let say she too use what when where which while with this that from they them then than there their these those have been were will would could should about into over under more most some such only also very just your yours what whom why does done each other".split(
    " ",
  ),
);

/** Visible text of an HTML/XHTML fragment, one block per line. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&#8217;/g, "’")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));
}

/** Collapses runs of spaces and blank lines. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

/** Paragraph-respecting chunks of about CHUNK_CHARS. */
export function chunkText(text: string, size = CHUNK_CHARS): string[] {
  const paragraphs = text.split(/\n{2,}|\n(?=\S)/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let buf = "";
  for (const p of paragraphs) {
    if (p.length > size) {
      if (buf) chunks.push(buf), (buf = "");
      for (let i = 0; i < p.length; i += size) chunks.push(p.slice(i, i + size));
      continue;
    }
    if (buf && buf.length + p.length + 1 > size) chunks.push(buf), (buf = "");
    buf = buf ? `${buf}\n${p}` : p;
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export type SelectedPassages = { text: string; whole: boolean };

/** The document, or the passages that best match the question, within budget. */
export function selectPassages(document: string, question: string, budget = DOCUMENT_BUDGET_CHARS): SelectedPassages {
  const text = tidyText(document);
  if (text.length <= budget) return { text, whole: true };

  // Several chunks must fit the budget, however small it is.
  const chunks = chunkText(text, Math.max(200, Math.min(CHUNK_CHARS, Math.floor(budget / 4))));
  const docFreq = new Map<string, number>();
  const chunkWords = chunks.map((c) => new Set(words(c)));
  for (const set of chunkWords) for (const w of set) docFreq.set(w, (docFreq.get(w) ?? 0) + 1);

  const query = [...new Set(words(question))];
  const scored = chunks.map((chunk, i) => {
    let score = 0;
    for (const w of query) if (chunkWords[i].has(w)) score += Math.log(1 + chunks.length / (docFreq.get(w) ?? 1));
    return { i, score };
  });

  // Best first; ties (and a question with no usable words) keep document order.
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const keep: number[] = [];
  let used = 0;
  for (const { i } of scored) {
    const cost = chunks[i].length + 6;
    if (used + cost > budget) continue;
    keep.push(i);
    used += cost;
  }
  if (keep.length === 0) return { text: text.slice(0, budget), whole: false };
  keep.sort((a, b) => a - b);
  const parts: string[] = [];
  keep.forEach((i, k) => {
    if (k > 0 && keep[k - 1] !== i - 1) parts.push("[…]");
    parts.push(chunks[i]);
  });
  return { text: parts.join("\n\n"), whole: false };
}
