"use client";
import { Download, Share } from "lucide-react";

import { cn } from "@/lib/utils";
import { FOCUS_RING, META_TEXT, PANEL_ROW, PANEL_ROW_REST } from "@/lib/ui/tokens";
import { useInstallOffer } from "@/lib/pwa/install";

/** The side bar's "Install app" row, or Safari's one-line hint; nothing when installed. */
export function InstallRow({ className }: { className?: string }) {
  const offer = useInstallOffer();
  if (!offer) return null;
  if (offer.kind === "prompt") {
    return (
      <button type="button" onClick={() => void offer.install()} className={cn(PANEL_ROW, PANEL_ROW_REST, FOCUS_RING, className)}>
        <Download className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Install app</span>
      </button>
    );
  }
  return (
    <p className={cn(META_TEXT, "flex items-center gap-2.5 px-2.5 py-2", className)}>
      <Share className="size-4 shrink-0" aria-hidden />
      <span>
        To install: Share <span aria-hidden>→</span>
        <span className="sr-only">, then</span> Add to Home Screen
      </span>
    </p>
  );
}
