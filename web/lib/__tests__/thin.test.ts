import { dropThin, isThinPassage } from "../knowledge/thin";

const long = "x".repeat(400);
const page = (url: string, text: string, publication = "") => ({ url, text, publication });

describe("isThinPassage", () => {
  afterEach(() => {
    delete process.env.JW_THIN_FILTER;
  });

  it("drops Similar Material lists and Publications Index entries whatever their length", () => {
    expect(isThinPassage(page("https://wol.jw.org/en/wol/sim/r1/lp-e/101976492", long))).toBe(true);
    expect(
      isThinPassage(page("https://wol.jw.org/en/wol/d/r1/lp-e/1200001", "Jehovah: w65 361-362; w59 42", "Watch Tower Publications Index 1930-1985")),
    ).toBe(true);
  });

  it("drops short footnotes but keeps long ones", () => {
    expect(isThinPassage(page("https://wol.jw.org/en/wol/fn/r1/lp-e/1001061110/131", "Or “The Divine One, God, Jehovah.”"))).toBe(true);
    expect(isThinPassage(page("https://wol.jw.org/en/wol/fn/r1/lp-e/2020246/0", long))).toBe(false);
  });

  it("drops other scraps but keeps short Bible verses, books and live pages", () => {
    expect(isThinPassage(page("https://www.jw.org/es/testigos-de-jehova/el-salvador/", "Congregación Cristiana"))).toBe(true);
    expect(
      isThinPassage(page("https://wol.jw.org/en/wol/bc/r1/lp-e/1001070123/74", "6 Jehovah acts with righteousness", "New World Translation of the Holy Scriptures (Study Edition)")),
    ).toBe(false);
    expect(isThinPassage({ ...page("file://wp_E_201703.epub", "short"), source: "book", sourceFile: "wp_E_201703.epub" })).toBe(false);
    expect(isThinPassage({ ...page("https://www.jw.org/en/x/", "short"), source: "live" })).toBe(false);
    expect(isThinPassage(page("https://wol.jw.org/en/wol/d/r1/lp-e/2014720", long, "The Watchtower"))).toBe(false);
  });

  it("dropThin keeps everything when all are thin, or when JW_THIN_FILTER=false", () => {
    const thin = [page("https://wol.jw.org/en/wol/sim/r1/lp-e/1", long)];
    const mixed = [...thin, page("https://wol.jw.org/en/wol/d/r1/lp-e/2", long)];
    expect(dropThin(thin)).toEqual(thin);
    expect(dropThin(mixed)).toEqual([mixed[1]]);
    process.env.JW_THIN_FILTER = "false";
    expect(dropThin(mixed)).toEqual(mixed);
  });
});
