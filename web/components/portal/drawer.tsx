"use client";
import * as React from "react";
import { MessageCirclePlus, X } from "lucide-react";

import { ChatList } from "@/components/portal/chat-list";
import { InstallRow } from "@/components/pwa/install-row";
import { BrandMark } from "@/components/portal/ui/brand-mark";
import { Wordmark } from "@/components/ui/wordmark";
import { cn } from "@/lib/utils";
import { ENTER, FOCUS_RING, PANEL_ROW, PANEL_ROW_REST } from "@/lib/ui/tokens";

/*
 * The side bar on phones, ported from vlincta-AI (`src/components/portal/drawer.tsx`):
 * below `md`, the menu button in the header opens it over a scrim, at
 * min(20rem, 88vw). It holds "New chat" and the saved chats. Escape or the
 * scrim closes it, and focus returns to the menu button; opening a chat
 * closes it too.
 */
export function Drawer({ open, onClose, onNewChat, activeChatId, onOpenChat, onDeletedChat, returnFocusRef }: {
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  activeChatId: string | null;
  onOpenChat: (id: string) => void;
  onDeletedChat: (id: string) => void;
  returnFocusRef: React.RefObject<HTMLButtonElement>;
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const returnTo = returnFocusRef.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo?.focus();
    };
  }, [open, onClose, returnFocusRef]);

  if (!open) return null;

  return (
    <>
      <div className={cn("fixed inset-0 z-40 bg-scrim md:hidden", ENTER.scrim)} aria-hidden onClick={onClose} />
      <div id="portal-drawer" role="dialog" aria-modal="true" aria-label="Chats" className={cn("fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-sidebar pl-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-overlay md:hidden", ENTER.dialog)}>
        <div className="flex h-header shrink-0 items-center justify-between gap-2 px-3">
          <span className="flex items-center gap-2 px-1" aria-hidden>
            <BrandMark size={22} />
            <Wordmark width={70} decorative />
          </span>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className={cn("inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-active/60 hover:text-foreground", FOCUS_RING)}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <nav aria-label="Chat" className="shrink-0 px-2">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onClose();
              }}
              className={cn(PANEL_ROW, PANEL_ROW_REST, FOCUS_RING)}
            >
              <MessageCirclePlus className="size-4 shrink-0" aria-hidden />
              <span className="truncate">New chat</span>
            </button>
          </nav>
          <div className="mx-2 my-2 h-px bg-border" aria-hidden />
          <ChatList
            activeId={activeChatId}
            onOpen={(id) => {
              onOpenChat(id);
              onClose();
            }}
            onDeleted={onDeletedChat}
          />
        </div>
        <div className="shrink-0 px-2 pb-2 empty:hidden">
          <InstallRow />
        </div>
      </div>
    </>
  );
}
