/* =========================================================================
   MODULE B — Dual scanner (barcode + NPN OCR)
   -------------------------------------------------------------------------
   Real camera streams: html5-qrcode for 1D barcodes, Tesseract.js for OCR
   of the NPN block. Both libraries are loaded lazily from CDN and cached by
   the service worker — we never claim they work offline before that cache
   exists.

   Every failure path has a manual-entry escape hatch. That is a permanent
   product decision, not a fallback for a demo.
   ========================================================================= */

import { el, refreshIcons } from '../core/utils.js';
import { t } from '../core/t.js';
import { openProduct } from './product-modal.js';
import { validateNpn, openOfficial } from './health-canada.js';
import { productByNpn, productByBarcode } from '../data/store.js';
import { toast, openModal } from '../core/ui.js';
import { track, EVENT_TYPES } from '../core/analytics.js';
import { state } from '../core/store.js';

const CDN = {
  // Vendored copy first: barcode scanning must work with no connection at all.
  // The CDN is only a fallback if the local file is missing.
  html5QrcodeLocal: './vendor/html5-qrcode.min.js',
  html5Qrcode: 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
  tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js',
  tesseractWorker: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/worker.min.js',
  tessCore: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/',
  tessLang: 'https://tessdata.projectnaptha.com/4.0.0',
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') resolve();
      else existing.addEventListener('load', () => resolve(), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.append(s);
  });
}

/* Camera support triage — the honest version. */
export function cameraSupport() {
  const secure = window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'unsupported' };
  if (!secure) return { ok: false, reason: 'insecure' };
  return { ok: true };
}

function cameraErrorText(reason) {
  if (reason === 'denied' || reason === 'NotAllowedError') return t('scanner.camDenied');
  if (reason === 'insecure') return t('scanner.camInsecure');
  if (reason === 'unsupported') return t('scanner.camUnsupported');
  return t('scanner.camDenied');
}

/* ------------------------------------------------------------------ */
/* Panel switching                                                     */
/* ------------------------------------------------------------------ */

let currentTab = 'barcode';

export function bindScanner() {
  const tabs = document.querySelectorAll('[data-scan-tab]');
  const panels = document.querySelectorAll('[data-scan-panel]');

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentTab = btn.dataset.scanTab;
      tabs.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      panels.forEach((p) => { p.hidden = p.dataset.scanPanel !== currentTab; });
      if (currentTab === 'barcode') stopOcr();
      else stopBarcode();
    });
  });

  bindBarcode();
  bindOcr();
}

/* ------------------------------------------------------------------ */
/* Barcode                                                             */
/* ------------------------------------------------------------------ */

let html5Qr = null;
let barcodeRunning = false;

function barcodePlaceholder(text) {
  const vp = document.getElementById('barcode-viewport');
  if (!vp) return;
  const existing = vp.querySelector('[data-scan-placeholder]');
  if (existing) {
    existing.querySelector('div').textContent = text;
    return;
  }
  const ph = el('div', { class: 'vph', 'data-scan-placeholder': '' }, el('i', { 'data-lucide': 'camera' }), el('div', { text }));
  vp.querySelectorAll('video, canvas, #barcode-reader').forEach((n) => n.remove());
  vp.append(ph);
  refreshIcons(vp);
}

async function startBarcode() {
  const support = cameraSupport();
  if (!support.ok) {
    barcodePlaceholder(cameraErrorText(support.reason));
    track(EVENT_TYPES.CAMERA_BLOCKED, { metadata: { mode: 'barcode', reason: support.reason } });
    toast(cameraErrorText(support.reason), { type: 'err' });
    return;
  }

  const vp = document.getElementById('barcode-viewport');
  const startBtn = document.getElementById('barcode-start');
  const stopBtn = document.getElementById('barcode-stop');
  const torchBtn = document.getElementById('barcode-torch');

  try {
    startBtn.disabled = true;
    try {
      await loadScript(CDN.html5QrcodeLocal);
    } catch { /* fall through to the CDN copy */ }
    if (!window.Html5Qrcode) await loadScript(CDN.html5Qrcode);
    if (!window.Html5Qrcode) throw new Error('Html5Qrcode unavailable');

    // Keep the live <video> preview untouched: html5-qrcode clears its host.
    const reader = el('div', { id: 'barcode-reader', style: 'position:absolute;inset:0;z-index:2;width:100%;height:100%' });
    vp.append(reader);

    html5Qr = new window.Html5Qrcode('barcode-reader', { formatsToSupport: undefined, verbose: false });

    await html5Qr.start(
      { facingMode: 'environment' },
      // No qrbox and no aspectRatio: both make the library crop the incoming
      // frame, which cuts the barcode guard bars on wide sensors and produces
      // zero decodes. Scan the full frame; the golden guide is CSS only.
      { fps: 10 },
      (decodedText) => onBarcode(decodedText),
      () => { /* per-frame misses are normal */ },
    );

    barcodeRunning = true;
    stopBtn.hidden = false;
    startBtn.hidden = true;
    if (torchBtn && html5Qr.getRunningTrackCapabilities?.().torch) torchBtn.hidden = false;
  } catch (err) {
    console.warn('[scanner] barcode start failed', err);
    const denied = /NotAllowed|Permission/i.test(String(err?.name || err?.message || ''));
    barcodePlaceholder(cameraErrorText(denied ? 'denied' : 'unsupported'));
    toast(cameraErrorText(denied ? 'denied' : 'unsupported'), { type: 'err' });
    startBtn.disabled = false;
  }
}

async function stopBarcode() {
  const startBtn = document.getElementById('barcode-start');
  const stopBtn = document.getElementById('barcode-stop');
  const torchBtn = document.getElementById('barcode-torch');
  if (html5Qr && barcodeRunning) {
    try { await html5Qr.stop(); await html5Qr.clear(); } catch { /* already stopped */ }
  }
  html5Qr = null;
  barcodeRunning = false;

  // Belt and braces: html5-qrcode does not always end the MediaStreamTrack when
  // the read succeeds, and a live track keeps the camera light on. Stop them.
  document.querySelectorAll('#barcode-viewport video').forEach((v) => {
    const stream = v.srcObject;
    if (stream && typeof stream.getTracks === 'function') {
      stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* already ended */ } });
    }
    v.srcObject = null;
    v.remove();
  });
  if (startBtn) { startBtn.hidden = false; startBtn.disabled = false; }
  if (stopBtn) stopBtn.hidden = true;
  if (torchBtn) torchBtn.hidden = true;
  barcodePlaceholder(t('scanner.idle'));
}

function onBarcode(code) {
  const product = productByBarcode(code);
  stopBarcode();
  if (!product) {
    toast(`${t('scanner.barcodeNone')} (${code})`, { type: 'err' });
    showNotFound({ code, kind: 'barcode' });
    return;
  }
  track(EVENT_TYPES.PRODUCT_VIEW, {
    productId: product.id, productName: product.nameEn,
    metadata: { via: 'barcode', code },
  });
  openProduct(product, { trigger: 'barcode-scan' });
}

function bindBarcode() {
  document.getElementById('barcode-start')?.addEventListener('click', startBarcode);
  document.getElementById('barcode-stop')?.addEventListener('click', stopBarcode);

  document.getElementById('barcode-torch')?.addEventListener('click', async () => {
    try { await html5Qr?.applyVideoConstraints({ advanced: [{ torch: true }] }); } catch { /* unsupported */ }
  });

  const manual = () => {
    const input = document.getElementById('barcode-manual');
    const value = String(input.value || '').replace(/\D/g, '');
    if (!value) { input.focus(); return; }
    const product = productByBarcode(value);
    if (product) {
      track(EVENT_TYPES.PRODUCT_VIEW, { productId: product.id, productName: product.nameEn, metadata: { via: 'barcode-manual', code: value } });
      openProduct(product, { trigger: 'barcode-manual' });
    } else {
      showNotFound({ code: value, kind: 'barcode' });
    }
  };
  document.getElementById('barcode-manual-go')?.addEventListener('click', manual);
  document.getElementById('barcode-manual')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') manual(); });
}

/* ------------------------------------------------------------------ */
/* OCR                                                                 */
/* ------------------------------------------------------------------ */

let ocrStream = null;
let ocrWorker = null;
let ocrRaf = null;
let ocrBusy = false;

function ocrPlaceholder(text) {
  const vp = document.getElementById('ocr-viewport');
  if (!vp) return;
  const guide = vp.querySelector('[data-ocr-guide]');
  if (guide) guide.hidden = true;
  vp.querySelectorAll('video, canvas').forEach((n) => n.remove());
  let ph = vp.querySelector('[data-scan-placeholder]');
  if (!ph) {
    ph = el('div', { class: 'vph', 'data-scan-placeholder': '' }, el('i', { 'data-lucide': 'scan-text' }), el('div'));
    vp.prepend(ph);
  }
  ph.hidden = false;
  ph.querySelector('div').textContent = text;
  refreshIcons(vp);
}

async function startOcr() {
  const support = cameraSupport();
  if (!support.ok) {
    ocrPlaceholder(cameraErrorText(support.reason));
    toast(cameraErrorText(support.reason), { type: 'err' });
    return;
  }
  const vp = document.getElementById('ocr-viewport');
  const startBtn = document.getElementById('ocr-start');
  const captureBtn = document.getElementById('ocr-capture');
  const stopBtn = document.getElementById('ocr-stop');

  try {
    startBtn.disabled = true;
    ocrStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    vp.querySelectorAll('[data-scan-placeholder]').forEach((n) => { n.hidden = true; });
    const video = el('video', { autoplay: '', playsinline: '', muted: '' });
    video.srcObject = ocrStream;
    vp.append(video);
    vp.querySelector('[data-ocr-guide]').hidden = false;

    startBtn.hidden = true;
    captureBtn.hidden = false;
    stopBtn.hidden = false;
  } catch (err) {
    const denied = /NotAllowed|Permission/i.test(String(err?.name || err?.message || ''));
    ocrPlaceholder(cameraErrorText(denied ? 'denied' : 'unsupported'));
    toast(cameraErrorText(denied ? 'denied' : 'unsupported'), { type: 'err' });
    if (startBtn) startBtn.disabled = false;
  }
}

function stopOcr() {
  if (ocrRaf) cancelAnimationFrame(ocrRaf);
  ocrRaf = null;
  if (ocrStream) ocrStream.getTracks().forEach((tr) => tr.stop());
  ocrStream = null;
  const startBtn = document.getElementById('ocr-start');
  const captureBtn = document.getElementById('ocr-capture');
  const stopBtn = document.getElementById('ocr-stop');
  if (startBtn) { startBtn.hidden = false; startBtn.disabled = false; }
  if (captureBtn) captureBtn.hidden = true;
  if (stopBtn) stopBtn.hidden = true;
  ocrPlaceholder(t('scanner.idle'));
}

async function ensureOcrWorker() {
  if (ocrWorker) return ocrWorker;
  const progress = document.getElementById('ocr-progress');
  const bar = progress?.firstElementChild;
  if (progress) progress.hidden = false;

  await loadScript(CDN.tesseract);
  if (!window.Tesseract) throw new Error('Tesseract unavailable');

  ocrWorker = await window.Tesseract.createWorker('eng', 1, {
    workerPath: CDN.tesseractWorker,
    corePath: CDN.tessCore,
    langPath: CDN.tessLang,
    logger: (m) => {
      if (bar && m.progress !== undefined) bar.style.width = `${Math.round(m.progress * 100)}%`;
    },
  });

  // PSM 6 (uniform block) rather than 7 (single line): the guide often spans
  // a second line of label text, and PSM 7 returns nothing in that case.
  await ocrWorker.setParameters({
    tessedit_char_whitelist: '0123456789',
    tessedit_pageseg_mode: '6',
  });
  if (progress) progress.hidden = true;
  return ocrWorker;
}

function cropNpnZone(video) {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return null;
  // The guide occupies the middle band (34% → 66% height, 8% → 92% width).
  const sx = Math.round(w * 0.08);
  const sy = Math.round(h * 0.34);
  const sw = Math.round(w * 0.84);
  const sh = Math.round(h * 0.32);

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);

  // Light grayscale + contrast boost improves digit recognition a lot.
  const img = ctx.getImageData(0, 0, sw, sh);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const boosted = v > 140 ? 255 : v < 90 ? 0 : v;
    d[i] = d[i + 1] = d[i + 2] = boosted;
  }
  ctx.putImageData(img, 0, 0);

  // Tesseract needs roughly 30px of glyph height to be reliable; the guide band
  // is often shorter than that on a phone, so scale 2x before recognition.
  const up = document.createElement('canvas');
  up.width = sw * 2;
  up.height = sh * 2;
  const upCtx = up.getContext('2d');
  upCtx.imageSmoothingEnabled = true;
  upCtx.imageSmoothingQuality = 'high';
  upCtx.drawImage(canvas, 0, 0, up.width, up.height);
  return up;
}

/**
 * Recognise an 8-digit NPN from a prepared canvas.
 * Exported so the acceptance tests exercise the same code the UI runs.
 */
export async function recognizeNpn(canvas) {
  const worker = await ensureOcrWorker();
  const { data } = await worker.recognize(canvas);
  const digits = String(data.text || '').replace(/\D/g, '');
  const exact = digits.match(/(\d{8})/);
  return {
    raw: digits,
    candidate: exact ? exact[1] : (digits.length >= 8 ? digits.slice(0, 8) : ''),
    confidence: Math.round(data.confidence || 0),
    text: String(data.text || '').trim(),
  };
}

async function captureAndRead() {
  if (ocrBusy) return;
  const vp = document.getElementById('ocr-viewport');
  const video = vp?.querySelector('video');
  const resultBox = document.getElementById('ocr-result');
  if (!video) return;

  ocrBusy = true;
  try {
    const canvas = cropNpnZone(video);
    if (!canvas) return;
    if (resultBox) { resultBox.classList.add('empty'); resultBox.textContent = t('scanner.ocrProgress'); }

    const result = await recognizeNpn(canvas);
    const rawDigits = result.raw;
    const candidate = result.candidate;

    if (resultBox) {
      resultBox.classList.remove('empty');
      resultBox.textContent = candidate ? candidate.split('').join(' ') : '— — — — — — — —';
    }

    track(EVENT_TYPES.OCR_SCAN, { metadata: { digits: rawDigits.slice(0, 24), candidate } });

    if (candidate && candidate.length === 8) {
      confirmNpn(candidate);
    } else {
      if (resultBox) resultBox.classList.add('empty');
      toast(t('scanner.ocrNone'), { type: 'err', timeout: 6000 });
    }
  } catch (err) {
    console.warn('[scanner] OCR failed', err);
    toast(t('scanner.ocrNone'), { type: 'err' });
  } finally {
    ocrBusy = false;
    const progress = document.getElementById('ocr-progress');
    if (progress) { progress.hidden = true; progress.firstElementChild.style.width = '0'; }
  }
}

/** Show the OCR/manual candidate and let the user correct it before verifying. */
function confirmNpn(digits) {
  const product = productByNpn(digits);
  const input = document.getElementById('ocr-manual');
  if (input) input.value = digits;

  const inputEl = el('input', {
    class: 'npn-input', id: 'ocr-confirm-input', inputmode: 'numeric', maxlength: '8', dir: 'ltr', value: digits,
    style: 'letter-spacing:.3em;text-align:center',
  });

  const proceed = () => {
    const check = validateNpn(inputEl.value);
    if (!check.ok) { inputEl.setAttribute('aria-invalid', 'true'); return; }
    const found = productByNpn(check.digits);
    track(EVENT_TYPES.NPN_ATTEMPT, {
      productId: found?.id || '', productName: found?.nameEn || '',
      metadata: { npn: check.digits, foundLocal: Boolean(found), source: 'ocr' },
    });
    openOfficial(check.digits);
    if (found) {
      import('../core/ui.js').then((m) => m.closeModal());
      openProduct(found, { trigger: 'ocr' });
    }
  };

  openModal({
    size: 'narrow',
    title: t('scanner.ocrFound'),
    subtitle: t('hero.verifyHint'),
    body: [
      el('div', { style: 'display:grid;gap:12px' },
        inputEl,
        product
          ? el('div', { class: 'alert ok' }, el('i', { 'data-lucide': 'check-circle' }),
              el('div', { text: `${t('hero.npnFoundLocal')}: ${product.nameEn}` }))
          : el('div', { class: 'alert' }, el('i', { 'data-lucide': 'alert-triangle' }),
              el('div', { text: t('hero.npnNotFoundLocal') })),
        el('p', { style: 'font-size:12px;color:var(--muted)', text: t('hero.npnOpenOfficial') }),
      ),
    ],
    foot: [
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => import('../core/ui.js').then((m) => m.closeModal()) }, t('common.cancel')),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: proceed },
        el('i', { 'data-lucide': 'external-link' }), el('span', { text: t('hero.npnBtn') })),
    ],
  });
  inputEl.addEventListener('input', () => { inputEl.value = inputEl.value.replace(/\D/g, '').slice(0, 8); });
}

function showNotFound({ code, kind }) {
  openModal({
    size: 'narrow',
    title: t('scanner.notFound'),
    body: [
      el('div', { class: 'alert' }, el('i', { 'data-lucide': 'alert-triangle' }),
        el('div', { text: kind === 'barcode'
          ? `${t('scanner.barcodeNone')} (${code})`
          : `${t('hero.npnNotFoundLocal')} (${code})` })),
      el('p', { style: 'font-size:12px;color:var(--muted)', text: t('modal.govNote') }),
    ],
    foot: [el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => import('../core/ui.js').then((m) => m.closeModal()) }, t('common.close'))],
  });
}

function bindOcr() {
  document.getElementById('ocr-start')?.addEventListener('click', startOcr);
  document.getElementById('ocr-stop')?.addEventListener('click', stopOcr);
  document.getElementById('ocr-capture')?.addEventListener('click', captureAndRead);

  const manual = () => {
    const input = document.getElementById('ocr-manual');
    const digits = String(input.value || '').replace(/\D/g, '');
    const check = validateNpn(digits);
    if (!check.ok) { toast(t('hero.npnInvalid'), { type: 'err' }); input.focus(); return; }
    confirmNpn(check.digits);
  };
  document.getElementById('ocr-manual-go')?.addEventListener('click', manual);
  document.getElementById('ocr-manual')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') manual(); });
}

export function stopAllCameras() {
  stopBarcode();
  stopOcr();
}
