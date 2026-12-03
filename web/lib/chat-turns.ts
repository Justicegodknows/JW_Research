/*
 * With server-side tool steps (`maxSteps`), useChat (ai 4.0) keeps each step
 * as its own assistant message: the tool-call steps have no text, so they
 * showed as empty "JW Research" replies above the answer. One answer is one
 * turn: consecutive assistant messages merge into the last one, keeping its
 * id (the id the answer's sources are stored under) and the text of every
 * step that has any.
 */
type Step = { id: string; role: string; content: string };

export function mergeAssistantSteps<T extends Step>(list: T[]): T[] {
  const out: T[] = [];
  for (const m of list) {
    const prev = out[out.length - 1];
    if (m.role === "assistant" && prev?.role === "assistant") {
      const content = [prev.content, m.content]
        .filter((c) => c.trim().length > 0)
        .join("\n\n");
      out[out.length - 1] = { ...m, content };
    } else {
      out.push(m);
    }
  }
  return out;
}
