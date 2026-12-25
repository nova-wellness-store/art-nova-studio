/* ART NOVA STUDIO — offline service worker */
const VERSION = "art-nova-v1.1.0";
const CORE = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/i18n.js",
  "./js/core.js",
  "./js/brushes.js",
  "./js/engine.js",
  "./js/paint-tools.js",
  "./js/panels.js",
  "./js/ui.js",
  "./js/main.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/icon-180.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // App shell (html/js/css/manifest): network-first so a new build lands as soon as
  // the phone is online, falling back to the cached copy when it is not.
  const isShell = req.mode === "navigate" || /\.(js|css|webmanifest|html)$/.test(url.pathname) || url.pathname.endsWith("/");
  if (isShell) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match("./index.html") || caches.match("./")))
    );
    return;
  }

  // Everything else (icons, images): cache-first, refreshed in the background.
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
