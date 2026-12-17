import type { MetadataRoute } from "next";

import { APP_BACKGROUND, APP_ICONS } from "@/lib/pwa/app";

/*
 * The web app manifest, served at /manifest.webmanifest without the sign-in
 * cookie (proxy.ts), so phones and desktop Chrome/Edge can install the app.
 * The colours are the dark theme's --background (styles/tokens.generated.css):
 * the app is dark-first, and the splash and title bar should not flash light.
 * The page's own theme-color (layout.tsx) follows light and dark once open.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "JW Research",
    short_name: "JW Research",
    description: "Private study of JW Library publications, with sources.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: APP_BACKGROUND.dark,
    theme_color: APP_BACKGROUND.dark,
    icons: APP_ICONS.map((icon) => ({ ...icon })),
  };
}
