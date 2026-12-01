"use client";
import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { readThemeMode, setThemeMode, type ThemeMode } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { FOCUS_RING, SEGMENT_OFF, SEGMENT_ON, SEGMENT_TRACK } from "@/lib/ui/tokens";

const MODES: { mode: ThemeMode; Icon: typeof Sun; label: string; compact: string }[] = [
  { mode: "light", Icon: Sun, label: "Light", compact: "Light theme" },
  { mode: "dark", Icon: Moon, label: "Dark", compact: "Dark theme" },
  { mode: "system", Icon: Monitor, label: "System", compact: "Use the device's theme" },
];

/*
 * Light / dark / system as a segmented control of three real buttons with
 * `aria-pressed` — docs/design-system/03-components.md#segmented-control: a
 * track on the segment surface, the chosen one a pill with the segment
 * shadow, the others in the tertiary tone. The mode is read in an effect, never during
 * render, so the server HTML and the first client paint agree; with nothing
 * stored it is System — the device decides (D-474)
 * (src/lib/theme.ts). On touch every segment keeps a 44 px box.
 */
export function ThemeToggle({ compact = false, className }: { compact?: boolean; className?: string }) {
  const [mode, setMode] = React.useState<ThemeMode>("system");
  React.useEffect(() => {
    setMode(readThemeMode());
  }, []);
  function choose(next: ThemeMode) {
    setThemeMode(next);
    setMode(next);
  }
  return (
    <div role="group" aria-label="Theme" className={cn(SEGMENT_TRACK, "h-11 sm:h-7", className)}>
      {MODES.map(({ mode: m, Icon, label, compact: compactLabel }) => {
        const on = m === mode;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={on}
            aria-label={compact ? compactLabel : undefined}
            title={compact ? compactLabel : undefined}
            onClick={() => choose(m)}
            className={cn(
              "inline-flex h-full items-center gap-1.5 text-small transition-colors motion-reduce:transition-none",
              compact ? "w-11 justify-center sm:w-8" : "px-3",
              on ? SEGMENT_ON : SEGMENT_OFF,
              FOCUS_RING,
            )}
          >
            <Icon className="size-4" aria-hidden />
            {compact ? null : <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
