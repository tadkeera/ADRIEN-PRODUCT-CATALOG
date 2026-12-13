/* =========================================================================
   PHASE 3 — Product editor (full CRUD surface for the management portal)

   WHAT THIS FILE DOES
   • Renders a create/edit form for one product, with a gallery + PDF area.
   • Accepts real files: images are resized/re-encoded in the browser, PDFs are
     kept byte-for-byte. Nothing is ever turned into a Base64 blob inside the
     product record.
   • Wraps the existing validated save paths (saveProductOverride → store
     validation → localStorage) and the optional cloud push.

   FILE STORAGE — OWNER DECISION: GOOGLE DRIVE
   The upload path below calls the Apps Script endpoint with
   `action: 'drive.upload'` and expects `{ ok, url, name, size, mimeType }`.
   That endpoint is part of the Google Apps Script project, NOT of this static
   site, and it could not be exercised from this environment. Therefore:
     · with no endpoint configured the form stays usable and every file is
       marked “لم يُرفع — Google Drive غير مُهيَّأ”;
     · with an endpoint configured it posts and records the returned Drive URL;
     · an offline or failing upload NEVER blocks saving the text fields.
   See docs/PROJECT_DOCUMENTATION_V2.md §Drive for the exact contract, and for
   the statement that this has not been tested against a live Google account.
   ========================================================================= */

import { el, refreshIcons, copyToClipboard, fmtDateTime } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state } from '../../core/store.js';
import { toast, field } from '../../core/ui.js';
import { Settings } from '../../config.js';
import {
  newProduct, validateProduct, safeImageUrl, safeUrl, emptyVault,
  saveProductOverride, saveTeamOverride, deleteProductOverride, restoreProductOverride,
  locallyDeletedIds, localOverrides,
} from '../../data/store.js';
import { CATEGORIES, PENDING } from '../../data/fallback-products.js';

const MAX_IMAGE_SIDE = 1600;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // before re-encode
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const GALLERY_MAX = 6;

const L = () => state.lang === 'ar';

/* ------------------------------------------------------------------ */
/* Admin token — lives in memory for this page only                    */
/* ------------------------------------------------------------------ */

let adminToken = '';

export function setAdminToken(token) { adminToken = String(token || '').trim(); }
export function getAdminToken() { return adminToken; }

/* ------------------------------------------------------------------ */
/* Cloud bridge (shared with the settings tab)                         */
/* ------------------------------------------------------------------ */

export async function gasCall(action, payload = {}) {
  const endpoint = Settings.get('endpoints.gasApi');
  if (!endpoint || !safeUrl(endpoint)) return { ok: false, reason: 'not-configured' };
  if (!adminToken) return { ok: false, reason: 'no-admin-token' };
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, adminToken, payload }),
      redirect: 'follow',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) return { ok: false, reason: data.error || `HTTP ${res.status}` };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: String(err.message || err) };
  }
}

/* ------------------------------------------------------------------ */
/* Image pipeline                                                      */
/* ------------------------------------------------------------------ */

/** Validate + downscale an image File in the browser. Never throws upward. */
export function prepareImage(file) {
  return new Promise((resolve) => {
    if (!file || !/^image\/(png|jpe?g|webp)$/i.test(file.type || '')) {
      resolve({ ok: false, reason: L() ? 'صيغة الصورة غير مدعومة (PNG أو JPG أو WebP فقط).' : 'Unsupported image type (PNG/JPG/WebP only).' });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      resolve({ ok: false, reason: L() ? 'حجم الصورة يتجاوز 6 ميغابايت.' : 'Image is larger than 6 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, reason: L() ? 'تعذّرت قراءة الملف.' : 'The file could not be read.' });
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ ok: false, reason: L() ? 'الملف ليس صورة صالحة.' : 'The file is not a valid image.' });
      img.onload = () => {
        const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF'; // flatten transparency so JPEG stays clean
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = '';
        try { dataUrl = canvas.toDataURL('image/jpeg', 0.86); } catch { dataUrl = ''; }
        if (!dataUrl) {
          resolve({ ok: false, reason: L() ? 'تعذّر تجهيز الصورة (قيود المتصفح).' : 'The image could not be processed (browser restriction).' });
          return;
        }
        resolve({ ok: true, dataUrl, name: file.name, width: w, height: h, bytes: Math.round((dataUrl.length * 3) / 4) });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function preparePdf(file) {
  return new Promise((resolve) => {
    if (!file || file.type !== 'application/pdf') {
      resolve({ ok: false, reason: L() ? 'الملف ليس PDF.' : 'The file is not a PDF.' });
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      resolve({ ok: false, reason: L() ? 'حجم الملف يتجاوز 12 ميغابايت.' : 'File is larger than 12 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, reason: L() ? 'تعذّرت قراءة الملف.' : 'The file could not be read.' });
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      resolve({ ok: true, dataUrl, name: file.name, bytes: file.size });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Send one prepared asset to Google Drive through Apps Script.
 * Returns the final URL to store. On any failure the caller keeps the local
 * data URL (image) or records “not uploaded” (PDF) — never a broken link.
 */
async function uploadToDrive({ dataUrl, name, mimeType, folder }) {
  const res = await gasCall('drive.upload', { name, mimeType, folder, dataBase64: String(dataUrl).split(',')[1] || '' });
  if (res.ok && res.data && safeUrl(res.data.url)) {
    return { ok: true, url: safeUrl(res.data.url), name, note: '' };
  }
  return {
    ok: false,
    url: '',
    name,
    note: res.reason === 'not-configured'
      ? (L() ? 'لم يُرفع إلى Google Drive — نقطة النهاية غير مُهيَّأة.' : 'Not uploaded to Google Drive — endpoint not configured.')
      : res.reason === 'no-admin-token'
        ? (L() ? 'لم يُرفع إلى Google Drive — لم يُدخل رمز الإدارة.' : 'Not uploaded to Google Drive — admin PIN not entered.')
        : (L() ? `فشل الرفع إلى Google Drive (${res.reason}).` : `Google Drive upload failed (${res.reason}).`),
  };
}

/* ------------------------------------------------------------------ */
/* Small UI helpers                                                    */
/* ------------------------------------------------------------------ */

const PENDING_VALUES = new Set(Object.values(PENDING));
const val = (v) => (PENDING_VALUES.has(v) ? '' : (v || ''));

const confLabel = (c) => ({
  'verified-primary': L() ? 'موثّق (حكومي + مصنّع)' : 'Verified (government + manufacturer)',
  'verified-primary-partial': L() ? 'موثّق جزئياً' : 'Partially verified',
  'unverified-secondary': L() ? 'مصدر ثانوي فقط' : 'Secondary source only',
  'no-documentation': L() ? 'لا يوجد توثيق' : 'No documentation',
}[c] || (L() ? 'لا يوجد توثيق' : 'No documentation'));

const confClass = (c) => ({
  'verified-primary': 'ok',
  'verified-primary-partial': 'warn',
  'unverified-secondary': 'warn',
  'no-documentation': 'muted',
}[c] || 'muted');

function badge(text, kind = 'muted') {
  return el('span', { class: `pe-badge pe-${kind}`, text });
}

function toolbarRow(...nodes) {
  return el('div', { class: 'pe-toolbar' }, ...nodes);
}

/* ------------------------------------------------------------------ */
/* The editor                                                          */
/* ------------------------------------------------------------------ */

/**
 * Open the product editor.
 * @param {object|null} product  existing record, or null to create a new one.
 * @param {object} opts          { onSaved?: fn, host?: Node }
 */
export function openProductEditor(product = null, opts = {}) {
  const isNew = !product;
  const draft = isNew
    ? newProduct({ id: nextProductId(), category: 'vitamins' })
    : { ...product, qualityDocuments: (product.qualityDocuments || emptyVault()).map((d) => ({ ...d })) };

  // Working copies that the form mutates
  const gallery = Array.isArray(draft.gallery) ? draft.gallery.slice(0, GALLERY_MAX) : (draft.imageUrl ? [draft.imageUrl] : []);
  const uploadNotes = [];
  if (draft.imageUrl && !gallery.length) gallery.push(draft.imageUrl);

  const body = el('div', { class: 'pe-body' });
  const foot = el('div', { class: 'pe-foot' });

  const panel = el('div', { class: 'pe-panel' },
    el('div', { class: 'pe-head' },
      el('div', {},
        el('h1', { text: isNew ? (L() ? 'منتج جديد' : 'New product') : (L() ? 'تعديل منتج' : 'Edit product') }),
        el('p', { class: 'pe-sub', text: isNew
          ? (L() ? 'كل حقل غير موثّق يبقى ظاهراً بعبارة «قيد التوثيق».' : 'Every undocumented field stays visibly “pending”.')
          : `${draft.id} · ${L() ? 'آخر تحديث' : 'last updated'} ${draft.updatedAt ? fmtDateTime(draft.updatedAt) : '—'}` }),
      ),
      el('div', { class: 'pe-head-actions' },
        badge(isNew ? (L() ? 'جديد' : 'New') : (L() ? 'تعديل' : 'Editing'), 'teal'),
        badge(confLabel(draft.research?.confidence), confClass(draft.research?.confidence)),
      ),
    ),
    body,
    foot,
  );

  // Mount into the portal shell (this replaces the portal content, keeps the bar)
  const host = opts.host || document.querySelector('#portal-root .wrap:last-of-type') || document.getElementById('portal-root');
  const previous = host.innerHTML;
  host.innerHTML = '';
  host.append(panel);
  // Scroll the portal shell (not the panel) so the admin bar and the tab strip
  // stay on screen while the editor is open.
  const shell = document.querySelector('#portal-root .portal');
  if (shell) shell.scrollTop = 0;
  else host.scrollIntoView({ block: 'start' });
  refreshIcons(panel);

  const close = () => {
    host.innerHTML = previous;
    if (typeof opts.onClose === 'function') opts.onClose();
    document.dispatchEvent(new CustomEvent('portal:rerender'));
  };

  /* ---------------------------- sections ---------------------------- */

  const inputs = {};
  const input = (key, { dir, type = 'text', placeholder = '', maxlength } = {}) => {
    const node = el('input', { type, name: key, value: val(draft[key]), placeholder, ...(dir ? { dir } : {}), ...(maxlength ? { maxlength } : {}) });
    inputs[key] = node;
    return node;
  };
  const area = (key, placeholder = '') => {
    const node = el('textarea', { name: key, placeholder, rows: '3' }, val(draft[key]));
    inputs[key] = node;
    return node;
  };

  /* ---- 1. identity ---- */
  const idInput = el('input', { type: 'text', name: 'id', value: draft.id, dir: 'ltr', maxlength: '32', readonly: isNew ? null : 'readonly' });
  inputs.id = idInput;

  const categorySelect = el('select', { name: 'category' },
    ...CATEGORIES.map((c) => el('option', { value: c.id, selected: String(c.id) === String(draft.category) ? 'selected' : null },
      L() ? c.ar : c.en)),
  );
  inputs.category = categorySelect;

  const activeToggle = el('input', { type: 'checkbox', name: 'active', checked: draft.active !== false ? 'checked' : null });
  inputs.active = activeToggle;

  const identity = section(L() ? '١. هوية المنتج' : '1. Product identity',
    el('div', { class: 'form-grid' },
      field({ label: L() ? 'المعرّف (ID)' : 'Product ID', input: idInput, hint: L() ? 'حروف/أرقام، ٢–٣٢ خانة. لا يتغيّر بعد الإنشاء.' : 'Letters/digits, 2–32 chars. Immutable after creation.' }),
      field({ label: L() ? 'الاسم بالإنجليزية' : 'English name', input: input('nameEn', { maxlength: 120 }) }),
      field({ label: L() ? 'الاسم بالعربية' : 'Arabic name', input: input('nameAr', { dir: 'rtl', maxlength: 140 }) }),
      field({ label: L() ? 'الاسم كما ورد في قائمة العميل' : 'Name on the client list', input: input('originalName', { maxlength: 140 }) }),
      field({ label: L() ? 'التصنيف' : 'Category', input: categorySelect }),
      field({ label: L() ? 'حجم العبوة' : 'Pack size', input: input('packSize', { maxlength: 60, placeholder: L() ? 'مثال: 60 كبسولة' : 'e.g. 60 capsules' }) }),
    ),
    el('div', { class: 'pe-row' },
      el('label', { class: 'pe-check' }, activeToggle, el('span', { text: L() ? 'ظاهر في الدليل العام' : 'Visible in the public formulary' })),
    ),
  );

  /* ---- 2. regulatory ---- */
  const npnInput = el('input', { type: 'text', name: 'npn', inputmode: 'numeric', maxlength: '8', dir: 'ltr', value: val(draft.npn), placeholder: '80012345' });
  inputs.npn = npnInput;
  const npnCounter = el('span', { class: 'pe-npn-counter', text: `${String(npnInput.value).replace(/\D/g, '').length}/8` });
  npnInput.addEventListener('input', () => {
    const digits = npnInput.value.replace(/\D/g, '').slice(0, 8);
    npnInput.value = digits;
    npnCounter.textContent = `${digits.length}/8`;
    npnCounter.classList.toggle('is-full', digits.length === 8);
  });

  const officialLink = el('a', {
    class: 'btn btn-outline btn-sm', target: '_blank', rel: 'noopener noreferrer', href: '#',
  }, el('i', { 'data-lucide': 'external-link' }), el('span', { text: L() ? 'فتح السجل الرسمي' : 'Open official record' }));
  const syncLink = () => {
    const digits = npnInput.value.replace(/\D/g, '');
    const ok = digits.length === 8;
    officialLink.setAttribute('href', ok ? `https://health-products.canada.ca/lnhpd-bdpsnh/info?licence=${digits}` : '#');
    officialLink.setAttribute('aria-disabled', ok ? 'false' : 'true');
    officialLink.style.pointerEvents = ok ? '' : 'none';
    officialLink.style.opacity = ok ? '' : '.45';
  };
  npnInput.addEventListener('input', syncLink);
  syncLink();

  const regulatory = section(L() ? '٢. البيانات الرقابية' : '2. Regulatory data',
    el('div', { class: 'form-grid' },
      field({
        label: 'NPN',
        input: el('div', { class: 'pe-npn-wrap' }, npnInput, npnCounter),
        hint: L() ? '٨ أرقام. يفتح الرابط صفحة Health Canada الرسمية لهذا الرقم.' : '8 digits. The link opens the official Health Canada record for it.',
      }),
      field({ label: L() ? 'الباركود (UPC/EAN)' : 'Barcode (UPC/EAN)', input: input('barcode', { dir: 'ltr', maxlength: 20 }) }),
      field({ label: L() ? 'الجرعة' : 'Dosage', input: area('dosage'), full: false }),
      field({ label: L() ? 'التركيب' : 'Composition', input: area('composition') }),
      field({ label: L() ? 'تعليمات التخزين' : 'Storage instructions', input: area('storageInstructions') }),
      field({ label: L() ? 'الاستخدام المقبول / الدليل السريري' : 'Approved use / clinical evidence', input: area('clinicalEvidence') }),
    ),
    el('div', { class: 'pe-row pe-row-wrap' },
      officialLink,
      el('span', { class: 'pe-hint', text: L()
        ? 'فتح الصفحة الرسمية لا يعني أن المنتج مرخّص — اقرأ الحالة المعروضة هناك.'
        : 'Opening the official page does not by itself prove the licence — read the status shown there.' }),
    ),
    draft.sources?.length
      ? el('div', { class: 'pe-sources' },
          el('h4', { text: L() ? 'مصادر هذا السجل (من تقرير البحث)' : 'Recorded sources (from the research report)' }),
          ...draft.sources.map((s) => el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' },
            el('i', { 'data-lucide': 'link' }), el('span', { text: s.label }))),
          draft.research?.mismatch ? el('div', { class: 'pe-mismatch' },
            el('i', { 'data-lucide': 'triangle-alert' }), el('span', { text: draft.research.mismatch })) : null,
        )
      : null,
  );

  /* ---- 3. images ---- */
  const galleryHost = el('div', { class: 'pe-gallery' });

  const renderGallery = () => {
    galleryHost.innerHTML = '';
    if (!gallery.length) {
      galleryHost.append(el('div', { class: 'pe-gallery-empty' },
        el('i', { 'data-lucide': 'image-off' }),
        el('span', { text: L() ? 'لا توجد صور بعد — المنتج يظهر بحرفين فقط.' : 'No images yet — the card falls back to a monogram.' }),
      ));
    }
    gallery.forEach((url, index) => {
      galleryHost.append(el('div', { class: `pe-thumb ${index === 0 ? 'is-main' : ''}` },
        el('img', { src: url, alt: '', loading: 'lazy' }),
        index === 0 ? el('span', { class: 'pe-thumb-tag', text: L() ? 'الرئيسية' : 'Main' }) : null,
        el('div', { class: 'pe-thumb-actions' },
          index > 0 ? el('button', { type: 'button', title: L() ? 'اجعلها رئيسية' : 'Make main', onclick: () => {
            const [m] = gallery.splice(index, 1);
            gallery.unshift(m);
            renderGallery();
          } }, el('i', { 'data-lucide': 'star' })) : null,
          el('button', { type: 'button', title: L() ? 'حذف' : 'Remove', onclick: () => {
            gallery.splice(index, 1);
            renderGallery();
          } }, el('i', { 'data-lucide': 'trash-2' })),
        ),
      ));
    });
    if (gallery.length < GALLERY_MAX) {
      const fileInput = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: 'multiple', style: 'display:none' });
      const picker = el('button', { class: 'pe-add', type: 'button', onclick: () => fileInput.click() },
        el('i', { 'data-lucide': 'upload' }),
        el('span', { text: L() ? 'إضافة صور' : 'Add images' }),
        el('small', { text: L() ? `حتى ${GALLERY_MAX} صور · تُصغَّر تلقائياً` : `up to ${GALLERY_MAX} · auto-resized` }),
      );
      fileInput.addEventListener('change', async () => {
        const files = Array.from(fileInput.files || []);
        for (const file of files) {
          if (gallery.length >= GALLERY_MAX) break;
          const prepared = await prepareImage(file);
          if (!prepared.ok) { toast(prepared.reason, { type: 'err' }); continue; }
          if (Settings.get('endpoints.gasApi') && adminToken) {
            const up = await uploadToDrive({ dataUrl: prepared.dataUrl, name: file.name, mimeType: 'image/jpeg', folder: 'products/images' });
            // A freshly uploaded pack shot is the main shot: it goes first, the
            // previous main moves to second place. Anything else would save a
            // link that never appears on the card (found in testing).
            if (up.ok) { gallery.unshift(up.url); toast(L() ? 'تم الرفع إلى Google Drive.' : 'Uploaded to Google Drive.', { type: 'ok' }); }
            else { gallery.unshift(prepared.dataUrl); uploadNotes.push(up.note); toast(up.note, { type: 'err' }); }
          } else {
            gallery.unshift(prepared.dataUrl);
            uploadNotes.push(L()
              ? 'الصورة محفوظة داخل هذا الجهاز فقط — Google Drive غير مُهيَّأ.'
              : 'Image kept on this device only — Google Drive is not configured.');
          }
        }
        // The tile click opens a hidden <input type=file> outside the normal
        // form flow, so a dialog opened from a deep-scrolled editor can end up
        // behind the portal. Bring it back to the top once the files are in.
        requestAnimationFrame(() => galleryHost.scrollIntoView({ block: 'nearest' }));
        renderGallery();
        refreshIcons(galleryHost);
      });
      galleryHost.append(el('div', { class: 'pe-thumb pe-thumb-add' }, picker, fileInput));
    }
    if (uploadNotes.length) {
      galleryHost.append(el('div', { class: 'pe-note' },
        el('i', { 'data-lucide': 'info' }),
        el('div', {}, ...uploadNotes.slice(-3).map((n) => el('div', { text: n }))),
      ));
    }
    refreshIcons(galleryHost);
  };

  const imageUrlInput = el('input', { type: 'url', name: 'imageUrl', dir: 'ltr', value: draft.imageUrl || '', placeholder: 'https://drive.google.com/file/d/…/view' });
  inputs.imageUrl = imageUrlInput;

  const images = section(L() ? '٣. الصور والمعرض' : '3. Images & gallery',
    el('p', { class: 'pe-hint', text: L()
      ? 'الصورة الأولى هي الرئيسية في الدليل. تُضغط الصور في هذا الجهاز قبل الرفع؛ الملفات النهائية تُخزَّن في Google Drive ويُحفظ الرابط فقط.'
      : 'The first image is the catalogue main shot. Images are compressed on this device before upload; files live in Google Drive and only the link is stored.' }),
    galleryHost,
    el('div', { class: 'form-grid', style: 'margin-top:12px' },
      field({ label: L() ? 'أو رابط صورة (Drive أو خارجي)' : 'Or an image link (Drive or external)', input: imageUrlInput,
        hint: L() ? 'الصق رابط مشاركة Drive بصيغة /file/d/<ID>/view — يُحوَّل تلقائياً إلى صورة مباشرة.' : 'Paste a Drive share link /file/d/<ID>/view — it is converted to a direct image automatically.' }),
    ),
  );

  /* ---- 4. documents ---- */
  const pdfHost = el('div', { class: 'pe-docs' });
  let pdfUrl = safeUrl(draft.pdfUrl || '');

  const renderPdf = () => {
    pdfHost.innerHTML = '';
    if (pdfUrl) {
      pdfHost.append(el('div', { class: 'pe-doc-row' },
        el('i', { 'data-lucide': 'file-text' }),
        el('a', { href: pdfUrl, target: '_blank', rel: 'noopener noreferrer', text: L() ? 'فتح ملف المنتج (PDF)' : 'Open product PDF' }),
        el('button', { type: 'button', class: 'btn btn-outline btn-xs', onclick: () => { pdfUrl = ''; renderPdf(); } },
          el('i', { 'data-lucide': 'trash-2' }), el('span', { text: L() ? 'إزالة' : 'Remove' })),
      ));
    } else {
      const fileInput = el('input', { type: 'file', accept: 'application/pdf', style: 'display:none' });
      const btn = el('button', { class: 'pe-add pe-add-wide', type: 'button', onclick: () => fileInput.click() },
        el('i', { 'data-lucide': 'file-plus' }),
        el('span', { text: L() ? 'رفع ملف المنتج (PDF)' : 'Upload product PDF' }),
        el('small', { text: L() ? 'حتى ١٢ ميغابايت · يُخزَّن في Google Drive' : 'up to 12 MB · stored in Google Drive' }),
      );
      fileInput.addEventListener('change', async () => {
        const file = (fileInput.files || [])[0];
        if (!file) return;
        const prepared = await preparePdf(file);
        if (!prepared.ok) { toast(prepared.reason, { type: 'err' }); return; }
        if (Settings.get('endpoints.gasApi') && adminToken) {
          const up = await uploadToDrive({ dataUrl: prepared.dataUrl, name: file.name, mimeType: 'application/pdf', folder: 'products/pdfs' });
          if (up.ok) { pdfUrl = up.url; toast(L() ? 'تم رفع الملف إلى Google Drive.' : 'PDF uploaded to Google Drive.', { type: 'ok' }); }
          else { toast(up.note, { type: 'err' }); }
        } else {
          toast(L() ? 'لم يُرفع الملف: Google Drive غير مُهيَّأ. الملف لم يُحفظ.' : 'Not uploaded: Google Drive is not configured. The file was not saved.', { type: 'err' });
        }
        renderPdf();
      });
      pdfHost.append(btn, fileInput);
    }
    refreshIcons(pdfHost);
  };
  renderPdf();

  const vaultHost = el('div', { class: 'pe-vault' });
  const vaultUrlInputs = {};
  const renderVault = () => {
    vaultHost.innerHTML = '';
    (draft.qualityDocuments || emptyVault()).forEach((doc) => {
      const urlInput = el('input', { type: 'url', dir: 'ltr', value: doc.documentUrl || '', placeholder: 'https://drive.google.com/…' });
      vaultUrlInputs[doc.key] = urlInput;
      vaultHost.append(el('div', { class: 'pe-vault-card' },
        el('div', { class: 'pe-vault-head' },
          el('strong', { text: doc.key.toUpperCase() }),
          badge(doc.verified ? (L() ? 'موثّق' : 'Verified') : (L() ? 'قيد التوثيق' : 'Pending'), doc.verified ? 'ok' : 'warn'),
        ),
        urlInput,
      ));
    });
    refreshIcons(vaultHost);
  };
  renderVault();

  const documents = section(L() ? '٤. المستندات وخزانة الجودة' : '4. Documents & quality vault',
    el('p', { class: 'pe-hint', text: L()
      ? 'شهادة تُعتبر «موثّقة» فقط عند وجود رابط مستند. بلا رابط تبقى «قيد التوثيق» — لا شيء يُمنح شهادة تلقائياً.'
      : 'A certificate counts as “verified” only when a document URL exists. Without one it stays “pending” — nothing is badged automatically.' }),
    pdfHost,
    el('div', { class: 'pe-vault-grid' }, vaultHost),
  );

  /* ---- 5. notes / scripts ---- */
  const notes = section(L() ? '٥. ملاحظات الفريق والنصوص' : '5. Team notes & scripts',
    el('div', { class: 'form-grid' },
      field({ label: L() ? 'ملاحظات الطبيب (EN)' : 'Physician notes (EN)', input: area('physicianNotesEn') }),
      field({ label: L() ? 'ملاحظات الطبيب (AR)' : 'Physician notes (AR)', input: area('physicianNotesAr') }),
      field({ label: L() ? 'ملاحظات الصيدلي (EN)' : 'Pharmacist notes (EN)', input: area('pharmacistNotesEn') }),
      field({ label: L() ? 'ملاحظات الصيدلي (AR)' : 'Pharmacist notes (AR)', input: area('pharmacistNotesAr') }),
    ),
  );

  body.append(identity, regulatory, images, documents, notes);
  renderGallery();

  /* ---- footer / destructive zone ---- */
  const saveBtn = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => save() },
    el('i', { 'data-lucide': 'save' }), el('span', { text: L() ? 'حفظ المنتج' : 'Save product' }));

  foot.append(
    el('button', { class: 'btn btn-outline', type: 'button', onclick: close },
      el('i', { 'data-lucide': 'arrow-right' }), el('span', { text: L() ? 'رجوع' : 'Back' })),
    el('span', { class: 'spacer' }),
    isNew ? null : el('button', { class: 'btn btn-outline pe-danger-btn', type: 'button', onclick: confirmDelete },
      el('i', { 'data-lucide': 'trash-2' }), el('span', { text: L() ? 'حذف المنتج' : 'Delete product' })),
    saveBtn,
  );

  /* ---------------------------- save ---------------------------- */

  async function save() {
    // A link typed into the URL field must not be silently ignored just because
    // the product already has images: promote it to the main shot unless it is
    // already in the gallery. (Found in testing — Save said "saved" but the new
    // link never reached the record.)
    const typedImage = driveImageUrl(inputs.imageUrl.value);
    if (typedImage && !gallery.includes(typedImage)) gallery.unshift(typedImage);

    // Sanitise the gallery FIRST: the main image must be the first entry that is
    // actually safe, never a relative path that sanitises to '' and blanks the card.
    const cleanGallery = gallery.map((g) => safeImageUrl(g)).filter(Boolean);
    const collected = {
      ...draft,
      id: String(inputs.id.value || '').trim(),
      nameEn: inputs.nameEn.value,
      nameAr: inputs.nameAr.value,
      originalName: inputs.originalName.value,
      category: inputs.category.value,
      packSize: inputs.packSize.value,
      npn: inputs.npn.value.trim() || PENDING.npn,
      barcode: inputs.barcode.value.trim() || PENDING.barcode,
      dosage: inputs.dosage.value.trim() || PENDING.dosage,
      composition: inputs.composition.value.trim() || PENDING.composition,
      storageInstructions: inputs.storageInstructions.value.trim() || PENDING.storage,
      clinicalEvidence: inputs.clinicalEvidence.value.trim() || PENDING.evidence,
      imageUrl: cleanGallery[0] || driveImageUrl(inputs.imageUrl.value),
      gallery: cleanGallery,
      pdfUrl: safeUrl(pdfUrl),
      physicianNotesEn: inputs.physicianNotesEn.value,
      physicianNotesAr: inputs.physicianNotesAr.value,
      pharmacistNotesEn: inputs.pharmacistNotesEn.value,
      pharmacistNotesAr: inputs.pharmacistNotesAr.value,
      active: inputs.active.checked,
      qualityDocuments: (draft.qualityDocuments || emptyVault()).map((doc) => {
        const url = safeUrl(vaultUrlInputs[doc.key]?.value || '');
        return { ...doc, documentUrl: url, verified: Boolean(url) && doc.verified !== false };
      }),
      updatedAt: new Date().toISOString(),
    };

    // Field-level validation BEFORE anything is written.
    const errors = [];
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(collected.id)) {
      errors.push(L() ? 'المعرّف غير صالح: حروف إنجليزية أو أرقام أو . _ - بين ٢ و٣٢ خانة.' : 'Invalid ID: letters/digits/._- between 2 and 32 characters.');
    }
    if (!collected.nameEn.trim()) errors.push(L() ? 'الاسم الإنجليزي مطلوب.' : 'English name is required.');
    const digits = String(collected.npn).replace(/\D/g, '');
    if (digits && digits.length !== 8) errors.push(L() ? 'رقم NPN يجب أن يكون ٨ أرقام بالضبط.' : 'NPN must be exactly 8 digits.');
    // Compare against the live working set, not the DOM: the editor replaces the
    // table, so a DOM-based check would miss every existing row.
    const allIds = state.products.map((p) => p.id);
    if (isNew && allIds.includes(collected.id)) {
      errors.push(L() ? 'هذا المعرّف مستخدم لمنتج آخر.' : 'That ID is already used by another product.');
    }

    if (errors.length) {
      showErrors(errors);
      return;
    }

    const validated = validateProduct(collected, { source: 'local-edit' });
    if (!validated) {
      showErrors([L() ? 'تعذّر التحقق من السجل — لم يُحفظ شيء.' : 'The record failed validation — nothing was saved.']);
      return;
    }

    saveProductOverride(validated);

    // Optional cloud write. A failure here never rolls back the local save.
    let cloudMsg = '';
    if (Settings.get('endpoints.gasApi')) {
      // The shipped Code.gs exposes products.upsert (insert-or-replace on `id`),
      // so create and edit use the same server action.
      const res = await gasCall('products.upsert', validated);
      cloudMsg = res.ok
        ? (L() ? 'حُفظ في Google Sheet أيضاً.' : 'Also saved to the Google Sheet.')
        : (L() ? `حُفظ محلياً فقط (${res.reason}).` : `Saved locally only (${res.reason}).`);
    } else {
      cloudMsg = L() ? 'حُفظ على هذا الجهاز — السحابة غير مُهيَّأة.' : 'Saved on this device — cloud is not configured.';
    }

    toast(L() ? 'تم حفظ المنتج.' : 'Product saved.', { type: 'ok' });
    document.dispatchEvent(new CustomEvent('portal:rerender'));
    if (typeof opts.onSaved === 'function') opts.onSaved(validated, cloudMsg);
    close();
  }

  function showErrors(list) {
    const existing = panel.querySelector('.pe-errors');
    existing?.remove();
    panel.insertBefore(el('div', { class: 'pe-errors' },
      el('i', { 'data-lucide': 'alert-circle' }),
      el('div', {}, ...list.map((m) => el('div', { text: m }))),
    ), body);
    refreshIcons(panel);
    panel.querySelector('.pe-errors')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* --------------------------- delete --------------------------- */

  function confirmDelete() {
    const typed = el('input', { type: 'text', dir: 'ltr', placeholder: draft.id, autocomplete: 'off' });
    const warn = el('div', { class: 'alert', style: 'text-align:start' },
      el('i', { 'data-lucide': 'triangle-alert' }),
      el('div', { text: L()
        ? 'سيُخفى المنتج من الدليل على هذا الجهاز فوراً، وسيُطلب منك تأكيد ثانٍ قبل أي حذف من Google Sheet. لا يمكن التراجع عن حذف الصف من الشيت.'
        : 'The product disappears from the formulary on this device immediately, and a second confirmation is required before anything is deleted from the Google Sheet. Deleting a Sheet row cannot be undone.' }),
    );
    const bodyNode = el('div', {},
      el('p', { style: 'font-size:13px;margin-bottom:10px', text: L()
        ? `اكتب المعرّف «${draft.id}» لتأكيد الحذف.`
        : `Type “${draft.id}” to confirm deletion.` }),
      typed,
      warn,
    );
    const delBtn = el('button', { class: 'btn pe-danger', type: 'button', disabled: 'disabled', onclick: async () => {
      deleteProductOverride(draft.id);
      let msg = L() ? 'أُخفي المنتج على هذا الجهاز.' : 'Product removed on this device.';
      if (Settings.get('endpoints.gasApi')) {
        const res = await gasCall('products.delete', { id: draft.id, confirm: draft.id });
        msg = res.ok
          ? (L() ? 'حُذف من Google Sheet أيضاً.' : 'Also deleted from the Google Sheet.')
          : (L() ? `حُذف محلياً فقط (${res.reason}).` : `Removed locally only (${res.reason}).`);
      }
      toast(msg, { type: 'ok' });
      modalApi.close();
      document.dispatchEvent(new CustomEvent('portal:rerender'));
      close();
    } }, el('i', { 'data-lucide': 'trash-2' }), el('span', { text: L() ? 'حذف نهائي' : 'Delete permanently' }));

    typed.addEventListener('input', () => {
      delBtn.disabled = typed.value.trim() !== draft.id;
    });

    const modalApi = openModalLocal({
      title: L() ? 'تأكيد حذف المنتج' : 'Confirm product deletion',
      body: bodyNode,
      foot: [
        el('button', { class: 'btn btn-outline', type: 'button', onclick: () => modalApi.close() },
          el('i', { 'data-lucide': 'x' }), el('span', { text: L() ? 'إلغاء' : 'Cancel' })),
        delBtn,
      ],
    });
  }

  refreshIcons(panel);
  return { panel, close };
}

/**
 * A Drive share link (…/file/d/<ID>/view?usp=…) is an HTML page, not an image;
 * putting it in <img src> shows a broken card. Convert the documented link
 * shapes to the direct-view endpoint and leave everything else untouched.
 * This keeps "no Drive endpoint configured" from blocking the owner: they can
 * still attach an image they already uploaded to Drive.
 */
function driveImageUrl(raw) {
  const safe = safeImageUrl(raw);
  if (!safe) return '';
  const id = safe.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/)
    || safe.match(/drive\.google\.com\/(?:open\?id=|uc\?id=|uc\?export=view&id=)([A-Za-z0-9_-]{10,})/);
  if (!id) return safe;
  return `https://drive.google.com/uc?export=view&id=${id[1]}`;
}

/* ------------------------------------------------------------------ */
/* helpers that need to exist before use                              */
/* ------------------------------------------------------------------ */

function section(title, ...children) {
  return el('section', { class: 'pe-section' },
    el('h2', { class: 'pe-section-title', text: title }),
    ...children.filter(Boolean),
  );
}

/** Next free AG-0xx id, so a new product cannot silently collide. */
export function nextProductId() {
  // Every id currently in the working set counts — embedded, cached, cloud and
  // locally edited — otherwise "new product" could silently overwrite a record.
  const used = new Set(state.products.map((p) => p.id));
  locallyDeletedIds().forEach((id) => used.add(id));
  for (let i = 1; i <= 99; i += 1) {
    const id = `AG-${String(i).padStart(3, '0')}`;
    if (!used.has(id)) return id;
  }
  return `AG-${Date.now().toString(36).slice(-6)}`;
}

/* A tiny local modal wrapper so this module stays independent of core/ui's
   modal singleton lifecycle (which the product card already uses). */
let localBackdrop = null;
function openModalLocal({ title, body, foot = [] }) {
  if (!localBackdrop) {
    localBackdrop = el('div', { class: 'modal-backdrop', id: 'pe-modal', role: 'presentation' },
      el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }),
    );
    localBackdrop.addEventListener('click', (e) => { if (e.target === localBackdrop) closeLocal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && localBackdrop?.classList.contains('open')) closeLocal();
    });
    document.body.append(localBackdrop);
  }
  const dialog = localBackdrop.firstElementChild;
  dialog.innerHTML = '';
  dialog.style.width = 'min(520px, 100%)';
  dialog.append(
    el('div', { class: 'modal-head' }, el('div', { class: 'mh-text' }, el('h2', { text: title })),
      el('button', { class: 'modal-close', type: 'button', 'aria-label': 'Close', onclick: () => closeLocal() },
        el('i', { 'data-lucide': 'x' }))),
    el('div', { class: 'modal-body' }, body),
    el('div', { class: 'modal-foot' }, ...foot.filter(Boolean)),
  );
  localBackdrop.classList.add('open');
  document.body.classList.add('no-scroll');
  refreshIcons(dialog);
  return { dialog, close: closeLocal };
}

function closeLocal() {
  if (!localBackdrop) return;
  localBackdrop.classList.remove('open');
  document.body.classList.remove('no-scroll');
}

export { openModalLocal, closeLocal };
