import { mergeAssistantSteps } from "../chat-turns";
import { normalizeCitations } from "../markdown-text";
import { todayNote, withKnowledge } from "../prompt-assembly";

describe("mergeAssistantSteps", () => {
  it("folds tool-call steps into the answer, keeping the last step's id", () => {
    const merged = mergeAssistantSteps([
      { id: "u1", role: "user", content: "when is the memorial this year" },
      { id: "a1", role: "assistant", content: "" },
      { id: "a2", role: "assistant", content: " " },
      { id: "a3", role: "assistant", content: "After sunset on 2 April 2026 [2]." },
      { id: "u2", role: "user", content: "and next year?" },
      { id: "a4", role: "assistant", content: "22 March 2027 [1]." },
    ]);
    expect(merged.map((m) => [m.id, m.content])).toEqual([
      ["u1", "when is the memorial this year"],
      ["a3", "After sunset on 2 April 2026 [2]."],
      ["u2", "and next year?"],
      ["a4", "22 March 2027 [1]."],
    ]);
  });

  it("keeps the text of every step that has some", () => {
    const merged = mergeAssistantSteps([
      { id: "a1", role: "assistant", content: "First part." },
      { id: "a2", role: "assistant", content: "Second part." },
    ]);
    expect(merged).toEqual([{ id: "a2", role: "assistant", content: "First part.\n\nSecond part." }]);
  });
});

describe("normalizeCitations", () => {
  it("turns gpt-oss's 【n】 markers into [n]", () => {
    expect(normalizeCitations("on 2 April 2026 【2】.")).toBe("on 2 April 2026 [2].");
    expect(normalizeCitations("a 【3†L4-L9】 b 【1, 4】")).toBe("a [3] b [1][4]");
  });

  it("leaves other brackets alone", () => {
    expect(normalizeCitations("【note】 and [2]")).toBe("【note】 and [2]");
  });
});

describe("todayNote", () => {
  it("gives the date in the configured time zone", () => {
    const note = todayNote(new Date("2026-12-03T23:30:00Z"), "Europe/Berlin");
    expect(note).toContain("Today is Friday, 4 December 2026");
    expect(note).toContain("already passed");
  });

  it("goes before the per-question context", () => {
    const system = withKnowledge("rules\n\n<context>\n[1] x\n</context>", todayNote(new Date("2026-12-03T10:00:00Z"), "UTC"));
    expect(system.indexOf("<today>")).toBeLessThan(system.indexOf("<context>"));
  });

  it("falls back to UTC on an unknown time zone", () => {
    expect(todayNote(new Date("2026-12-03T10:00:00Z"), "Not/AZone")).toContain("3 December 2026");
  });
});
