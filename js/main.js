/* =========================================================================
   ADRIEN GAGNON CANADA — application entry point
   Boot order is intentional: embedded data renders FIRST, cloud second.
   ========================================================================= */

import { CONFIG, Settings } from './config.js';
import { state, setLang, subscribe } from './core/store.js';
import { el, refreshIcons, fmtNumber } from './core/utils.js';
import { t } from './core/t.js';
import { applyDomTranslations } from './views/i18n-dom.js';
import { loadLocalData, syncCloud, productById, productByNpn, resolveRep } from './data/store.js';
import { bindCatalog, renderCatalog } from './views/catalog.js';
import { bindVerify } from './views/verify.js';
import { renderTeam } from './views/team.js';
import { initStudio } from './views/studio.js';
import { bindPortal, openPortal } from './views/portal/admin-shell.js';
import { applySiteShell } from './views/site-shell.js';
import { track, EVENT_TYPES, flushQueue, queueSize } from './core/analytics.js';
import { openWhatsapp, target } from './modules/whatsapp.js';
import { toast, scrollToId } from './core/ui.js';

/* ------------------------------------------------------------------ */
/* Language                                                            */
/* ------------------------------------------------------------------ */

function applyLanguage() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  applyDomTranslations();
  renderTeam();
  renderCatalog(document.getElementById('catalog'));
  window.dispatchEvent(new CustomEvent('lang:changed'));
  applySiteShell();
  refreshIcons(document);
}

function bindLanguage() {
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setLang(btn.dataset.lang);
      applyLanguage();
    });
  });
}

/* ------------------------------------------------------------------ */
/* Navigation + connection status                                      */
/* ------------------------------------------------------------------ */

function bindNav() {
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');
  toggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  nav?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
    nav.classList.remove('open');
    toggle?.setAttribute('aria-expanded', 'false');
  }));
}

function renderConn() {
  const pill = document.querySelector('[data-conn-pill]');
  const label = document.querySelector('[data-conn-label]');
  if (!pill) return;
  const online = navigator.onLine !== false;
  state.online = online;
  pill.dataset.state = online ? 'online' : 'offline';
  if (label) {
    const queued = queueSize();
    label.textContent = online
      ? (queued ? t('sync.queued', { n: queued }) : t('sync.online'))
      : t('sync.offline');
  }
}

function bindConnection() {
  const update = () => {
    renderConn();
    if (navigator.onLine !== false) {
      syncCloud({ silent: true }).then((res) => {
        if (res?.ok) toast(t('sync.cloudSynced'), { type: 'ok' });
      });
      flushQueue().then((r) => {
        if (r.sent) toast(t('sync.queueFlushed', { n: r.sent }), { type: 'ok' });
        renderConn();
      });
    }
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', () => { renderConn(); toast(t('common.offlineNote'), { type: 'info', timeout: 5000 }); });
  renderConn();
}

/* ------------------------------------------------------------------ */
/* WhatsApp floating action                                            */
/* ------------------------------------------------------------------ */

function bindWhatsappFab() {
  const fab = document.getElementById('wa-fab');
  const toggle = document.getElementById('wa-fab-toggle');
  if (!fab || !toggle) return;

  toggle.addEventListener('click', () => {
    const open = fab.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });

  fab.querySelectorAll('[data-wa-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const audience = btn.dataset.waAction;
      const res = openWhatsapp({ audience });
      if (!res.opened) {
        toast(t('team.notConfiguredHint'), { type: 'err', timeout: 6000 });
        return;
      }
      track(EVENT_TYPES.WHATSAPP_LEAD, { metadata: { audience, from: 'fab' } });
      fab.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('click', (e) => {
    if (!fab.contains(e.target)) {
      fab.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });
}

/* ------------------------------------------------------------------ */
/* Route context from QR links                                         */
/* ------------------------------------------------------------------ */

function applyRouteContext() {
  const { repId, area, spec } = state.route;
  const rep = resolveRep({ repId, area, spec });
  state.assignedRepId = rep?.repId || '';

  if (repId || area || spec) {
    track(EVENT_TYPES.QR_SCAN, {
      repId: rep?.repId || repId,
      district: area || rep?.district || '',
      specialty: spec || '',
      metadata: { raw: location.search.slice(0, 220), resolvedRep: rep?.repId || '' },
    });

    // Small, honest confirmation that the visit is attributed.
    if (rep) {
      const banner = el('div', {
        style: 'background:var(--forest);color:var(--ivory);font-size:12px;padding:8px 0;text-align:center',
      }, el('div', { class: 'wrap' },
        el('span', { text: state.lang === 'ar'
          ? `زيارتك مرتبطة بـ ${rep.repNameAr || rep.repName} · ${rep.repId}`
          : `This visit is attributed to ${rep.repName} · ${rep.repId}` }),
      ));
      document.querySelector('.site-header')?.after(banner);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Deep links: #product=AG-001, ?npn=80012345, #portal                 */
/* ------------------------------------------------------------------ */

async function handleDeepLinks() {
  const params = new URLSearchParams(location.search);
  const npn = params.get('npn');
  if (npn) {
    const input = document.getElementById('npn-input');
    if (input) { input.value = String(npn).replace(/\D/g, '').slice(0, 8); input.dispatchEvent(new Event('input')); }
    scrollToId('verify');
  }

  const hash = location.hash;
  if (hash.startsWith('#product=')) {
    const id = decodeURIComponent(hash.split('=')[1] || '');
    const product = productById(id);
    if (product) {
      const { openProduct } = await import('./modules/product-modal.js');
      openProduct(product, { trigger: 'deeplink' });
    }
  }
  if (hash === '#portal') openPortal();
}

/* ------------------------------------------------------------------ */
/* PWA / offline shell                                                 */
/* ------------------------------------------------------------------ */

let reloadingForUpdate = false;

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // The worker must be served over HTTPS (or localhost).
  if (!window.isSecureContext) {
    console.info('[pwa] service worker skipped: page is not a secure context');
    return;
  }

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('service-worker.js', { scope: './' });

      // A worker that was already waiting (fresh install on a later visit).
      if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg);

      reg.addEventListener('updatefound', () => {
        const incoming = reg.installing;
        if (!incoming) return;
        incoming.addEventListener('statechange', () => {
          if (incoming.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(reg);
        });
      });

      // Only reload once, and only when an update actually swapped controllers.
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadingForUpdate) return;
        reloadingForUpdate = false;
        location.reload();
      });
    } catch (err) {
      console.warn('[pwa] service worker registration failed', err);
    }
  });
}

function promptUpdate(registration) {
  const msg = state.lang === 'ar'
    ? 'يتوفر إصدار محدّث من التطبيق.'
    : 'A newer version of the app is available.';
  const btn = state.lang === 'ar' ? 'تحديث الآن' : 'Update now';
  const later = state.lang === 'ar' ? 'لاحقاً' : 'Later';

  const stack = document.querySelector('.toast-stack') || document.body;
  const bar = el('div', {
    class: 'toast ok',
    style: 'pointer-events:auto;border-radius:14px;padding:12px 16px;gap:12px;flex-wrap:wrap;justify-content:center',
  },
  el('i', { 'data-lucide': 'refresh-cw' }),
  el('span', { style: 'font-weight:600', text: msg }),
  el('button', {
    class: 'btn btn-xs', type: 'button',
    style: 'background:#E9C98F;color:#05382C',
    onclick: () => {
      reloadingForUpdate = true;
      registration.waiting?.postMessage('skip-waiting');
      // Fallback in case controllerchange never fires (some WebViews).
      setTimeout(() => { if (reloadingForUpdate) { reloadingForUpdate = false; location.reload(); } }, 1400);
    },
  }, btn),
  el('button', {
    class: 'btn btn-xs', type: 'button',
    style: 'background:transparent;color:#FAF7EE;border:1px solid rgba(250,247,238,.35)',
    onclick: () => bar.remove(),
  }, later));

  stack.append(bar);
  refreshIcons(bar);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot() {
  // 1 — render immediately from embedded data (works with zero network).
  loadLocalData();
  applyLanguage();
  bindLanguage();
  bindNav();
  bindCatalog(document.getElementById('catalog'));
  bindVerify();
  bindWhatsappFab();
  bindPortal();
  bindConnection();
  applyRouteContext();
  renderTeam();
  applySiteShell();          // announcement bar + maintenance lock, from Settings
  refreshIcons(document);
  initStudio().catch((err) => console.warn('[studio] init failed', err));

  registerServiceWorker();

  // 2 — visit event for local analytics.
  track(EVENT_TYPES.VISIT, { metadata: { lang: state.lang, path: location.pathname } });

  // 3 — cloud asynchronously; the UI never waits for it.
  if (Settings.cloudConfigured()) {
    syncCloud({ silent: true }).then((res) => {
      if (res?.ok) {
        renderTeam();
        window.dispatchEvent(new CustomEvent('lang:changed'));
        toast(t('sync.cloudSynced'), { type: 'ok' });
      } else if (res?.reason !== 'not-configured') {
        renderConn();
      }
    });
    if (navigator.onLine !== false) flushQueue().then(renderConn).catch(() => {});
  }

  await handleDeepLinks();

  // 4 — one-time opt-in for Google Drive: *this device only* must be able to
  // open the shared product folder. Clicking the link is an explicit gesture,
  // so it is the user who grants the Drive session, not the page.
  window.addEventListener('drive:auth-requested', () => {
    const url = Settings.get('endpoints.driveFolderId', '');
    if (!url) { toast(t('drive.notConfigured'), { type: 'err' }); return; }
    window.open(url, '_blank', 'noopener');
  });

  // 5 — re-render on data or language changes.
  window.addEventListener('lang:changed', () => refreshIcons(document));
  window.addEventListener('data:changed', () => {
    loadLocalData();
    renderTeam();
    window.dispatchEvent(new CustomEvent('lang:changed'));
  });

  subscribe(renderConn);

  document.body.dataset.ready = '1';
  document.dispatchEvent(new CustomEvent('app:ready'));
}


boot().catch((err) => {
  console.error('[app] boot failed', err);
  const fallback = document.createElement('div');
  fallback.style.cssText = 'padding:16px;background:#FDF2EF;color:#8C3218;font-size:13px;text-align:center';
  fallback.textContent = 'Application shell loaded with limited functionality. / تم تحميل الهيكل الأساسي بوظائف محدودة.';
  document.body.prepend(fallback);
});
