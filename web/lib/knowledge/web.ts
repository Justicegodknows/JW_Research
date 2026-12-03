/*
 * jw.org web search before answering, when the index is unlikely to hold the
 * answer: the question is about something recent ("this year", "latest",
 * "upcoming", a year such as 2026), or the nearest indexed chunk scores below
 * JW_WEB_FALLBACK_MIN_SCORE (default 0.6; on production, questions the index
 * covers score about 0.65–0.85 and an off-topic one about 0.52).
 *
 * It searches jw.org and wol.jw.org through Vlincta's tool (lib/vlincta-mcp.ts,
 * the same allowlist and host checks), reads the top results, and returns the
 * part of each page that best matches the question as context passages, so
 * they are numbered, cited and listed with the sources like indexed pages.
 * Needs JW_TOOLS_ENABLED=true; JW_WEB_FALLBACK=false turns it off. Bounded by
 * JW_WEB_FALLBACK_TIMEOUT_MS (default 12 s): a slow or failed search gives no
 * passages, never a failed question.
 */
import { selectPassages } from "../document-passages";
import { callTool, isJwUrl, toolsEnabled } from "../vlincta-mcp";

export type WebPassage = {
  title: string;
  publication: string;
  url: string;
  text: string;
  source: "live-web";
  score: number;
};

export type WebSearchDeps = { callTool: typeof callTool };

const RECENT =
  /\b(this|next|last|coming) (year|month|week|weekend|spring|summer|autumn|fall|winter)\b|\b(latest|recent(ly)?|upcoming|current(ly)?|newest|today|tonight|tomorrow|yesterday|now|news|announce(d|ment)?)\b|\b20[2-9]\d\b/i;

export function webFallbackEnabled(): boolean {
  const flag = (process.env.JW_WEB_FALLBACK || "").trim().toLowerCase();
  return toolsEnabled() && !["false", "0", "no"].includes(flag);
}

export function minScore(): number {
  const n = Number(process.env.JW_WEB_FALLBACK_MIN_SCORE);
  return Number.isFinite(n) && n > 0 ? n : 0.6;
}

/** True when the question asks about something recent. */
export function asksAboutRecent(question: string): boolean {
  return RECENT.test(question);
}

/** Search the web first? Recent questions always; others when the index's best match is weak. */
export function needsWebSearch(question: string, bestScore: number | undefined, threshold = minScore()): boolean {
  return asksAboutRecent(question) || bestScore === undefined || bestScore < threshold;
}

/** The results of Vlincta's search text: "1. Title\n   URL\n   snippet", jw.org only. */
export function parseResults(text: string): Array<{ title: string; url: string; snippet: string }> {
  return text
    .split(/\n(?=\d+\.\s)/)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const title = (lines[0] || "").replace(/^\d+\.\s*/, "").trim();
      const url = block.match(/https?:\/\/\S+/)?.[0] ?? "";
      const snippet = lines.filter((l, i) => i > 0 && !l.startsWith("http")).join(" ");
      return { title, url, snippet };
    })
    .filter((r) => r.title && isJwUrl(r.url));
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Passages from the top jw.org results for the question; [] on any failure. */
export async function searchJw(
  question: string,
  deps: WebSearchDeps = { callTool },
  options: { pages?: number; charsPerPage?: number; timeoutMs?: number } = {},
): Promise<WebPassage[]> {
  const pages = options.pages ?? 2;
  const charsPerPage = options.charsPerPage ?? 1500;
  const timeoutMs = options.timeoutMs ?? (Number(process.env.JW_WEB_FALLBACK_TIMEOUT_MS) || 12_000);

  const run = async (): Promise<WebPassage[]> => {
    const results = parseResults(await deps.callTool("vlincta__web_search", { query: question.slice(0, 300), count: 5 }));
    const top = results.slice(0, pages);
    const read = await Promise.all(
      top.map(async (r, i) => {
        const page = await deps.callTool("vlincta__web_fetch", { url: r.url }).catch(() => "");
        const usable = page && page.length > 200 && !/^(Only pages|The tool|Vlincta MCP)/.test(page);
        const text = usable ? selectPassages(page, question, charsPerPage).text : r.snippet;
        return { title: r.title, publication: "jw.org", url: r.url, text, source: "live-web" as const, score: 1 - i / 100 };
      }),
    );
    return read.filter((p) => p.text.trim().length > 0);
  };

  return withTimeout(run(), timeoutMs, []);
}
