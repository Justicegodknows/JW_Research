import { callTool, isJwUrl, jwQuery, keepJwResults, prepareCall, resetToolCache, vlinctaTools } from "../vlincta-mcp";

const saved = { ...process.env };

beforeEach(() => {
  resetToolCache();
  process.env.JW_TOOLS_ENABLED = "true";
  process.env.VLINCTA_MCP_API_KEY = "test-key";
  process.env.VLINCTA_MCP_URL = "https://mcp.example/mcp";
});

afterEach(() => {
  process.env = { ...saved };
});

/** A fake /mcp that lists the owner's Gmail beside the allowed tools. */
function fakeMcp(calls: Array<{ method: string; name?: string; params: Record<string, unknown> }>) {
  return (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string>;
    const body = JSON.parse(String(init?.body));
    calls.push({ method: body.method, name: headers["Mcp-Name"], params: body.params });
    expect(headers.Authorization).toBe("Bearer test-key");
    expect(headers["Mcp-Method"]).toBe(body.method);
    if (body.method === "tools/list") {
      return Response.json({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          tools: [
            { name: "vlincta__web_search", description: "Search the web.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
            { name: "vlincta__web_fetch", description: "Read a page.", inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } },
            { name: "vlincta__current_time", inputSchema: { type: "object", properties: {} } },
            { name: "google_mail__send_message", description: "Send email.", inputSchema: { type: "object", properties: {} } },
            { name: "vlincta__read_file", description: "Read a file.", inputSchema: { type: "object", properties: {} } },
          ],
        },
      });
    }
    const text =
      body.params.name === "vlincta__web_search"
        ? "1. Memorial\n   https://www.jw.org/en/memorial/\n   About it.\n2. Elsewhere\n   https://example.com/x\n   Not JW.\n3. Study\n   https://wol.jw.org/en/wol/d/r1/lp-e/1\n   A study."
        : "page text";
    return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text }], isError: false, resultType: "complete" } });
  }) as typeof fetch;
}

describe("jw.org limits", () => {
  it("accepts only https jw.org and wol.jw.org", () => {
    expect(isJwUrl("https://www.jw.org/en/")).toBe(true);
    expect(isJwUrl("https://wol.jw.org/en/wol/d/r1/lp-e/1")).toBe(true);
    expect(isJwUrl("http://www.jw.org/en/")).toBe(false);
    expect(isJwUrl("https://jw.org.evil.com/")).toBe(false);
    expect(isJwUrl("https://example.com/?u=https://www.jw.org")).toBe(false);
    expect(isJwUrl("not a url")).toBe(false);
  });

  it("scopes searches to jw.org and drops other sites' results", () => {
    expect(jwQuery("Memorial site:example.com")).toBe("Memorial (site:jw.org OR site:wol.jw.org)");
    const kept = keepJwResults("1. A\n   https://www.jw.org/a\n   x\n2. B\n   https://example.com/b\n   y\n3. C\n   https://wol.jw.org/c\n   z");
    expect(kept).toContain("1. A");
    expect(kept).toContain("2. C");
    expect(kept).not.toContain("example.com");
    expect(keepJwResults("1. B\n   https://example.com/b")).toBe("No results on jw.org or wol.jw.org.");
  });

  it("refuses to read a page outside jw.org without calling Vlincta", async () => {
    expect(prepareCall("vlincta__web_fetch", { url: "https://example.com/" })).toHaveProperty("refusal");
    const calls: Array<{ method: string }> = [];
    const out = await callTool("vlincta__web_fetch", { url: "https://example.com/" }, fakeMcp(calls as never));
    expect(out).toMatch(/Only pages on/);
    expect(calls).toHaveLength(0);
  });
});

describe("vlinctaTools", () => {
  it("is empty when the tools are switched off", async () => {
    process.env.JW_TOOLS_ENABLED = "";
    const calls: Array<{ method: string }> = [];
    expect(await vlinctaTools(fakeMcp(calls as never))).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it("offers only the allowlisted tools, never Gmail or files", async () => {
    const calls: Array<{ method: string }> = [];
    const tools = await vlinctaTools(fakeMcp(calls as never));
    // Plain names for the model: the gateway refuses `<connector>__<capability>` names.
    expect(Object.keys(tools).sort()).toEqual(["current_time", "jw_read_page", "jw_search"]);
  });

  it("runs a search scoped and filtered to jw.org", async () => {
    const calls: Array<{ method: string; name?: string; params: Record<string, unknown> }> = [];
    const tools = await vlinctaTools(fakeMcp(calls));
    const out = await tools.jw_search.execute!({ query: "Memorial" }, { toolCallId: "1", messages: [] });
    const call = calls.find((c) => c.method === "tools/call")!;
    expect(call.name).toBe("vlincta__web_search");
    expect((call.params.arguments as { query: string }).query).toBe("Memorial (site:jw.org OR site:wol.jw.org)");
    expect(out).not.toContain("example.com");
    expect(out).toContain("wol.jw.org");
  });

  it("answers with no tools when /mcp cannot be reached", async () => {
    const failing = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(await vlinctaTools(failing)).toEqual({});
    warn.mockRestore();
  });
});

describe("tool list cache", () => {
  it("lists once, then keeps the last list when a refresh fails", async () => {
    const calls: Array<{ method: string }> = [];
    const ok = fakeMcp(calls as never);
    expect(Object.keys(await vlinctaTools(ok))).toEqual(["jw_search", "jw_read_page", "current_time"]);
    expect(Object.keys(await vlinctaTools(ok))).toHaveLength(3);
    expect(calls.filter((c) => c.method === "tools/list")).toHaveLength(1);

    const now = Date.now();
    const spy = jest.spyOn(Date, "now").mockReturnValue(now + 31 * 60_000);
    const down = (async () => new Response("bad gateway", { status: 502 })) as typeof fetch;
    expect(Object.keys(await vlinctaTools(down))).toHaveLength(3);
    spy.mockRestore();
  });
});
