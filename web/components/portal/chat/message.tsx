"use client";
import * as React from "react";
import { ExternalLink, FileText } from "lucide-react";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { cn } from "@/lib/utils";
import { FOCUS_RING, TYPING_CARET } from "@/lib/ui/tokens";

import type { Source } from "./citation";
import { Markdown } from "./markdown";
import { MessageActions } from "./message-actions";
import { Thinking } from "./thinking";

/*
 * One turn of the conversation, ported from vlincta-AI's chat
 * (`src/components/portal/chat/message.tsx`): the user's words in a muted
 * bubble on the right; the assistant's answer on the left under a round brand
 * avatar, its name and an "AI-generated" pill, rendered as Markdown with a
 * typing caret while it streams. Classes are Vlincta's. JW_Research adds the
 * answer's sources (a numbered list under the answer below `lg`; the side
 * panel shows them from `lg` up). Vlincta's tools, confirmations, files,
 * reasoning, edit and model metadata are not ported.
 */

export type Turn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  at?: string;
  sources?: Source[];
  /** Names of documents first sent with this question. */
  attachments?: string[];
};

const LONG_MESSAGE_CHARS = 600;
export const META_PILL = "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-border px-2 text-[11px] font-medium leading-none text-muted-foreground";
const REVEAL = "opacity-100 transition-opacity motion-reduce:transition-none sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/message:opacity-100";

function useMountTransition(): string {
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  return cn("group/message transition-all duration-300 ease-out", "motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none", shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0");
}

function formatTime(at: string): string {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Timestamp({ at }: { at?: string }) {
  if (!at) return null;
  const text = formatTime(at);
  if (!text) return null;
  return (
    <time dateTime={at} title={text} className="text-xs text-muted-foreground opacity-0 transition-opacity max-sm:sr-only group-hover/message:opacity-100">
      {text}
    </time>
  );
}

/** The numbered source list, in the style of Vlincta's research sources. */
export function SourceList({ sources, className }: { sources: Source[]; className?: string }) {
  if (sources.length === 0) return null;
  return (
    <section aria-label="Sources" className={cn("flex flex-col gap-1.5", className)}>
      <h3 className="text-small font-medium text-foreground">Sources</h3>
      <ol className="flex flex-col gap-1">
        {sources.map((s) => (
          <li key={s.n} id={`source-${s.n}`} className="flex items-start gap-2 text-small">
            <span className="w-6 shrink-0 font-mono text-muted-foreground tabular-nums">{s.n}.</span>
            <span className="min-w-0">
              <a href={s.url} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-baseline gap-1 rounded text-foreground underline-offset-4 hover:underline", FOCUS_RING)}>
                <span className="min-w-0 break-words">{s.title || s.url}</span>
                <ExternalLink className="size-3.5 shrink-0 self-center text-muted-foreground" aria-hidden />
              </a>
              {s.publication ? <span className="block text-muted-foreground">{s.publication}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function UserTurn({ turn }: { turn: Turn }) {
  const wrapper = useMountTransition();
  const [expanded, setExpanded] = React.useState(false);
  const isLong = turn.content.length > LONG_MESSAGE_CHARS;
  return (
    <div className={cn(wrapper, "flex flex-col items-end")}>
      <span className="sr-only">You said:</span>
      {turn.attachments && turn.attachments.length > 0 ? (
        <div className="mb-2 flex max-w-[85%] flex-wrap justify-end gap-1.5 md:max-w-[75%]" aria-label="Attached documents">
          {turn.attachments.map((name, i) => (
            <span key={`${name}-${i}`} className="inline-flex h-11 max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-meta text-foreground sm:h-control">
              <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate" title={name}>
                {name}
              </span>
            </span>
          ))}
        </div>
      ) : null}
      <div className="max-w-[85%] whitespace-pre-wrap [word-break:break-word] rounded-2xl bg-muted px-3.5 py-2 text-body text-foreground md:max-w-[75%]">
        {isLong && !expanded ? `${turn.content.slice(0, LONG_MESSAGE_CHARS)}…` : turn.content}
        {isLong ? (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className={cn("mt-1.5 block rounded text-xs font-medium text-primary transition-opacity hover:opacity-80", FOCUS_RING)}>
            {expanded ? "Show less" : "Show more"}
          </button>
        ) : null}
      </div>
      <div className="mt-1.5 flex items-center gap-0.5">
        <Timestamp at={turn.at} />
        <MessageActions content={turn.content} className={REVEAL} />
      </div>
    </div>
  );
}

function AssistantTurn({ turn, streaming, onRegenerate }: { turn: Turn; streaming?: boolean; onRegenerate?: () => void }) {
  const wrapper = useMountTransition();
  // As in Vlincta: the mark spins from the send until the first token.
  const working = Boolean(streaming && !turn.content);
  return (
    <div className={cn(wrapper, "flex flex-col items-start")} aria-busy={streaming || undefined}>
      <span className="sr-only">JW Research said:</span>
      <div className="flex w-full gap-3">
        <span aria-hidden className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent">
          <BrandMark size={16} className={cn(working && "animate-spin motion-reduce:animate-none")} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 break-words text-meta font-medium text-foreground">JW Research</span>
            <span className={cn(META_PILL, "px-1.5")}>AI-generated</span>
            {turn.sources && turn.sources.length > 0 ? (
              <span className={cn(META_PILL, "px-1.5 tabular-nums")}>
                {turn.sources.length} {turn.sources.length === 1 ? "source" : "sources"}
              </span>
            ) : null}
          </div>

          {turn.content ? (
            <div className="min-w-0">
              <div className="text-body text-foreground">
                <Markdown sources={turn.sources}>{turn.content}</Markdown>
              </div>
              {streaming ? <i aria-hidden className={TYPING_CARET} /> : null}
            </div>
          ) : streaming ? (
            <Thinking thinking label="Searching the publications…" className="py-0.5" />
          ) : null}

          {!streaming && turn.sources && turn.sources.length > 0 ? (
            <SourceList sources={turn.sources} className="mt-4 lg:hidden" />
          ) : null}

          {!streaming && turn.content ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <Timestamp at={turn.at} />
              <MessageActions content={turn.content} onRegenerate={onRegenerate} className={REVEAL} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function Message({ turn, streaming, onRegenerate }: { turn: Turn; streaming?: boolean; onRegenerate?: () => void }) {
  return turn.role === "user" ? <UserTurn turn={turn} /> : <AssistantTurn turn={turn} streaming={streaming} onRegenerate={onRegenerate} />;
}

