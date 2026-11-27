// Vlastní service worker. Fáze 1: aplikace se otevře i bez připojení
// (poslední verze shellu). Data se bez připojení nenačtou; offline fronta je fáze 4,
// příjem push notifikací fáze 2.
const CACHE = 'lazy-shell-v1';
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
