"use client";
import * as React from "react";
import { MessageCirclePlus } from "lucide-react";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { ThemeToggle } from "@/components/portal/theme-toggle";
import { cn } from "@/lib/utils";
import { FOCUS_RING, ICON_BUTTON } from "@/lib/ui/tokens";

/*
 * The header bar, ported from vlincta-AI (`src/components/portal/command-bar.tsx`):
 * 52 px, a hairline below, the page title at 17 px on the left and the theme
 * control on the right. Below `md`, where the side bar is hidden, the brand
 * mark and a new-chat button take the side bar's place.
 */
export function CommandBar({ title, meta, onNewChat }: { title: string; meta?: string | null; onNewChat: () => void }) {
  return (
    <header className="flex h-header shrink-0 items-center justify-between gap-3 border-b border-border bg-background pl-2 pr-3 md:pl-6 md:pr-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex items-center md:hidden">
          <span className="flex min-h-11 items-center px-1" aria-hidden>
            <BrandMark size={22} />
          </span>
        </span>
        <h1 className="min-w-0 truncate text-lead font-medium text-foreground">{title}</h1>
        {meta ? <span className="hidden truncate text-meta text-muted-foreground sm:inline">{meta}</span> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" aria-label="New chat" title="New chat" onClick={onNewChat} className={cn(ICON_BUTTON, "inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden", FOCUS_RING)}>
          <MessageCirclePlus className="size-4" aria-hidden />
        </button>
        <ThemeToggle compact />
      </div>
    </header>
  );
}
