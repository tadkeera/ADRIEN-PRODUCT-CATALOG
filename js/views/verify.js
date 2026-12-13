/* Hero NPN verification form — MODULE A

   Behaviour required by the v2.0 specification:
     • manual entry only — the platform never requests the camera
     • a valid 8-digit NPN always opens the official Health Canada record
     • an NPN that is absent from the local Yemen catalogue NEVER produces a
       blocking dialog and never implies the product is unlicensed
     • when a local record does exist, a small inline preview appears
   ========================================================================= */

import { el } from '../core/utils.js';
import { t } from '../core/t.js';
import { state } from '../core/store.js';
import { normalizeNpn, validateNpn, openOfficial, openSearch, licenceUrl } from '../modules/health-canada.js';
import { productByNpn } from '../data/store.js';
import { openProduct } from '../modules/product-modal.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

export function bindVerify() {
  const form = document.getElementById('npn-form');
  const input = document.getElementById('npn-input');
  const counter = document.getElementById('npn-counter');
  const msg = document.getElementById('npn-msg');
  const preview = document.getElementById('npn-preview');
  if (!form || !input) return;

  const setMsg = (text, invalid = false) => {
    if (msg) msg.textContent = text || '';
    if (msg) msg.style.color = invalid ? 'var(--danger)' : 'var(--muted)';
    input.setAttribute('aria-invalid', String(Boolean(invalid)));
  };

  const clearPreview = () => {
    if (preview) {
      preview.hidden = true;
      preview.innerHTML = '';
    }
  };

  const updateCounter = () => {
    const digits = normalizeNpn(input.value);
    if (input.value !== digits) input.value = digits;
    if (counter) counter.textContent = `${digits.length}/8`;

    if (digits.length === 8) setMsg('', false);
    else if (digits.length === 0) setMsg('', false);
    else setMsg(t('hero.npnInvalid'), true);

    if (digits.length < 8) clearPreview();
    return digits;
  };

  input.addEventListener('input', updateCounter);
  input.addEventListener('paste', () => setTimeout(updateCounter, 0));

  /** A quiet inline card — only when the number is in the local formulary. */
  const renderPreview = (product, npn) => {
    if (!preview) return;
    preview.innerHTML = '';
    preview.hidden = false;

    const name = state.lang === 'ar' ? (product.nameAr || product.nameEn) : product.nameEn;
    preview.append(
      el('div', { class: 'npn-preview-card' },
        el('img', {
          class: 'npn-preview-img',
          src: product.image || 'assets/logo.png',
          alt: '',
          onerror: (e) => { e.target.style.display = 'none'; },
        }),
        el('div', { class: 'npn-preview-text' },
          el('strong', { text: name }),
          el('span', { text: `${product.id} · NPN ${npn}` }),
        ),
        el('button', {
          class: 'btn btn-outline btn-sm', type: 'button',
          onclick: () => openProduct(product, { trigger: 'npn-verify' }),
        }, el('i', { 'data-lucide': 'file-text' }), el('span', { text: t('catalog.quickView') })),
      ),
    );
    import('../core/utils.js').then((m) => m.refreshIcons(preview));
  };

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

    // The official record always opens. Verification is Health Canada's job.
    openOfficial(result.digits);

    // No dialog, no error, no claim about licensing.
    setMsg(t('hero.npnOpened'), false);
    if (product) renderPreview(product, result.digits);
    else clearPreview();
  });

  // Keep the counter honest if the value is set programmatically.
  updateCounter();
}
