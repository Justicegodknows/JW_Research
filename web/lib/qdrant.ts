export type Chunk = {
  id: string | number;
  score: number;
  text: string;
  title: string;
  publication: string;
  url: string;
  source?: string;
  sourceFile?: string;
  vector: number[];
};

const COLLECTION = process.env.QDRANT_COLLECTION || "jw_research";

/**
 * One REST call to Qdrant (`path` under the base URL, e.g.
 * `/collections/jw_graph/points/scroll`); returns `result`. Used by the
 * knowledge graph (lib/knowledge/kag.ts) and the collection checks.
 */
export async function qdrantRequest<T = unknown>(path: string, body?: Record<string, unknown>, method = body ? "POST" : "GET"): Promise<T> {
  const base = process.env.QDRANT_URL;
  if (!base) throw new Error("QDRANT_URL must be set");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.QDRANT_API_KEY) headers["api-key"] = process.env.QDRANT_API_KEY;
  const res = await fetch(base.replace(/\/$/, "") + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(Number(process.env.QDRANT_TIMEOUT_MS || "10000")),
  });
  if (!res.ok) throw new Error(`Qdrant ${path} failed with status ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return ((await res.json()) as { result: T }).result;
}

export async function qdrantSearch(
  vector: number[],
  topK: number,
  filter?: Record<string, unknown>,
): Promise<Chunk[]> {
  const base = process.env.QDRANT_URL;
  const timeoutMs = Number(process.env.QDRANT_TIMEOUT_MS || "10000");
  if (!base) {
    throw new Error("QDRANT_URL must be set");
  }

  const endpoint =
    base.replace(/\/$/, "") + "/collections/" + COLLECTION + "/points/search";

  const key = process.env.QDRANT_API_KEY;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (key) headers["api-key"] = key;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        vector,
        limit: topK,
        filter,
        with_payload: true,
        with_vector: true,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();
    if (lower.includes("timeout") || lower.includes("abort")) {
      throw new Error(
        "Qdrant search timed out after " +
          timeoutMs +
          "ms (endpoint: " +
          endpoint +
          ")",
      );
    }
    throw new Error(
      "Qdrant search transport failed: " +
        message +
        " (endpoint: " +
        endpoint +
        ")",
    );
  }

  if (!res.ok) {
    const body = await res.text();
    const trimmed = body.trimStart();
    const isHtml =
      trimmed.startsWith("<!") || trimmed.toLowerCase().startsWith("<html");
    const detail = isHtml
      ? `gateway/proxy error — the Qdrant host is unreachable (endpoint: ${endpoint})`
      : body.slice(0, 300);
    throw new Error(
      `Qdrant search failed with status ${res.status}: ${detail}`,
    );
  }

  const json = (await res.json()) as {
    result: Array<{
      id: string | number;
      score: number;
      payload?: Record<string, unknown>;
      vector?: number[] | { [k: string]: number[] };
    }>;
  };

  return (json.result || []).map((p) => {
    const payload = (p.payload || {}) as Record<string, unknown>;
    let vec: number[] = [];
    if (Array.isArray(p.vector)) vec = p.vector as number[];
    else if (p.vector && typeof p.vector === "object") {
      const first = Object.values(p.vector)[0];
      if (Array.isArray(first)) vec = first as number[];
    }
    return {
      id: p.id,
      score: p.score,
      text: String(payload.text || payload.content || ""),
      title: String(payload.title || "Untitled"),
      publication: String(payload.publication || payload.pub || ""),
      url: String(payload.url || ""),
      source: String(payload.source || "web"),
      sourceFile: String(payload.source_file || ""),
      vector: vec,
    };
  });
}
