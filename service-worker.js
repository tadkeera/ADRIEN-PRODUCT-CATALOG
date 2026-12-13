/* =========================================================================
   Service worker — app-shell + catalogue cache.
   -------------------------------------------------------------------------
   Strategies:
     • Static shell (HTML/CSS/JS/fonts/icons)  → cache-first, refresh in the
       background (stale-while-revalidate).
     • Same-origin navigation                  → network-first with an offline
       fallback to the cached shell.
     • Cloud CSVs / Apps Script / Health Canada → network ONLY. Never cached:
       live government records and team numbers must never be stale.
     • Scanner + OCR libraries (jsDelivr)       → cached on first successful
       load, so a previously used device can scan without a connection.
   ========================================================================= */

const VERSION = 'v2.5.0';  // v2.0 phase 5: 3D / WebAR studio, GLB + USDZ assets
const SHELL_CACHE = `ag-shell-${VERSION}`;
const LIB_CACHE = `ag-libs-${VERSION}`;
const RUNTIME_CACHE = `ag-runtime-${VERSION}`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/main.js',
  './js/config.js',
  './js/core/store.js',
  './js/core/i18n.js',
  './js/core/t.js',
  './js/core/utils.js',
  './js/core/ui.js',
  './js/core/analytics.js',
  './js/data/fallback-products.js',
  './js/data/fallback-team.js',
  './js/data/helpers.js',
  './js/data/store.js',
  './js/modules/health-canada.js',
  './js/modules/whatsapp.js',
  './js/modules/vcard.js',
  './js/modules/product-modal.js',
  './js/views/catalog.js',
  './js/views/verify.js',
  './js/views/team.js',
  './js/views/site-shell.js',
  './js/views/i18n-dom.js',
  './js/views/studio.js',
  './js/data/hotspot-content.js',
  './js/views/portal/analytics-tab.js',
  './js/views/portal/qr.js',
  './js/views/portal/qr-tab.js',
  './js/views/portal/product-editor.js',
  './js/views/portal/admin-shell.js',
  './js/views/portal/section-overview.js',
  './js/views/portal/section-team.js',
  './js/views/portal/section-images.js',
  './js/views/portal/section-documents.js',
  './js/views/portal/section-website.js',
  './js/views/portal/section-cloud.js',
  './vendor/lucide.min.js',
  './vendor/chart.umd.js',
  './vendor/qrcode.min.js',
  './vendor/model-viewer.min.js',
  './assets/models/hotspots.json',
  './assets/models/knee-joint-poster.jpg',
  './assets/models/gojoint-bottle-poster.jpg',
  './assets/models/energex-bottle-poster.jpg',
  './fonts/montserrat-latin-wght-normal.woff2',
  './fonts/cairo-arabic-wght-normal.woff2',
  './fonts/cairo-latin-wght-normal.woff2',
  './manifest.json',
  './offline.html',
  './assets/favicon.svg',
  './assets/icon-192.png',
  './assets/logo.png',
  './assets/products/AG-001.webp',
  './assets/products/AG-002.webp',
  './assets/products/AG-003.webp',
  './assets/products/AG-005.webp',
  './assets/products/AG-006.webp',
  './assets/products/AG-008.webp',
  './assets/products/AG-010.webp',
  './assets/products/AG-011.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // addAll fails wholesale on a single 404; add individually and tolerate misses.
      Promise.all(SHELL_ASSETS.map((url) => cache.add(url).catch(() => null))),
    ).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('ag-') && ![SHELL_CACHE, LIB_CACHE, RUNTIME_CACHE].includes(k))
          .map((k) => caches.delete(k)),
      ),
    ).then(() => self.clients.claim()),
  );
});

const NEVER_CACHE = [
  'docs.google.com',
  'script.google.com',
  'script.googleusercontent.com',
  'health-products.canada.ca',
  'wa.me',
  'api.whatsapp.com',
  'tessdata.projectnaptha.com',
];

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Live data and government records are never served from cache.
  if (NEVER_CACHE.some((h) => url.hostname.includes(h))) return;

  // Scanner / OCR libraries: cache-on-first-use.
  if (url.hostname.includes('jsdelivr.net')) {
    event.respondWith(
      caches.open(LIB_CACHE).then((cache) =>
        cache.match(req).then((hit) =>
          hit || fetch(req).then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          }).catch(() => hit),
        ),
      ),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigations: network first, offline fallback to the cached shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || caches.match('./index.html') || caches.match('./offline.html');
        }),
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      return cached || (await network) || new Response('', { status: 504 });
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
