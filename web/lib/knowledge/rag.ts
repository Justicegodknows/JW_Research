/*
 * RAG: retrieval over the indexed publications, ported from vlincta-AI's
 * `search_knowledge` (apps/api/src/vlincta_api/knowledge.py).
 *
 * - Hybrid search: the nearest chunks by vector, and the nearest among the
 *   chunks that contain the question's words (Qdrant's full-text index on
 *   `text` stands in for Vlincta's Postgres full-text half), merged by
 *   reciprocal rank fusion: each list adds 1/(60 + rank), ties going to the
 *   nearer vector (`fuse`, knowledge.py:436-461). Off unless
 *   JW_HYBRID_SEARCH=true, as the keyword half needs that index
 *   (infra/create-text-index.sh).
 * - `search_library`: the model may search again with its own words
 *   (query 1–400 chars, limit 1–10, default 5), and the hits come back in
 *   Vlincta's `render_hits` shape: a numbered citation line, then the first
 *   700 characters of the passage with its whitespace collapsed.
 */
import { jsonSchema, tool, type CoreTool } from "ai";

import { embedQuery } from "../embed";
import { qdrantSearch, type Chunk } from "../qdrant";
import { dropThin } from "./thin";

export const RRF_K = 60;
export const KEYWORD_POOL = 50;
export const SNIPPET_CHARS = 700;
const QUERY_CHARS = 400;

const STOPWORDS = new Set(
  "the and for are but not you all any can her was one our out his has had how its may new now old see who did get him let say she too use what when where which while with this that from they them then than there their these those have been were will would could should about into over under more most some such only also very just your does done each other why whom tell explain mean means bible jehovah witnesses don doesn didn isn aren wasn weren won wouldn couldn shouldn".split(
    " ",
  ),
);

export function hybridEnabled(): boolean {
  return ["true", "1", "yes"].includes((process.env.JW_HYBRID_SEARCH || "").trim().toLowerCase());
}

/** The question's words worth matching: three letters or more, no stopwords, at most 8. */
export function keywordTerms(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => (w.length >= 3 || /\d/.test(w)) && !STOPWORDS.has(w)))].slice(0, 8);
}

/**
 * The Qdrant filter for the keyword half: chunks whose text holds at least
 * half of the terms (one when there are one or two). Undefined with no terms.
 */
export function keywordFilter(terms: string[]): Record<string, unknown> | undefined {
  if (terms.length === 0) return undefined;
  return {
    min_should: {
      conditions: terms.map((t) => ({ key: "text", match: { text: t } })),
      min_count: Math.max(1, Math.ceil(terms.length / 2)),
    },
  };
}

/**
 * Reciprocal rank fusion of the vector list and the keyword list. Every
 * chunk gets 1/(60+rank) from each list it is in; the result is sorted by
 * that sum, ties going to the higher vector score, and carries `fused`.
 */
export function fuse(vector: Chunk[], keyword: Chunk[]): Array<Chunk & { fused: number }> {
  const byId = new Map<string, Chunk & { fused: number }>();
  const add = (list: Chunk[]) =>
    list.forEach((c, rank) => {
      const key = String(c.id);
      const entry = byId.get(key) ?? { ...c, fused: 0 };
      entry.fused += 1 / (RRF_K + rank + 1);
      entry.score = Math.max(entry.score ?? 0, c.score ?? 0);
      byId.set(key, entry);
    });
  add(vector);
  add(keyword);
  return [...byId.values()].sort((a, b) => b.fused - a.fused || (b.score ?? 0) - (a.score ?? 0));
}

export type HybridDeps = { qdrantSearch: typeof qdrantSearch };

/**
 * The nearest `topK` chunks, fused with the keyword list when hybrid search
 * is on. A failed keyword half (e.g. no text index yet) leaves the vector
 * list as it was. Thin passages (footnotes, "Similar Material", index
 * entries: `./thin.ts`) are dropped from the result.
 */
export async function hybridSearch(deps: HybridDeps, vector: number[], query: string, topK: number): Promise<Chunk[]> {
  const filter = hybridEnabled() ? keywordFilter(keywordTerms(query)) : undefined;
  const [byVector, byKeyword] = await Promise.all([
    deps.qdrantSearch(vector, topK),
    filter
      ? deps.qdrantSearch(vector, Math.min(KEYWORD_POOL, topK), filter).catch((err) => {
          console.warn("Keyword search failed; vector only:", err instanceof Error ? err.message : String(err));
          return [] as Chunk[];
        })
      : Promise.resolve([] as Chunk[]),
  ]);
  if (byKeyword.length === 0) return dropThin(byVector);
  return dropThin(fuse(byVector, byKeyword));
}

function snippet(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_CHARS ? `${flat.slice(0, SNIPPET_CHARS)}…` : flat;
}

/** Vlincta's `render_hits`, for this index: citation line, then the passage. */
export function renderHits(hits: Chunk[]): string {
  if (hits.length === 0) return "No passage in the indexed publications matches that query.";
  return hits
    .map((c, i) => {
      const where = c.source === "book" ? c.sourceFile || "downloaded publication" : c.url;
      const head = `[${i + 1}] ${c.title}${c.publication ? ` — ${c.publication}` : ""}${where ? ` (${where})` : ""}`;
      return `${head}\n${snippet(c.text)}`;
    })
    .join("\n\n");
}

export type SearchLibraryDeps = HybridDeps & { embedQuery: typeof embedQuery };

/** Runs one `search_library` call: clean the input, search, render. */
export async function searchLibrary(deps: SearchLibraryDeps, args: { query?: unknown; limit?: unknown }): Promise<string> {
  const query = String(args.query ?? "").trim().slice(0, QUERY_CHARS);
  if (!query) return "A search needs words to search for.";
  const limit = Math.min(10, Math.max(1, Math.trunc(Number(args.limit)) || 5));
  try {
    const vector = await deps.embedQuery(query);
    // 40, not 20: thin passages are dropped after the search.
    const hits = await hybridSearch(deps, vector, query, Math.max(limit, 40));
    // One passage per page, so a long article does not fill every slot.
    const seen = new Set<string>();
    const kept = hits.filter((c) => {
      const key = c.url || c.sourceFile || String(c.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return renderHits(kept.slice(0, limit));
  } catch (err) {
    return `The search failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export function searchLibraryTool(deps: SearchLibraryDeps = { embedQuery, qdrantSearch }): CoreTool {
  return tool({
    description:
      "Search the indexed publications (jw.org and wol.jw.org pages, books and magazines) again, with your own words. Use it when the numbered passages do not cover the question, or to look up a person, place, scripture or term they mention. Returns numbered passages with their title and URL.",
    parameters: jsonSchema<{ query: string; limit?: number }>({
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: QUERY_CHARS, description: "What to look for, in a few words." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "How many passages (default 5)." },
      },
      required: ["query"],
      additionalProperties: false,
    }),
    execute: async (args) => searchLibrary(deps, args),
  });
}
