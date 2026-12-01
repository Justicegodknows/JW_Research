/**
 * Copy to the clipboard, with the `execCommand` fallback for contexts where
 * the async clipboard is blocked (insecure origins, some embedded browsers).
 * Returns whether it
 * worked; the caller says so in words — no toast system exists here.
 */
export async function copyText(text: string): Promise<boolean> {
  if (text.length === 0) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // blocked — fall through to the legacy path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
