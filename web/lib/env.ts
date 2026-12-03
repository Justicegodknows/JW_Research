// Settings for the single `production` environment (ENGINEERING_PLAN.md M10).
//
// Names are LLM_* / EMBED_* (decision D8). Each group switches to its new names
// as a whole, and only once its URL is set under the new name (LLM_URL,
// EMBED_URL). Until then every setting in the group, API key included, is read
// from its old NVIDIA_* name and that name's old default, and new-only settings
// such as EMBED_DIMENSIONS are ignored. That way adding the new key alone never
// sends it to the old endpoint. Remove `LEGACY` (and the defaults in it) once
// Vercel carries the new names: ENGINEERING_PLAN.md item 10.11.

type Legacy = { name: string; fallback?: string };

const LEGACY: Record<string, Legacy> = {
  LLM_URL: { name: "NVIDIA_LLM_URL", fallback: "https://integrate.api.nvidia.com/v1" },
  LLM_API_KEY: { name: "NVIDIA_API_KEY" },
  LLM_MODEL: { name: "NVIDIA_MODEL", fallback: "qwen/qwen3.5-397b-a17b" },
  LLM_USE_FALLBACK_MODEL: { name: "NVIDIA_USE_FALLBACK_MODEL" },
  LLM_FALLBACK_MODEL: {
    name: "NVIDIA_FALLBACK_MODEL",
    fallback: "nvidia/nemotron-3-ultra-550b-a55b",
  },
  LLM_FALLBACK_ENABLE_THINKING: { name: "NVIDIA_FALLBACK_ENABLE_THINKING" },
  LLM_FALLBACK_REASONING_BUDGET: { name: "NVIDIA_FALLBACK_REASONING_BUDGET" },
  EMBED_URL: { name: "NVIDIA_EMBED_URL", fallback: "https://integrate.api.nvidia.com/v1" },
  EMBED_API_KEY: { name: "NVIDIA_API_KEY" },
  EMBED_MODEL: { name: "NVIDIA_EMBED_MODEL", fallback: "NV-Embed-QA" },
  EMBED_TIMEOUT_MS: { name: "NVIDIA_EMBED_TIMEOUT_MS" },
};

function read(name: string): string | undefined {
  const value = (process.env[name] || "").trim();
  return value ? value : undefined;
}

const GROUPS = ["LLM", "EMBED"] as const;

/** The LLM_ or EMBED_ group a setting belongs to, if any. */
function groupOf(name: string): (typeof GROUPS)[number] | undefined {
  return GROUPS.find((group) => name.startsWith(group + "_"));
}

/** True once the group's URL is set under its new name. */
export function usesNewNames(group: (typeof GROUPS)[number]): boolean {
  return read(group + "_URL") !== undefined;
}

/**
 * The setting's value. For an LLM_ or EMBED_ setting whose group has not
 * switched (see `usesNewNames`), the legacy name's value or legacy default.
 */
export function setting(name: string): string | undefined {
  const group = groupOf(name);
  if (group === undefined || usesNewNames(group)) {
    return read(name);
  }
  const legacy = LEGACY[name];
  return legacy ? read(legacy.name) ?? legacy.fallback : undefined;
}

/** Like `setting`, but throws naming the variable when nothing is set. */
export function requireSetting(name: string): string {
  const value = setting(name);
  if (value === undefined) {
    throw new Error(`${name} must be set`);
  }
  return value;
}

/** A finite number, or `undefined` when unset or not a number. */
export function numberSetting(name: string): number | undefined {
  const raw = setting(name);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** `true` for "true", "1" or "yes" (any case); `defaultValue` when unset. */
export function booleanSetting(name: string, defaultValue = false): boolean {
  const raw = setting(name);
  if (raw === undefined) return defaultValue;
  return ["true", "1", "yes"].includes(raw.toLowerCase());
}

/**
 * Headers that pin the chat model at Vlincta's gateway. Without them the
 * gateway routes every call itself, and a model name only sets its fallback
 * (vlincta-AI `pinned_model_for`, ADR 0047 D2): answers came from
 * gpt-oss-120b, gemma-4-26b or mistral-small-3.2 from call to call. With
 * LLM_PIN_MODEL=true and a named model, `X-Vlincta-Pin: true` makes the
 * gateway use exactly that model, with no fallback. Never sent for
 * `vlincta/auto`, which the gateway refuses to pin (400 pin_needs_a_model).
 */
export function llmPinHeaders(model: string): Record<string, string> | undefined {
  if (!booleanSetting("LLM_PIN_MODEL", false)) return undefined;
  const name = model.trim();
  if (!name || name === "vlincta/auto") return undefined;
  return { "X-Vlincta-Pin": "true" };
}
