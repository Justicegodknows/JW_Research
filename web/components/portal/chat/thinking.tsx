"use client";
import * as React from "react";

import { cn } from "@/lib/utils";
import { META_TEXT } from "@/lib/ui/tokens";

/*
 * Before the first token — docs/design-system/04-patterns.md#the-composer-and-the-stream,
 * step 5. A line that is true at that moment (*Choosing a model…*, then
 * *Waiting for <model> to answer…* once the `start` event names it). The mark
 * that shows Vlincta reasoning is the avatar's, turning beside it (D-686), so
 * the line draws none of its own. Nothing else: no step rail the stream
 * contract does not carry, no decoration.
 *
 * `aria-hidden` on purpose: the thread owns one polite live region that says
 * "Generating answer…" and "Answer ready" (thread.tsx), and a second status
 * node here would announce every answer twice.
 */
export type ThinkingProps = {
  /** True while the answer is pending. */
  thinking: boolean;
  /** The status line — words that are true at that moment. */
  label: string;
  className?: string;
};

export function Thinking({ thinking, label, className }: ThinkingProps) {
  return (
    <p className={cn(META_TEXT, "min-w-0", className)} data-thinking={thinking ? "true" : "false"} aria-hidden>
      {label}
    </p>
  );
}
