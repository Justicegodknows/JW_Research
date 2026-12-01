"use client";
import * as React from "react";
import { Ellipsis, Pencil, Search, Trash2, X } from "lucide-react";

import { chatStore, getServerChats, subscribeToChats, type ChatSummary } from "@/lib/chat-store";
import { cn } from "@/lib/utils";
import { CONTROL_H_SM, FOCUS_RING, ICON_BUTTON, SIDEBAR_ROW, SIDEBAR_ROW_ACTIVE, SIDEBAR_ROW_REST } from "@/lib/ui/tokens";

/*
 * Saved chats in the side bar, ported from vlincta-AI's history list
 * (`src/components/portal/panel.tsx` and `chat-row.tsx`): a "Chats" heading
 * with a search toggle, one row per chat (newest first) with a "⋯" menu on
 * hover, rename typed in place, and delete confirmed in place. Chats are kept
 * in this browser (`lib/chat-store.ts`); Vlincta's archive needs its server
 * and is not ported.
 */
const ROW_LINK = cn(SIDEBAR_ROW, "transition-colors motion-reduce:transition-none", FOCUS_RING);
const MENU_ITEM = cn(
  "flex min-h-11 w-full items-center gap-2 px-2.5 text-left text-ui text-foreground transition-colors hover:bg-muted sm:h-control sm:min-h-0",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
);
const ICON_BTN = cn(ICON_BUTTON, "inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-sidebar-active/60 hover:text-foreground", FOCUS_RING);

export function useSavedChats(): ChatSummary[] {
  return React.useSyncExternalStore(subscribeToChats, chatStore.list, getServerChats);
}

function ChatRow({ chat, active, onOpen, onDeleted }: { chat: ChatSummary; active: boolean; onOpen: (id: string) => void; onDeleted: (id: string) => void }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [renaming, setRenaming] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [draft, setDraft] = React.useState(chat.title);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const kebabRef = React.useRef<HTMLButtonElement>(null);

  // Close the menu on a click outside it or on Escape.
  React.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        kebabRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function commitRename() {
    setRenaming(false);
    if (draft.trim() && draft.trim() !== chat.title) chatStore.rename(chat.id, draft);
    else setDraft(chat.title);
  }

  if (renaming) {
    return (
      <div className="px-1">
        <input
          autoFocus
          value={draft}
          aria-label="Chat title"
          maxLength={120}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") {
              setDraft(chat.title);
              setRenaming(false);
            }
          }}
          className="h-11 w-full rounded-lg border border-ring bg-card px-2.5 text-ui text-foreground outline-none sm:h-control"
        />
      </div>
    );
  }

  if (confirming) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-2.5 py-2" role="group" aria-label={`Delete ${chat.title}`}>
        <p className="text-meta text-foreground">Delete this chat? It is removed from this browser.</p>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            autoFocus
            onClick={() => {
              chatStore.remove(chat.id);
              onDeleted(chat.id);
            }}
            className={cn(CONTROL_H_SM, "rounded-lg bg-destructive px-2.5 text-small font-medium text-destructive-foreground", FOCUS_RING)}
          >
            Delete
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={cn(CONTROL_H_SM, "rounded-lg border border-input bg-card px-2.5 text-small font-medium text-foreground", FOCUS_RING)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="group/row relative">
      <button type="button" onClick={() => onOpen(chat.id)} aria-current={active ? "page" : undefined} title={chat.title} className={cn(ROW_LINK, "max-sm:pr-12 sm:pr-8", active ? SIDEBAR_ROW_ACTIVE : SIDEBAR_ROW_REST)}>
        <span className="min-w-0 flex-1 truncate text-left">{chat.title}</span>
      </button>
      <button
        ref={kebabRef}
        type="button"
        aria-label={`Options for ${chat.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
        className={cn(
          "absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground transition-colors hover:text-foreground sm:size-6",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          menuOpen ? "opacity-100" : "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 max-sm:opacity-100",
        )}
      >
        <Ellipsis className="size-4" aria-hidden />
      </button>
      {menuOpen ? (
        <div role="menu" aria-label={`Options for ${chat.title}`} className="enter-popover absolute right-1 top-8 z-30 w-56 overflow-hidden rounded-card border border-border bg-popover py-1 shadow-overlay">
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setMenuOpen(false);
              setDraft(chat.title);
              setRenaming(true);
            }}
            className={MENU_ITEM}
          >
            <Pencil className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            Rename
          </button>
          <div role="separator" className="my-1 h-px bg-border/60" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              setConfirming(true);
            }}
            className={cn(MENU_ITEM, "text-destructive hover:bg-destructive/10")}
          >
            <Trash2 className="size-3.5 shrink-0" aria-hidden />
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ChatList({ activeId, onOpen, onDeleted }: { activeId: string | null; onOpen: (id: string) => void; onDeleted: (id: string) => void }) {
  const chats = useSavedChats();
  const [searching, setSearching] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats;

  function closeSearch() {
    setSearching(false);
    setQuery("");
  }

  return (
    <div className="flex shrink-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <h2 className="min-w-0 flex-1 truncate text-ui font-medium text-foreground">Chats</h2>
        {chats.length > 0 ? (
          <button type="button" aria-label="Search chats" aria-pressed={searching} onClick={() => (searching ? closeSearch() : setSearching(true))} className={cn(ICON_BTN, searching && "text-foreground")}>
            <Search className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {searching ? (
        <div className="shrink-0 px-3 pt-2">
          <label htmlFor="chat-search" className="sr-only">
            Search chats
          </label>
          <div className="relative">
            <input
              id="chat-search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") closeSearch();
              }}
              placeholder="Search chats"
              className="h-11 w-full rounded-lg border border-input bg-card pl-3 pr-9 text-ui text-foreground placeholder:text-tertiary sm:h-control"
            />
            <button type="button" aria-label="Close search" onClick={closeSearch} className={cn("absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground sm:size-7", FOCUS_RING)}>
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
      <nav aria-label="Saved chats" className="px-2 py-2">
        {chats.length === 0 ? (
          <p className="px-2.5 py-2 text-meta text-tertiary">Your chats are saved here, in this browser.</p>
        ) : shown.length === 0 ? (
          <p className="px-2.5 py-2 text-meta text-muted-foreground">No chat matches “{query.trim()}”.</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {shown.map((chat) => (
              <li key={chat.id}>
                <ChatRow chat={chat} active={chat.id === activeId} onOpen={onOpen} onDeleted={onDeleted} />
              </li>
            ))}
          </ul>
        )}
      </nav>
    </div>
  );
}
