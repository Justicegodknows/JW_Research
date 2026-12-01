import { accessRequired, accessToken, constantTimeEqual, hasAccess, passwordMatches, safeNext } from "../access";

const saved = process.env.JW_ACCESS_PASSWORD;
afterEach(() => {
  if (saved === undefined) delete process.env.JW_ACCESS_PASSWORD;
  else process.env.JW_ACCESS_PASSWORD = saved;
});

describe("access", () => {
  it("is open while no password is set", async () => {
    delete process.env.JW_ACCESS_PASSWORD;
    expect(accessRequired()).toBe(false);
    expect(await hasAccess(undefined)).toBe(true);
    expect(await passwordMatches("anything")).toBe(false);
  });

  it("needs the cookie made from the current password", async () => {
    process.env.JW_ACCESS_PASSWORD = "study together";
    const token = await accessToken("study together");
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain("study");
    expect(await hasAccess(undefined)).toBe(false);
    expect(await hasAccess("nonsense")).toBe(false);
    expect(await hasAccess(token)).toBe(true);
    // Changing the password signs everyone out.
    process.env.JW_ACCESS_PASSWORD = "a new password";
    expect(await hasAccess(token)).toBe(false);
  });

  it("checks a submitted password", async () => {
    process.env.JW_ACCESS_PASSWORD = "study together";
    expect(await passwordMatches("study together")).toBe(true);
    expect(await passwordMatches("study together ")).toBe(false);
    expect(await passwordMatches("")).toBe(false);
  });

  it("compares in constant time and returns only to same-site paths", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
    expect(safeNext("/?chat=1")).toBe("/?chat=1");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("accessCookieFrom", () => {
  it("reads the sign-in cookie from a Cookie header", async () => {
    const { accessCookieFrom } = await import("../access");
    expect(accessCookieFrom("a=1; jw_access=abc123; b=2")).toBe("abc123");
    expect(accessCookieFrom("a=1")).toBeUndefined();
    expect(accessCookieFrom(null)).toBeUndefined();
  });
});
