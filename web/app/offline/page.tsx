import type { Metadata } from "next";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { Wordmark } from "@/components/ui/wordmark";
import { cn } from "@/lib/utils";
import { CARD, CTA, FOCUS_RING, META_TEXT } from "@/lib/ui/tokens";

/*
 * Where the installed app lands with no connection (public/sw.js keeps it at
 * install and serves it for any page the network cannot answer). Static and
 * public: it reads no cookie and shows nothing of the owner's, so the sign-in
 * gate lets it through (lib/pwa/app.ts).
 */
export const dynamic = "force-static";
export const metadata: Metadata = { title: "Offline · JW Research", robots: { index: false, follow: false } };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <BrandMark size={40} />
          <Wordmark width={110} />
        </div>
        <div className={cn(CARD, "flex flex-col gap-4 p-6")}>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-h3 font-semibold text-foreground">You are offline</h1>
            <p className={META_TEXT}>JW Research needs a connection to search the publications and answer. It will work again as soon as you are back online.</p>
          </div>
          <a href="/" className={cn("inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-ui font-medium text-primary-foreground sm:h-control-lg", CTA, FOCUS_RING)}>
            Try again
          </a>
        </div>
      </div>
    </main>
  );
}
