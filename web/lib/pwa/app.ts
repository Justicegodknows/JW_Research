/*
 * The installable app (PWA): what the manifest, the root layout, the service
 * worker and the sign-in gate (proxy.ts) agree on. Icons are written by
 * scripts/pwa-icons.mjs from the brand mark.
 */

/** --background from styles/tokens.generated.css, light and dark. */
export const APP_BACKGROUND = { light: "#fbfaf8", dark: "#0c0a08" } as const;

export const APP_ICONS = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;

export const APPLE_TOUCH_ICON = "/icons/apple-touch-icon.png";

export const MANIFEST_PATH = "/manifest.webmanifest";

/** The worker's script; its `v` is the build, so a new deploy is a new worker. */
export const SERVICE_WORKER_PATH = "/sw.js";

/** Where a navigation lands with no connection; the worker keeps it at install. */
export const OFFLINE_PATH = "/offline";

/**
 * Paths the sign-in gate lets through without the cookie: what a browser
 * needs to install the app and open it offline, none of it private. Icons
 * (.png) already pass the gate's static-file rule.
 */
export const PUBLIC_APP_PATHS: readonly string[] = [MANIFEST_PATH, SERVICE_WORKER_PATH, OFFLINE_PATH];

export function serviceWorkerUrl(build: string): string {
  return `${SERVICE_WORKER_PATH}?v=${encodeURIComponent(build || "dev")}`;
}

/** Only a production build registers the worker: under `next dev` it would
 *  keep unhashed files and serve them stale. */
export function registersWorker(nodeEnv: string | undefined): boolean {
  return nodeEnv === "production";
}
