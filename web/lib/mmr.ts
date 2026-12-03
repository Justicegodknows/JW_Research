import type { Chunk } from "./qdrant";

function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

function norm(a: number[]): number {
  return Math.sqrt(dot(a, a)) || 1;
}

function cosine(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  return dot(a, b) / (norm(a) * norm(b));
}

// Maximal Marginal Relevance re-rank.
// lambda close to 1 = favor relevance; close to 0 = favor diversity.
// Candidates from hybrid search (lib/knowledge/rag.ts) carry `fused`, their
// reciprocal-rank-fusion score; relevance is then that score scaled to (0, 1],
// so a chunk the keyword half found ranks as hybrid search placed it.
export function mmrRerank<T extends Chunk & { fused?: number }>(
  queryVec: number[],
  candidates: T[],
  k: number,
  lambda = 0.6
): T[] {
  const selected: T[] = [];
  const remaining = candidates.slice();
  const maxFused = Math.max(0, ...candidates.map((c) => c.fused ?? 0));
  const relevance = (c: T) => (maxFused > 0 && c.fused !== undefined ? c.fused / maxFused : cosine(queryVec, c.vector));

  while (selected.length < k && remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const c = remaining[i];
      const rel = relevance(c);
      let div = 0;
      for (const s of selected) {
        const sim = cosine(c.vector, s.vector);
        if (sim > div) div = sim;
      }
      const score = lambda * rel - (1 - lambda) * div;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    selected.push(remaining[bestIdx]);
    remaining.splice(bestIdx, 1);
  }

  return selected;
}
