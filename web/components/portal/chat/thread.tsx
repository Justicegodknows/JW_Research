"use client";
import * as React from "react";
import { ArrowDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { CONTENT_COL, FOCUS_RING } from "@/lib/ui/tokens";

import { Message, type Turn } from "./message";

/*
 * The scrolling conversation, ported from vlincta-AI
 * (`src/components/portal/chat/thread.tsx`): the 960 px content column, turns
 * 32 px apart, sticking to the bottom only while the reader is within 80 px
 * of it, a "Jump to latest" pill when they have scrolled up, a "still
 * generating" line after 12 s without a new token, and a polite live region
 * announcing the finished answer.
 */
const STICK_PX = 80;
const SLOW_STREAM_MS = 12_000;
const ANNOUNCE_CHARS = 400;

function liveMessageFor(turns: Turn[], streaming: boolean): string {
  if (streaming) return "Generating answer…";
  const last = turns[turns.length - 1];
  if (!last || last.role !== "assistant") return "";
  const text = last.content.trim();
  if (text.length === 0) return "";
  if (text.length <= ANNOUNCE_CHARS) return `Answer ready. ${text}`;
  return `Answer ready. ${text.slice(0, ANNOUNCE_CHARS)}… ${text.length - ANNOUNCE_CHARS} more characters in the message.`;
}

export function Thread({ turns, streaming, onRegenerate, footer }: { turns: Turn[]; streaming: boolean; onRegenerate?: () => void; footer?: React.ReactNode }) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const [atBottom, setAtBottom] = React.useState(true);
  const [slow, setSlow] = React.useState(false);
  const last = turns[turns.length - 1];
  const liveLength = streaming && last?.role === "assistant" ? last.content.length : 0;

  const onScroll = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
    stickRef.current = near;
    setAtBottom(near);
  }, []);

  const scrollToBottom = React.useCallback(() => {
    stickRef.current = true;
    setAtBottom(true);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [turns, streaming]);

  React.useEffect(() => {
    if (!streaming) return;
    const t = window.setTimeout(() => setSlow(true), SLOW_STREAM_MS);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [streaming, liveLength]);

  const liveMessage = React.useMemo(() => liveMessageFor(turns, streaming), [turns, streaming]);
  const lastAssistantIndex = turns.map((t) => t.role).lastIndexOf("assistant");

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto">
        <ol className={cn(CONTENT_COL, "flex flex-col gap-8 py-8")} aria-label="Conversation">
          {turns.map((turn, i) => {
            const isLast = i === turns.length - 1;
            return (
              <li key={turn.id}>
                <Message
                  turn={turn}
                  streaming={streaming && isLast && turn.role === "assistant"}
                  onRegenerate={!streaming && i === lastAssistantIndex ? onRegenerate : undefined}
                />
              </li>
            );
          })}
          {slow && streaming ? (
            <li className="list-none">
              <p className="text-center text-xs text-muted-foreground" role="status">
                Still generating — long answers can take a moment.
              </p>
            </li>
          ) : null}
          {footer ? <li className="list-none">{footer}</li> : null}
        </ol>
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {liveMessage}
        </div>
      </div>
      {!atBottom && turns.length > 0 ? (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Jump to latest"
          className={cn("absolute bottom-4 left-1/2 z-10 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-popover px-3 text-small font-medium text-muted-foreground shadow-overlay transition-colors motion-reduce:transition-none hover:text-foreground", FOCUS_RING)}
        >
          <ArrowDown className="size-4" aria-hidden />
          Jump to latest
        </button>
      ) : null}
    </div>
  );
}
