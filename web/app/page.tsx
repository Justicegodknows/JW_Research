"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import { CircleAlert } from "lucide-react";

import { AiNotice } from "@/components/portal/ai-notice";
import { useSavedChats } from "@/components/portal/chat-list";
import type { Source } from "@/components/portal/chat/citation";
import { Composer, type ComposerDocument } from "@/components/portal/chat/composer";
import type { Turn } from "@/components/portal/chat/message";
import { Thread } from "@/components/portal/chat/thread";
import { CommandBar } from "@/components/portal/command-bar";
import { Drawer } from "@/components/portal/drawer";
import { Sidebar } from "@/components/portal/sidebar";
import { SourcesPanel } from "@/components/portal/sources-panel";
import { Starters } from "@/components/portal/starters";
import { BrandMark } from "@/components/portal/ui/brand-mark";
import { friendlyChatError } from "@/lib/chat-errors";
import { chatStore, type SavedMessage } from "@/lib/chat-store";
import { mergeAssistantSteps } from "@/lib/chat-turns";
import { cn } from "@/lib/utils";
import { CONTENT_COL, FOCUS_RING, HEADLINE } from "@/lib/ui/tokens";

/*
 * The chat screen, laid out as vlincta-AI's (`src/components/portal/portal-shell.tsx`
 * and `src/app/app/chat/chat-client.tsx`): side bar, header bar, the
 * conversation with the composer docked at the bottom, and a right-hand panel.
 * A new chat is the greeting, the composer and starter cards, centred.
 * The streaming logic is JW_Research's own: `/api/chat` through the AI SDK,
 * with each answer's sources read from the `x-jw-sources` header.
 *
 * Chats are saved in this browser (`lib/chat-store.ts`) and listed in the
 * side bar. A new chat gets an id when its first question is sent; it is
 * saved whenever its messages or sources change, but not merely by opening
 * it. The open chat's id is in the address (`?chat=`), so a reload reopens it.
 */

function chatUrl(id: string | null): string {
  return id ? `?chat=${encodeURIComponent(id)}` : window.location.pathname;
}

function newChatId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** A message with its text as a string (tool-call steps have none). */
function textOnly<T extends { content: unknown }>(m: T): T & { content: string } {
  return { ...m, content: typeof m.content === "string" ? m.content : "" };
}

type SourcesByMessageId = Record<string, Source[]>;
type ChatDocument = ComposerDocument & { text?: string; sent?: boolean };

const MAX_CHAT_DOCUMENTS = 3;
const MAX_DOCUMENT_BYTES = 4_000_000;

export default function ChatPage() {
  const [sourcesByMsg, setSourcesByMsg] = React.useState<SourcesByMessageId>({});
  const [uiError, setUiError] = React.useState<string | null>(null);
  const [lastSubmittedInput, setLastSubmittedInput] = React.useState("");
  const pendingSourcesRef = React.useRef<Source[] | null>(null);
  const [activeChatId, setActiveChatId] = React.useState<string | null>(null);
  // What was last saved (or loaded) for the open chat, so opening a chat
  // does not save it again and move it to the top of the list.
  const savedSignatureRef = React.useRef<string>("");
  const savedChats = useSavedChats();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  const closeDrawer = React.useCallback(() => setDrawerOpen(false), []);
  // Documents attached to the open chat: their text goes with every question
  // of the chat (not saved); each question shows the names first sent with it.
  const [documents, setDocuments] = React.useState<ChatDocument[]>([]);
  const [attachmentsByMsg, setAttachmentsByMsg] = React.useState<Record<string, string[]>>({});
  const pendingAttachmentsRef = React.useRef<string[] | null>(null);
  const readyDocuments = documents.filter((d) => d.status === "ready" && d.text).map((d) => ({ name: d.name, text: d.text as string }));

  const { messages, input, setInput, handleSubmit, append, reload, stop, isLoading, setMessages } = useChat({
    api: "/api/chat",
    streamProtocol: "data",
    body: { documents: readyDocuments },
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
      if (error?.message) console.warn("/api/chat failed:", error.message);
      setUiError(friendlyChatError(error?.message));
    },
  });

  const signature = (id: string | null, list: typeof messages, sources: SourcesByMessageId) =>
    `${id}|${list.length}|${list[list.length - 1]?.id ?? ""}|${list[list.length - 1]?.content.length ?? 0}|${Object.keys(sources).length}`;

  // Save the open chat once its answer has finished (or failed).
  React.useEffect(() => {
    if (isLoading || !activeChatId || messages.length === 0) return;
    const sig = signature(activeChatId, messages, sourcesByMsg);
    if (sig === savedSignatureRef.current) return;
    const saved: SavedMessage[] = mergeAssistantSteps(messages.filter((m) => m.role === "user" || m.role === "assistant").map(textOnly))
      .map((m) => ({
        id: m.id,
        role: m.role as SavedMessage["role"],
        content: typeof m.content === "string" ? m.content : "",
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
        ...(attachmentsByMsg[m.id] ? { attachments: attachmentsByMsg[m.id] } : {}),
      }));
    chatStore.save({ id: activeChatId, messages: saved, sources: sourcesByMsg });
    savedSignatureRef.current = sig;
  }, [isLoading, activeChatId, messages, sourcesByMsg, attachmentsByMsg]);

  // Tag the question just sent with the documents first sent with it.
  React.useEffect(() => {
    const names = pendingAttachmentsRef.current;
    if (!names) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    pendingAttachmentsRef.current = null;
    setAttachmentsByMsg((prev) => (prev[lastUser.id] ? prev : { ...prev, [lastUser.id]: names }));
  }, [messages]);

  const openChat = React.useCallback(
    (id: string) => {
      const chat = chatStore.get(id);
      if (!chat) return;
      stop();
      const loaded = chat.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt ? new Date(m.createdAt) : undefined,
      }));
      setMessages(loaded);
      setSourcesByMsg(chat.sources ?? {});
      setDocuments([]);
      setAttachmentsByMsg(Object.fromEntries(chat.messages.filter((m) => m.attachments?.length).map((m) => [m.id, m.attachments as string[]])));
      setActiveChatId(chat.id);
      setInput("");
      setUiError(null);
      setLastSubmittedInput("");
      savedSignatureRef.current = signature(chat.id, loaded as typeof messages, chat.sources ?? {});
      window.history.replaceState(null, "", chatUrl(chat.id));
    },
    [setInput, setMessages, stop],
  );

  // Reopen the chat named in the address, once, after the first render.
  React.useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("chat");
    if (id) openChat(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turns: Turn[] = React.useMemo(
    () =>
      mergeAssistantSteps(messages.filter((m) => m.role === "user" || m.role === "assistant").map(textOnly))
        .map((m) => ({
          id: m.id,
          role: m.role as Turn["role"],
          content: typeof m.content === "string" ? m.content : "",
          at: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
          sources: sourcesByMsg[m.id],
          attachments: attachmentsByMsg[m.id],
        })),
    [messages, sourcesByMsg, attachmentsByMsg],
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
    if (!activeChatId) {
      const id = newChatId();
      setActiveChatId(id);
      window.history.replaceState(null, "", chatUrl(id));
    }
    setUiError(null);
    setLastSubmittedInput(text);
    const newlySent = documents.filter((d) => d.status === "ready" && !d.sent);
    if (newlySent.length > 0) {
      pendingAttachmentsRef.current = newlySent.map((d) => d.name);
      setDocuments((prev) => prev.map((d) => (newlySent.some((n) => n.id === d.id) ? { ...d, sent: true } : d)));
    }
    handleSubmit();
  };

  const attach = (files: File[]) => {
    for (const file of files) {
      const id = newChatId();
      const kept = documents.filter((d) => d.status !== "error").length;
      if (kept >= MAX_CHAT_DOCUMENTS) {
        setDocuments((prev) => [...prev, { id, name: file.name, status: "error", error: `Up to ${MAX_CHAT_DOCUMENTS} documents per chat.` }]);
        continue;
      }
      if (file.size > MAX_DOCUMENT_BYTES) {
        setDocuments((prev) => [...prev, { id, name: file.name, status: "error", error: `Larger than ${MAX_DOCUMENT_BYTES / 1e6} MB.` }]);
        continue;
      }
      setDocuments((prev) => [...prev, { id, name: file.name, status: "reading" }]);
      const form = new FormData();
      form.append("file", file);
      void fetch("/api/extract", { method: "POST", body: form })
        .then(async (res) => {
          const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
          if (!res.ok || !body.text) throw new Error(body.error || "This file couldn't be read.");
          setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, status: "ready", text: body.text } : d)));
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : "This file couldn't be read.";
          setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, status: "error", error: message } : d)));
        });
    }
  };

  const removeDocument = (id: string) => setDocuments((prev) => prev.filter((d) => d.id !== id));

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
    setLastSubmittedInput("");
    setActiveChatId(null);
    setDocuments([]);
    setAttachmentsByMsg({});
    savedSignatureRef.current = "";
    window.history.replaceState(null, "", chatUrl(null));
  };

  const onDeletedChat = (id: string) => {
    if (id === activeChatId) newChat();
  };

  const activeTitle = activeChatId ? savedChats.find((c) => c.id === activeChatId)?.title : undefined;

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
      documents={documents}
      onAttach={attach}
      onRemoveDocument={removeDocument}
      footer={turns.length > 0 ? <AiNotice variant="composer" className="text-left" /> : null}
    />
  );

  return (
    <div className="flex h-dvh w-full overflow-clip bg-background pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-foreground">
      <Sidebar onNewChat={newChat} activeChatId={activeChatId} onOpenChat={openChat} onDeletedChat={onDeletedChat} />
      <Drawer open={drawerOpen} onClose={closeDrawer} onNewChat={newChat} activeChatId={activeChatId} onOpenChat={openChat} onDeletedChat={onDeletedChat} returnFocusRef={menuButtonRef} />
      <div className="flex min-w-0 flex-1 flex-col">
        <CommandBar title={turns.length > 0 ? activeTitle ?? "Chat" : "New chat"} meta="Grounded answers from JW Library" onNewChat={newChat} onOpenMenu={() => setDrawerOpen(true)} menuOpen={drawerOpen} menuButtonRef={menuButtonRef} />
        <main id="main" className="relative flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {turns.length === 0 ? (
              <div className={cn(CONTENT_COL, "flex flex-1 flex-col justify-center gap-6 overflow-y-auto pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8")}>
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
