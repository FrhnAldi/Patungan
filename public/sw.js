/*
 * Service worker Patungan.
 * HANYA meng-cache aset statis (JS/CSS build, font, ikon) dan halaman /offline.
 * Halaman privat, data keuangan, server action, dan request ke Supabase
 * tidak pernah di-cache.
 */
const VERSION = "v1";
const STATIC_CACHE = `patungan-static-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname === "/icon" ||
      url.pathname === "/apple-icon" ||
      /\.(?:woff2?|ttf)$/.test(url.pathname))
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Aset statis: cache-first (nama file build sudah ber-hash).
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Navigasi halaman: selalu dari jaringan (tanpa cache); fallback halaman offline.
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
  }
  // Selain itu (RSC, API, Supabase): biarkan browser menangani tanpa cache SW.
});
