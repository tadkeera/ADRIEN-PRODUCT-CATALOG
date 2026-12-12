/* Hero NPN verification form — MODULE A */
import { el } from '../core/utils.js';
import { t } from '../core/t.js';
import { state } from '../core/store.js';
import { normalizeNpn, validateNpn, openOfficial, openSearch, licenceUrl } from '../modules/health-canada.js';
import { productByNpn } from '../data/store.js';
import { openProduct } from '../modules/product-modal.js';
import { openModal } from '../core/ui.js';
import { toast } from '../core/ui.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

export function bindVerify() {
  const form = document.getElementById('npn-form');
  const input = document.getElementById('npn-input');
  const counter = document.getElementById('npn-counter');
  const msg = document.getElementById('npn-msg');
  if (!form || !input) return;

  const setMsg = (text, invalid = false) => {
    if (msg) msg.textContent = text || '';
    if (msg) msg.style.color = invalid ? 'var(--danger)' : 'var(--ok)';
    input.setAttribute('aria-invalid', String(Boolean(invalid)));
  };

  const updateCounter = () => {
    const digits = normalizeNpn(input.value);
    if (input.value !== digits) input.value = digits;
    if (counter) counter.textContent = `${digits.length}/8`;
    if (digits.length === 8) {
      setMsg('', false);
    } else if (digits.length === 0) {
      setMsg('', false);
    } else {
      setMsg(t('hero.npnInvalid'), true);
    }
    return digits;
  };

  input.addEventListener('input', updateCounter);
  input.addEventListener('paste', () => setTimeout(updateCounter, 0));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = validateNpn(input.value);
    updateCounter();
    if (!result.ok) {
      setMsg(result.code === 'empty' ? t('hero.npnEmpty') : t('hero.npnInvalid'), true);
      input.focus();
      return;
    }

    const product = productByNpn(result.digits);
    track(EVENT_TYPES.NPN_ATTEMPT, {
      productId: product?.id || '',
      productName: product?.nameEn || '',
      metadata: { npn: result.digits, foundLocal: Boolean(product), source: 'hero' },
    });

    // Always offer the official record — our catalog is not an authority.
    openOfficial(result.digits);

    openModal({
      size: 'narrow',
      title: product ? t('hero.npnFoundLocal') : t('hero.npnNotFoundLocal'),
      subtitle: `NPN ${result.digits}`,
      body: [
        product
          ? el('div', {},
              el('table', { class: 'info-table' }, el('tbody', {},
                el('tr', {}, el('th', { text: t('common.product') }), el('td', { text: state.lang === 'ar' ? (product.nameAr || product.nameEn) : product.nameEn })),
                el('tr', {}, el('th', { text: 'ID' }), el('td', { text: product.id })),
                el('tr', {}, el('th', { text: t('modal.packSize') }), el('td', { text: product.packSize })),
              )),
              el('div', { class: 'alert info', style: 'margin-top:14px' },
                el('i', { 'data-lucide': 'info' }),
                el('div', { text: t('hero.npnOpenOfficial') }),
              ),
            )
          : el('div', { class: 'alert' },
              el('i', { 'data-lucide': 'alert-triangle' }),
              el('div', { text: state.lang === 'ar'
                ? 'هذا الرقم غير مسجّل في دليل اليمن. قد يكون منتجاً كندياً آخر — تحقق من السجل الرسمي المفتوح في تبويب جديد.'
                : 'This number is not registered in the Yemen formulary. It may be another Canadian product — check the official record that just opened in a new tab.' }),
            ),
      ],
      foot: [
        el('a', { class: 'btn btn-outline btn-sm', href: licenceUrl(result.digits), target: '_blank', rel: 'noopener noreferrer' },
          el('i', { 'data-lucide': 'external-link' }), el('span', { text: t('modal.openHealthCanada') })),
        product
          ? el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { import('../core/ui.js').then((m) => m.closeModal()); openProduct(product, { trigger: 'npn-verify' }); } },
              el('i', { 'data-lucide': 'file-text' }), el('span', { text: t('catalog.quickView') }))
          : null,
      ].filter(Boolean),
    });
  });

  document.getElementById('npn-search-link')?.addEventListener('click', () => openSearch());
  // Opens the scan sheet: camera + manual entry in one popup, and the official
  // Health Canada record opens by itself once a code is read.
  document.getElementById('npn-ocr-link')?.addEventListener('click', () => {
    import('../modules/scan-sheet.js').then((m) => m.openScanSheet());
  });
}
