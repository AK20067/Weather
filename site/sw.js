/* Lets the site open from a home screen, start fast, and show the last maps when offline. */
const SHELL = "shell-7", DATA = "maps-6", KEEP = 160;
const FILES = ["./", "style.css", "app.js", "live.js", "webcams.js", "basemap.json", "manifest.webmanifest", "vendor/leaflet.js", "vendor/leaflet.css", "icons/192.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"}))))); });
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== SHELL && k !== DATA) await caches.delete(k); await clients.claim(); })()));
async function newest(req, name) { // network first; the saved copy only if offline or very slow
  const c = await caches.open(name), net = fetch(req, {cache: "no-cache"}).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  const slow = new Promise(ok => setTimeout(async () => ok(await c.match(req, {ignoreSearch: true})), 4000));
  try { return await Promise.race([net, slow]) || await net; } catch (err) { return await c.match(req, {ignoreSearch: true}) || Promise.reject(err); }
}
async function saved(req) { // a forecast file never changes, so use the saved copy when there is one
  const c = await caches.open(DATA), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req); if (r.ok) { await c.put(req, r.clone()); const k = await c.keys(); if (k.length > KEEP) await Promise.all(k.slice(0, 40).map(x => c.delete(x))); } return r;
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(/\/data\/.*\.(bin|wnd)$/.test(u.pathname) ? saved(e.request) : newest(e.request, u.pathname.includes("/data/") ? DATA : SHELL));
});
