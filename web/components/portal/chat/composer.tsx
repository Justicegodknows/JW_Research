"use client";
import * as React from "react";
import { ArrowUp, Square } from "lucide-react";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { cn } from "@/lib/utils";
import { COMPOSER_COL, CTA, FOCUS_RING } from "@/lib/ui/tokens";

/*
 * The message box, ported from vlincta-AI
 * (`src/components/portal/chat/composer.tsx`): a card on the card surface with
 * the card shadow, a textarea that grows with its content up to 288 px, and a
 * toolbar whose right end holds the send button — a stop button in its place
 * while an answer streams. Enter sends, Shift+Enter adds a line, Escape stops.
 * Where Vlincta's toolbar has its model picker, a static chip names what
 * answers here. Attachments, projects, think, run-it, video and voice are not
 * ported.
 */
const SEND_BUTTON = cn("inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity motion-reduce:transition-none sm:size-control-lg", CTA, FOCUS_RING);
const SOURCE_CHIP = "inline-flex h-11 max-w-[24rem] items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-meta font-medium text-foreground sm:h-control";

export type ComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  footer?: React.ReactNode;
  className?: string;
};

export function Composer({ value, onChange, onSend, onStop, streaming, placeholder = "Ask anything about the publications.", autoFocus, footer, className }: ComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const hintId = React.useId();
  const sendable = value.trim().length > 0 && !streaming;

  // Fallback for browsers without `field-sizing: content` — same cap as the CSS.
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 288)}px`;
  }, [value]);

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (sendable) onSend();
    } else if (e.key === "Escape" && streaming) {
      e.preventDefault();
      onStop();
    }
  }

  return (
    <div className={cn(COMPOSER_COL, "relative", className)}>
      <div className="relative flex flex-col rounded-card bg-card shadow-card">
        <div className="relative px-4 pt-3.5">
          <label htmlFor="prompt" className="sr-only">
            Message
          </label>
          <textarea
            ref={textareaRef}
            id="prompt"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-describedby={hintId}
            className="portal-composer-input block max-h-72 min-h-[22px] w-full resize-none bg-transparent text-body text-foreground outline-none placeholder:text-tertiary"
          />
          <p id={hintId} className="sr-only">
            Enter sends; Shift and Enter adds a new line; Escape stops an answer.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 px-2 pb-2 pt-1.5">
          <div className="ml-auto flex min-w-0 shrink items-center gap-1.5">
            <span className={SOURCE_CHIP} title="Answers come from the indexed JW publications">
              <BrandMark size={14} />
              <span className="truncate">JW publications</span>
            </span>
            {streaming ? (
              <button type="button" aria-label="Stop generating" onClick={onStop} className={SEND_BUTTON}>
                <Square className="size-3.5 fill-current" aria-hidden />
              </button>
            ) : (
              <button type="submit" aria-label="Send" disabled={!sendable} onClick={onSend} className={cn(SEND_BUTTON, sendable ? "opacity-100" : "opacity-40")}>
                <ArrowUp className="size-4" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-4 px-1 pt-2 text-meta text-muted-foreground">
        <div className="min-w-0">{footer}</div>
        <span aria-hidden className="ml-auto hidden shrink-0 text-tertiary sm:inline">
          Enter to send
        </span>
      </div>
    </div>
  );
}
