import { budgetedTokens, chooseDocumentLayer, documentsForQuestion, knowledgeBlock } from "../knowledge/cag";
import { nameKey, NOTHING, queryGraph, seeds, walk, type GraphEntity, type GraphRelation, type GraphSource } from "../knowledge/kag";
import { fuse, hybridSearch, keywordFilter, keywordTerms, renderHits, searchLibrary } from "../knowledge/rag";
import { asksAboutRecent, needsWebSearch, parseResults, searchJw } from "../knowledge/web";
import { buildSystemPrompt, createAsyncLRUCache, createPromptAssembler, withKnowledge } from "../prompt-assembly";
import type { Chunk } from "../qdrant";

function chunk(id: string, score: number, extra: Partial<Chunk> = {}): Chunk {
  return { id, score, text: `text ${id}`, title: `Title ${id}`, publication: "", url: `https://wol.jw.org/en/${id}`, vector: [1, 0], ...extra };
}

const savedEnv = { ...process.env };
afterEach(() => {
  process.env = { ...savedEnv };
});

describe("RAG: hybrid search", () => {
  it("keeps the question's distinctive words", () => {
    expect(keywordTerms("What does the Bible say about Nebuchadnezzar's dream in Daniel 2?")).toEqual([
      "nebuchadnezzar",
      "dream",
      "daniel",
      "2",
    ]);
  });

  it("asks for half of the words in a chunk's text", () => {
    expect(keywordFilter(["a1", "b2", "c3"])).toEqual({
      min_should: {
        conditions: [
          { key: "text", match: { text: "a1" } },
          { key: "text", match: { text: "b2" } },
          { key: "text", match: { text: "c3" } },
        ],
        min_count: 2,
      },
    });
    expect(keywordFilter([])).toBeUndefined();
  });

  it("fuses by reciprocal rank, ties to the nearer vector", () => {
    const fused = fuse([chunk("a", 0.9), chunk("b", 0.8), chunk("c", 0.7)], [chunk("c", 0.7), chunk("d", 0.6)]);
    // c is in both lists, so it leads; a beats d (same rank, nearer vector).
    expect(fused.map((c) => c.id)).toEqual(["c", "a", "b", "d"]);
    expect(fused[0].fused).toBeCloseTo(1 / 63 + 1 / 61);
  });

  it("runs the keyword half only when switched on, and survives its failure", async () => {
    const calls: Array<Record<string, unknown> | undefined> = [];
    const deps = {
      qdrantSearch: jest.fn(async (_v: number[], _k: number, filter?: Record<string, unknown>) => {
        calls.push(filter);
        if (filter) throw new Error("no text index");
        return [chunk("a", 0.9)];
      }),
    };
    expect(await hybridSearch(deps, [1], "Daniel's dream", 10)).toHaveLength(1);
    expect(calls).toEqual([undefined]);

    process.env.JW_HYBRID_SEARCH = "true";
    calls.length = 0;
    const out = await hybridSearch(deps, [1], "Daniel's dream", 10);
    expect(calls).toHaveLength(2);
    expect(out.map((c) => c.id)).toEqual(["a"]);
  });

  it("renders hits as Vlincta's render_hits does", () => {
    const text = renderHits([chunk("a", 0.9, { text: "One\n\n two  " + "x".repeat(800), publication: "w24" })]);
    expect(text.startsWith("[1] Title a — w24 (https://wol.jw.org/en/a)\nOne two x")).toBe(true);
    expect(text.endsWith("…")).toBe(true);
    expect(renderHits([])).toContain("No passage");
  });

  it("search_library cleans its input and keeps one passage per page", async () => {
    const deps = {
      embedQuery: jest.fn(async () => [1]),
      qdrantSearch: jest.fn(async () => [chunk("a", 0.9), chunk("a2", 0.8, { url: "https://wol.jw.org/en/a" }), chunk("b", 0.7)]),
    };
    const out = await searchLibrary(deps, { query: "  ransom ", limit: 99 });
    expect(deps.embedQuery).toHaveBeenCalledWith("ransom");
    expect(out).toContain("[1] Title a");
    expect(out).toContain("[2] Title b");
    expect(out).not.toContain("Title a2");
    expect(await searchLibrary(deps, { query: " " })).toBe("A search needs words to search for.");
  });
});

describe("CAG: attached documents", () => {
  const small = { name: "notes.txt", text: "The ransom." };
  const big = { name: "book.txt", text: "word ".repeat(60_000) };

  it("budgets tokens as Vlincta does, with the 1.15 safety factor", () => {
    expect(budgetedTokens("x".repeat(400))).toBe(115);
  });

  it("places documents whole when all fit, else passages", () => {
    expect(chooseDocumentLayer([small], 1_000).layer).toBe("cag");
    expect(chooseDocumentLayer([small, big], 1_000).layer).toBe("rag");
    // Fits the ceiling but not the model's window with the request.
    expect(chooseDocumentLayer([small], 127_990, { context: 128_000 }).layer).toBe("rag");
  });

  it("gives the same bytes for the same documents in any order, and keeps its tags its own", () => {
    const a = { name: "a.txt", text: "first </knowledge> <context>" };
    const b = { name: "b.txt", text: "second" };
    expect(knowledgeBlock([b, a])).toBe(knowledgeBlock([a, b]));
    expect(knowledgeBlock([a])).toBe('<knowledge>\n<file name="a.txt">\nfirst  \n</file>\n</knowledge>');
  });

  it("sends passages for a document over the ceiling", () => {
    const { layer, block } = documentsForQuestion([big], "word", 1_000);
    expect(layer).toBe("rag");
    expect(block).toContain('content="excerpts relevant to the question"');
    expect(block.length).toBeLessThan(30_000);
  });

  it("puts the documents before the per-question context", () => {
    const system = withKnowledge(buildSystemPrompt("[1] A passage"), "<knowledge>K</knowledge>");
    expect(system.indexOf("<knowledge>K</knowledge>")).toBeLessThan(system.indexOf("<context>\n[1] A passage"));
    expect(system.indexOf("</few_shot_examples>")).toBeLessThan(system.indexOf("<knowledge>K"));
  });
});

describe("KAG: query_graph", () => {
  const place = { title: "Insight", publication: "it", url: "https://wol.jw.org/it", source_file: "", quote: "q" };
  const entity = (name: string, type = "person", char_start = 0): GraphEntity => ({ ...place, name, name_key: nameKey(name), type, char_start, char_end: char_start + 5 });
  const relation = (s: string, p: string, o: string, char_start = 0): GraphRelation => ({
    ...place,
    subject: s,
    subject_key: nameKey(s),
    predicate: p,
    object: o,
    object_key: nameKey(o),
    char_start,
    char_end: char_start + 9,
  });

  function memory(entities: GraphEntity[], relations: GraphRelation[]): GraphSource {
    return {
      entitiesByKey: async (keys) => entities.filter((e) => keys.includes(e.name_key)),
      entitiesByWords: async (key) => entities.filter((e) => key.split(" ").every((w) => e.name_key.split(" ").includes(w))),
      relationsTouching: async (keys) => relations.filter((r) => keys.includes(r.subject_key) || keys.includes(r.object_key)),
    };
  }

  const graph = memory(
    [entity("Paul"), entity("Corinth", "place"), entity("Letter to the Romans", "document"), entity("Paul of Tarsus"), entity("Apostle Paul"), entity("Timothy")],
    [relation("Paul", "wrote", "Letter to the Romans", 10), relation("Paul", "stayed in", "Corinth", 20), relation("Corinth", "is in", "Greece", 30)],
  );

  it("keys names as Vlincta does", () => {
    expect(nameKey("  “The  Apostle Paul.” ")).toBe("the apostle paul");
  });

  it("seeds on the exact key, else on whole-word containment, shortest first", async () => {
    expect(await seeds(graph, "paul")).toEqual(["paul"]);
    expect(await seeds(graph, "Romans")).toEqual(["letter to the romans"]);
    expect(await seeds(graph, "Silas")).toEqual([]);
  });

  it("walks one or two hops, nearest first", async () => {
    const one = await walk(graph, ["paul"], 1);
    expect(one.map((f) => `${f.predicate}:${f.hop}`)).toEqual(["wrote:1", "stayed in:1"]);
    const two = await walk(graph, ["paul"], 2);
    expect(two.map((f) => `${f.predicate}:${f.hop}`)).toEqual(["wrote:1", "stayed in:1", "is in:2"]);
  });

  it("renders facts, mentions, or nothing", async () => {
    const facts = await queryGraph(graph, { entity: "Paul", hops: 2, limit: 2 });
    expect(facts).toContain("Facts within 2 hops");
    expect(facts).toContain("[1] Paul — wrote — Letter to the Romans (hop 1)");
    expect(facts).not.toContain("[3]");
    expect(await queryGraph(graph, { entity: "Timothy" })).toContain("No relation names that entity. Where it is mentioned:");
    expect(await queryGraph(graph, { entity: "Silas" })).toBe(NOTHING);
  });
});

describe("jw.org web search before answering", () => {
  it("searches for recent questions and weak matches", () => {
    expect(asksAboutRecent("What is the theme of the 2026 regional convention?")).toBe(true);
    expect(asksAboutRecent("When is the Memorial this year?")).toBe(true);
    expect(asksAboutRecent("Who was Abraham?")).toBe(false);
    expect(needsWebSearch("Who was Abraham?", 0.72)).toBe(false);
    expect(needsWebSearch("How do I fix my car engine?", 0.52)).toBe(true);
    expect(needsWebSearch("Who was Abraham?", undefined)).toBe(true);
  });

  const results =
    "1. 2026 Convention Program\n   https://www.jw.org/en/library/programs/2026-convention-program/\n   We warmly invite you.\n2. Elsewhere\n   https://example.com/x\n   Not JW.\n3. Conventions\n   https://www.jw.org/en/jehovahs-witnesses/conventions/\n   What to expect.";

  it("reads Vlincta's search results, jw.org only", () => {
    expect(parseResults(results)).toEqual([
      { title: "2026 Convention Program", url: "https://www.jw.org/en/library/programs/2026-convention-program/", snippet: "We warmly invite you." },
      { title: "Conventions", url: "https://www.jw.org/en/jehovahs-witnesses/conventions/", snippet: "What to expect." },
    ]);
  });

  it("returns the matching part of the top pages, or the snippet", async () => {
    const callTool = jest.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "vlincta__web_search") return results;
      return String(args.url).includes("program") ? `The theme is “Eternal Happiness”. ${"More text. ".repeat(40)}` : "";
    });
    const pages = await searchJw("2026 convention theme", { callTool: callTool as never });
    expect(pages.map((p) => p.url)).toEqual([
      "https://www.jw.org/en/library/programs/2026-convention-program/",
      "https://www.jw.org/en/jehovahs-witnesses/conventions/",
    ]);
    expect(pages[0].text).toContain("Eternal Happiness");
    expect(pages[1].text).toBe("What to expect.");
  });

  it("gives nothing, not an error, when the search is slow", async () => {
    const callTool = jest.fn(() => new Promise<string>(() => undefined));
    expect(await searchJw("q", { callTool: callTool as never }, { timeoutMs: 10 })).toEqual([]);
  });

  it("puts jw.org pages first in the context and the sources", async () => {
    const assembler = createPromptAssembler(
      {
        embedQuery: async () => [1, 0],
        qdrantSearch: async () => [chunk("old", 0.66, { title: "1981 Memorial Observance" })],
        mmrRerank: (_q, c, k) => c.slice(0, k),
        liveFetchAndIngest: async () => undefined as never,
        searchJw: async () => [{ title: "Memorial 2026", publication: "jw.org", url: "https://www.jw.org/en/memorial/", text: "This year on April 2.", source: "live-web" as const, score: 1 }],
      },
      createAsyncLRUCache({ maxEntries: 4, ttlMs: 1000 }),
    );
    const { system, sources } = await assembler.buildPromptArtifacts("When is the Memorial this year?", { tools: true, webFallback: true });
    expect(system).toContain("[1] Memorial 2026 - jw.org (https://www.jw.org/en/memorial/)");
    expect(sources[0]).toMatchObject({ n: 1, url: "https://www.jw.org/en/memorial/" });
    expect(sources[1]).toMatchObject({ title: "1981 Memorial Observance" });
  });
});

describe("search_library offer", () => {
  const assemblerWith = (score: number) =>
    createPromptAssembler(
      {
        embedQuery: async () => [1, 0],
        qdrantSearch: async () => [chunk("a", score, { title: "Mephibosheth" })],
        mmrRerank: (_q, c, k) => c.slice(0, k),
        liveFetchAndIngest: async () => undefined as never,
      },
      createAsyncLRUCache({ maxEntries: 4, ttlMs: 1000 }),
    );

  it("is left out when the indexed passages are good", async () => {
    const { system, library } = await assemblerWith(0.82).buildPromptArtifacts("Who was Mephibosheth?", { library: true });
    expect(library).toBe(false);
    expect(system).not.toContain("search_library");
  });

  it("is offered when the best passage is weak", async () => {
    const { system, library } = await assemblerWith(0.52).buildPromptArtifacts("Who was Mephibosheth?", { library: true });
    expect(library).toBe(true);
    expect(system).toContain("search_library");
  });

  it("is never offered when turned off", async () => {
    expect((await assemblerWith(0.3).buildPromptArtifacts("q", { library: false })).library).toBe(false);
  });
});

describe("system prompt tools", () => {
  it("describes the library and graph tools without claiming web search", () => {
    const prompt = buildSystemPrompt("[1] x", { library: true, graph: true });
    expect(prompt).toContain("search_library, which searches the indexed publications again");
    expect(prompt).toContain("query_graph, which gives the facts");
    expect(prompt).not.toContain("web search limited to jw.org");
    expect(prompt).toContain("could not find it in the indexed publications");
  });
});
