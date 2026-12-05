// Vlastní service worker: aplikace se otevře i bez připojení (poslední verze shellu)
// a přijímá Web Push notifikace. Data se bez připojení nenačtou (odškrtnutí počkají ve frontě aplikace).
const CACHE = 'rule-shell-v10';
const SCOPE = new URL(self.registration.scope);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([SCOPE.pathname])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== SCOPE.origin) return; // API Supabase nikdy necachujeme

  if (req.mode === 'navigate') {
    // síť první, aby se nová verze projevila hned; offline záloha z cache
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(SCOPE.pathname, copy));
          return res;
        })
        .catch(() => caches.match(SCOPE.pathname)),
    );
    return;
  }

  // statické soubory (hashované názvy z Vite, ikony): cache první
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// --- Web Push -------------------------------------------------------------
// Obsah posílá server (Edge Function send-notifications): { title, body, url, tag }.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Lazy', {
      body: data.body || '',
      tag: data.tag,
      icon: new URL('icon-192.png', SCOPE).href,
      badge: new URL('icon-192.png', SCOPE).href,
      data: { url: new URL(data.url || '', SCOPE).href },
    }),
  );
});

// Klepnutí otevře aplikaci (u připomínky přímo na daném návyku).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || SCOPE.href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(SCOPE.href));
      if (open) return open.navigate(url).then((c) => (c || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
