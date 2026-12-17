import { bookTitle, bookUrl, labelBookPassage } from "../book-sources";
import { createAsyncLRUCache, createPromptAssembler } from "../prompt-assembly";
import type { Chunk } from "../qdrant";

const body = (id: string) => `Passage ${id}. ${"Some real text about the question. ".repeat(4)}`;
const web = (id: string, score: number): Chunk => ({
  id, score, text: body(id), title: `Article ${id}`, publication: "The Watchtower", url: `https://wol.jw.org/en/wol/d/r1/lp-e/${id}`, vector: [1, 0],
});
const book = (id: string, file: string, score: number): Chunk => ({
  id, score, text: body(id), title: file.replace(".epub", ""), publication: file.replace(".epub", ""), url: `file://${file}`, source: "book", sourceFile: file, vector: [1, 0],
});

describe("book sources", () => {
  it("names books by their EPUB title and links them to jw.org", () => {
    expect(bookTitle("lff_E.epub")).toBe("Enjoy Life Forever!");
    expect(bookTitle("file://w_E_202507.epub")).toBe("The Watchtower, July 2025");
    expect(bookTitle("zz_E.epub")).toBe("zz_E");
    expect(bookUrl("lff_E.epub")).toBe("https://www.jw.org/finder?wtlocale=E&pub=lff");
    expect(bookUrl("w_E_202507.epub")).toBe("https://www.jw.org/finder?wtlocale=E&pub=w&issue=202507");
    expect(bookUrl("odd name.epub")).toBeUndefined();
  });

  it("leaves web passages as they are", () => {
    const page = web("1", 0.9);
    expect(labelBookPassage(page)).toBe(page);
    expect(labelBookPassage(book("2", "lff_E.epub", 0.8))).toMatchObject({
      title: "Enjoy Life Forever!",
      publication: "Downloaded publication",
      url: "https://www.jw.org/finder?wtlocale=E&pub=lff",
      sourceFile: "lff_E.epub",
    });
  });

  it("lists books among the sources, numbered as the model sees them", async () => {
    process.env.JW_RETRIEVAL_FINAL_K = "10";
    process.env.JW_CONTEXT_BUDGET_CHARS = "20000";
    const assembler = createPromptAssembler(
      {
        embedQuery: async () => [1, 0],
        qdrantSearch: async () => [web("a", 0.9), web("b", 0.85), book("c", "w_E_202507.epub", 0.8), web("d", 0.75)],
        mmrRerank: (_q, c, k) => c.slice(0, k),
        liveFetchAndIngest: async () => undefined as never,
      },
      createAsyncLRUCache({ maxEntries: 4, ttlMs: 1000 }),
    );
    const { system, sources } = await assembler.buildPromptArtifacts("question");
    const bookSource = sources.find((s) => s.sourceFile === "w_E_202507.epub");
    expect(bookSource).toMatchObject({ title: "The Watchtower, July 2025", url: "https://www.jw.org/finder?wtlocale=E&pub=w&issue=202507" });
    // Every source's number is the number of its passage in the context.
    for (const s of sources) expect(system).toContain(`[${s.n}] ${s.title}`);
    expect(sources.map((s) => s.n)).toEqual(sources.map((_, i) => i + 1));
    delete process.env.JW_RETRIEVAL_FINAL_K;
    delete process.env.JW_CONTEXT_BUDGET_CHARS;
  });
});
