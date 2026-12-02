/*
 * KAG: answers from the knowledge graph the indexer extracts
 * (indexer/indexer/graph.py), ported from vlincta-AI's `query_graph`
 * (apps/api/src/vlincta_api/knowledge_graph.py, `MemoryGraph`).
 *
 * - Seeds: the entity whose key equals the asked name's key; if none, up to
 *   five whose key contains it as whole words, shortest first.
 * - Walk: undirected. hops=1 gives every relation that touches a seed;
 *   hops=2 adds the relations of the seeds' neighbours. Ordered by hop, then
 *   publication and position, cut to `limit` (1–30, default 15).
 * - No relation: where the seeds are mentioned. Nothing: say so, and that the
 *   graph matches names, not meaning.
 *
 * The graph lives in its own Qdrant collection (KAG_COLLECTION, default
 * jw_graph). The tool is offered only when JW_KAG_ENABLED=true and the
 * collection holds facts.
 */
import { jsonSchema, tool, type CoreTool } from "ai";

import { qdrantRequest } from "../qdrant";

export type GraphEntity = {
  name: string;
  name_key: string;
  type: string;
  quote: string;
  char_start: number;
  char_end: number;
  title: string;
  publication: string;
  url: string;
  source_file: string;
};

export type GraphRelation = {
  subject: string;
  subject_key: string;
  predicate: string;
  object: string;
  object_key: string;
  quote: string;
  char_start: number;
  char_end: number;
  title: string;
  publication: string;
  url: string;
  source_file: string;
};

/** What the walk reads from the store; Qdrant in production, a list in tests. */
export type GraphSource = {
  entitiesByKey(keys: string[]): Promise<GraphEntity[]>;
  entitiesByWords(key: string): Promise<GraphEntity[]>;
  relationsTouching(keys: string[]): Promise<GraphRelation[]>;
};

const SEEDS_MAX = 5;
const NEIGHBOURS_MAX = 20;
const QUOTE_CHARS = 300;
const STRIP = " .,;:!?\"'()[]{}«»“”‘’";

/** Vlincta's name key (same as indexer/indexer/graph.py `name_key`). */
export function nameKey(name: string): string {
  let key = name.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  while (key && STRIP.includes(key[0])) key = key.slice(1);
  while (key && STRIP.includes(key[key.length - 1])) key = key.slice(0, -1);
  return key;
}

export function graphCollection(): string {
  return (process.env.KAG_COLLECTION || "").trim() || "jw_graph";
}

export function kagEnabled(): boolean {
  return ["true", "1", "yes"].includes((process.env.JW_KAG_ENABLED || "").trim().toLowerCase());
}

/** The seed keys for an asked name. */
export async function seeds(source: GraphSource, asked: string): Promise<string[]> {
  const key = nameKey(asked);
  if (!key) return [];
  if ((await source.entitiesByKey([key])).length > 0) return [key];
  const contained = new Set(
    (await source.entitiesByWords(key)).map((e) => e.name_key).filter((k) => ` ${k} `.includes(` ${key} `)),
  );
  return [...contained].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).slice(0, SEEDS_MAX);
}

type Fact = GraphRelation & { hop: number };

function byPlace(a: { title: string; char_start: number }, b: { title: string; char_start: number }): number {
  return a.title < b.title ? -1 : a.title > b.title ? 1 : a.char_start - b.char_start;
}

/** Relations within `hops` of the seeds, each once, nearest first. */
export async function walk(source: GraphSource, seedKeys: string[], hops: number): Promise<Fact[]> {
  const first = await source.relationsTouching(seedKeys);
  const facts = new Map<string, Fact>();
  const keyOf = (r: GraphRelation) => `${r.subject_key}|${r.predicate}|${r.object_key}|${r.url || r.source_file}`;
  for (const r of first) if (!facts.has(keyOf(r))) facts.set(keyOf(r), { ...r, hop: 1 });
  if (hops >= 2) {
    const seedSet = new Set(seedKeys);
    const counts = new Map<string, number>();
    for (const r of first) {
      for (const k of [r.subject_key, r.object_key]) if (!seedSet.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const neighbours = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, NEIGHBOURS_MAX).map(([k]) => k);
    if (neighbours.length > 0) {
      for (const r of await source.relationsTouching(neighbours)) if (!facts.has(keyOf(r))) facts.set(keyOf(r), { ...r, hop: 2 });
    }
  }
  return [...facts.values()].sort((a, b) => a.hop - b.hop || byPlace(a, b));
}

function where(x: { title: string; publication: string; url: string; source_file: string; char_start: number; char_end: number }): string {
  const place = x.url || x.source_file || "";
  return `${x.title}${x.publication ? ` — ${x.publication}` : ""}${place ? ` (${place})` : ""}, characters ${x.char_start}–${x.char_end}`;
}

function quote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > QUOTE_CHARS ? `${flat.slice(0, QUOTE_CHARS)}…` : flat;
}

/** Vlincta's `render_facts`. */
export function renderFacts(facts: Fact[], hops: number): string {
  const lines = facts.map(
    (f, i) => `[${i + 1}] ${f.subject} — ${f.predicate} — ${f.object} (hop ${f.hop})\n   ${where(f)}\n   “${quote(f.quote)}”`,
  );
  return `Facts within ${hops} hop${hops === 1 ? "" : "s"}, each with the passage that states it:\n\n${lines.join("\n\n")}`;
}

export function renderMentions(entities: GraphEntity[]): string {
  const lines = entities.map((e, i) => `[${i + 1}] ${e.name} (${e.type})\n   ${where(e)}\n   “${quote(e.quote)}”`);
  return `No relation names that entity. Where it is mentioned:\n\n${lines.join("\n\n")}`;
}

export const NOTHING =
  "No fact in the graph names that. The graph matches names, not meaning: try another name, or search_library.";

/** One `query_graph` call. */
export async function queryGraph(source: GraphSource, args: { entity?: unknown; hops?: unknown; limit?: unknown }): Promise<string> {
  const asked = String(args.entity ?? "").trim().slice(0, 200);
  if (!asked) return "Name the person, place, event or idea to look up.";
  const hops = Number(args.hops) === 2 ? 2 : 1;
  const limit = Math.min(30, Math.max(1, Math.trunc(Number(args.limit)) || 15));
  try {
    const seedKeys = await seeds(source, asked);
    if (seedKeys.length === 0) return NOTHING;
    const facts = (await walk(source, seedKeys, hops)).slice(0, limit);
    if (facts.length > 0) return renderFacts(facts, hops);
    const mentions = (await source.entitiesByKey(seedKeys)).sort(byPlace).slice(0, limit);
    return mentions.length > 0 ? renderMentions(mentions) : NOTHING;
  } catch (err) {
    return `The graph could not be read: ${err instanceof Error ? err.message : String(err)}`;
  }
}

// --- Qdrant ---------------------------------------------------------------

type ScrollResult = { points: Array<{ payload?: Record<string, unknown> }> };

async function scroll<T>(filter: Record<string, unknown>, limit: number): Promise<T[]> {
  const result = await qdrantRequest<ScrollResult>(`/collections/${graphCollection()}/points/scroll`, {
    filter,
    limit,
    with_payload: true,
    with_vector: false,
  });
  return (result.points || []).map((p) => (p.payload || {}) as T);
}

const isEntity = { key: "kind", match: { value: "entity" } };
const isRelation = { key: "kind", match: { value: "relation" } };

export const qdrantGraph: GraphSource = {
  entitiesByKey: (keys) => scroll<GraphEntity>({ must: [isEntity, { key: "name_key", match: { any: keys } }] }, 60),
  entitiesByWords: (key) => scroll<GraphEntity>({ must: [isEntity, { key: "name_words", match: { text: key } }] }, 200),
  relationsTouching: (keys) =>
    scroll<GraphRelation>(
      {
        must: [isRelation],
        should: [
          { key: "subject_key", match: { any: keys } },
          { key: "object_key", match: { any: keys } },
        ],
      },
      200,
    ),
};

let ready: { at: number; value: boolean } | null = null;
const READY_TTL_MS = 5 * 60_000;

/** True when KAG is on and the graph collection holds facts (checked every 5 minutes). */
export async function graphReady(): Promise<boolean> {
  if (!kagEnabled()) return false;
  if (ready && Date.now() - ready.at < READY_TTL_MS) return ready.value;
  let value = false;
  try {
    const result = await qdrantRequest<{ count: number }>(`/collections/${graphCollection()}/points/count`, { exact: false });
    value = (result.count ?? 0) > 0;
  } catch {
    value = false;
  }
  ready = { at: Date.now(), value };
  return value;
}

/** Tests only. */
export function resetGraphReady(): void {
  ready = null;
}

export function queryGraphTool(source: GraphSource = qdrantGraph): CoreTool {
  return tool({
    description:
      "Look up what the publications state about a named person, place, event, book of the Bible or idea, as facts (who did what, what belongs to or teaches what), each with the sentence that states it. It matches names, not meaning: give the name as the publications would write it, e.g. \"Abraham\" or \"Romans\". hops=2 also follows the facts of what is connected to it.",
    parameters: jsonSchema<{ entity: string; hops?: number; limit?: number }>({
      type: "object",
      properties: {
        entity: { type: "string", minLength: 1, maxLength: 200, description: "The name to look up." },
        hops: { type: "integer", minimum: 1, maximum: 2, description: "1 (default): facts about it; 2: also facts about what it is connected to." },
        limit: { type: "integer", minimum: 1, maximum: 30, description: "How many facts (default 15)." },
      },
      required: ["entity"],
      additionalProperties: false,
    }),
    execute: async (args) => queryGraph(source, args),
  });
}
