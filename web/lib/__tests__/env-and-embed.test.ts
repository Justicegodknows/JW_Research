import { createHash } from "crypto";

import { embedDimensions, embeddingEndpoints, embedQuery } from "../embed";
import {
  booleanSetting,
  llmPinHeaders,
  numberSetting,
  requireSetting,
  setting,
  usesNewNames,
} from "../env";
import { livePointId } from "../liveIngest";

const NAMES = [
  "LLM_URL",
  "NVIDIA_LLM_URL",
  "LLM_MODEL",
  "NVIDIA_MODEL",
  "EMBED_URL",
  "NVIDIA_EMBED_URL",
  "EMBED_MODEL",
  "NVIDIA_EMBED_MODEL",
  "EMBED_API_KEY",
  "NVIDIA_API_KEY",
  "EMBED_DIMENSIONS",
  "EMBED_TIMEOUT_MS",
  "LLM_USE_FALLBACK_MODEL",
  "LLM_API_KEY",
  "JW_TEST_UNKNOWN",
];

const saved: Record<string, string | undefined> = {};
const realFetch = global.fetch;

beforeEach(() => {
  for (const name of NAMES) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
});

afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
  global.fetch = realFetch;
});

const VLINCTA = "https://api.vlincta.com/openai/v1";

describe("settings", () => {
  it("prefers the new name over the legacy NVIDIA_* name", () => {
    process.env.LLM_URL = "https://new.example/v1";
    process.env.NVIDIA_LLM_URL = "https://old.example/v1";
    expect(setting("LLM_URL")).toBe("https://new.example/v1");
  });

  it("falls back to the legacy name, then its old default", () => {
    process.env.NVIDIA_MODEL = "legacy-model";
    expect(setting("LLM_MODEL")).toBe("legacy-model");
    delete process.env.NVIDIA_MODEL;
    expect(setting("LLM_MODEL")).toBe("qwen/qwen3.5-397b-a17b");
  });

  it("treats blank values as unset", () => {
    process.env.EMBED_API_KEY = "   ";
    expect(setting("EMBED_API_KEY")).toBeUndefined();
  });

  it("names the missing variable", () => {
    expect(() => requireSetting("EMBED_API_KEY")).toThrow("EMBED_API_KEY must be set");
    expect(() => requireSetting("JW_TEST_UNKNOWN")).toThrow("JW_TEST_UNKNOWN must be set");
  });

  it("parses numbers and booleans", () => {
    process.env.EMBED_URL = VLINCTA;
    process.env.LLM_URL = VLINCTA;
    process.env.EMBED_TIMEOUT_MS = "2500";
    expect(numberSetting("EMBED_TIMEOUT_MS")).toBe(2500);
    process.env.EMBED_TIMEOUT_MS = "soon";
    expect(numberSetting("EMBED_TIMEOUT_MS")).toBeUndefined();
    expect(booleanSetting("LLM_USE_FALLBACK_MODEL", false)).toBe(false);
    process.env.LLM_USE_FALLBACK_MODEL = "YES";
    expect(booleanSetting("LLM_USE_FALLBACK_MODEL", false)).toBe(true);
  });
});

describe("pinning the chat model at Vlincta", () => {
  beforeEach(() => {
    process.env.LLM_URL = "https://api.vlincta.example/openai/v1";
  });

  it("sends X-Vlincta-Pin for a named model when LLM_PIN_MODEL is on", () => {
    process.env.LLM_PIN_MODEL = "true";
    expect(llmPinHeaders("openai/gpt-oss-120b")).toEqual({ "X-Vlincta-Pin": "true" });
  });

  it("sends nothing when off, or for vlincta/auto, which cannot be pinned", () => {
    delete process.env.LLM_PIN_MODEL;
    expect(llmPinHeaders("openai/gpt-oss-120b")).toBeUndefined();
    process.env.LLM_PIN_MODEL = "true";
    expect(llmPinHeaders("vlincta/auto")).toBeUndefined();
  });

  it("is ignored until the LLM group uses its new names", () => {
    delete process.env.LLM_URL;
    process.env.LLM_PIN_MODEL = "true";
    expect(llmPinHeaders("openai/gpt-oss-120b")).toBeUndefined();
  });
});

describe("switching a group to the new names", () => {
  it("keeps the old key with the old URL until the new URL is set", () => {
    // Production today: NVIDIA_* settings plus the new Vlincta keys.
    process.env.NVIDIA_LLM_URL = "https://integrate.api.nvidia.com/v1";
    process.env.NVIDIA_EMBED_URL = "https://integrate.api.nvidia.com/v1";
    process.env.NVIDIA_API_KEY = "nvidia-key";
    process.env.LLM_API_KEY = "vlincta-key";
    process.env.EMBED_API_KEY = "vlincta-key";
    process.env.EMBED_DIMENSIONS = "1024";

    expect(usesNewNames("LLM")).toBe(false);
    expect(usesNewNames("EMBED")).toBe(false);
    expect(setting("LLM_URL")).toBe("https://integrate.api.nvidia.com/v1");
    expect(setting("LLM_API_KEY")).toBe("nvidia-key");
    expect(setting("EMBED_API_KEY")).toBe("nvidia-key");
    expect(embedDimensions()).toBeUndefined();
  });

  it("switches each group on its own URL", () => {
    process.env.NVIDIA_API_KEY = "nvidia-key";
    process.env.LLM_API_KEY = "vlincta-key";
    process.env.EMBED_API_KEY = "vlincta-key";
    process.env.LLM_URL = VLINCTA;

    expect(setting("LLM_URL")).toBe(VLINCTA);
    expect(setting("LLM_API_KEY")).toBe("vlincta-key");
    // LLM_MODEL has no default under the new names.
    expect(setting("LLM_MODEL")).toBeUndefined();
    // The embedding group has not switched yet.
    expect(setting("EMBED_API_KEY")).toBe("nvidia-key");
  });
});

describe("embedding request", () => {
  it("reads EMBED_DIMENSIONS as a positive integer", () => {
    process.env.EMBED_URL = VLINCTA;
    expect(embedDimensions()).toBeUndefined();
    process.env.EMBED_DIMENSIONS = "1024";
    expect(embedDimensions()).toBe(1024);
    process.env.EMBED_DIMENSIONS = "1.5";
    expect(() => embedDimensions()).toThrow("EMBED_DIMENSIONS");
  });

  it("tries the Vlincta base path shapes", () => {
    // The configured base first: a wrong first guess cost a 404 round trip.
    expect(embeddingEndpoints("https://api.vlincta.com/openai/v1/")).toEqual([
      "https://api.vlincta.com/openai/v1/embeddings",
      "https://api.vlincta.com/openai/embeddings",
    ]);
  });

  function setEmbedEnv() {
    process.env.EMBED_URL = VLINCTA;
    process.env.EMBED_MODEL = "openai/qwen3-embedding-8b";
    process.env.EMBED_API_KEY = "test-key";
  }

  it("sends dimensions and checks the returned length", async () => {
    setEmbedEnv();
    process.env.EMBED_DIMENSIONS = "4";
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return Response.json({ data: [{ index: 0, embedding: [0.1, 0.2, 0.3, 0.4] }] });
    }) as typeof fetch;

    await expect(embedQuery("hello")).resolves.toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(calls.map((c) => c.url)).toEqual(["https://api.vlincta.com/openai/v1/embeddings"]);
    expect(calls[0].body).toEqual({
      model: "openai/qwen3-embedding-8b",
      input: ["hello"],
      dimensions: 4,
    });
  });

  it("omits dimensions when unset", async () => {
    setEmbedEnv();
    let sent: Record<string, unknown> = {};
    global.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return Response.json({ data: [{ index: 0, embedding: [1, 2] }] });
    }) as typeof fetch;

    await embedQuery("hello");
    expect(sent).not.toHaveProperty("dimensions");
  });

  it("rejects a vector of the wrong width", async () => {
    setEmbedEnv();
    process.env.EMBED_DIMENSIONS = "1024";
    global.fetch = jest.fn(async () =>
      Response.json({ data: [{ index: 0, embedding: [1, 2, 3] }] }),
    ) as typeof fetch;

    await expect(embedQuery("hello")).rejects.toThrow(
      "Embedding has 3 dimensions; EMBED_DIMENSIONS is 1024",
    );
  });
});

describe("embedding retries", () => {
  function setEmbedEnv() {
    process.env.EMBED_URL = VLINCTA;
    process.env.EMBED_MODEL = "openai/qwen3-embedding-8b";
    process.env.EMBED_API_KEY = "test-key";
  }

  it("tries once more after a 504, then succeeds", async () => {
    setEmbedEnv();
    let n = 0;
    global.fetch = jest.fn(async () => {
      n += 1;
      return n === 1 ? new Response("gateway timeout", { status: 504 }) : Response.json({ data: [{ index: 0, embedding: [1, 2] }] });
    }) as typeof fetch;
    await expect(embedQuery("hello")).resolves.toEqual([1, 2]);
    expect(n).toBe(2);
  });

  it("tries once more after a dropped connection", async () => {
    setEmbedEnv();
    let n = 0;
    global.fetch = jest.fn(async () => {
      n += 1;
      if (n === 1) throw new TypeError("fetch failed");
      return Response.json({ data: [{ index: 0, embedding: [3] }] });
    }) as typeof fetch;
    await expect(embedQuery("hello")).resolves.toEqual([3]);
    expect(n).toBe(2);
  });

  it("does not retry a refusal such as 401", async () => {
    setEmbedEnv();
    let n = 0;
    global.fetch = jest.fn(async () => {
      n += 1;
      return new Response("bad key", { status: 401 });
    }) as typeof fetch;
    await expect(embedQuery("hello")).rejects.toThrow("Embedding request failed: 401");
    expect(n).toBe(1);
  });
});

describe("live ingest point ids", () => {
  const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it("is a deterministic UUIDv5 per url and chunk", () => {
    const a = livePointId("https://www.jw.org/en/library/", 0);
    expect(a).toMatch(UUID_V5);
    expect(livePointId("https://www.jw.org/en/library/", 0)).toBe(a);
    expect(livePointId("https://www.jw.org/en/library/", 1)).not.toBe(a);
    expect(livePointId("https://www.jw.org/en/bible-teachings/", 0)).not.toBe(a);
  });

  it("matches the RFC 9562 construction", () => {
    const ns = Buffer.from("3f0f8a526c1e5d0b9a432f6f1c7e0b84", "hex");
    const hash = createHash("sha1").update(ns).update("u#7").digest();
    const bytes = Buffer.from(hash.subarray(0, 16));
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    expect(livePointId("u", 7).replace(/-/g, "")).toBe(bytes.toString("hex"));
  });
});

describe("markdown links", () => {
  it("drops a 【url】 repeated after a link", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { dropBracketedUrls } = require("../markdown-text");
    const out = dropBracketedUrls("Watch it: [Video](https://www.jw.org/x)【https://www.jw.org/x】.");
    expect(out).toBe("Watch it: [Video](https://www.jw.org/x).");
  });
});
