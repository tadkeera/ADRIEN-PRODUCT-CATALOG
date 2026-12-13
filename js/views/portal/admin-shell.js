/* =========================================================================
   v2.0 PHASE 4 — Enterprise admin shell
   One in-app portal, seven sections, sidebar navigation.

     1 overview   · 2 team      · 3 products · 4 images
     5 documents  · 6 website   · 7 analytics
     (+ QR generator and Cloud & data sources as supporting sections)

   The owner decision stands: this is a TAB INSIDE the marketing site, never a
   separate admin.html. The marketing site stays mounted underneath; the portal
   overlays it and restores the exact scroll position on close.
   ========================================================================= */

import { el, refreshIcons, fmtDateTime } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state, setLang } from '../../core/store.js';
import { setAdminToken, getAdminToken, openProductEditor } from './product-editor.js';
import { applySiteShell } from '../site-shell.js';
import { renderOverview } from './section-overview.js';
import { renderTeam } from './section-team.js';
import { renderImages } from './section-images.js';
import { renderDocuments } from './section-documents.js';
import { renderWebsite } from './section-website.js';
import { renderCloud } from './section-cloud.js';
import { renderAnalyticsSection } from './analytics-tab.js';
import { renderQrSection } from './qr-tab.js';
import { CATEGORIES } from '../../data/fallback-products.js';

const L = () => state.lang === 'ar';
const root = () => document.getElementById('portal-root');

let unlocked = false;
let activeSection = 'overview';
let savedScroll = 0;

/* ------------------------------------------------------------------ */
/* Navigation model                                                    */
/* ------------------------------------------------------------------ */

const SECTIONS = [
  { id: 'overview', icon: 'layout-dashboard', ar: 'نظرة عامة', en: 'Overview' },
  { id: 'team', icon: 'users', ar: 'الفريق وجهات الاتصال', en: 'Team & contacts' },
  { id: 'products', icon: 'package', ar: 'المنتجات', en: 'Products' },
  { id: 'images', icon: 'image', ar: 'إدارة الصور', en: 'Images' },
  { id: 'documents', icon: 'folder-check', ar: 'المستندات', en: 'Documents' },
  { id: 'website', icon: 'globe', ar: 'إعدادات الموقع', en: 'Website' },
  { id: 'analytics', icon: 'bar-chart-3', ar: 'التحليلات', en: 'Analytics' },
  { id: 'qr', icon: 'qr-code', ar: 'مولّد QR', en: 'QR generator', secondary: true },
  { id: 'cloud', icon: 'cloud-cog', ar: 'السحابة والبيانات', en: 'Cloud & data', secondary: true },
];

export function currentSection() { return activeSection; }

export function isPortalOpen() {
  const host = root();
  return Boolean(host && !host.hidden);
}

export function openPortal(section) {
  const host = root();
  if (!host) return;
  savedScroll = window.scrollY || 0;
  if (section && SECTIONS.some((s) => s.id === section)) activeSection = section;
  host.hidden = false;
  document.body.classList.add('no-scroll', 'portal-open');
  if (!unlocked) renderGate();
  else renderShell();
}

export function closePortal() {
  const host = root();
  if (!host) return;
  host.hidden = true;
  host.innerHTML = '';
  document.body.classList.remove('no-scroll', 'portal-open');
  window.scrollTo({ top: savedScroll, behavior: 'instant' });
  if (location.hash === '#portal') history.replaceState(null, '', location.pathname + location.search);
}

/* ------------------------------------------------------------------ */
/* PIN gate — deliberately labelled as a demo convenience              */
/* ------------------------------------------------------------------ */

function renderGate() {
  const host = root();
  host.innerHTML = '';
  const input = el('input', {
    class: 'pin-input', type: 'password', inputmode: 'numeric', maxlength: '8',
    placeholder: '••••', autocomplete: 'off', 'aria-label': t('portal.pinTitle'),
  });
  const err = el('p', { class: 'pin-err' });
  const submit = () => {
    const pin = String(input.value).trim();
    if (pin === '1948') {
      unlocked = true;
      renderShell();
    } else {
      err.textContent = t('portal.wrongPin');
      input.setAttribute('aria-invalid', 'true');
      input.select();
    }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  setTimeout(() => input.focus(), 120);

  host.append(el('div', { class: 'portal portal-legacy' },
    el('div', { class: 'pin-gate' },
      el('div', { class: 'pin-card' },
        el('div', { class: 'lock' }, el('i', { 'data-lucide': 'lock' })),
        el('h2', { text: t('portal.pinTitle') }),
        el('p', { text: t('portal.pinHint') }),
        el('div', { class: 'alert', style: 'text-align:start;margin-bottom:16px' },
          el('i', { 'data-lucide': 'shield-alert' }),
          el('div', { text: L()
            ? 'بوابة تجريبية محلية: الرمز الافتراضي 1948. هذه ليست حماية أمنية حقيقية.'
            : 'Local demonstration gate: default PIN 1948. This is not real security — see the documentation.' })),
        input,
        err,
        el('button', { class: 'btn btn-primary btn-block', style: 'margin-top:12px', type: 'button', onclick: submit },
          el('i', { 'data-lucide': 'unlock' }), el('span', { text: t('portal.unlock') })),
        el('button', { class: 'btn btn-outline btn-block', style: 'margin-top:8px', type: 'button', onclick: closePortal },
          el('i', { 'data-lucide': 'x' }), el('span', { text: L() ? 'رجوع إلى الموقع' : 'Back to the site' })),
      ),
    ),
  ));
  refreshIcons(host);
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

function syncLangButtons(scope = document) {
  scope.querySelectorAll('[data-adm-lang]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.admLang === state.lang));
  });
}

function renderShell() {
  const host = root();
  host.innerHTML = '';

  const content = el('div', { class: 'adm-content', id: 'adm-content' });
  const nav = el('nav', { class: 'adm-nav', 'aria-label': L() ? 'أقسام الإدارة' : 'Admin sections' });

  const drawNav = () => {
    nav.innerHTML = '';
    nav.append(el('div', { class: 'adm-nav-brand' },
      el('div', { class: 'adm-nav-logo' }, el('i', { 'data-lucide': 'leaf' })),
      el('div', {},
        el('strong', { text: L() ? 'بوابة الإدارة' : 'Management' }),
        el('span', { text: L() ? 'أدريان غانيون · اليمن' : 'Adrien Gagnon · Yemen' }),
      ),
    ));
    SECTIONS.filter((s) => !s.secondary).forEach((s) => nav.append(navItem(s)));
    nav.append(el('div', { class: 'adm-nav-sep', text: L() ? 'أدوات' : 'TOOLS' }));
    SECTIONS.filter((s) => s.secondary).forEach((s) => nav.append(navItem(s)));
    refreshIcons(nav);
  };

  const navItem = (s) => el('button', {
    class: 'adm-nav-item', type: 'button', 'data-section': s.id,
    'aria-current': activeSection === s.id ? 'page' : null,
    onclick: () => { selectSection(s.id); },
  },
    el('i', { 'data-lucide': s.icon }),
    el('span', { text: L() ? s.ar : s.en }),
    s.id === 'products' ? el('span', { class: 'adm-nav-count', text: String(state.products.length) }) : null,
  );

  // On a phone the sidebar is a drawer: picking a section must close it,
  // otherwise the choice looks like it did nothing.
  const selectSection = (id) => {
    activeSection = id;
    drawNav();
    drawContent();
    content.scrollTop = 0;
    document.querySelector('.adm-shell')?.classList.remove('nav-open');
  };

  const drawContent = () => {
    content.innerHTML = '';
    content.scrollTop = 0;
    const section = SECTIONS.find((s) => s.id === activeSection) || SECTIONS[0];
    const ctx = { goTo: (id) => selectSection(id) };
    try {
      if (section.id === 'overview') renderOverview(content, ctx);
      else if (section.id === 'team') renderTeam(content);
      else if (section.id === 'products') renderProducts(content);
      else if (section.id === 'images') renderImages(content);
      else if (section.id === 'documents') renderDocuments(content);
      else if (section.id === 'website') renderWebsite(content);
      else if (section.id === 'analytics') renderAnalyticsSection(content);
      else if (section.id === 'qr') renderQrSection(content);
      else if (section.id === 'cloud') renderCloud(content);
    } catch (err) {
      // A section must never take the whole portal down silently.
      content.append(el('div', { class: 'pe-errors' },
        el('i', { 'data-lucide': 'alert-circle' }),
        el('div', {}, el('div', { text: L() ? 'تعذّر عرض هذا القسم.' : 'This section could not be rendered.' }),
          el('div', { text: String(err.message || err) }))));
      refreshIcons(content);
      console.error(err);
    }
  };

  drawNav();

  const tokenInput = el('input', {
    type: 'password', class: 'adm-token', inputmode: 'numeric', maxlength: '64', autocomplete: 'off',
    placeholder: 'ADMIN PIN', 'aria-label': t('portal.adminToken'), value: getAdminToken(),
  });
  tokenInput.classList.add('portal-token-input', 'adm-token');
  tokenInput.addEventListener('input', () => setAdminToken(tokenInput.value));

  const topbar = el('header', { class: 'adm-topbar' },
    el('button', { class: 'adm-burger', type: 'button', 'aria-label': L() ? 'القائمة' : 'Menu', onclick: () => {
      host.querySelector('.adm-shell').classList.toggle('nav-open');
    } }, el('i', { 'data-lucide': 'menu' })),
    el('div', { class: 'adm-crumbs' },
      el('span', { text: L() ? 'الإدارة' : 'Admin' }),
      el('i', { 'data-lucide': L() ? 'chevron-left' : 'chevron-right' }),
      el('strong', { text: L() ? (SECTIONS.find((s) => s.id === activeSection)?.ar || '') : (SECTIONS.find((s) => s.id === activeSection)?.en || '') }),
    ),
    el('span', { class: 'adm-spacer' }),
    // The portal covers the page header, so the AR/EN switch must live here too
    // — the CMS is bilingual and must never require closing it to change language.
    el('div', { class: 'adm-lang', role: 'group', 'aria-label': L() ? 'لغة الواجهة' : 'Interface language' },
      ...[['ar', 'ع'], ['en', 'EN']].map(([code, label]) => el('button', {
        class: 'adm-lang-btn', type: 'button', 'data-adm-lang': code,
        'aria-pressed': String(state.lang === code),
        onclick: () => {
          setLang(code);
          applySiteShell();                    // announcement text follows the language
          renderShell();                       // every admin label is bilingual
        },
      }, label))),
    el('span', { class: `sync-pill ${state.syncState}` },
      el('i', { 'data-lucide': state.syncState === 'synced' ? 'cloud-check' : 'cloud-off' }),
      el('span', { text: state.syncState === 'synced' ? (L() ? 'متزامن' : 'Synced') : (L() ? 'محلي' : 'Local') })),
    el('label', { class: 'adm-token-wrap' }, el('i', { 'data-lucide': 'key-round' }), tokenInput),
    el('button', { class: 'adm-icon-btn', type: 'button', title: L() ? 'قفل' : 'Lock', onclick: () => {
      unlocked = false; setAdminToken(''); closePortal();
    } }, el('i', { 'data-lucide': 'lock' })),
    el('button', { class: 'adm-icon-btn adm-close', type: 'button', title: L() ? 'إغلاق' : 'Close',
      'aria-label': L() ? 'إغلاق لوحة الإدارة' : 'Close the admin portal', onclick: closePortal },
      el('i', { 'data-lucide': 'x' })),
  );

  host.append(el('div', { class: 'portal' },
    el('div', { class: 'adm-shell' },
      nav,
      el('div', { class: 'adm-main' }, topbar, content),
    ),
  ));

  drawContent();
  refreshIcons(host);
}

/* ------------------------------------------------------------------ */
/* Section 3 — Products (table → Phase 3 editor)                       */
/* ------------------------------------------------------------------ */

function renderProducts(container) {
  const rows = state.products.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const q = el('input', { type: 'search', name: 'productSearch', placeholder: L() ? 'بحث بالاسم أو NPN…' : 'Search by name or NPN…' });
  const list = el('div', { class: 'table-scroll' });

  const draw = () => {
    const needle = q.value.trim().toLowerCase();
    const filtered = rows.filter((p) => !needle || [p.id, p.nameEn, p.nameAr, p.npn, p.barcode]
      .join(' ').toLowerCase().includes(needle));
    list.innerHTML = '';
    if (!filtered.length) {
      list.append(el('div', { class: 'pe-gallery-empty' },
        el('i', { 'data-lucide': 'search-x' }),
        el('span', { text: L() ? 'لا نتائج.' : 'No matches.' })));
      refreshIcons(list);
      return;
    }
    list.append(el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {},
        ...(L()
          ? ['المعرّف', 'الاسم', 'NPN', 'العبوة', 'التصنيف', 'الحالة', 'التوثيق', '']
          : ['ID', 'Name', 'NPN', 'Pack', 'Category', 'Status', 'Research', ''])
          .map((h) => el('th', { text: h })))),
      el('tbody', {}, ...filtered.map((p) => {
        const digits = String(p.npn || '').replace(/\D/g, '');
        const cat = CATEGORIES.find((c) => c.id === p.category);
        const conf = p.research?.confidence || 'no-documentation';
        const confText = {
          'verified-primary': L() ? 'موثّق' : 'Verified',
          'verified-primary-partial': L() ? 'موثّق جزئياً' : 'Partial',
          'unverified-secondary': L() ? 'ثانوي فقط' : 'Secondary',
          'no-documentation': L() ? 'لا توثيق' : 'None',
        }[conf] || '—';
        return el('tr', { 'data-product-row': p.id },
          el('td', { class: 'pe-td-id', text: p.id }),
          el('td', {}, el('strong', { text: L() ? (p.nameAr || p.nameEn) : p.nameEn })),
          el('td', { dir: 'ltr', text: digits.length === 8 ? digits : '—' }),
          el('td', { text: p.packSize || '—' }),
          el('td', { text: cat ? (L() ? cat.ar : cat.en) : p.category }),
          el('td', {}, el('span', { class: `pe-badge ${p.active === false ? 'pe-muted' : 'pe-ok'}`, text: p.active === false ? (L() ? 'مخفي' : 'Hidden') : (L() ? 'ظاهر' : 'Live') })),
          el('td', {}, el('span', { class: `pe-badge ${conf === 'verified-primary' ? 'pe-ok' : conf === 'no-documentation' ? 'pe-muted' : 'pe-warn'}`, text: confText })),
          el('td', {}, el('button', {
            class: 'btn btn-outline btn-xs', type: 'button',
            onclick: () => openProductEditor(p, { host: container, onClose: () => { container.innerHTML = ''; renderProducts(container); } }),
          }, el('i', { 'data-lucide': 'pencil' }), el('span', { text: L() ? 'تعديل' : 'Edit' }))),
        );
      }))));
    refreshIcons(list);
  };

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'المنتجات' : 'Products' }),
        el('p', { text: L()
          ? `${rows.length} سجلاً · كل حفظ يمر عبر التحقق على مستوى الحقل قبل الكتابة`
          : `${rows.length} records · every save runs field-level validation before writing` }),
      ),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button',
        onclick: () => openProductEditor(null, { host: container, onClose: () => { container.innerHTML = ''; renderProducts(container); } }) },
        el('i', { 'data-lucide': 'plus' }), el('span', { text: L() ? 'منتج جديد' : 'New product' })),
    ),
    el('div', { class: 'panel' }, q, el('div', { style: 'height:12px' }), list),
  );
  q.addEventListener('input', draw);
  draw();
  refreshIcons(container);
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

export function bindPortal() {
  document.getElementById('management-open')?.addEventListener('click', () => openPortal());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPortalOpen() && unlocked && !document.querySelector('.modal-backdrop.open')) closePortal();
  });
  // The public page must reflect website-settings changes the moment they are
  // saved, without a reload and without duplicating the render logic.
  document.addEventListener('portal:site-changed', () => applySiteShell());
  document.addEventListener('portal:rerender', () => {
    if (!isPortalOpen() || !unlocked) return;
    const content = document.getElementById('adm-content');
    if (!content) return;
    content.innerHTML = '';
    if (activeSection === 'products') renderProducts(content);
    else if (activeSection === 'overview') renderOverview(content, { goTo: (id) => openPortal(id) });
    else if (activeSection === 'team') renderTeam(content);
    else if (activeSection === 'images') renderImages(content);
    else if (activeSection === 'documents') renderDocuments(content);
  });
  // Deep link: #portal and #portal/<section>
  const hash = String(location.hash || '');
  if (hash.startsWith('#portal')) {
    const [, , section] = hash.split(/[\/#]/);
    openPortal(section || 'overview');
  }
}

export { renderShell, SECTIONS, fmtDateTime };
