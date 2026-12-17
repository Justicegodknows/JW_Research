import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { RegisterServiceWorker } from "@/components/pwa/register-service-worker";
import { GeistMono, GeistSans } from "@/lib/fonts";
import { APP_BACKGROUND, APPLE_TOUCH_ICON, registersWorker } from "@/lib/pwa/app";
import { THEME_SCRIPT } from "@/lib/theme";
import { cn } from "@/lib/utils";

import "./globals.css";

export const metadata: Metadata = {
  title: "JW Research",
  description: "Personal RAG over JW Library content",
  applicationName: "JW Research",
  // The manifest itself is app/manifest.ts; Next links it.
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180" }] },
  // iOS "Add to Home Screen": opens full screen, without Safari's bars.
  // "default" lets iOS draw the status bar in the device's light or dark look,
  // so its clock stays readable in either theme.
  appleWebApp: { capable: true, title: "JW Research", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  // Next writes only the standard "mobile-web-app-capable"; older iOS reads this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets the shell reach under the notch and home bar; the shell pads itself
  // with env(safe-area-inset-*) (page.tsx, sidebar, command bar, drawer).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: APP_BACKGROUND.light },
    { media: "(prefers-color-scheme: dark)", color: APP_BACKGROUND.dark },
  ],
};

// The worker's version: a new deploy installs a new worker and drops old caches.
const WORKER_BUILD = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local";

/*
 * As in vlincta-AI's root layout: the Geist variables on <html>, and the theme
 * script inline in <head> so the stored or device theme is painted before
 * React hydrates (hence suppressHydrationWarning).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={cn("h-full antialiased", GeistSans.variable, GeistMono.variable)}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
        {registersWorker(process.env.NODE_ENV) ? <RegisterServiceWorker build={WORKER_BUILD} /> : null}
      </body>
    </html>
  );
}
