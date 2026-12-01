import { cn } from "../utils";

describe("cn", () => {
  it("keeps a custom text size next to a text colour", () => {
    for (const size of ["micro", "small", "meta", "ui", "body", "lead", "h3", "h2", "h1", "display"]) {
      expect(cn(`text-${size}`, "text-foreground").split(" ")).toEqual([`text-${size}`, "text-foreground"]);
    }
  });

  it("still lets a later size replace an earlier one", () => {
    expect(cn("text-meta", "text-h1")).toBe("text-h1");
  });
});
