import { createOpenAI } from "@ai-sdk/openai";
import {
  experimental_wrapLanguageModel,
  streamText,
  type CoreMessage,
} from "ai";
import { buildPromptArtifacts, todayNote, withKnowledge, type ChatMessage } from "@/lib/prompt-assembly";
import { accessCookieFrom, hasAccess } from "@/lib/access";
import { budgetedTokens, documentsForQuestion, type AttachedDocument } from "@/lib/knowledge/cag";
import { graphReady, queryGraphTool } from "@/lib/knowledge/kag";
import { searchLibraryTool } from "@/lib/knowledge/rag";
import { webFallbackEnabled } from "@/lib/knowledge/web";
import { toolsEnabled, vlinctaTools } from "@/lib/vlincta-mcp";
import {
  booleanSetting,
  llmPinHeaders,
  numberSetting,
  requireSetting,
} from "@/lib/env";

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED_METHODS = "POST, OPTIONS, GET";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": ALLOWED_METHODS,
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
} as const;

export async function GET() {
  return Response.json(
    {
      ok: true,
      route: "/api/chat",
      message: "Use POST with a JSON body containing messages.",
      allowedMethods: ["POST", "OPTIONS", "GET"],
    },
    {
      status: 200,
      headers: {
        Allow: ALLOWED_METHODS,
        ...CORS_HEADERS,
      },
    },
  );
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: ALLOWED_METHODS,
      ...CORS_HEADERS,
    },
  });
}

function isTimeoutLikeError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException) {
    return err.name === "TimeoutError" || err.name === "AbortError";
  }
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return (
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("abort") ||
    lower.includes("aborted")
  );
}

// Optional sampling settings: undefined when the env var is unset or empty,
// so the field is left out of the request. OpenAI-compatible gateways that
// refuse unknown fields by name (Vlincta's /openai/v1 refuses top_p,
// presence_penalty and frequency_penalty) then accept the call.
function readOptionalNumberEnv(name: string): number | undefined {
  const rawValue = (process.env[name] || "").trim();
  if (!rawValue) {
    return undefined;
  }

  const parsed = Number(rawValue);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function buildFallbackModel(
  provider: ReturnType<typeof createOpenAI>,
  fallbackModelId: string,
) {
  const enableThinking = booleanSetting("LLM_FALLBACK_ENABLE_THINKING", true);
  const reasoningBudget =
    numberSetting("LLM_FALLBACK_REASONING_BUDGET") ?? 16384;

  return experimental_wrapLanguageModel({
    model: provider(fallbackModelId),
    modelId: fallbackModelId,
    middleware: {
      transformParams: async ({ params }) => ({
        ...params,
        providerOptions: {
          openai: {
            chat_template_kwargs: {
              enable_thinking: enableThinking,
            },
            reasoning_budget: reasoningBudget,
          },
        },
      }),
    },
  });
}

const MAX_DOCUMENTS = 3;
const MAX_DOCUMENT_TEXT = 1_000_000;

/** Documents the browser sent with the question (components/portal/chat/composer.tsx). */
function attachedDocuments(raw: unknown): AttachedDocument[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((d): d is AttachedDocument => Boolean(d) && typeof d.name === "string" && typeof d.text === "string" && d.text.trim().length > 0)
    .slice(0, MAX_DOCUMENTS)
    .map((d) => ({ name: d.name.slice(0, 200), text: d.text.slice(0, MAX_DOCUMENT_TEXT) }));
}

function librarySearchEnabled(): boolean {
  return !["false", "0", "no"].includes((process.env.JW_LIBRARY_SEARCH || "").trim().toLowerCase());
}

export async function POST(req: Request) {
  // The proxy gate covers this route; checked here too, as Next's guide
  // advises not to rely on the proxy alone (lib/access.ts, D9).
  if (!(await hasAccess(accessCookieFrom(req.headers.get("cookie"))))) {
    return Response.json({ error: "Sign in to use JW Research." }, { status: 401, headers: { Allow: ALLOWED_METHODS } });
  }
  try {
    const body = (await req.json()) as { messages: ChatMessage[]; documents?: unknown };
    const messages = body.messages || [];

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) {
      return new Response("No user message", { status: 400 });
    }

    const preStreamTimeoutMs = Number(
      process.env.PRE_STREAM_TIMEOUT_MS || "25000",
    );
    const preStreamAbort = new AbortController();
    const preStreamTimer = setTimeout(
      () => preStreamAbort.abort(),
      preStreamTimeoutMs,
    );
    const documents = attachedDocuments(body.documents);

    // The model's tools (vlincta-AI's knowledge layers, lib/knowledge/):
    // Vlincta's jw.org tools through its MCP server, when JW_TOOLS_ENABLED is
    // on and /mcp answers (lib/vlincta-mcp.ts); search_library, searching the
    // index again (RAG), offered only when the indexed passages are weak;
    // query_graph, when the knowledge graph holds facts and JW_KAG_ENABLED is
    // on (KAG). Vlincta's tool list is fetched while retrieval runs.
    const webToolsPending = vlinctaTools();
    const graph = await graphReady();
    const assemble = (withWebTools: boolean) =>
      buildPromptArtifacts(lastUser.content, {
        tools: withWebTools,
        library: librarySearchEnabled(),
        graph,
        documents: documents.length > 0,
        webFallback: withWebTools && webFallbackEnabled(),
      });

    let artifacts: Awaited<ReturnType<typeof buildPromptArtifacts>>;
    let webTools: Awaited<typeof webToolsPending>;
    try {
      [artifacts, webTools] = await Promise.all([assemble(toolsEnabled()), webToolsPending]);
      // /mcp failed: build the prompt again without the tools it names.
      if (toolsEnabled() && Object.keys(webTools).length === 0) artifacts = await assemble(false);
    } finally {
      clearTimeout(preStreamTimer);
    }
    let { system } = artifacts;
    const { sources } = artifacts;
    const tools = {
      ...webTools,
      ...(artifacts.library ? { search_library: searchLibraryTool() } : {}),
      ...(graph ? { query_graph: queryGraphTool() } : {}),
    };
    const hasTools = Object.keys(tools).length > 0;

    system = withKnowledge(system, todayNote());

    // Attached documents: whole when they fit (CAG), else the passages that
    // match the question (RAG); lib/knowledge/cag.ts.
    if (documents.length > 0) {
      const requestTokens = budgetedTokens(system) + budgetedTokens(messages.map((m) => m.content).join("\n"));
      const { layer, block, tokens } = documentsForQuestion(documents, lastUser.content, requestTokens);
      console.info("/api/chat documents", { layer, tokens, count: documents.length });
      system = withKnowledge(system, block);
    }

    // Stream the answer from the OpenAI-compatible LLM endpoint (Vlincta's
    // gateway in production).
    const useFallback = booleanSetting("LLM_USE_FALLBACK_MODEL", false);
    const modelName = requireSetting(useFallback ? "LLM_FALLBACK_MODEL" : "LLM_MODEL");
    const provider = createOpenAI({
      baseURL: requireSetting("LLM_URL"),
      apiKey: requireSetting("LLM_API_KEY"),
      headers: llmPinHeaders(modelName),
    });

    const activeModel = useFallback ? buildFallbackModel(provider, modelName) : provider(modelName);

    // Tool-call steps of earlier answers come back as assistant messages
    // with no text; they carry nothing for the model.
    const coreMessages: CoreMessage[] = messages
      .filter((m) => m.role !== "assistant" || (m.content || "").trim())
      .map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const result = streamText({
      model: activeModel,
      system,
      messages: coreMessages,
      // 0.7: Vlincta's gateway routes vlincta/auto to several models; at 1.25
      // mistral-small-3.2-24b drifted into gibberish mid-answer (PROGRESS.md
      // 2026-12-03).
      temperature: Number(process.env.JW_CHAT_TEMPERATURE || "0.7"),
      // Sent only when set; the Vlincta gateway refuses these fields.
      topP: readOptionalNumberEnv("JW_CHAT_TOP_P"),
      topK: readOptionalNumberEnv("JW_CHAT_TOP_K"),
      maxTokens: 16384,
      presencePenalty: readOptionalNumberEnv("JW_CHAT_PRESENCE_PENALTY"),
      frequencyPenalty: readOptionalNumberEnv("JW_CHAT_FREQUENCY_PENALTY"),
      maxRetries: 0,
      abortSignal: req.signal,
      // With tools the model may search, read, then answer: at most 5 steps.
      ...(hasTools ? { tools, maxSteps: 5 } : {}),
    });

    void result.text
      .then((finalMessage) => {
        if (finalMessage.trim()) {
          console.info("/api/chat final assistant message assembled.", {
            chars: finalMessage.length,
          });
        }
      })
      .catch((finalErr) => {
        const message =
          finalErr instanceof Error ? finalErr.message : String(finalErr);
        console.warn(
          "/api/chat final assistant message capture failed:",
          message,
        );
      });

    const response = result.toDataStreamResponse({
      getErrorMessage: (error) => {
        const detail = error instanceof Error ? error.message : String(error);
        const timeout = isTimeoutLikeError(error);
        console.error("/api/chat stream error:", detail, error);
        return timeout
          ? "Upstream LLM timed out. Verify LLM_URL/LLM_MODEL and network reachability."
          : `LLM stream failed: ${detail}`;
      },
    });
    response.headers.set(
      "x-jw-sources",
      encodeURIComponent(JSON.stringify(sources)),
    );
    response.headers.set("Allow", ALLOWED_METHODS);
    response.headers.set(
      "Access-Control-Allow-Origin",
      CORS_HEADERS["Access-Control-Allow-Origin"],
    );
    response.headers.set(
      "Access-Control-Allow-Methods",
      CORS_HEADERS["Access-Control-Allow-Methods"],
    );
    response.headers.set(
      "Access-Control-Allow-Headers",
      CORS_HEADERS["Access-Control-Allow-Headers"],
    );
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    const timeout = isTimeoutLikeError(err);
    console.error("/api/chat failed:", message);
    return Response.json(
      {
        error: "Chat backend failed",
        detail: message,
        hint: timeout
          ? "Upstream service timeout. Verify EMBED_URL/EMBED_MODEL, QDRANT_URL, firewall allowlists, and timeout env vars."
          : "Verify EMBED_URL, EMBED_MODEL, QDRANT_URL, and related service availability.",
      },
      {
        status: timeout ? 504 : 500,
        headers: {
          Allow: ALLOWED_METHODS,
          ...CORS_HEADERS,
        },
      },
    );
  }
}
