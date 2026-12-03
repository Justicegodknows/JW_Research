// Vlincta's tools for the chat, through its MCP server (`/mcp`, vlincta-AI
// ADR 0061). JW_Research is the MCP client: it lists Vlincta's tools, offers
// the model only an allowlist of them, and runs a call by forwarding it.
//
// The Vlincta key also reaches the owner's Gmail, Calendar, files and memory,
// and a key cannot be narrowed to some tools, so the allowlist is enforced
// here: only the four tools below are ever listed to the model or called,
// and the two web tools are held to jw.org and wol.jw.org.
//
// Settings: JW_TOOLS_ENABLED=true turns this on (off by default);
// VLINCTA_MCP_URL (default https://api.vlincta.com/mcp); VLINCTA_MCP_API_KEY,
// else LLM_API_KEY (a Vlincta key with the `mcp` surface).
import { jsonSchema, tool, type CoreTool } from "ai";

import { setting } from "./env";

export const ALLOWED_TOOLS = ["vlincta__web_search", "vlincta__web_fetch", "vlincta__current_time", "vlincta__calendar"] as const;
type AllowedTool = (typeof ALLOWED_TOOLS)[number];

/**
 * The names the chat model sees. Vlincta's gateway refuses client tools named
 * like its own (`<connector>__<capability>`), so each allowed tool is offered
 * under a plain name and mapped back to its /mcp name when called.
 */
export const MODEL_TOOL_NAMES: Record<AllowedTool, string> = {
  vlincta__web_search: "jw_search",
  vlincta__web_fetch: "jw_read_page",
  vlincta__current_time: "current_time",
  vlincta__calendar: "calendar",
};

const JW_HOSTS = new Set(["www.jw.org", "jw.org", "wol.jw.org"]);
const PROTOCOL_VERSION = "2025-06-18";
const RESULT_CHARS = 12_000;
// Vlincta's tool list rarely changes, and listing it costs 0.9–1.6 s; a short
// cache seldom survived between questions on a serverless instance.
const LIST_TTL_MS = 30 * 60_000;
const CALL_TIMEOUT_MS = 30_000;

type McpTool = { name: string; description?: string; inputSchema?: Record<string, unknown> };

export function toolsEnabled(): boolean {
  return ["true", "1", "yes"].includes((process.env.JW_TOOLS_ENABLED || "").trim().toLowerCase());
}

function mcpUrl(): string {
  return (process.env.VLINCTA_MCP_URL || "").trim() || "https://api.vlincta.com/mcp";
}

function mcpKey(): string {
  const key = (process.env.VLINCTA_MCP_API_KEY || "").trim() || setting("LLM_API_KEY");
  if (!key) throw new Error("VLINCTA_MCP_API_KEY or LLM_API_KEY must be set for Vlincta's tools");
  return key;
}

/** One JSON-RPC request to /mcp. Throws with Vlincta's own words on an error. */
export async function mcpRequest(method: string, params: Record<string, unknown>, name?: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${mcpKey()}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    "MCP-Protocol-Version": PROTOCOL_VERSION,
    "Mcp-Method": method,
  };
  if (name) headers["Mcp-Name"] = name;
  const res = await fetchImpl(mcpUrl(), {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  let body: { result?: Record<string, unknown>; error?: { message?: string; data?: { what_to_do?: string } } };
  try {
    body = await res.json();
  } catch {
    throw new Error(`Vlincta MCP ${method}: HTTP ${res.status}`);
  }
  if (body.error) {
    const hint = body.error.data?.what_to_do ? ` ${body.error.data.what_to_do}` : "";
    throw new Error(`Vlincta MCP ${method}: ${body.error.message ?? "error"}.${hint}`);
  }
  if (!res.ok || !body.result) throw new Error(`Vlincta MCP ${method}: HTTP ${res.status}`);
  return body.result;
}

/** True for an https URL on jw.org or wol.jw.org. */
export function isJwUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && JW_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** Keeps only search results whose URL is on jw.org or wol.jw.org, renumbered. */
export function keepJwResults(text: string): string {
  const blocks = text.split(/\n(?=\d+\.\s)/).map((b) => b.trim()).filter(Boolean);
  const kept = blocks.filter((b) => {
    const url = b.match(/https?:\/\/\S+/)?.[0];
    return Boolean(url && isJwUrl(url));
  });
  if (kept.length === 0) return "No results on jw.org or wol.jw.org.";
  return kept.map((b, i) => b.replace(/^\d+\./, `${i + 1}.`)).join("\n");
}

/** Scopes a search to jw.org and wol.jw.org. */
export function jwQuery(query: string): string {
  const q = query.replace(/\bsite:\S+/gi, "").replace(/\s+/g, " ").trim();
  return `${q} (site:jw.org OR site:wol.jw.org)`.slice(0, 400);
}

function textOf(result: Record<string, unknown>): string {
  const content = Array.isArray(result.content) ? (result.content as Array<{ type?: string; text?: string }>) : [];
  const text = content.filter((c) => c.type === "text" && c.text).map((c) => c.text).join("\n\n").trim();
  return text.length > RESULT_CHARS ? `${text.slice(0, RESULT_CHARS)}\n…(cut)` : text;
}

/** Checks and adjusts a call before it leaves; returns an error text to refuse it. */
export function prepareCall(name: AllowedTool, args: Record<string, unknown>): { args: Record<string, unknown> } | { refusal: string } {
  if (name === "vlincta__web_fetch") {
    const url = String(args.url ?? "");
    if (!isJwUrl(url)) return { refusal: "Only pages on https://www.jw.org and https://wol.jw.org can be read here." };
    return { args: { url } };
  }
  if (name === "vlincta__web_search") {
    const query = String(args.query ?? "").trim();
    if (!query) return { refusal: "A search needs words to search for." };
    const count = Math.min(10, Math.max(1, Number(args.count) || 5));
    return { args: { query: jwQuery(query), count } };
  }
  return { args };
}

export async function callTool(name: AllowedTool, args: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<string> {
  const prepared = prepareCall(name, args);
  if ("refusal" in prepared) return prepared.refusal;
  try {
    const result = await mcpRequest("tools/call", { name, arguments: prepared.args }, name, fetchImpl);
    if (result.resultType && result.resultType !== "complete") return "This tool asked for a confirmation, which this app does not give.";
    const text = textOf(result);
    if (result.isError) return text || "The tool reported an error.";
    return name === "vlincta__web_search" ? keepJwResults(text) : text || "No content.";
  } catch (err) {
    return err instanceof Error ? err.message : "The tool call failed.";
  }
}

let cache: { at: number; tools: McpTool[] } | null = null;

async function listAllowed(fetchImpl: typeof fetch): Promise<McpTool[]> {
  if (cache && Date.now() - cache.at < LIST_TTL_MS) return cache.tools;
  let result: Record<string, unknown>;
  try {
    result = await mcpRequest("tools/list", {}, undefined, fetchImpl);
  } catch (err) {
    // A failed refresh keeps the last list rather than dropping the tools.
    if (cache) return cache.tools;
    throw err;
  }
  const all = Array.isArray(result.tools) ? (result.tools as McpTool[]) : [];
  const tools = all.filter((t) => (ALLOWED_TOOLS as readonly string[]).includes(t.name));
  cache = { at: Date.now(), tools };
  return tools;
}

const DESCRIPTION_SUFFIX: Partial<Record<AllowedTool, string>> = {
  vlincta__web_search: " In this app the search is limited to jw.org and wol.jw.org.",
  vlincta__web_fetch: " In this app only https://www.jw.org and https://wol.jw.org pages can be read.",
};

/**
 * The allowed Vlincta tools as AI SDK tools, or none when the tools are off
 * or /mcp cannot be reached (the chat then answers without them).
 */
export async function vlinctaTools(fetchImpl: typeof fetch = fetch): Promise<Record<string, CoreTool>> {
  if (!toolsEnabled()) return {};
  let listed: McpTool[];
  try {
    listed = await listAllowed(fetchImpl);
  } catch (err) {
    console.warn("Vlincta tools unavailable:", err instanceof Error ? err.message : String(err));
    return {};
  }
  const tools: Record<string, CoreTool> = {};
  for (const t of listed) {
    const name = t.name as AllowedTool;
    tools[MODEL_TOOL_NAMES[name]] = tool({
      description: `${t.description ?? name}${DESCRIPTION_SUFFIX[name] ?? ""}`,
      parameters: jsonSchema<Record<string, unknown>>((t.inputSchema ?? { type: "object", properties: {} }) as Parameters<typeof jsonSchema>[0]),
      execute: async (args) => callTool(name, args, fetchImpl),
    });
  }
  return tools;
}

/** Tests only. */
export function resetToolCache(): void {
  cache = null;
}
