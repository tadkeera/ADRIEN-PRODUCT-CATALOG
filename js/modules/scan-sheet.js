/* =========================================================================
   MODULE — Scan sheet (نافذة المسح)

   One popup that does three things, in the order a rep actually needs them:
     1. try a real camera scan (QR code + product barcodes in one reader)
     2. let the code be typed when the camera is unavailable
     3. on any successful scan, resolve the product and open the official
        Health Canada record for THAT product automatically

   Design rules kept from the rest of the app:
     • the camera library is loaded from vendor/ first (works offline)
     • manual entry is always visible, never hidden behind the camera
     • no invented claims: an unknown code is reported honestly
   ========================================================================= */

import { el, refreshIcons } from '../core/utils.js';
import { t } from '../core/t.js';
import { state } from '../core/store.js';
import { openModal, closeModal, toast } from '../core/ui.js';
import { productByBarcode } from '../data/store.js';
import { licenceUrl, validateNpn } from './health-canada.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

const HTML5_QR = {
  local: './vendor/html5-qrcode.min.js',
  cdn: 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
};

/* Two formats families in one reader: 2D (QR) and 1D (retail barcodes). */
const SUPPORTED_FORMATS = () => {
  const lib = window.Html5QrcodeSupportedFormats;
  if (!lib) return undefined; // library default: everything it knows
  const wanted = [
    'QR_CODE', 'DATA_MATRIX', 'AZTEC', 'PDF_417',
    'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E',
    'CODE_128', 'CODE_39', 'CODE_93', 'ITF', 'CODABAR', 'RSS_14',
  ];
  const list = wanted.map((k) => lib[k]).filter((v) => typeof v === 'number');
  return list.length ? list : undefined;
};

let reader = null;       // Html5Qrcode instance
let running = false;
let starting = false;
let handled = false;     // guards against a double fire on the same frame

/* ----------------------------- library load ----------------------------- */

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const found = document.querySelector(`script[src="${src}"]`);
    if (found) {
      if (found.dataset.loaded === '1') return resolve();
      found.addEventListener('load', () => resolve(), { once: true });
      found.addEventListener('error', () => reject(new Error(src)), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = () => reject(new Error(src));
    document.head.append(s);
  });
}

async function ensureLibrary() {
  if (window.Html5Qrcode) return true;
  try {
    await loadScript(HTML5_QR.local);
  } catch { /* fall back to the CDN copy */ }
  if (!window.Html5Qrcode) {
    try { await loadScript(HTML5_QR.cdn); } catch { /* handled below */ }
  }
  return Boolean(window.Html5Qrcode);
}

/* ------------------------------ validation ------------------------------ */

/**
 * A retail barcode is 8–14 digits. Anything else a 1D reader returns
 * (an internal CODE-128 asset tag, for example) is not a product code.
 */
export function normaliseScan(raw) {
  const text = String(raw || '').trim();
  if (!text) return { kind: 'empty', value: '' };

  const digits = text.replace(/\D/g, '');
  const looksBarcode = /^\d{8,14}$/.test(digits) && digits.length === text.replace(/\s/g, '').length;
  if (looksBarcode) return { kind: 'barcode', value: digits };

  // A QR code may carry the NPN directly, or a link we printed ourselves.
  const npnFromLink = text.match(/[?&]npn=(\d{8})\b/);
  if (npnFromLink) return { kind: 'npn', value: npnFromLink[1] };

  const npn = validateNpn(digits);
  if (npn.ok) return { kind: 'npn', value: npn.digits };

  if (/^https?:\/\//i.test(text)) return { kind: 'url', value: text };
  return { kind: 'unknown', value: text };
}

/* --------------------------- resolution + open -------------------------- */

/**
 * Resolve a scanned code and open the official Health Canada record.
 * Returns the product when one matched, otherwise null.
 */
export function resolveAndOpen(code, { source = 'scan' } = {}) {
  const parsed = normaliseScan(code);
  let product = null;
  let npn = '';

  if (parsed.kind === 'barcode') {
    product = productByBarcode(parsed.value);
    npn = product?.npn || '';
  } else if (parsed.kind === 'npn') {
    npn = parsed.value;
    product = state.products.find((p) => String(p.npn || '').replace(/\D/g, '') === npn) || null;
  }

  track(EVENT_TYPES.SCAN_RESULT, {
    productId: product?.id || '',
    productName: product?.nameEn || '',
    metadata: { code: parsed.value.slice(0, 24), kind: parsed.kind, found: Boolean(product), source },
  });

  const url = npn ? licenceUrl(npn) : '';
  if (url) window.open(url, '_blank', 'noopener,noreferrer');

  showResult({ parsed, product, npn, url });
  return product;
}

/* ------------------------------- the sheet ------------------------------ */

function sheetShell() {
  const viewport = el('div', { class: 'scan-viewport', id: 'scan-viewport' },
    el('div', { class: 'vph', 'data-scan-placeholder': '' },
      el('i', { 'data-lucide': 'scan-line' }),
      el('div', { text: t('scanSheet.idle') }),
    ),
  );

  const startBtn = el('button', { class: 'btn btn-primary btn-sm', type: 'button', id: 'scan-start' },
    el('i', { 'data-lucide': 'camera' }), el('span', { text: t('scanSheet.start') }));

  const stopBtn = el('button', { class: 'btn btn-outline btn-sm', type: 'button', id: 'scan-stop', hidden: '' },
    el('i', { 'data-lucide': 'square' }), el('span', { text: t('scanSheet.stop') }));

  const input = el('input', {
    id: 'scan-manual', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr',
    placeholder: t('scanSheet.placeholder'), 'aria-label': t('scanSheet.placeholder'),
  });

  const goBtn = el('button', { class: 'btn btn-outline btn-sm', type: 'button', id: 'scan-manual-go' },
    el('i', { 'data-lucide': 'search' }), el('span', { text: t('scanSheet.go') }));

  const hint = el('p', { class: 'hint', style: 'font-size:11.5px;color:var(--muted);margin-top:10px' },
    el('span', { text: t('scanSheet.hint') }));

  const result = el('div', { id: 'scan-result', class: 'scan-result', hidden: '' });

  const body = el('div', {},
    viewport,
    el('div', { id: 'scan-controls', style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px' }, startBtn, stopBtn),
    el('div', { class: 'manual-entry' }, input, goBtn),
    hint,
    result,
  );

  return { body, viewport, startBtn, stopBtn, input, goBtn, result };
}

/** Renders the outcome of a scan inside the sheet. */
function showResult({ parsed, product, npn, url }) {
  const node = document.getElementById('scan-result');
  if (!node) return;
  node.innerHTML = '';
  node.hidden = false;

  const name = product ? (state.lang === 'ar' ? (product.nameAr || product.nameEn) : product.nameEn) : '';

  const head = el('div', { class: 'scan-result-code' },
    el('span', { class: 'srl', text: parsed.kind === 'barcode' ? t('scanSheet.detectedBarcode') : t('scanSheet.detectedCode') }),
    el('span', { class: 'srv', dir: 'ltr', text: parsed.value }),
  );

  const lines = [];
  if (product) {
    lines.push(el('div', { class: 'scan-hit' },
      el('i', { 'data-lucide': 'check-circle-2' }),
      el('div', {},
        el('strong', { text: name }),
        el('div', { style: 'font-size:12px;color:var(--muted)', text: `${product.id} · NPN ${npn}` }),
      ),
    ));
  } else if (npn) {
    lines.push(el('div', { class: 'alert', style: 'margin:0' },
      el('i', { 'data-lucide': 'alert-triangle' }),
      el('div', { text: t('scanSheet.notInCatalog') }),
    ));
  } else {
    lines.push(el('div', { class: 'alert', style: 'margin:0' },
      el('i', { 'data-lucide': 'alert-triangle' }),
      el('div', { text: t('scanSheet.noProductCode') }),
    ));
  }

  const actions = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
    url ? el('a', {
      class: 'btn btn-outline btn-sm', href: url, target: '_blank', rel: 'noopener noreferrer',
    }, el('i', { 'data-lucide': 'external-link' }), el('span', { text: t('scanSheet.openOfficial') })) : null,
    product ? el('button', {
      class: 'btn btn-primary btn-sm', type: 'button',
      onclick: () => { closeModal(); import('./product-modal.js').then((m) => m.openProduct(product, { trigger: 'scan-sheet' })); },
    }, el('i', { 'data-lucide': 'file-text' }), el('span', { text: t('catalog.quickView') })) : null,
    el('button', {
      class: 'btn btn-ghost btn-outline btn-sm', type: 'button',
      onclick: () => {
        node.hidden = true;
        const ctrl = document.getElementById('scan-controls');
        if (ctrl) ctrl.hidden = false;
        startScan();
      },
    }, el('i', { 'data-lucide': 'scan-line' }), el('span', { text: t('scanSheet.scanAgain') })),
  );

  node.append(head, ...lines, actions);

  // The camera controls belong to the scanning step, not to a finished result.
  const ctrl = document.getElementById('scan-controls');
  if (ctrl) ctrl.hidden = true;

  refreshIcons(node);
}

/* ------------------------------ camera control -------------------------- */

function placeholder(text) {
  const vp = document.getElementById('scan-viewport');
  if (!vp) return;
  vp.innerHTML = '';
  vp.append(el('div', { class: 'vph', 'data-scan-placeholder': '' },
    el('i', { 'data-lucide': 'scan-line' }), el('div', { text })));
  refreshIcons(vp);
}

function cameraError(reason) {
  if (reason === 'insecure') return t('scanner.camInsecure');
  if (reason === 'unsupported') return t('scanner.camUnsupported');
  return t('scanner.camDenied');
}

export async function startScan() {
  if (running || starting) return;
  const vp = document.getElementById('scan-viewport');
  if (!vp) return;

  const secure = window.isSecureContext || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!navigator.mediaDevices?.getUserMedia) { placeholder(cameraError('unsupported')); return; }
  if (!secure) { placeholder(cameraError('insecure')); return; }

  starting = true;
  const startBtn = document.getElementById('scan-start');
  const stopBtn = document.getElementById('scan-stop');
  if (startBtn) startBtn.disabled = true;

  try {
    if (!(await ensureLibrary())) throw new Error('library');

    // A sized host: html5-qrcode collapses an unsized element to 0x0.
    vp.innerHTML = '';
    const host = el('div', { id: 'scan-reader', style: 'position:absolute;inset:0;width:100%;height:100%' });
    vp.append(host, el('div', { class: 'scan-guide', 'aria-hidden': 'true' }));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    reader = new window.Html5Qrcode('scan-reader', {
      formatsToSupport: SUPPORTED_FORMATS(),
      verbose: false,
    });

    // Full frame, no qrbox / aspectRatio: cropping cuts 1D guard bars.
    await reader.start(
      { facingMode: 'environment' },
      { fps: 12 },
      onDecoded,
      () => { /* per-frame misses are normal */ },
    );

    running = true;
    if (startBtn) startBtn.hidden = true;
    if (stopBtn) stopBtn.hidden = false;
  } catch (err) {
    const denied = /NotAllowed|Permission/i.test(String(err?.name || err?.message || ''));
    placeholder(cameraError(denied ? 'denied' : 'unsupported'));
    toast(cameraError(denied ? 'denied' : 'unsupported'), { type: 'err' });
    if (startBtn) { startBtn.hidden = false; startBtn.disabled = false; }
  } finally {
    starting = false;
  }
}

function onDecoded(text) {
  if (handled) return;
  handled = true;

  // Snapshot before the library releases the stream, so the user still sees
  // the frame that was read rather than a black rectangle.
  const video = document.querySelector('#scan-viewport video');
  let still = null;
  if (video && video.videoWidth) {
    try {
      const c = document.createElement('canvas');
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      still = c.toDataURL('image/jpeg', 0.72);
    } catch { /* tainted canvas: keep the placeholder */ }
  }

  stopScan();

  const vp = document.getElementById('scan-viewport');
  if (vp && still) {
    vp.innerHTML = '';
    vp.append(el('img', { src: still, alt: '', style: 'width:100%;height:100%;object-fit:cover' }));
  }

  // Resolve first, then open the official record for the resolved product.
  resolveAndOpen(text, { source: 'camera' });
  setTimeout(() => { handled = false; }, 1200);
}

export async function stopScan() {
  if (reader && running) {
    try { await reader.stop(); await reader.clear(); } catch { /* already stopped */ }
  }
  reader = null;
  running = false;

  // html5-qrcode does not always end the track; a live track keeps the light on.
  // Pause before detaching: removing a playing element rejects play() and
  // surfaces as an uncaught error.
  document.querySelectorAll('#scan-viewport video').forEach((v) => {
    try { v.pause(); } catch { /* not playing */ }
    const stream = v.srcObject;
    if (stream?.getTracks) stream.getTracks().forEach((tr) => { try { tr.stop(); } catch { /* ended */ } });
    v.srcObject = null;
    v.remove();
  });

  const startBtn = document.getElementById('scan-start');
  const stopBtn = document.getElementById('scan-stop');
  if (startBtn) { startBtn.hidden = false; startBtn.disabled = false; }
  if (stopBtn) stopBtn.hidden = true;

  // Keep a visible result on screen; otherwise restore the idle placeholder.
  const hasResult = Boolean(document.querySelector('#scan-result:not([hidden])'));
  if (!hasResult) placeholder(t('scanSheet.idle'));
}

/* -------------------------------- opener -------------------------------- */

export function openScanSheet() {
  const ui = sheetShell();

  openModal({
    size: 'narrow',
    title: t('scanSheet.title'),
    subtitle: t('scanSheet.subtitle'),
    body: ui.body,
    foot: [
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => closeModal() },
        el('i', { 'data-lucide': 'x' }), el('span', { text: t('common.close') })),
    ],
    onClose: () => { stopScan(); },
  });

  ui.startBtn.addEventListener('click', () => startScan());
  ui.stopBtn.addEventListener('click', () => stopScan());

  const submit = () => {
    const raw = ui.input.value.trim();
    if (!raw) { ui.input.focus(); return; }
    stopScan();
    resolveAndOpen(raw, { source: 'manual' });
  };
  ui.goBtn.addEventListener('click', submit);
  ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });

  // Open the camera straight away — the user asked for a scanner, not a form.
  setTimeout(() => startScan(), 120);
}
