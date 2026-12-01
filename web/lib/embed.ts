// Embeds text using an OpenAI-compatible embeddings endpoint (Vlincta's
// gateway in production; NVIDIA NIM, TEI and vLLM speak the same protocol).
//
// This function is defensive about URL shapes because a common misconfig is
// setting EMBED_URL to include "/v1" while the server expects it, or setting
// it without "/v1" while the code assumes it.
//
// EMBED_DIMENSIONS, when set, is sent as `dimensions` and every returned
// vector must have exactly that length (decision D1: 1,024).
import { numberSetting, requireSetting } from "./env";

export function embedDimensions(): number | undefined {
  const dims = numberSetting("EMBED_DIMENSIONS");
  if (dims === undefined) return undefined;
  if (!Number.isInteger(dims) || dims <= 0) {
    throw new Error("EMBED_DIMENSIONS must be a positive integer");
  }
  return dims;
}

export function embeddingEndpoints(base: string): string[] {
  const trimmed = base.replace(/\/$/, "");
  const noV1Base = trimmed.replace(/\/v1$/, "");
  return Array.from(
    new Set([
      // Exact base shape + /embeddings first: the configured URL, e.g.
      // https://api.vlincta.com/openai/v1 (a wrong guess costs a 404 round trip).
      trimmed + "/embeddings",
      // Host + /v1/embeddings (OpenAI-compatible default)
      noV1Base + "/v1/embeddings",
      // Host + /embeddings (works for TEI and some hosted gateways)
      noV1Base + "/embeddings",
    ]),
  );
}

/** Statuses worth one more try: rate limits and gateway or provider timeouts. */
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

/**
 * Embeds one text. A timeout, dropped connection, rate limit or 5xx is tried
 * once more, so a
 * moment of congestion at the embedding provider does not fail the question.
 */
export async function embedQuery(text: string): Promise<number[]> {
  try {
    return await embedOnce(text);
  } catch (err) {
    if (err instanceof RetryableEmbedError) return embedOnce(text);
    throw err;
  }
}

class RetryableEmbedError extends Error {}

async function embedOnce(text: string): Promise<number[]> {
  const base = requireSetting("EMBED_URL");
  const model = requireSetting("EMBED_MODEL");
  const key = requireSetting("EMBED_API_KEY");
  const timeoutMs = numberSetting("EMBED_TIMEOUT_MS") ?? 25000;
  const dimensions = embedDimensions();

  const body: Record<string, unknown> = { model, input: [text] };
  if (dimensions !== undefined) body.dimensions = dimensions;

  // Try several endpoint shapes to avoid 404s due to base URL differences.
  const candidates = embeddingEndpoints(base);

  let lastError: string | null = null;
  for (const endpoint of candidates) {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const lower = message.toLowerCase();
      if (lower.includes("timeout") || lower.includes("abort")) {
        throw new RetryableEmbedError(
          "Embedding request timed out after " +
            timeoutMs +
            "ms (endpoint: " +
            endpoint +
            ")",
        );
      }
      // A dropped connection is worth one more try too.
      throw new RetryableEmbedError(
        "Embedding request transport failed: " +
          message +
          " (endpoint: " +
          endpoint +
          ")",
      );
    }

    if (res.ok) {
      const json = (await res.json()) as {
        data: Array<{ embedding: number[]; index: number }>;
      };
      if (!json.data || json.data.length === 0) {
        throw new Error("Embedding response missing data");
      }
      const sortedData = json.data.sort((a, b) => a.index - b.index);
      const vector = sortedData[0].embedding;
      if (dimensions !== undefined && vector.length !== dimensions) {
        throw new Error(
          `Embedding has ${vector.length} dimensions; EMBED_DIMENSIONS is ${dimensions}`,
        );
      }
      return vector;
    }

    const responseBody = await res.text();
    // If we got a 404, try the next candidate. Otherwise fail fast.
    if (res.status !== 404) {
      const ErrorType = RETRY_STATUSES.has(res.status) ? RetryableEmbedError : Error;
      throw new ErrorType(
        "Embedding request failed: " +
          res.status +
          " " +
          responseBody +
          " (endpoint: " +
          endpoint +
          ")",
      );
    }
    lastError = responseBody;
  }

  throw new Error(
    "Embedding request failed: 404 " +
      (lastError || "not found") +
      " (tried: " +
      candidates.join(", ") +
      ")",
  );
}
