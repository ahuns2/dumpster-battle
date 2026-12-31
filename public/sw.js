// Network first, so updates show up right away. The saved copy is used offline, and when the network
// is up but not answering, like gym wifi. After one slow answer the rest load from the saved copy too.
const C = 'dumpster-28';
const FILES = ['./', 'watch', 'app.css', 'app.js', 'config.js', 'art.js', 'sync.js', 'archivo.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
let slow = 0;
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/api/')) return;
  const saved = () => caches.match(e.request, { ignoreSearch: true }); let back = false;
  const net = fetch(e.request).then(r => {
    back = true;
    if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => saved().then(r => r || Response.error()));
  const late = new Promise(ok => setTimeout(async () => {
    const r = !back && await saved(); if (r) { slow = Date.now(); ok(r); }
  }, Date.now() - slow < 20000 ? 0 : 2500));
  e.respondWith(Promise.race([late, net]));
});
