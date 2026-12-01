import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { GeistMono, GeistSans } from "@/lib/fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import { cn } from "@/lib/utils";

import "./globals.css";

export const metadata: Metadata = {
  title: "JW Research",
  description: "Personal RAG over JW Library content",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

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
      <body className="flex min-h-full flex-col bg-background text-foreground">{children}</body>
    </html>
  );
}
