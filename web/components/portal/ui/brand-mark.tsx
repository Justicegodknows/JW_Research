import { MARK_PATH } from "@/components/brand/mark-geometry.generated";
import { cn } from "@/lib/utils";

/*
 * The brand mark at UI size — *Interlock*: two folded bands on a hexagon
 * lattice, a half turn apart, locked together. The founder's own design.
 *
 * The founder's ruling of 3 Oct 2026 on §7 D-70, revised the same day
 * (ADR 0054 D5 and amendment 3, AC 4.42, D-362, D-365): Interlock, verdigris,
 * Geist. The geometry is built in scripts/brand-assets.py (mark_geometry())
 * and generated into mark-geometry.generated.ts, docs/design-system/brand/
 * interlock.svg and every bitmap — the favicon set, the app icons, the share
 * cards and the hosted sign-in's logo — so every copy of the mark is this
 * vector. Design-system section: docs/design-system/07-brand.md#the-mark.
 *
 * The fill takes `color`, which defaults to the theme's `--primary`, so the
 * mark follows light and dark. The thinking line (chat/thinking.tsx) is this
 * same mark, breathing.
 */
export function BrandMark({ size = 22, color = "var(--primary)", className }: { size?: number; color?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill={color} aria-hidden className={cn("block shrink-0", className)} style={{ width: size, height: size }}>
      <path d={MARK_PATH} />
    </svg>
  );
}
