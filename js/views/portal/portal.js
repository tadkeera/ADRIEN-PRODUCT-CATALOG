/* =========================================================================
   MODULE H — Management portal
   Three tabs: QR analytics · QR generator · Cloud & team settings.

   SECURITY NOTE (deliberate and visible in the UI):
   The PIN gate below is a LOCAL DEMONSTRATION gate. It is compiled into the
   client and is not a security boundary. Every privileged write is sent to
   Google Apps Script together with an administrator token that the SERVER
   compares to its own ADMIN_PIN Script Property. Nothing privileged is
   trusted because the browser said so.
   ========================================================================= */

import { CONFIG, Settings, normalizeWhatsapp } from '../../config.js';
import { el, fmtNumber, fmtDateTime, copyToClipboard, downloadBlob, refreshIcons } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state, setLang } from '../../core/store.js';
import { toast, openModal, field } from '../../core/ui.js';
import { localEvents, summarize, fetchCloudAnalytics, queueSize, flushQueue, clearLocalEvents, EVENT_TYPES } from '../../core/analytics.js';
import { activeProducts, saveProductOverride, saveTeamOverride, syncCloud, resolveRep } from '../../data/store.js';
import { CATEGORIES } from '../../data/fallback-products.js';
import { DISTRICTS, SPECIALTIES, FALLBACK_TEAM } from '../../data/fallback-team.js';
import { trackingUrl } from './qr.js';
import { renderAnalyticsTab } from './analytics-tab.js';
import { renderQrTab } from './qr-tab.js';
import { renderSettingsTab } from './settings-tab.js';
import { setAdminToken, getAdminToken, openProductEditor } from './product-editor.js';

const root = () => document.getElementById('portal-root');

let unlocked = false;
let activeTab = 'analytics';

export function isPortalOpen() {
  return Boolean(root() && !root().hidden);
}

export function openPortal() {
  const host = root();
  if (!host) return;
  host.hidden = false;
  document.body.classList.add('no-scroll');
  if (!unlocked) renderGate();
  else renderShell();
}

export function closePortal() {
  const host = root();
  if (!host) return;
  host.hidden = true;
  host.innerHTML = '';
  document.body.classList.remove('no-scroll');
  if (location.hash === '#portal') history.replaceState(null, '', location.pathname + location.search);
}

/* ------------------------------- gate ---------------------------------- */

function renderGate() {
  const host = root();
  host.innerHTML = '';
  const portal = el('div', { class: 'portal' },
    portalBar(),
    el('div', { class: 'pin-gate' },
      el('div', { class: 'pin-card' },
        el('div', { class: 'lock' }, el('i', { 'data-lucide': 'lock' })),
        el('h2', { text: t('portal.pinTitle') }),
        el('p', { text: t('portal.pinHint') }),
        el('div', { class: 'alert', style: 'text-align:start;margin-bottom:16px' },
          el('i', { 'data-lucide': 'shield-alert' }),
          el('div', { text: state.lang === 'ar'
            ? 'بوابة تجريبية محلية: الرمز الافتراضي 1948. هذه ليست حماية أمنية حقيقية.'
            : 'Local demonstration gate: default PIN 1948. This is not real security — see the documentation.' }),
        ),
        (() => {
          const input = el('input', { class: 'pin-input', type: 'password', inputmode: 'numeric', maxlength: '8', placeholder: '••••', autocomplete: 'off', 'aria-label': t('portal.pinTitle') });
          const err = el('p', { style: 'color:var(--danger);font-size:12px;min-height:18px;margin:8px 0 0' });
          const submit = () => {
            const expected = Settings.get('admin.demoPin', '1948');
            if (String(input.value).trim() === String(expected)) {
              unlocked = true;
              renderShell();
            } else {
              err.textContent = t('portal.wrongPin');
              input.setAttribute('aria-invalid', 'true');
              input.select();
            }
          };
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
          const wrap = el('div', {},
            input,
            err,
            el('button', { class: 'btn btn-primary btn-block', style: 'margin-top:12px', type: 'button', onclick: submit },
              el('i', { 'data-lucide': 'unlock' }), el('span', { text: t('portal.unlock') })),
          );
          setTimeout(() => input.focus(), 120);
          return wrap;
        })(),
      ),
    ),
  );
  host.append(portal);
  refreshIcons(portal);
}

/* ------------------------------- shell --------------------------------- */

function portalBar() {
  // Server-side admin PIN: held in memory for this page only, sent per request.
  const tokenInput = el('input', {
    type: 'password', class: 'portal-token-input', inputmode: 'numeric',
    maxlength: '64', autocomplete: 'off', placeholder: 'ADMIN PIN',
    'aria-label': t('portal.adminToken'),
    title: t('portal.adminTokenHint'),
    value: getAdminToken(),
  });
  tokenInput.addEventListener('input', () => setAdminToken(tokenInput.value));

  return el('div', { class: 'portal-bar' },
    el('div', { class: 'wrap' },
      el('h1', { text: t('portal.title') }),
      el('span', { class: 'badge-demo', text: t('portal.demoBadge') }),
      el('span', { class: 'spacer' }),
      el('label', { class: 'portal-token' },
        el('i', { 'data-lucide': 'key-round' }),
        tokenInput,
      ),
      el('button', { class: 'btn btn-ghost-light btn-xs', type: 'button', onclick: () => { unlocked = false; setAdminToken(''); closePortal(); } },
        el('i', { 'data-lucide': 'lock' }), el('span', { text: t('portal.logout') })),
      el('button', { class: 'btn btn-ghost-light btn-xs', type: 'button', onclick: closePortal },
        el('i', { 'data-lucide': 'x' }), el('span', { text: t('common.close') })),
    ),
  );
}

function renderShell() {
  const host = root();
  host.innerHTML = '';
  const content = el('div', { class: 'wrap', style: 'padding-block:22px' });

  const tabs = el('div', { class: 'portal-tabs', style: 'margin-bottom:20px' },
    ...[['analytics', 'bar-chart-3', t('portal.tabs.analytics')],
        ['products', 'package', t('portal.tabs.products')],
        ['qr', 'qr-code', t('portal.tabs.qr')],
        ['settings', 'settings', t('portal.tabs.settings')]].map(([id, icon, label]) =>
      el('button', {
        type: 'button', 'data-tab': id, 'aria-pressed': String(activeTab === id),
        onclick: () => { activeTab = id; renderShell(); },
      }, el('i', { 'data-lucide': icon }), el('span', { text: label })),
    ),
  );

  host.append(el('div', { class: 'portal' }, portalBar(), el('div', { class: 'wrap', style: 'padding-top:16px' }, tabs), content));
  host.querySelector('.portal').append(content);

  if (activeTab === 'analytics') renderAnalyticsTab(content);
  else if (activeTab === 'products') renderProductsTab(content);
  else if (activeTab === 'qr') renderQrTab(content);
  else renderSettingsTab(content);

  refreshIcons(host);
}

/* --------------------------- products tab ------------------------------ */

function renderProductsTab(container) {
  const rows = state.products.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const from = Number(new URLSearchParams(location.search).get('from') || 0);

  const q = el('input', { type: 'search', placeholder: state.lang === 'ar' ? 'بحث بالاسم أو NPN…' : 'Search by name or NPN…' });
  const list = el('div', { class: 'table-scroll' });

  const draw = () => {
    const needle = q.value.trim().toLowerCase();
    const filtered = rows.filter((p) => !needle || [p.id, p.nameEn, p.nameAr, p.npn, p.barcode]
      .join(' ').toLowerCase().includes(needle));
    list.innerHTML = '';
    if (!filtered.length) {
      list.append(el('div', { class: 'pe-gallery-empty' },
        el('i', { 'data-lucide': 'search-x' }),
        el('span', { text: state.lang === 'ar' ? 'لا نتائج.' : 'No matches.' })));
      refreshIcons(list);
      return;
    }
    const table = el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {},
        ...(state.lang === 'ar'
          ? ['المعرّف', 'الاسم', 'NPN', 'العبوة', 'التصنيف', 'الحالة', 'التوثيق', '']
          : ['ID', 'Name', 'NPN', 'Pack', 'Category', 'Status', 'Research', ''])
          .map((h) => el('th', { text: h })))),
      el('tbody', {}, ...filtered.map((p) => {
        const digits = String(p.npn || '').replace(/\D/g, '');
        const hasNpn = digits.length === 8;
        const cat = CATEGORIES.find((c) => c.id === p.category);
        const conf = p.research?.confidence || 'no-documentation';
        const confText = {
          'verified-primary': state.lang === 'ar' ? 'موثّق' : 'Verified',
          'verified-primary-partial': state.lang === 'ar' ? 'موثّق جزئياً' : 'Partial',
          'unverified-secondary': state.lang === 'ar' ? 'ثانوي فقط' : 'Secondary',
          'no-documentation': state.lang === 'ar' ? 'لا توثيق' : 'None',
        }[conf] || '—';
        return el('tr', { 'data-product-row': p.id },
          el('td', { class: 'pe-td-id', text: p.id }),
          el('td', {}, el('strong', { text: state.lang === 'ar' ? (p.nameAr || p.nameEn) : p.nameEn })),
          el('td', { dir: 'ltr', text: hasNpn ? digits : '—' }),
          el('td', { text: p.packSize || '—' }),
          el('td', { text: cat ? (state.lang === 'ar' ? cat.ar : cat.en) : p.category }),
          el('td', {}, el('span', { class: `pe-badge ${p.active === false ? 'pe-muted' : 'pe-ok'}`, text: p.active === false
            ? (state.lang === 'ar' ? 'مخفي' : 'Hidden')
            : (state.lang === 'ar' ? 'ظاهر' : 'Live') })),
          el('td', {}, el('span', { class: `pe-badge ${conf === 'verified-primary' ? 'pe-ok' : conf === 'no-documentation' ? 'pe-muted' : 'pe-warn'}`, text: confText })),
          el('td', {}, el('button', {
            class: 'btn btn-outline btn-xs', type: 'button',
            onclick: () => openProductEditor(p, { host: container }),
          }, el('i', { 'data-lucide': 'pencil' }), el('span', { text: state.lang === 'ar' ? 'تعديل' : 'Edit' }))),
        );
      })),
    );
    list.append(table);
    refreshIcons(list);
  };

  container.append(el('div', { class: 'panel' },
    el('div', { class: 'pe-panel-head' },
      el('div', {},
        el('h2', { text: state.lang === 'ar' ? 'إدارة المنتجات' : 'Product management' }),
        el('p', { class: 'p-sub', text: state.lang === 'ar'
          ? `${rows.length} سجلاً · الحفظ يطبّق التحقق على كل حقل قبل الكتابة`
          : `${rows.length} records · saving runs validation on every field before writing` }),
      ),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => openProductEditor(null, { host: container }) },
        el('i', { 'data-lucide': 'plus' }), el('span', { text: state.lang === 'ar' ? 'منتج جديد' : 'New product' })),
    ),
    from ? el('div', { class: 'alert', style: 'text-align:start;margin-bottom:12px' },
      el('i', { 'data-lucide': 'info' }),
      el('div', { text: state.lang === 'ar' ? 'عدد المنتجات الظاهرة في الدليل أقل من السجلات — هذا طبيعي.' : 'The formulary shows fewer products than records — that is expected.' })) : null,
    q,
    el('div', { style: 'height:12px' }),
    list,
  ));
  q.addEventListener('input', draw);
  draw();
  refreshIcons(container);
}

/* ------------------------------- wiring -------------------------------- */

export function bindPortal() {
  document.getElementById('management-open')?.addEventListener('click', openPortal);
  document.addEventListener('portal:rerender', () => { if (isPortalOpen() && unlocked) renderShell(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPortalOpen() && !document.querySelector('.modal-backdrop.open')) closePortal();
  });
  if (location.hash === '#portal') openPortal();
}

export { renderShell, portalBar };
