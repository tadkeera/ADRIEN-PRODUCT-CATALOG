/* =========================================================================
   SECTION 4 — Image management
   One screen that shows every product image in the catalogue, where it lives
   (bundled asset / Drive URL / on-device data URL), and what is missing.
   Editing reuses the Phase 3 editor so there is exactly ONE image pipeline.
   ========================================================================= */

import { el, refreshIcons, copyToClipboard } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { toast } from '../../core/ui.js';
import { openProductEditor } from './product-editor.js';

const L = () => state.lang === 'ar';

function sourceOf(url) {
  if (!url) return { key: 'none', label: L() ? 'لا صورة' : 'No image', cls: 'muted' };
  if (/^data:/i.test(url)) return { key: 'local', label: L() ? 'داخل هذا الجهاز' : 'On this device', cls: 'warn' };
  if (/drive\.google\.com|googleusercontent\.com/i.test(url)) return { key: 'drive', label: 'Google Drive', cls: 'ok' };
  if (/^\.?\//.test(url)) return { key: 'bundled', label: L() ? 'ملف داخل المشروع' : 'Bundled asset', cls: 'ok' };
  return { key: 'remote', label: L() ? 'رابط خارجي' : 'External URL', cls: 'warn' };
}

export function renderImages(container) {
  const rerender = () => { container.innerHTML = ''; renderImages(container); };
  const products = state.products.slice();
  const withImg = products.filter((p) => p.imageUrl);
  const without = products.filter((p) => !p.imageUrl);
  const local = products.filter((p) => /^data:/i.test(p.imageUrl || ''));
  const drive = products.filter((p) => /drive\.google\.com|googleusercontent\.com/i.test(p.imageUrl || ''));

  const fileInput = el('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: 'multiple',
    style: 'display:none',
  });

  const grid = el('div', { class: 'img-grid' });
  products.forEach((p) => {
    const src = sourceOf(p.imageUrl);
    const gallery = p.gallery || (p.imageUrl ? [p.imageUrl] : []);
    grid.append(el('figure', { class: 'img-card', 'data-img-card': p.id },
      el('div', { class: 'img-card-visual' },
        p.imageUrl
          ? el('img', { src: p.imageUrl, alt: '', loading: 'lazy' })
          : el('div', { class: 'img-card-mono', text: (p.nameEn || '??').slice(0, 2).toUpperCase() }),
        gallery.length > 1 ? el('span', { class: 'img-card-count', text: `+${gallery.length - 1}` }) : null,
      ),
      el('figcaption', {},
        el('strong', { text: L() ? (p.nameAr || p.nameEn) : p.nameEn }),
        el('span', { class: 'img-card-id', text: p.id }),
        el('span', { class: `pe-badge pe-${src.cls}`, text: src.label }),
        el('div', { class: 'img-card-actions' },
          el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => openProductEditor(p, { host: container, onClose: rerender }) },
            el('i', { 'data-lucide': 'pencil' }), el('span', { text: L() ? 'تعديل' : 'Edit' })),
          p.imageUrl && /^https?:/i.test(p.imageUrl) ? el('button', { class: 'btn btn-outline btn-xs', type: 'button', title: 'Copy URL', onclick: async () => {
            const ok = await copyToClipboard(p.imageUrl);
            toast(ok ? (L() ? 'نُسخ الرابط.' : 'URL copied.') : (L() ? 'تعذّر النسخ.' : 'Copy failed.'), { type: ok ? 'ok' : 'err' });
          } }, el('i', { 'data-lucide': 'link' })) : null,
        ),
      ),
    ));
  });

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'إدارة الصور' : 'Image management' }),
        el('p', { text: L()
          ? 'كل صورة تظهر هنا مع مصدرها. الصور المرفوعة تُخزَّن في Google Drive ويُحفظ الرابط فقط.'
          : 'Every image is listed with its source. Uploaded files are stored in Google Drive and only the link is kept.' }),
      ),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => fileInput.click() },
        el('i', { 'data-lucide': 'upload' }), el('span', { text: L() ? 'تحميل صور' : 'Upload images' })),
    ),

    el('div', { class: 'ov-stats' },
      el('div', { class: 'ov-stat' },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': 'image' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: L() ? 'صور موجودة' : 'Images present' }),
          el('strong', { class: 'ov-stat-value', text: String(withImg.length) }),
          el('span', { class: 'ov-stat-sub', text: L() ? `من ${products.length}` : `of ${products.length}` }))),
      el('div', { class: 'ov-stat warn' },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': 'image-off' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: L() ? 'بلا صورة' : 'Missing' }),
          el('strong', { class: 'ov-stat-value', text: String(without.length) }),
          el('span', { class: 'ov-stat-sub', text: without.map((p) => p.id).join(' · ') || '—' }))),
      el('div', { class: 'ov-stat' },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': 'cloud' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: 'Google Drive' }),
          el('strong', { class: 'ov-stat-value', text: String(drive.length) }),
          el('span', { class: 'ov-stat-sub', text: L() ? 'روابط Drive' : 'Drive links' }))),
      el('div', { class: 'ov-stat warn' },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': 'hard-drive' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: L() ? 'محلية فقط' : 'Device-local' }),
          el('strong', { class: 'ov-stat-value', text: String(local.length) }),
          el('span', { class: 'ov-stat-sub', text: L() ? 'تختفي مع مسح المتصفح' : 'lost if the browser is cleared' }))),
    ),

    local.length ? el('div', { class: 'alert', style: 'text-align:start' },
      el('i', { 'data-lucide': 'triangle-alert' }),
      el('div', { text: L()
        ? `${local.length} صورة مخزّنة داخل هذا المتصفح فقط (Base64). لن تظهر على جهاز آخر. اربط Google Drive وأعد رفعها لتثبيتها.`
        : `${local.length} image(s) live only inside this browser (Base64). They will not appear on another device — configure Google Drive and re-upload to make them permanent.` })) : null,

    el('div', { class: 'panel' }, grid, fileInput),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'قاعدة الصور' : 'Image rules' }),
      el('ul', { class: 'ov-attention' },
        el('li', {}, el('i', { 'data-lucide': 'check' }), el('span', { text: L()
          ? 'الصورة الأولى في المعرض هي الرئيسية في الدليل. الحد الأقصى ٦ صور لكل منتج.'
          : 'The first gallery image is the catalogue main shot. Maximum 6 per product.' })),
        el('li', {}, el('i', { 'data-lucide': 'check' }), el('span', { text: L()
          ? 'الصيغ المقبولة: PNG وJPG وWebP. تُصغَّر تلقائياً إلى 1600 بكسل قبل الرفع.'
          : 'Accepted: PNG, JPG, WebP. Resized to 1600px before upload.' })),
        el('li', {}, el('i', { 'data-lucide': 'ban' }), el('span', { text: L()
          ? 'لا تُستخدم صورة منتج آخر أبداً — المنتجات الثلاثة بلا صورة تبقى بالأحرف الأولى.'
          : 'Another product’s pack shot is never substituted — the three image-less products keep their initials.' })),
      ),
    ),
  );

  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files || []);
    if (!files.length) return;
    // Route the picked files straight into the editor of the first image-less
    // product: one pipeline, no duplicate upload logic.
    const target = without[0] || products[0];
    if (!target) return;
    toast(L() ? `افتح محرّر ${target.id} لإكمال الرفع.` : `Opening ${target.id} to finish the upload.`);
    openProductEditor(target, { host: container, onClose: rerender });
  });

  refreshIcons(container);
}
