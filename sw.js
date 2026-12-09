const cacheVersion = "d9a702e5fbe70b0b";
const root = new URL(self.registration.scope);
const prefix = "learntk:" + root.href + ":";
const cacheName = prefix + cacheVersion;
const index = new URL("index.html", root);
const catalog = new URL("assets/dishes.json", root);
const files = [
  "./", "styles.css", "app.js", "model.js", "viewer.js", "manifest.webmanifest",
  "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const payload = await fetch(catalog, {cache: "reload"});
    if (!payload.ok) throw new Error("Cannot cache the catalog");
    const dishes = await payload.json();
    const paths = files.concat("assets/dishes.json", dishes.map(dish => "assets/" + dish.photo));
    const cache = await caches.open(cacheName);
    await cache.addAll([...new Set(paths)].map(path => new Request(new URL(path, root), {cache: "reload"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const {request} = event;
  if (request.method !== "GET" || !request.url.startsWith(root.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const url = new URL(request.url);
    const appEntry = url.pathname === root.pathname || url.pathname === index.pathname;
    const cached = await cache.match(request.mode === "navigate" && appEntry ? root.href : request);
    return cached || fetch(request);
  })());
});
