/**
 * LyricsCard — Offline-First Service Worker (v2.0.0)
 * Placed at root (/) for full-origin PWA scope.
 */

const CACHE_VERSION = "v2.0.0";
const APP_CACHE = `lyricscard-app-${CACHE_VERSION}`;
const FONT_CACHE = `lyricscard-fonts-${CACHE_VERSION}`;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./assets/css/styles.css",
  "./assets/js/presets.js",
  "./assets/js/search.js",
  "./assets/js/renderer.js",
  "./assets/js/app.js",
  "./assets/icons/favicon.svg",
  "./assets/icons/favicon.png",
  "./config/manifest.json",
];

// Install: pre-cache local studio shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

// Activate: purge outdated cache buckets
self.addEventListener("activate", (event) => {
  const validCaches = new Set([APP_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (validCaches.has(key) ? null : caches.delete(key))),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Fetch: route by request origin and type
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // 1. Runtime cache for Google Fonts (cache-first so Canvas fonts work offline)
  if (
    url.origin === "https://fonts.googleapis.com" ||
    url.origin === "https://fonts.gstatic.com"
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response && (response.ok || response.type === "opaque")) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached || Response.error());
        }),
      ),
    );
    return;
  }

  // Bypass SW for all other external origins (iTunes, LRCLIB, Spotify, noembed, cover CDNs)
  if (url.origin !== self.location.origin) return;

  // 2. HTML navigations: network-first with offline studio fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(APP_CACHE)
              .then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match("./index.html")
            .then((cached) => cached || caches.match("./")),
        ),
    );
    return;
  }

  // 3. Same-origin static assets: stale-while-revalidate
  event.respondWith(
    caches.open(APP_CACHE).then((cache) =>
      cache.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached || Response.error());

        return cached || networkFetch;
      }),
    ),
  );
});
