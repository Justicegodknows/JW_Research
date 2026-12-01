/*
 * The design system's class strings (ADR 0054; docs/design-system/02-foundations.md,
 * 03-components.md). A component composes a name from here instead of copying a
 * number, so the scale changes in one place — the token file — and every
 * surface follows. The raw Tailwind keys (`h-control`, `w-rail`, `text-meta`, …)
 * are minted in src/app/globals.css from the generated theme.
 *
 * The recurring shape is `h-11 sm:h-<desktop>`: 44 px on touch is an
 * accessibility promise (AC 4.7), not a style choice, and nothing here lowers it.
 */

/** The focus ring on every control: 2 px `ring`, 1 px offset in the page colour. `ring-offset-background` is load-bearing in dark mode. */
export const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background";

/* ------------------------------------------------------------------ heights */

/** Button, input, row — 44 px touch, 36 desktop. */
export const CONTROL_H = "h-11 sm:h-control";
/** Small control, segment, chip — 44 touch, 30 desktop. */
export const CONTROL_H_SM = "h-11 sm:h-control-sm";
/** The composer's send and a form's primary action — 44 touch, 40 desktop. */
export const INPUT_H = "h-11 sm:h-control-lg";
/** Icon-only button — 44 touch, 36 desktop. */
export const ICON_BUTTON = "size-11 sm:size-control";
/** Tab / segment — 44 touch, 30 desktop. */
export const TAB_H = "h-11 sm:h-tab";
/** A list or navigation row: grows on touch when its label wraps, fixed from `sm`. */
export const ROW_H = "min-h-11 sm:h-control sm:min-h-0";

/* ------------------------------------------------------------------ type */

/** A page's title at the top of its content. */
export const PAGE_TITLE = "text-h2 font-semibold tracking-tight text-foreground";
/** A heading inside a page. */
export const SECTION_HEADING = "text-h3 font-semibold text-foreground";
/** The empty chat's one line. */
export const HEADLINE = "text-h1 font-semibold tracking-tight text-foreground";
/** Secondary line: meta, dates, descriptions — still readable (AA). */
export const META_TEXT = "text-meta text-muted-foreground";
/** The one number a tile is built around. */
export const STAT_FIGURE = "text-display font-semibold tabular-nums tracking-tight";
/** A group label above a list. */
export const GROUP_LABEL = "text-meta font-medium text-muted-foreground";
/** A button's label. */
export const BUTTON_LABEL = "text-ui font-medium";

/* ------------------------------------------------------------------ layout and surfaces */

/** The gutters every page shares. */
export const PAGE_GUTTER = "px-4 sm:px-6 xl:px-10";
/** The content of every non-chat page: a column centred in what the side bars leave, filling it when less than `max-w-content` is free (D-618); a long word or URL of any length wraps instead of pushing the page sideways (D-614). */
export const CONTENT_COL = `mx-auto w-full min-w-0 max-w-content ${PAGE_GUTTER} [overflow-wrap:anywhere]`;
/** The same with no maximum, for a page whose content needs the width: the calendar's week (D-618). */
export const CONTENT_COL_WIDE = `w-full min-w-0 ${PAGE_GUTTER} [overflow-wrap:anywhere]`;
/** The composer's column: the same centred column as the thread above it (D-618). */
export const COMPOSER_COL = "mx-auto w-full min-w-0 max-w-content";
/** A card grid that fits as many columns as the width holds, whatever the screen (D-614). */
export const CARD_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4";
/** A resting surface: card colour, the card radius, 16 px inset, the card shadow. Cards never nest. */
export const CARD = "rounded-card bg-card p-4 shadow-card";
/** A hairline between rows — a line, never a box per row. */
export const ROW_DIVIDER = "border-b border-border";
/** Anything that floats: popover, dialog, menu. Shadows live here and nowhere else. */
export const OVERLAY = "rounded-card border border-border bg-popover shadow-overlay";

/* ------------------------------------------------------------------ the shell */

/** A rail item: an icon in a 40 px square (44 on touch), the active one on the sidebar's active surface. */
export const RAIL_ITEM = "flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors motion-reduce:transition-none sm:size-10";
export const RAIL_ITEM_ACTIVE = "bg-sidebar-active text-foreground";
export const RAIL_ITEM_REST = "hover:bg-sidebar-active/60 hover:text-foreground";

/** A row in the panel or the phone drawer: 36 px, 14 px label, the active one a filled surface. */
export const PANEL_ROW = "flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-ui sm:h-control";
export const PANEL_ROW_ACTIVE = "bg-sidebar-active text-foreground font-medium";
export const PANEL_ROW_REST = "text-muted-foreground hover:bg-sidebar-active/60 hover:text-foreground";
/** Older names a few rows still compose; the panel row. */
export const SIDEBAR_ROW = PANEL_ROW;
export const SIDEBAR_ROW_ACTIVE = PANEL_ROW_ACTIVE;
export const SIDEBAR_ROW_REST = PANEL_ROW_REST;
export const SIDEBAR_GROUP = GROUP_LABEL;

/** A secondary action in the command bar: 30 px, the input border, 13 px medium. */
export const HEADER_BUTTON = cnJoin("inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-3 text-meta font-medium text-foreground transition-colors motion-reduce:transition-none hover:bg-muted sm:h-control-sm", FOCUS_RING);

/** A chip: a choice — 30 px, bordered, 14 px; `aria-pressed` when it toggles. */
export const CHIP = "inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-ui text-foreground sm:h-control-sm";

/** A segmented control: a 30 px track on the segment surface, the chosen segment lifted to the card with the segment shadow. */
export const SEGMENT_TRACK = "inline-flex h-11 items-center gap-0.5 rounded-lg bg-segment p-0.5 sm:h-control-sm";
export const SEGMENT_ON = "rounded-md bg-card text-foreground shadow-segment";
export const SEGMENT_OFF = "rounded-md text-tertiary hover:text-foreground";

/* ------------------------------------------------------------------ motion (motion.css) */

export const ENTER = {
  dialog: "enter-dialog",
  scrim: "enter-scrim",
  popover: "enter-popover",
  notice: "enter-notice",
  content: "enter-content",
} as const;

/** The blinking caret behind streaming text. */
export const TYPING_CARET = "typing-caret";
/** The filled primary action: a trace of light on hover, a 1 px give on press. */
export const CTA = "cta";
/** A resting control: a trace of ink on hover. */
export const TINT = "tint";

/** A composer toolbar button (attach, project, Run it): 44 px on a phone, the control height from `sm`. Shared so a toolbar button loaded later (`run-it.tsx`) matches without loading the composer. */
export const TOOL_BUTTON = `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-meta text-muted-foreground transition-colors motion-reduce:transition-none hover:text-foreground sm:h-control ${TINT} ${FOCUS_RING}`;
/** A control drawn under 26 px grows its hit area without growing its look. */
export const HIT_AREA = "hit-area";

function cnJoin(...parts: string[]): string {
  return parts.join(" ");
}
