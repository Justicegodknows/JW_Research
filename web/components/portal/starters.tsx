"use client";
import { BookOpen, CalendarDays, HeartHandshake, ScrollText } from "lucide-react";

import { cn } from "@/lib/utils";
import { FOCUS_RING, TINT } from "@/lib/ui/tokens";

/*
 * The starters under the empty composer — docs/design-system/04-patterns.md#first-run-and-onboarding,
 * H-008. Four small cards for a person who has not typed yet: each seeds the
 * composer with the first words of a task and puts the caret after them. They
 * name what the product is for (a translation, a summary, a draft, a cost
 * question) and nothing a connector would have to be set up for. They are on
 * every empty chat; whether they should leave after a first turn is H-008's.
 */
export type Starter = { label: string; detail: string; Icon: typeof BookOpen; seed: string };

export const STARTERS: readonly Starter[] = [
  { label: "Explain a verse", detail: "with its context and cross-references", Icon: ScrollText, seed: "Explain the meaning of " },
  { label: "Research a topic", detail: "what the publications say", Icon: BookOpen, seed: "What do the publications say about " },
  { label: "Prepare a meeting", detail: "points for a talk or study", Icon: CalendarDays, seed: "Help me prepare points for a talk on " },
  { label: "Find encouragement", detail: "scriptures and articles", Icon: HeartHandshake, seed: "Find scriptures and articles that encourage someone who is " },
];

export function Starters({ onPick, className }: { onPick: (seed: string) => void; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4", className)} aria-label="Start with">
      {STARTERS.map(({ label, detail, Icon, seed }) => (
        <li key={label}>
          <button type="button" data-tilt onClick={() => onPick(seed)} className={cn("flex h-full w-full flex-col items-start gap-2 rounded-card border border-border bg-card p-3 text-left transition-colors motion-reduce:transition-none", TINT, FOCUS_RING)}>
            <Icon className="size-4 text-primary-text" aria-hidden />
            <span className="text-ui font-medium text-foreground">{label}</span>
            <span className="text-meta text-muted-foreground">{detail}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
