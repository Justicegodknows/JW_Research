"use client";
import * as React from "react";
import { Check, Copy, RefreshCw } from "lucide-react";

import { copyText } from "@/lib/copy-text";
import { cn } from "@/lib/utils";
import { FOCUS_RING, ICON_BUTTON } from "@/lib/ui/tokens";

/*
 * Copy and Regenerate under a turn, in vlincta-AI's icon-button style
 * (`src/components/portal/chat/message-actions.tsx`): 44 px on touch, the
 * control height from `sm`, muted until hovered. Vlincta's model menu,
 * voice-out and edit are not ported.
 */
function ActionButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn("inline-flex items-center justify-center rounded-lg transition-colors hover:bg-muted hover:text-foreground", ICON_BUTTON, FOCUS_RING, active ? "text-primary" : "text-muted-foreground")}
    >
      {children}
    </button>
  );
}

export function MessageActions({ content, onRegenerate, className }: { content: string; onRegenerate?: () => void; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      {content ? (
        <ActionButton
          label={copied ? "Copied" : "Copy"}
          active={copied}
          onClick={() => {
            void copyText(content).then((ok) => setCopied(Boolean(ok)));
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </ActionButton>
      ) : null}
      {onRegenerate ? (
        <ActionButton label="Regenerate" onClick={onRegenerate}>
          <RefreshCw className="size-4" aria-hidden />
        </ActionButton>
      ) : null}
    </div>
  );
}
