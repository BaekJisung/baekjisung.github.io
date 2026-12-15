// 앱 화면 파일을 저장해 두었다가, 인터넷이 느리거나 끊겼을 때 대신 보여줘요.
// 항상 최신 파일을 먼저 가져오고(network-first), 실패할 때만 저장본을 써요.
const CACHE = 'schedule-buddy-v189';
const SHELL = ['./', './index.html', './css/app.css', './js/app.js', './js/firebase.js', './js/store.js', './js/util.js', './js/voice.js', './js/parent.js', './js/child.js', './js/starlog.js', './js/fx.js', './js/rewards.js', './js/camera.js', './js/push.js', './js/plan.js', './js/bookplan.js', './js/booksheet.js', './js/overlap.js', './js/ai.js', './js/schedsheet.js', './js/badges.js', './js/timetable.js', './js/grade.js', './js/member.js', './js/ttimport.js', './js/catchup.js', './js/family.js', './js/timer.js', './js/review.js', './js/onboard.js', './js/history.js', './js/splash.js', './js/pevents.js', './js/timepair.js', './js/schedwizard.js', './manifest.webmanifest', './icons/icon-192.png'];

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
    // 브라우저가 잠깐 저장해 둔 옛 파일(최대 10분)을 쓰지 않고, 서버에 바뀌었는지 꼭 확인해요
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});

// ---- 앱을 닫아도 오는 알림 ----
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { notification: { title: '스케줄 버디', body: e.data ? e.data.text() : '' } }; }
  const n = d.notification || (d.data && d.data.title ? d.data : {}) || {};
  const title = n.title || '스케줄 버디';
  const link = (d.data && d.data.link) || (d.fcmOptions && d.fcmOptions.link) || './';
  e.waitUntil(self.registration.showNotification(title, {
    body: n.body || '', icon: n.icon || './icons/icon-192.png', badge: './icons/icon-192.png',
    tag: n.tag || title, renotify: true, requireInteraction: !!n.requireInteraction,
    vibrate: n.vibrate || [200, 100, 200], data: { link }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const scope = new URL('./', self.registration.scope).href;
  const target = new URL((e.notification.data && e.notification.data.link) || './', scope);
  const params = Object.fromEntries(target.searchParams.entries());
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (c.url.startsWith(scope) && 'focus' in c) {
        c.postMessage({ type: 'alarm', params });
        return c.focus();
      }
    }
    return self.clients.openWindow(target.href);
  }));
});
