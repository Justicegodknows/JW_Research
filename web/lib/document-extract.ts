// Text from an attached file, on the server (app/api/extract/route.ts).
// PDF through unpdf (a serverless build of pdf.js), EPUB by reading its
// spine's XHTML with JSZip, Word (.docx) through mammoth, text as UTF-8.
import JSZip from "jszip";

import { htmlToText, tidyText } from "./document-passages";

/** Vercel refuses request bodies over ~4.5 MB; stay under it. */
export const MAX_FILE_BYTES = 4_000_000;
/** Text kept per document; the chat sends only the relevant passages of it. */
export const MAX_TEXT_CHARS = 1_000_000;
export const ACCEPTED_EXTENSIONS = [".pdf", ".epub", ".docx", ".txt", ".md"] as const;

export function extensionOf(name: string): string {
  const m = name.toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : "";
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n\n") : text;
}

async function epubText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  // container.xml names the package file; its spine gives the reading order.
  const container = await zip.file("META-INF/container.xml")?.async("string");
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1];
  const opf = opfPath ? await zip.file(opfPath)?.async("string") : undefined;
  let order: string[] = [];
  if (opf && opfPath) {
    const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
    const hrefs = new Map<string, string>();
    for (const m of opf.matchAll(/<item\b[^>]*>/g)) {
      const id = m[0].match(/\bid="([^"]+)"/)?.[1];
      const href = m[0].match(/\bhref="([^"]+)"/)?.[1];
      if (id && href) hrefs.set(id, base + decodeURIComponent(href));
    }
    order = [...opf.matchAll(/<itemref\b[^>]*\bidref="([^"]+)"/g)].map((m) => hrefs.get(m[1])).filter((h): h is string => Boolean(h));
  }
  if (order.length === 0) {
    order = Object.keys(zip.files).filter((n) => /\.(x?html?)$/i.test(n)).sort();
  }
  const parts: string[] = [];
  for (const path of order) {
    const html = await zip.file(path)?.async("string");
    if (html) parts.push(htmlToText(html));
  }
  return parts.join("\n\n");
}

async function docxText(bytes: Uint8Array): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return value;
}

/** The file's text, tidied and capped; throws with a reader-facing message. */
export async function extractDocumentText(bytes: Uint8Array, name: string): Promise<string> {
  const ext = extensionOf(name);
  let text: string;
  try {
    if (ext === ".pdf") text = await pdfText(bytes);
    else if (ext === ".epub") text = await epubText(bytes);
    else if (ext === ".docx") text = await docxText(bytes);
    else if (ext === ".txt" || ext === ".md") text = new TextDecoder("utf-8").decode(bytes);
    else throw new Error(`Files of this type can't be read. Use ${ACCEPTED_EXTENSIONS.join(", ")}.`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Files of this type")) throw err;
    throw new Error("This file couldn't be read. It may be damaged, protected or scanned without text.");
  }
  const tidy = tidyText(text);
  if (!tidy) throw new Error("No text was found in this file. A scanned PDF has pictures of pages, not text.");
  return tidy.length > MAX_TEXT_CHARS ? tidy.slice(0, MAX_TEXT_CHARS) : tidy;
}
