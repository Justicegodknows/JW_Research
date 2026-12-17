"use client";
import * as React from "react";
import { MessageCirclePlus, PanelLeft } from "lucide-react";

import { ChatList } from "@/components/portal/chat-list";
import { InstallRow } from "@/components/pwa/install-row";
import { BrandMark } from "@/components/portal/ui/brand-mark";
import { Wordmark } from "@/components/ui/wordmark";
import { cn } from "@/lib/utils";
import { FOCUS_RING, PANEL_ROW, PANEL_ROW_REST, RAIL_ITEM, RAIL_ITEM_REST } from "@/lib/ui/tokens";

/*
 * The left side bar, ported from vlincta-AI (`src/components/portal/sidebar.tsx`
 * and `rail.tsx`): 272 px on the sidebar surface with a hairline on its right,
 * the brand row at header height, panel rows below; collapsed, a 56 px rail of
 * icons. Below "New chat" sits the list of saved chats (`chat-list.tsx`).
 * Hidden below `md`, as in Vlincta.
 */
const TOGGLE = cn("inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-sidebar-active/60 hover:text-foreground sm:size-control", FOCUS_RING);

export function Sidebar({ onNewChat, activeChatId, onOpenChat, onDeletedChat }: { onNewChat: () => void; activeChatId: string | null; onOpenChat: (id: string) => void; onDeletedChat: (id: string) => void }) {
  const [collapsed, setCollapsed] = React.useState(false);

  if (collapsed) {
    return (
      <nav aria-label="Side bar" className="hidden w-rail shrink-0 flex-col items-center gap-1 border-r border-border bg-sidebar pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-[calc(0.5rem+env(safe-area-inset-top))] md:flex">
        <button type="button" aria-label="Expand the side bar" title="Expand the side bar" aria-expanded={false} onClick={() => setCollapsed(false)} className={TOGGLE}>
          <PanelLeft className="size-4" aria-hidden />
        </button>
        <button type="button" aria-label="New chat" title="New chat" onClick={onNewChat} className={cn(RAIL_ITEM, RAIL_ITEM_REST, FOCUS_RING)}>
          <MessageCirclePlus className="size-4" aria-hidden />
        </button>
      </nav>
    );
  }

  return (
    <aside id="sidebar" aria-label="Side bar" className="relative hidden w-sidebar shrink-0 flex-col border-r border-border bg-sidebar pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] md:flex">
      <div className="flex h-header shrink-0 items-center justify-between gap-2 pl-3 pr-2">
        <button type="button" onClick={onNewChat} aria-label="JW Research, new chat" className={cn("flex items-center gap-2 rounded-lg px-1 py-1", FOCUS_RING)}>
          <BrandMark size={22} />
          <Wordmark width={70} decorative />
        </button>
        <button type="button" aria-label="Collapse the side bar" title="Collapse the side bar" aria-expanded aria-controls="sidebar" onClick={() => setCollapsed(true)} className={TOGGLE}>
          <PanelLeft className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <nav aria-label="Chat" className="shrink-0 px-2">
          <ul className="flex flex-col gap-0.5">
            <li>
              <button type="button" onClick={onNewChat} className={cn(PANEL_ROW, PANEL_ROW_REST, FOCUS_RING)}>
                <MessageCirclePlus className="size-4 shrink-0" aria-hidden />
                <span className="truncate">New chat</span>
              </button>
            </li>
          </ul>
        </nav>
        <div className="mx-2 my-2 h-px bg-border" aria-hidden />
        <ChatList activeId={activeChatId} onOpen={onOpenChat} onDeleted={onDeletedChat} />
      </div>
      <div className="shrink-0 px-2 pb-2 empty:hidden">
        <InstallRow />
      </div>
    </aside>
  );
}
