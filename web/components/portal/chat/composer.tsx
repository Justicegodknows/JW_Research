"use client";
import * as React from "react";
import { ArrowUp, FileText, LoaderCircle, Paperclip, Square, X } from "lucide-react";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { cn } from "@/lib/utils";
import { COMPOSER_COL, CTA, FOCUS_RING, TOOL_BUTTON } from "@/lib/ui/tokens";

/*
 * The message box, ported from vlincta-AI
 * (`src/components/portal/chat/composer.tsx`): a card on the card surface with
 * the card shadow, a textarea that grows with its content up to 288 px, and a
 * toolbar whose right end holds the send button — a stop button in its place
 * while an answer streams. Enter sends, Shift+Enter adds a line, Escape stops.
 * Where Vlincta's toolbar has its model picker, a static chip names what
 * answers here. The paperclip attaches documents (PDF, EPUB, Word, text) to
 * the chat, shown as chips above the text as in Vlincta. Projects, think,
 * run-it, video and voice are not ported.
 */
const REMOVE_BUTTON = cn("relative inline-flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-background hover:text-foreground", "after:absolute after:-inset-[14px] after:content-[''] sm:after:hidden", FOCUS_RING);
export const DOCUMENT_ACCEPT = ".pdf,.epub,.docx,.txt,.md";

export type ComposerDocument = { id: string; name: string; status: "reading" | "ready" | "error"; error?: string };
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
  documents?: ComposerDocument[];
  onAttach?: (files: File[]) => void;
  onRemoveDocument?: (id: string) => void;
};

export function Composer({ value, onChange, onSend, onStop, streaming, placeholder = "Ask anything about the publications.", autoFocus, footer, className, documents = [], onAttach, onRemoveDocument }: ComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const hintId = React.useId();
  const reading = documents.some((d) => d.status === "reading");
  const sendable = value.trim().length > 0 && !streaming && !reading;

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
        {onAttach ? (
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={DOCUMENT_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length > 0) onAttach(files);
            }}
          />
        ) : null}
        {documents.length > 0 ? (
          <ul className="flex flex-wrap gap-2 px-4 pt-3" aria-label="Attached documents">
            {documents.map((d) => (
              <li
                key={d.id}
                className={cn(
                  "inline-flex max-w-full items-center gap-1.5 rounded-lg border py-1.5 pl-2 pr-1.5 text-small text-foreground",
                  d.status === "error" ? "border-destructive/30 bg-destructive/[0.06]" : "border-border bg-muted",
                )}
              >
                {d.status === "reading" ? (
                  <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
                ) : (
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span className="max-w-[12rem] truncate" title={d.name}>
                  {d.name}
                </span>
                {d.status === "reading" ? <span className="text-muted-foreground">Reading…</span> : null}
                {d.status === "error" ? (
                  <span role="alert" className="max-w-[16rem] whitespace-normal text-foreground">
                    {d.error}
                  </span>
                ) : null}
                {onRemoveDocument ? (
                  <button type="button" aria-label={`Remove ${d.name}`} onClick={() => onRemoveDocument(d.id)} className={REMOVE_BUTTON}>
                    <X className="size-3" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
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
          {onAttach ? (
            <button type="button" aria-label="Attach documents" title="Attach documents (PDF, EPUB, Word or text, up to 4 MB)" onClick={() => fileInputRef.current?.click()} className={TOOL_BUTTON}>
              <Paperclip className="size-4" aria-hidden />
            </button>
          ) : null}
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
