import { accessCookieFrom, hasAccess } from "@/lib/access";
import { ACCEPTED_EXTENSIONS, MAX_FILE_BYTES, extensionOf, extractDocumentText } from "@/lib/document-extract";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Reads an attached file's text for the chat (one file per request, form
 * field `file`). The text goes back to the browser, which sends it with each
 * question of that chat; nothing is stored here.
 */
export async function POST(req: Request) {
  if (!(await hasAccess(accessCookieFrom(req.headers.get("cookie"))))) {
    return Response.json({ error: "Sign in to use JW Research." }, { status: 401 });
  }
  let file: File | null = null;
  try {
    const form = await req.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    file = null;
  }
  if (!file) return Response.json({ error: "No file was sent." }, { status: 400 });
  if (file.size > MAX_FILE_BYTES) {
    return Response.json({ error: `This file is ${(file.size / 1e6).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1e6} MB.` }, { status: 413 });
  }
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
    return Response.json({ error: `Files of this type can't be read. Use ${ACCEPTED_EXTENSIONS.join(", ")}.` }, { status: 415 });
  }
  try {
    const text = await extractDocumentText(new Uint8Array(await file.arrayBuffer()), file.name);
    return Response.json({ name: file.name, chars: text.length, text });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "This file couldn't be read." }, { status: 422 });
  }
}
