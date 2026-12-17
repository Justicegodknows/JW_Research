"use client";
import * as React from "react";
import { BookOpen, PanelRight } from "lucide-react";

import type { Source } from "@/components/portal/chat/citation";
import { SourceList } from "@/components/portal/chat/message";
import { cn } from "@/lib/utils";
import { FOCUS_RING, GROUP_LABEL, ICON_BUTTON, META_TEXT } from "@/lib/ui/tokens";

/*
 * The right side panel, built on vlincta-AI's activity panel
 * (`src/components/portal/activity-panel.tsx`): 272 px on the sidebar surface
 * with a hairline on its left, from `lg` up; closed, a 56 px rail with one
 * button. It lists the sources of the latest answer.
 */
const TOGGLE = cn(ICON_BUTTON, "inline-flex shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-sidebar-active/60 hover:text-foreground", FOCUS_RING);

export function SourcesPanel({ sources }: { sources: Source[] }) {
  const [open, setOpen] = React.useState(true);

  if (!open) {
    return (
      <div className="hidden w-rail shrink-0 flex-col items-center gap-1 border-l border-border bg-sidebar pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-[calc(0.5rem+env(safe-area-inset-top))] lg:flex">
        <button type="button" aria-label={sources.length ? `Show sources: ${sources.length}` : "Show sources"} title="Show sources" aria-expanded={false} aria-controls="sources" onClick={() => setOpen(true)} className={TOGGLE}>
          <BookOpen className="size-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <aside id="sources" aria-label="Sources" className="relative hidden w-sidebar shrink-0 flex-col border-l border-border bg-sidebar pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:flex">
      <div className="flex h-header shrink-0 items-center justify-between gap-2 pl-4 pr-2">
        <h2 className={GROUP_LABEL}>Sources</h2>
        <button type="button" aria-label="Hide sources" title="Hide sources" aria-expanded aria-controls="sources" onClick={() => setOpen(false)} className={TOGGLE}>
          <PanelRight className="size-4" aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2 [overflow-wrap:anywhere]">
        {sources.length > 0 ? (
          <SourceList sources={sources} className="[&>h3]:sr-only" />
        ) : (
          <p className={cn(META_TEXT, "py-2")}>The sources of the latest answer show here, numbered as they are cited.</p>
        )}
      </div>
    </aside>
  );
}
