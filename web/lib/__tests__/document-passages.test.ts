import { chunkText, htmlToText, selectPassages, tidyText } from "../document-passages";

describe("document passages", () => {
  it("keeps a short document whole", () => {
    const out = selectPassages("A short note about the Memorial.", "Memorial?");
    expect(out).toEqual({ text: "A short note about the Memorial.", whole: true });
  });

  it("finds the part of a long document the question is about, in order", () => {
    const filler = (n: number) => `Paragraph ${n} talks about gardening, weather and travel plans in general terms.`;
    const paras: string[] = [];
    for (let i = 0; i < 400; i += 1) paras.push(filler(i));
    paras[300] = "The ransom sacrifice of Jesus opens the way to everlasting life, as John 3:16 explains.";
    paras[310] = "Faith in the ransom moves us to show love to others.";
    const out = selectPassages(paras.join("\n\n"), "What does the ransom mean?", 2_000);
    expect(out.whole).toBe(false);
    expect(out.text).toContain("ransom sacrifice of Jesus");
    expect(out.text.length).toBeLessThanOrEqual(2_000);
    expect(out.text.indexOf("ransom sacrifice")).toBeLessThan(out.text.indexOf("Faith in the ransom"));
  });

  it("falls back to the start of the document when the question shares no words", () => {
    const long = Array.from({ length: 200 }, (_, i) => `Section ${i} text about many things.`).join("\n\n");
    const out = selectPassages(long, "?", 500);
    expect(out.text.startsWith("Section 0")).toBe(true);
  });

  it("chunks by paragraph and splits an oversized one", () => {
    const chunks = chunkText(`${"a".repeat(10)}\n\n${"b".repeat(3_200)}\n\n${"c".repeat(10)}`, 1_500);
    expect(chunks.every((c) => c.length <= 1_500)).toBe(true);
    expect(chunks.join("")).toContain("aaaaaaaaaa");
  });

  it("turns XHTML into readable text", () => {
    const text = tidyText(htmlToText("<html><head><style>p{}</style></head><body><h1>Title</h1><p>One&nbsp;&amp; two</p><script>x()</script><p>Three&#8217;s</p></body></html>"));
    expect(text).toBe("Title\nOne & two\nThree’s");
  });
});
