"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import { CircleAlert } from "lucide-react";

import { AiNotice } from "@/components/portal/ai-notice";
import type { Source } from "@/components/portal/chat/citation";
import { Composer } from "@/components/portal/chat/composer";
import type { Turn } from "@/components/portal/chat/message";
import { Thread } from "@/components/portal/chat/thread";
import { CommandBar } from "@/components/portal/command-bar";
import { Sidebar } from "@/components/portal/sidebar";
import { SourcesPanel } from "@/components/portal/sources-panel";
import { Starters } from "@/components/portal/starters";
import { BrandMark } from "@/components/portal/ui/brand-mark";
import { cn } from "@/lib/utils";
import { CONTENT_COL, FOCUS_RING, HEADLINE } from "@/lib/ui/tokens";

/*
 * The chat screen, laid out as vlincta-AI's (`src/components/portal/portal-shell.tsx`
 * and `src/app/app/chat/chat-client.tsx`): side bar, header bar, the
 * conversation with the composer docked at the bottom, and a right-hand panel.
 * A new chat is the greeting, the composer and starter cards, centred.
 * The streaming logic is JW_Research's own: `/api/chat` through the AI SDK,
 * with each answer's sources read from the `x-jw-sources` header.
 */

type SourcesByMessageId = Record<string, Source[]>;

export default function ChatPage() {
  const [sourcesByMsg, setSourcesByMsg] = React.useState<SourcesByMessageId>({});
  const [uiError, setUiError] = React.useState<string | null>(null);
  const [lastSubmittedInput, setLastSubmittedInput] = React.useState("");
  const pendingSourcesRef = React.useRef<Source[] | null>(null);

  const { messages, input, setInput, handleSubmit, append, reload, stop, isLoading, setMessages } = useChat({
    api: "/api/chat",
    streamProtocol: "data",
    onResponse(response) {
      if (!response.ok) {
        pendingSourcesRef.current = null;
        setUiError("The answer could not be fetched. Try again in a moment.");
        return;
      }
      setUiError(null);
      const raw = response.headers.get("x-jw-sources");
      pendingSourcesRef.current = null;
      if (raw) {
        try {
          pendingSourcesRef.current = JSON.parse(decodeURIComponent(raw)) as Source[];
        } catch {
          pendingSourcesRef.current = null;
        }
      }
    },
    onFinish(message) {
      const sources = pendingSourcesRef.current;
      if (sources) {
        setSourcesByMsg((prev) => ({ ...prev, [message.id]: sources }));
        pendingSourcesRef.current = null;
      }
    },
    onError(error) {
      pendingSourcesRef.current = null;
      setUiError(error?.message || "The answer could not be fetched. Try again in a moment.");
    },
  });

  const turns: Turn[] = React.useMemo(
    () =>
      messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          id: m.id,
          role: m.role as Turn["role"],
          content: typeof m.content === "string" ? m.content : "",
          at: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
          sources: sourcesByMsg[m.id],
        })),
    [messages, sourcesByMsg],
  );

  // While the request is out, show the assistant's turn before its first token.
  const shownTurns: Turn[] =
    isLoading && turns[turns.length - 1]?.role === "user"
      ? [...turns, { id: "pending", role: "assistant", content: "" }]
      : turns;

  const latestSources = React.useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (turns[i].role === "assistant") return turns[i].sources ?? [];
    }
    return [];
  }, [turns]);

  const send = () => {
    const text = input.trim();
    if (!text || isLoading) return;
    setUiError(null);
    setLastSubmittedInput(text);
    handleSubmit();
  };

  const retry = () => {
    const text = lastSubmittedInput.trim();
    if (!text || isLoading) return;
    setUiError(null);
    // A failed request leaves the question as the last message: resend that
    // one rather than adding it a second time.
    if (messages[messages.length - 1]?.role === "user") void reload();
    else void append({ role: "user", content: text });
  };

  const regenerate = () => {
    if (isLoading) return;
    setUiError(null);
    void reload();
  };

  const newChat = () => {
    stop();
    setMessages([]);
    setSourcesByMsg({});
    setInput("");
    setUiError(null);
  };

  const errorCard = uiError ? (
    <div role="alert" className="mt-2 flex items-center gap-2 rounded-xl border border-destructive/40 px-3 py-2 text-meta">
      <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
      <span className="min-w-0 flex-1 text-foreground">{uiError}</span>
      {lastSubmittedInput ? (
        <button type="button" onClick={retry} disabled={isLoading} className={cn("inline-flex h-11 items-center rounded-lg px-3 text-meta font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40 sm:h-control-sm", FOCUS_RING)}>
          Retry
        </button>
      ) : null}
    </div>
  ) : null;

  const composer = (
    <Composer
      value={input}
      onChange={setInput}
      onSend={send}
      onStop={stop}
      streaming={isLoading}
      autoFocus
      footer={turns.length > 0 ? <AiNotice variant="composer" className="text-left" /> : null}
    />
  );

  return (
    <div className="flex h-dvh w-full overflow-clip bg-background text-foreground">
      <Sidebar onNewChat={newChat} />
      <div className="flex min-w-0 flex-1 flex-col">
        <CommandBar title={turns.length > 0 ? "Chat" : "New chat"} meta="Grounded answers from JW Library" onNewChat={newChat} />
        <main id="main" className="relative flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {turns.length === 0 ? (
              <div className={cn(CONTENT_COL, "flex flex-1 flex-col justify-center gap-6 overflow-y-auto py-8")}>
                <div className="flex justify-center" aria-hidden>
                  <BrandMark size={72} />
                </div>
                <h2 className={cn(HEADLINE, "text-center")}>What would you like to study today?</h2>
                {composer}
                {errorCard}
                <Starters onPick={(seed) => setInput(seed)} />
                <AiNotice variant="greeting" />
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <Thread turns={shownTurns} streaming={isLoading} onRegenerate={regenerate} footer={errorCard} />
                <div className="portal-safe-bottom shrink-0 bg-background px-4 pb-4 pt-2 sm:px-6 xl:px-10">{composer}</div>
              </div>
            )}
          </div>
          <SourcesPanel sources={latestSources} />
        </main>
      </div>
    </div>
  );
}
