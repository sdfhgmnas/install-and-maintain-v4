// Service worker — app shell caching with network-first for HTML so updates
// arrive quickly, and stale-while-revalidate for JS/CSS so the app loads
// fast offline. Backend API calls are never cached (always live).
const VERSION = "v3.9.46";
const SHELL = `gps-tracker-shell-${VERSION}`;

const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./db.js",
  "./manifest.json",
  "./icon.svg",
  "./icon-72.png",
  "./icon-96.png",
  "./icon-144.png",
  "./icon-192.png",
  "./icon-384.png",
  "./icon-512.png",
  "./icon-maskable-192.png",
  "./icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  // v3.9.46 — fetch every shell file fresh from the network (bypass HTTP cache)
  // so the new version is fully ready before the page is told to reload.
  event.waitUntil(
    caches.open(SHELL).then((cache) =>
      Promise.all(
        SHELL_FILES.map((u) =>
          fetch(new Request(u, { cache: "reload" }))
            .then((res) => (res && res.ok ? cache.put(u, res) : null))
            .catch(() => {})
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => clients.forEach((c) => c.postMessage({ type: "SW_UPDATED", version: VERSION })))
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Skip non-GET and cross-origin API calls.
  if (event.request.method !== "GET") return;
  if (
    url.hostname.includes("supabase.co") ||
    url.hostname.includes("supabase.io") ||
    url.hostname.includes("cdn.jsdelivr.net")
  ) {
    return; // Let the network handle it directly.
  }

  // HTML: network-first, fallback to cache.
  if (event.request.mode === "navigate" || event.request.destination === "document") {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(event.request, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(event.request).then((r) => r || caches.match("./index.html")))
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(event.request, copy)).catch(() => {});
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
