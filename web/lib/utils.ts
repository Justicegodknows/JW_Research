import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/*
 * `text-meta`, `text-section`, `text-greeting`, `text-nav`, `text-small` and
 * `text-micro` are FONT SIZES declared in
 * globals.css under `@theme`. tailwind-merge cannot know that: for an
 * unrecognised `text-*` value its fallback is the colour group, so
 * `text-meta text-muted-foreground` would merge down to the colour alone and
 * render at the browser's 16 px. Registering the three names in the font-size
 * group fixes it without loosening anything else. `nav`, `small` and `micro`
 * joined on 28 Sep 2026 (AC 4.38): the router chip's `text-small` beside
 * `text-foreground` had been rendering at 16 px since it was written.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      // Every custom size in the theme (app/globals.css): without them,
      // tailwind-merge reads `text-h1` as a colour and drops it next to
      // `text-foreground`, so the text falls back to 16 px.
      "font-size": [{ text: ["micro", "small", "meta", "ui", "body", "lead", "h3", "h2", "h1", "display", "mega", "section", "greeting", "nav"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
