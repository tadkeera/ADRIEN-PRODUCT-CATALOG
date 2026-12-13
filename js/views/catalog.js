/* =========================================================================
   MODULE C — Interactive clinical formulary
   Specialty filters, search, dual persona, quick view.
   ========================================================================= */

import { el, debounce, refreshIcons } from '../core/utils.js';
import { t } from '../core/t.js';
import { state, setState } from '../core/store.js';
import { activeProducts } from '../data/store.js';
import { CATEGORIES } from '../data/fallback-products.js';
import { openProduct } from '../modules/product-modal.js';

const isPendingValue = (v) => !v || /pending|not yet provided|not provided|documentation required/i.test(String(v));

function catLabel(id) {
  const cat = CATEGORIES.find((c) => c.id === id);
  if (!cat) return id;
  return state.lang === 'ar' ? cat.ar : cat.en;
}

function monogram(product) {
  const words = String(product.nameEn || '').split(/\s+/).filter(Boolean);
  return (words[0]?.[0] || 'A') + (words[1]?.[0] || '');
}

function productCard(product) {
  const name = state.lang === 'ar' ? (product.nameAr || product.nameEn) : product.nameEn;
  const hasNpn = String(product.npn || '').replace(/\D/g, '').length === 8;
  const hasBarcode = !isPendingValue(product.barcode);

  const card = el('button', {
    class: 'product-card',
    type: 'button',
    'aria-label': `${name} — ${t('catalog.quickView')}`,
    onclick: () => openProduct(product, { trigger: 'catalog' }),
  },
    el('div', { class: 'pc-visual' },
      product.imageUrl
        ? el('img', {
            src: product.imageUrl,
            alt: state.lang === 'ar' ? `صورة عبوة ${name}` : `${product.nameEn} pack shot`,
            loading: 'lazy',
            decoding: 'async',
            // A broken remote URL must degrade to the monogram, never a torn icon.
            onerror: (e) => {
              // v2.0: try the second gallery shot before giving up on the monogram.
              const fallback = (product.gallery || []).slice(1).find((g) => g && g !== product.imageUrl);
              const img = e.currentTarget;
              if (fallback && img.dataset.fallbackTried !== '1') {
                img.dataset.fallbackTried = '1';
                img.src = fallback;
                return;
              }
              img.replaceWith(el('div', { class: 'pc-monogram', text: monogram(product) }));
            },
          })
        : el('div', { class: 'pc-monogram', text: monogram(product) }),
      el('span', { class: 'pc-cat', text: catLabel(product.category) }),
    ),
    el('div', { class: 'pc-body' },
      el('h3', { class: 'pc-name' }, name,
        state.lang === 'ar' && product.nameEn ? el('small', { dir: 'ltr', text: product.nameEn }) : null,
      ),
      el('div', { class: 'pc-meta' },
        el('span', { class: 'tag' }, el('i', { 'data-lucide': 'package' }), el('span', { text: product.packSize })),
        hasNpn
          ? el('span', { class: 'tag tag-teal', title: product.npn }, el('i', { 'data-lucide': 'shield-check' }), el('span', { text: t('catalog.npnVerified') }))
          : el('span', { class: 'tag tag-pending' }, el('i', { 'data-lucide': 'clock' }), el('span', { text: t('catalog.npnPending') })),
        hasBarcode ? el('span', { class: 'tag' }, el('i', { 'data-lucide': 'barcode' })) : null,
      ),
      el('div', { class: 'pc-foot' },
        el('span', { class: 'view' }, el('span', { text: t('catalog.quickView') }), el('i', { 'data-lucide': state.lang === 'ar' ? 'arrow-left' : 'arrow-right' })),
      ),
    ),
  );
  return card;
}

function matches(product, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const haystack = [
    product.nameEn, product.nameAr, product.originalName, product.id,
    product.npn, product.barcode, product.composition, product.packSize,
    catLabel(product.category),
  ].join(' ').toLowerCase();
  return haystack.includes(q);
}

function filteredProducts() {
  return activeProducts().filter((p) => {
    if (state.categoryFilter !== 'all' && p.category !== state.categoryFilter) return false;
    return matches(p, state.query);
  });
}

export function renderCatalog(root) {
  if (!root) return;
  const grid = root.querySelector('[data-catalog-grid]');
  const meta = root.querySelector('[data-catalog-meta]');
  const chipsWrap = root.querySelector('[data-catalog-chips]');
  const personaBtns = root.querySelectorAll('[data-persona]');
  const searchInput = root.querySelector('[data-catalog-search]');

  // Persona buttons reflect state.
  personaBtns.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.persona === state.persona)));

  // Category chips with live counts.
  const all = activeProducts();
  const counts = all.reduce((acc, p) => ({ ...acc, [p.category]: (acc[p.category] || 0) + 1 }), {});
  chipsWrap.innerHTML = '';
  const makeChip = (id, label, count) => {
    const chip = el('button', {
      class: 'chip', type: 'button',
      'aria-pressed': String(state.categoryFilter === id),
      onclick: () => { setState({ categoryFilter: id }); renderCatalog(root); },
    }, el('span', { text: label }));
    if (count !== null) chip.append(el('span', { class: 'count', text: String(count) }));
    return chip;
  };
  chipsWrap.append(makeChip('all', t('catalog.all'), all.length));
  CATEGORIES.forEach((c) => chipsWrap.append(makeChip(c.id, state.lang === 'ar' ? c.ar : c.en, counts[c.id] || 0)));

  // Results.
  const list = filteredProducts();
  grid.innerHTML = '';
  if (!list.length) {
    grid.append(el('div', { class: 'empty-state', style: 'grid-column:1/-1' },
      el('i', { 'data-lucide': 'search-x' }),
      el('p', { text: t('catalog.empty') }),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => { setState({ query: '', categoryFilter: 'all' }); if (searchInput) searchInput.value = ''; renderCatalog(root); } },
        el('span', { text: t('catalog.clear') })),
    ));
  } else {
    list.forEach((p) => grid.append(productCard(p)));
  }

  if (searchInput && searchInput.value !== state.query) searchInput.value = state.query;

  const personaNote = root.querySelector('[data-persona-note]');
  if (personaNote) personaNote.textContent = state.persona === 'physician' ? t('catalog.docMode') : t('catalog.pharmMode');
  if (meta) meta.textContent = t('catalog.results', { n: list.length });
  // Keep the static shell copy in sync with the active language.
  const title = document.querySelector('[data-i18n="catalog.title"]');
  if (title) title.textContent = t('catalog.title');
  const lead = document.querySelector('#catalog .section-head p');
  if (lead) lead.textContent = t('catalog.lead');
  const kicker = document.querySelector('[data-i18n="catalog.kicker"]');
  if (kicker) kicker.textContent = t('catalog.kicker');

  refreshIcons(grid);
  refreshIcons(chipsWrap);
}

export function bindCatalog(root) {
  if (!root) return;

  const searchInput = root.querySelector('[data-catalog-search]');
  const onSearch = debounce((value) => {
    setState({ query: value.trim() });
    renderCatalog(root);
  }, 180);
  searchInput?.addEventListener('input', (e) => onSearch(e.target.value));

  root.querySelectorAll('[data-persona]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setState({ persona: btn.dataset.persona });
      renderCatalog(root);
    });
  });

  renderCatalog(root);
}
