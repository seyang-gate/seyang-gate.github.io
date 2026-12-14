// 앱 화면 파일만 저장해 두는 서비스워커 (출입 기록·열쇠는 저장하지 않음)
const C = 'sgt-app-v3';
const FILES = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png?v=1', '/icon-512.png?v=1', '/apple-touch-icon.png?v=1', '/splash-mark.png?v=1'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // 새 버전을 먼저 받고, 인터넷이 안 되면 저장해 둔 화면을 보여 준다.
  // 화면 파일(html·js·manifest)은 깃허브의 10분 기억을 거치지 않고 바뀌었는지 꼭 다시 묻는다 → 올리면 바로 새 화면
  const fresh = e.request.mode === 'navigate' || /\.(html|js|webmanifest)$/.test(u.pathname) || u.pathname.endsWith('/');
  e.respondWith((fresh ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(e.request)).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});
