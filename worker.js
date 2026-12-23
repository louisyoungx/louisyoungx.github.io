// Only public, generated HTML is eligible. Never cache query-specific responses,
// media ranges, third-party requests or errors.
const pending = new Map();
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const key of await caches.keys()) {
    if (key.startsWith("loui-pages-") && key !== version) await caches.delete(key);
  }
})()));

function loadPage(path) {
  if (!pending.has(path)) {
    const job = (async () => {
      const response = await fetch(path, { credentials: "omit", cache: "no-cache" });
      if (response.ok && !response.redirected &&
          response.headers.get("content-type")?.includes("text/html")) {
        try {
          const cache = await caches.open(version);
          await cache.put(path, response.clone());
        } catch { /* Browsing still works if storage is full. */ }
      }
      return response;
    })().finally(() => pending.delete(path));
    pending.set(path, job);
  }
  return pending.get(path);
}

async function cached(path) {
  try {
    return await caches.match(path, { cacheName: version });
  } catch { return null; }
}

self.addEventListener("message", event => {
  const path = event.data?.prefetch;
  if (!routes.has(path)) return;
  event.waitUntil(cached(path).then(hit => hit || loadPage(path)).catch(() => {}));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  const path = url.pathname;
  if (url.origin !== self.location.origin || !routes.has(path)) return;
  if ([...url.searchParams.keys()].some(key => key !== "lang")) return;
  const lookup = cached(path);
  // A reload can paint immediately while checking for an updated copy.
  if (request.cache === "reload" || request.cache === "no-cache") {
    event.waitUntil(lookup.then(hit => hit && loadPage(path)).catch(() => {}));
  }
  event.respondWith(lookup.then(async hit => {
    if (hit) return hit;
    try { return (await loadPage(path)).clone(); }
    catch { return fetch(request); }
  }));
});
