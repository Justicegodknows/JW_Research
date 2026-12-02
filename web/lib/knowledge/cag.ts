/*
 * CAG: attached documents placed whole in the system prompt, ported from
 * vlincta-AI's knowledge layer (packages/prompts/src/vlincta_prompts/
 * knowledge.py, packages/router/src/vlincta_router/knowledge.py).
 *
 * - The block is `<knowledge><file name="…">…</file></knowledge>`, files in a
 *   fixed order, so the same documents give the same bytes and an
 *   OpenAI-compatible provider can reuse its cached prefix. It goes before
 *   the per-question <context>, the one part of the system prompt that
 *   changes from question to question.
 * - Budget: estimated tokens × 1.15 (Vlincta's safety factor). The documents
 *   ride whole only if all of them fit JW_CAG_CEILING_TOKENS (default 64,000,
 *   Vlincta's ceiling) and, with the request, the model's window
 *   (JW_CHAT_CONTEXT_TOKENS, default 128,000). Never some of them, never
 *   cut: a turn that read half a document would not know which half it had
 *   not. Otherwise the layer is RAG: the passages that best match the
 *   question (lib/document-passages.ts).
 */
import { DOCUMENT_BUDGET_CHARS, selectPassages } from "../document-passages";
import { numberSetting } from "../env";

export type AttachedDocument = { name: string; text: string };
export type DocumentLayer = "cag" | "rag";

export const SAFETY_FACTOR = 1.15;
export const DEFAULT_CEILING_TOKENS = 64_000;
export const DEFAULT_CONTEXT_TOKENS = 128_000;

/** Vlincta's `budgeted`: tokens (≈ 4 characters each here) × 1.15, rounded up. */
export function budgetedTokens(text: string): number {
  return Math.ceil((text.length / 4) * SAFETY_FACTOR);
}

export function ceilingTokens(): number {
  return numberSetting("JW_CAG_CEILING_TOKENS") ?? DEFAULT_CEILING_TOKENS;
}

export function contextTokens(): number {
  return numberSetting("JW_CHAT_CONTEXT_TOKENS") ?? DEFAULT_CONTEXT_TOKENS;
}

function escapeAttr(value: string): string {
  return value.replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c] ?? c);
}

/** A document's text with any tag that could close our wrapper removed. */
function inert(text: string): string {
  return text.replace(/<\/?(knowledge|file|attached_documents|document|context)\b[^>]*>/gi, "");
}

/** Documents in a fixed order: by name, then by text. */
function ordered(documents: AttachedDocument[]): AttachedDocument[] {
  return [...documents].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
}

/** Vlincta's L2k block: every document whole. */
export function knowledgeBlock(documents: AttachedDocument[]): string {
  const files = ordered(documents).map((d) => `<file name="${escapeAttr(d.name)}">\n${inert(d.text)}\n</file>`);
  return `<knowledge>\n${files.join("\n")}\n</knowledge>`;
}

/**
 * Vlincta's selector, for attached documents: CAG when the whole block fits
 * the ceiling and, with the request, the model's window; RAG otherwise.
 */
export function chooseDocumentLayer(
  documents: AttachedDocument[],
  requestTokens: number,
  limits: { ceiling?: number; context?: number } = {},
): { layer: DocumentLayer; tokens: number } {
  const tokens = budgetedTokens(knowledgeBlock(documents));
  const ceiling = limits.ceiling ?? ceilingTokens();
  const context = limits.context ?? contextTokens();
  const fits = tokens > 0 && tokens <= ceiling && tokens + requestTokens <= context;
  return { layer: fits ? "cag" : "rag", tokens };
}

/** RAG over the documents: the passages that best match the question. */
export function passagesBlock(documents: AttachedDocument[], question: string): string {
  const budget = Math.floor(DOCUMENT_BUDGET_CHARS / documents.length);
  const files = ordered(documents).map((d) => {
    const { text, whole } = selectPassages(d.text, question, budget);
    const kind = whole ? "whole" : "excerpts relevant to the question";
    return `<file name="${escapeAttr(d.name)}" content="${kind}">\n${inert(text)}\n</file>`;
  });
  return `<knowledge>\n${files.join("\n")}\n</knowledge>`;
}

/** The documents for this question, as the layer the selector picks. */
export function documentsForQuestion(
  documents: AttachedDocument[],
  question: string,
  requestTokens: number,
  limits: { ceiling?: number; context?: number } = {},
): { layer: DocumentLayer; block: string; tokens: number } {
  const { layer, tokens } = chooseDocumentLayer(documents, requestTokens, limits);
  return { layer, tokens, block: layer === "cag" ? knowledgeBlock(documents) : passagesBlock(documents, question) };
}
