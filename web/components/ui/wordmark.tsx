import { cn } from "@/lib/utils";

/*
 * The wordmark: "Vlincta", set in Geist SemiBold — the founder's ruling of
 * 3 Oct 2026 on §7 D-70 (ADR 0054 D5, AC 4.42, D-362, D-365): Interlock, verdigris,
 * Geist. Design-system section: docs/design-system/07-brand.md#the-wordmark.
 *
 * Text, not a traced vector: the Geist variables are on the root for every
 * page (layout.tsx; the files ship inside the `geist` package, nothing is
 * fetched), so the word renders in the brand's face in both themes, scales
 * with `width` (70 px wide reads at 18 px), and copies as the word.
 *
 * `decorative` hides it from assistive technology for the case where the
 * wordmark sits inside a link that already carries a label.
 */
export function Wordmark({ width = 70, color = "currentColor", className, decorative = false, text = "JW Research" }: { width?: number; color?: string; className?: string; decorative?: boolean; text?: string }) {
  const fontSize = Math.round((width * 18) / 70);
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "img" as const, "aria-label": text };
  return (
    <span
      {...a11y}
      className={cn("inline-block shrink-0 select-none whitespace-nowrap leading-none", className)}
      style={{
        fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
        fontWeight: 600,
        fontSize,
        letterSpacing: "-0.02em",
        color,
      }}
    >
      {text}
    </span>
  );
}
