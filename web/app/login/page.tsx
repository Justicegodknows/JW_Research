import { redirect } from "next/navigation";

import { BrandMark } from "@/components/portal/ui/brand-mark";
import { Wordmark } from "@/components/ui/wordmark";
import { accessRequired, safeNext } from "@/lib/access";
import { cn } from "@/lib/utils";
import { CARD, CTA, FOCUS_RING, META_TEXT } from "@/lib/ui/tokens";

export const dynamic = "force-dynamic";

/*
 * Sign-in for the private app (lib/access.ts), in Vlincta's style: the brand,
 * one card with a password field and a primary button. A plain form, so it
 * works without JavaScript.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (!accessRequired()) redirect(next);
  const failed = params.error === "1";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <BrandMark size={40} />
          <Wordmark width={110} />
        </div>
        <form method="post" action="/api/login" className={cn(CARD, "flex flex-col gap-4 p-6")}>
          <input type="hidden" name="next" value={next} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-h3 font-semibold text-foreground">Sign in</h1>
            <p className={META_TEXT}>JW Research is private. Enter the password you were given.</p>
          </div>
          <label htmlFor="password" className="text-ui font-medium text-foreground">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoFocus
            autoComplete="current-password"
            aria-invalid={failed || undefined}
            aria-describedby={failed ? "password-error" : undefined}
            className={cn("h-11 w-full rounded-lg border bg-card px-3 text-body text-foreground outline-none placeholder:text-tertiary sm:h-control-lg", failed ? "border-destructive" : "border-input", FOCUS_RING)}
          />
          {failed ? (
            <p id="password-error" role="alert" className="-mt-2 text-meta text-destructive">
              That password is not right. Try again.
            </p>
          ) : null}
          <button type="submit" className={cn("inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-ui font-medium text-primary-foreground sm:h-control-lg", CTA, FOCUS_RING)}>
            Sign in
          </button>
        </form>
      </div>
    </main>
  );
}
