// 앱 화면 파일을 저장해 두었다가, 인터넷이 느리거나 끊겼을 때 대신 보여줘요.
// 항상 최신 파일을 먼저 가져오고(network-first), 실패할 때만 저장본을 써요.
const CACHE = 'schedule-buddy-v5';
const SHELL = ['./', './index.html', './css/app.css', './js/app.js', './js/firebase.js', './js/store.js', './js/util.js', './js/voice.js', './js/parent.js', './js/child.js', './js/fx.js', './js/rewards.js', './js/camera.js', './manifest.webmanifest', './icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});
