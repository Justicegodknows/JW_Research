"use client";
import * as React from "react";

import { cn } from "@/lib/utils";
import { FOCUS_RING, OVERLAY } from "@/lib/ui/tokens";

/** A retrieved source, as `/api/chat` sends it in the `x-jw-sources` header. */
export type Source = {
  n: number;
  title: string;
  publication: string;
  url: string;
  score?: number;
};

/**
 * An inline `[n]` citation. Vlincta's chat has no citations, so this uses its
 * META_PILL shape (11px, rounded-full, hairline border) at superscript size,
 * and its OVERLAY card for the source on hover or keyboard focus.
 */
export function Citation({ source }: { source: Source }) {
  const tooltipId = React.useId();
  return (
    <span className="group/cite relative mx-0.5 inline-flex align-[0.15em]">
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={tooltipId}
        className={cn(
          "inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-border bg-card px-1 text-[11px] font-medium leading-none text-muted-foreground no-underline tabular-nums transition-colors hover:border-primary hover:text-primary-text motion-reduce:transition-none",
          FOCUS_RING,
        )}
      >
        {source.n}
      </a>
      <span
        id={tooltipId}
        role="tooltip"
        className={cn(
          OVERLAY,
          "pointer-events-none absolute left-1/2 top-full z-20 mt-2 w-72 -translate-x-1/2 p-3 text-left opacity-0 transition-opacity duration-150 group-hover/cite:opacity-100 group-focus-within/cite:opacity-100 motion-reduce:transition-none",
        )}
      >
        <span className="block text-meta font-medium text-foreground line-clamp-2">
          {source.title || "Untitled source"}
        </span>
        {source.publication ? (
          <span className="mt-1 block text-small text-muted-foreground line-clamp-2">{source.publication}</span>
        ) : null}
        <span className="mt-1 block truncate text-small text-tertiary">{source.url}</span>
      </span>
    </span>
  );
}
