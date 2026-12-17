/*
 * JW Research's service worker (lib/pwa/app.ts), after vlincta-AI's
 * public/sw.js. Hand-written, no dependency. It exists so the app installs
 * and opens offline to a page that says it needs a connection.
 *
 * Keeps: the offline page (public, reads no cookie), the files it needs to
 * draw, Next's hashed static files and the app icons, which never change
 * under their name.
 * Never keeps: a page of the app, the sign-in page, an answer from /api/
 * (answers stream and are private), anything from another origin, anything
 * but a GET.
 */
const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const SHELL = "jw-research-shell-" + BUILD;
const STATIC = "jw-research-static";
const OFFLINE = "/offline";
const STATIC_LIMIT = 200;
const KEEP = /^\/(_next\/static\/|icons\/[\w-]+\.png$)/;

async function precache() {
  const cache = await caches.open(SHELL);
  const response = await fetch(OFFLINE, { cache: "reload", credentials: "omit" });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  await cache.put(OFFLINE, response);
  // The page's own stylesheets, scripts and fonts, so it draws offline as it does online.
  const assets = new Set();
  for (const m of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)) assets.add(m[1]);
  const statics = await caches.open(STATIC);
  await Promise.all(
    [...assets].map((url) => fetch(url).then((r) => (r.ok ? statics.put(url, r) : undefined)).catch(() => undefined)),
  );
}

async function prune() {
  for (const name of await caches.keys()) {
    if (name.startsWith("jw-research-") && name !== SHELL && name !== STATIC) await caches.delete(name);
  }
  const statics = await caches.open(STATIC);
  const keys = await statics.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - STATIC_LIMIT))) await statics.delete(old);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(prune().then(() => self.clients.claim()));
});

// Pages always come from the network; only when it cannot answer at all does
// the offline page stand in. Nothing the network returns is kept.
async function fromNetworkOrOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(SHELL);
    return (await cache.match(OFFLINE)) || Response.error();
  }
}

async function fromCacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fromNetworkOrOffline(request));
    return;
  }
  if (KEEP.test(url.pathname)) event.respondWith(fromCacheFirst(request));
});
