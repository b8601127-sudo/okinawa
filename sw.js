/* Okinawa Slow Trip - Offline Service Worker (v3) */
const CACHE_NAME = 'okinawa-app-shell-v3';

const PRECACHE_URLS = [
  './',
  './index.html',
  './airport.html',
  './apple-touch-icon.png?v=2',
  './nearby_poi.json',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/pmtiles@3.2.0/dist/pmtiles.js',
  'https://unpkg.com/@protomaps/basemaps@5/dist/basemaps.js',
  'https://protomaps.github.io/basemaps-assets/fonts/Noto%20Sans%20Regular/0-255.pbf',
  'https://protomaps.github.io/basemaps-assets/fonts/Noto%20Sans%20Medium/0-255.pbf',
  'https://protomaps.github.io/basemaps-assets/fonts/Noto%20Sans%20Italic/0-255.pbf'
];

// 安裝時預先快取網頁本體、圖示、離線 POI 與地圖核心套件
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      for (const url of PRECACHE_URLS) {
        try {
          await cache.add(url);
        } catch (e) {
          // 單一外部資源失敗不阻擋安裝
        }
      }
    }).then(() => self.skipWaiting())
  );
});

// 啟用時清除舊版快取並立即接管頁面
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith('okinawa-app-shell-') && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1. 不攔截外部 API 與大型 PMTiles 檔案（PMTiles 由 IndexedDB 自行離線管理）
  if (
    url.hostname === 'api.github.com' ||
    url.hostname === 'router.project-osrm.org' ||
    url.hostname.includes('overpass') ||
    url.pathname.endsWith('.pmtiles')
  ) {
    return;
  }

  // 機場地圖（約 5.7 MB）：快取優先，弱訊號也能立即開啟。更新 airport.html 時，請一併修改 sw.js 任一字元
  if (url.pathname.endsWith('/airport.html')) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  // 2. 網頁主體、圖示與離線 POI：網路優先，斷網退回快取
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/nearby_poi.json') ||
    url.pathname.endsWith('/apple-touch-icon.png')
  ) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then(hit => hit || (req.mode === 'navigate' ? (caches.match('./index.html') || caches.match('./')) : undefined))
        )
    );
    return;
  }

  // 3. 地圖套件、字型與基礎 Glyphs：快取優先，沒命中才抓網路並存起來
  const isCacheableStatic =
    url.hostname === 'unpkg.com' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'protomaps.github.io';

  if (isCacheableStatic) {
    event.respondWith(
      caches.match(req).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy));
          }
          return res;
        });
      })
    );
  }
});
