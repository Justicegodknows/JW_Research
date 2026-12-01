// Settings for the single `production` environment (ENGINEERING_PLAN.md M10).
//
// Names are LLM_* / EMBED_* (decision D8). Until Vercel's Production
// variables are switched to the new names, each setting falls back to its old
// NVIDIA_* name and then to that name's old default, so merging this code
// does not change what production does. Remove `LEGACY` (and the defaults in
// it) once Vercel carries the new names: ENGINEERING_PLAN.md item 10.11.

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

/** The setting's value, its legacy name's value, or its legacy default. */
export function setting(name: string): string | undefined {
  const legacy = LEGACY[name];
  return read(name) ?? (legacy ? read(legacy.name) ?? legacy.fallback : undefined);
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
