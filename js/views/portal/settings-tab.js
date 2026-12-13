/* TAB 3 — Cloud & team settings */

import { Settings, CONFIG, normalizeWhatsapp, isValidWhatsapp } from '../../config.js';
import { el, refreshIcons, copyToClipboard, fmtDateTime } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state } from '../../core/store.js';
import { toast, openModal, field } from '../../core/ui.js';
import { syncCloud, saveProductOverride, saveTeamOverride, productById, activeProducts, lastFetchedAt, emptyVault } from '../../data/store.js';
import { CATEGORIES } from '../../data/fallback-products.js';
import { DISTRICTS, SPECIALTIES } from '../../data/fallback-team.js';
import { queueSize } from '../../core/analytics.js';
import { getAdminToken as peGetAdminToken, setAdminToken as peSetAdminToken } from './product-editor.js';

/* Admin token is intentionally NOT persisted: it exists for the lifetime of
   the page and is sent per privileged request. v2.0: it now lives in ONE place
   (product-editor.js) so the portal bar, this panel and every product write all
   read the same value. */
export function getAdminToken() {
  return peGetAdminToken();
}
export function setAdminToken(value) {
  peSetAdminToken(value);
}

function urlOk(value) {
  if (!value) return true;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function pushToCloud(action, payload) {
  const endpoint = Settings.get('endpoints.gasApi');
  if (!endpoint) return { ok: false, reason: 'not-configured' };
  if (!peGetAdminToken()) return { ok: false, reason: 'no-admin-token' };
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, adminToken: peGetAdminToken(), payload }),
      redirect: 'follow',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) return { ok: false, reason: data.error || `HTTP ${res.status}` };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: String(err.message || err) };
  }
}

/**
 * Probe every configured endpoint and report exactly what came back.
 * Deliberately specific: "HTTP 404", "HTML not CSV", "admin PIN rejected" —
 * so a non-technical administrator can fix it without the console.
 */
async function testConnections() {
  const { productsCsv, teamCsv, gasApi } = Settings.all().endpoints;
  const out = [];

  const probeCsv = async (label, url) => {
    if (!url) return out.push({ label, ok: null, msg: 'not set' });
    try {
      const res = await fetch(url, { redirect: 'follow', cache: 'no-store' });
      if (!res.ok) return out.push({ label, ok: false, msg: `HTTP ${res.status}` });
      const text = await res.text();
      if (/^\s*</.test(text)) return out.push({ label, ok: false, msg: 'HTML received, not CSV — use Publish to web' });
      const lines = text.trim().split(/\r?\n/).length - 1;
      if (lines <= 0) return out.push({ label, ok: false, msg: 'CSV has a header but no rows' });
      return out.push({ label, ok: true, msg: `${lines} row(s)` });
    } catch (err) {
      return out.push({ label, ok: false, msg: String(err.message || err).slice(0, 60) });
    }
  };

  await probeCsv(t('portal.productsCsv'), productsCsv);
  await probeCsv(t('portal.teamCsv'), teamCsv);

  if (!gasApi) {
    out.push({ label: t('portal.gasApi'), ok: null, msg: 'not set' });
  } else {
    try {
      const res = await fetch(`${gasApi}${gasApi.includes('?') ? '&' : '?'}action=ping`, { redirect: 'follow' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) out.push({ label: t('portal.gasApi'), ok: false, msg: `HTTP ${res.status}` });
      else if (!data.ok) out.push({ label: t('portal.gasApi'), ok: false, msg: data.error || 'rejected' });
      else out.push({ label: t('portal.gasApi'), ok: true, msg: data.service || 'reachable' });
    } catch (err) {
      out.push({ label: t('portal.gasApi'), ok: false, msg: String(err.message || err).slice(0, 60) });
    }

    if (peGetAdminToken()) {
      const auth = await pushToCloud('auth.check', {});
      out.push({
        label: 'Admin PIN',
        ok: auth.ok,
        msg: auth.ok ? (state.lang === 'ar' ? 'مقبول من الخادم' : 'accepted by server')
                     : (auth.reason === 'no-admin-token' ? 'not entered' : auth.reason),
      });
    } else {
      out.push({ label: 'Admin PIN', ok: null, msg: state.lang === 'ar' ? 'لم يُدخل بعد' : 'not entered yet' });
    }
  }
  return out;
}

export function renderSettingsTab(container) {
  const rerender = () => { container.innerHTML = ''; renderSettingsTab(container); refreshIcons(container); };
  const cfg = Settings.all();

  /* --------------------------- data sources --------------------------- */
  const srcInputs = {};
  const srcField = (key, label, placeholder, hint) => {
    const input = el('input', { type: 'url', value: cfg.endpoints[key] || '', placeholder, dir: 'ltr' });
    srcInputs[key] = input;
    return field({ label, hint, input });
  };

  const baseUrlInput = el('input', { type: 'url', value: cfg.publicBaseUrl || '', placeholder: location.origin, dir: 'ltr' });

  const sourcesPanel = el('div', { class: 'panel' },
    el('h2', { text: t('portal.endpoints') }),
    el('p', { class: 'p-sub', text: state.lang === 'ar'
      ? 'اربط جداول Google Sheets وأضف نقطة نهاية Apps Script. اتركها فارغة للعمل محلياً بالكامل.'
      : 'Connect the Google Sheets CSVs and the Apps Script endpoint. Leave empty to run fully local.' }),
    el('div', { class: 'form-grid' },
      srcField('productsCsv', t('portal.productsCsv'), 'https://docs.google.com/spreadsheets/d/e/…/pub?gid=0&single=true&output=csv'),
      srcField('teamCsv', t('portal.teamCsv'), 'https://docs.google.com/spreadsheets/d/e/…/pub?gid=1&single=true&output=csv'),
      srcField('gasApi', t('portal.gasApi'), 'https://script.google.com/macros/s/AKfy…/exec'),
      field({ label: t('portal.baseUrl'), input: baseUrlInput, full: true, hint: state.lang === 'ar' ? 'يُستخدم لتوليد روابط QR. اتركه فارغاً للكشف التلقائي.' : 'Used when generating QR links. Leave empty for auto-detection.' }),
    ),
    el('div', { id: 'conn-test', hidden: true, style: 'margin-top:12px;border-top:1px solid var(--border);padding-top:12px' }),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:14px' },
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => {
        const { productsCsv, teamCsv, gasApi } = { productsCsv: srcInputs.productsCsv.value.trim(), teamCsv: srcInputs.teamCsv.value.trim(), gasApi: srcInputs.gasApi.value.trim() };
        if (!urlOk(productsCsv) || !urlOk(teamCsv) || !urlOk(gasApi) || !urlOk(baseUrlInput.value.trim())) {
          toast(t('portal.invalidUrl'), { type: 'err' });
          return;
        }
        Settings.save({ endpoints: { productsCsv, teamCsv, gasApi }, publicBaseUrl: baseUrlInput.value.trim() });
        toast(t('portal.saved'), { type: 'ok' });
        rerender();
      } }, el('i', { 'data-lucide': 'save' }), el('span', { text: t('portal.save') })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
        const res = await syncCloud();
        toast(res.ok ? t('sync.cloudSynced') : (res.reason === 'not-configured' ? t('sync.notConfigured') : t('sync.failed')), { type: res.ok ? 'ok' : 'err' });
        rerender();
      } }, el('i', { 'data-lucide': 'refresh-cw' }), el('span', { text: t('portal.syncNow') })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
        const box = document.getElementById('conn-test');
        if (box) {
          box.innerHTML = '';
          box.hidden = false;
          box.append(el('div', { style: 'font-size:12px;color:var(--muted)', text: state.lang === 'ar' ? 'جارٍ الفحص…' : 'Probing…' }));
        }
        const rows = await testConnections();
        if (!box) return;
        box.innerHTML = '';
        rows.forEach((r) => {
          const color = r.ok === null ? 'var(--muted)' : r.ok ? 'var(--ok)' : 'var(--danger)';
          const icon = r.ok === null ? 'minus-circle' : r.ok ? 'check-circle' : 'x-circle';
          box.append(el('div', { style: 'display:flex;gap:8px;align-items:center;font-size:12px;padding:4px 0' },
            el('i', { 'data-lucide': icon, style: `color:${color};width:14px;height:14px;flex-shrink:0` }),
            el('strong', { style: 'min-width:120px', text: r.label }),
            el('span', { style: `color:${color}`, text: r.msg }),
          ));
        });
        refreshIcons(box);
      } },
        el('i', { 'data-lucide': 'activity' }), el('span', { text: state.lang === 'ar' ? 'فحص الاتصال' : 'Test connection' })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
        if (!confirm(state.lang === 'ar' ? 'إزالة كل التخصيصات المحلية؟' : 'Remove all local overrides?')) return;
        Settings.reset();
        localStorage.removeItem(CONFIG.storage.cache);
        location.reload();
      } }, el('i', { 'data-lucide': 'rotate-ccw' }), el('span', { text: t('portal.reset') })),
    ),
  );

  /* --------------------------- admin token ---------------------------- */
  const tokenInput = el('input', { type: 'password', value: peGetAdminToken(), placeholder: '••••••', dir: 'ltr', autocomplete: 'off' });
  tokenInput.addEventListener('input', () => { peSetAdminToken(tokenInput.value); });

  const tokenPanel = el('div', { class: 'panel' },
    el('h2', { text: t('portal.adminToken') }),
    el('p', { class: 'p-sub', text: t('portal.adminTokenHint') }),
    el('div', { class: 'form-grid' }, field({ label: 'Admin PIN', input: tokenInput, full: true })),
    el('div', { class: 'alert', style: 'margin-top:12px' },
      el('i', { 'data-lucide': 'shield-alert' }),
      el('div', { text: state.lang === 'ar'
        ? 'الرمز يُحفظ في ذاكرة الصفحة فقط ولا يُكتب في localStorage. الخادم هو من يتحقق منه في Code.gs.'
        : 'The token lives in page memory only and is never written to localStorage. Verification happens server-side in Code.gs.' }),
    ),
  );

  /* --------------------------- sync status ---------------------------- */
  const syncPanel = el('div', { class: 'panel' },
    el('h2', { text: t('portal.syncStatus') }),
    el('table', { class: 'info-table' }, el('tbody', {},
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'المصدر' : 'Data source' }), el('td', { text: state.dataSource })),
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'الحالة' : 'State' }), el('td', { text: state.syncState })),
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'آخر جلب' : 'Last fetch' }), el('td', { text: lastFetchedAt() ? fmtDateTime(lastFetchedAt()) : '—' })),
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'أحداث بالانتظار' : 'Queued events' }), el('td', { text: String(queueSize()) })),
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'المنتجات' : 'Products' }), el('td', { text: String(state.products.length) })),
      el('tr', {}, el('th', { text: state.lang === 'ar' ? 'جهات الاتصال' : 'Contacts' }), el('td', { text: String(state.team.length) })),
    )),
  );

  /* --------------------------- team editor ---------------------------- */
  const teamRows = state.team.map((m) => [
    m.repId,
    state.lang === 'ar' ? (m.repNameAr || m.repName) : m.repName,
    m.whatsapp ? `+${m.whatsapp}` : '—',
    m.district || '—',
    m.specialty || '—',
    m.active === false ? '—' : '✓',
  ]);

  const teamPanel = el('div', { class: 'panel' },
    el('h2', { text: t('portal.teamTitle') }),
    el('p', { class: 'p-sub', text: t('portal.teamNote') }),
    el('div', { class: 'table-scroll' },
      el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, ...[
          'Rep ID', state.lang === 'ar' ? 'الاسم' : 'Name', 'WhatsApp',
          state.lang === 'ar' ? 'المنطقة' : 'District', state.lang === 'ar' ? 'التخصص' : 'Specialty',
          state.lang === 'ar' ? 'مفعّل' : 'Active', '',
        ].map((h) => el('th', { text: h })))),
        el('tbody', {}, ...state.team.map((m) => el('tr', {},
          ...teamRows[state.team.indexOf(m)].map((c, i) => el('td', { text: String(c), style: i === 0 ? 'font-family:var(--font-en);font-size:11px' : '' })),
          el('td', {}, el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => editRep(m, rerender) }, t('portal.editProduct'))),
        ))),
      ),
    ),
    el('button', { class: 'btn btn-outline btn-sm', style: 'margin-top:12px', type: 'button', onclick: () => editRep(null, rerender) },
      el('i', { 'data-lucide': 'user-plus' }), el('span', { text: t('portal.addRep') })),
  );

  /* --------------------------- product editor ------------------------- */
  const productsPanel = el('div', { class: 'panel' },
    el('h2', { text: t('portal.productsTitle') }),
    el('p', { class: 'p-sub', text: state.lang === 'ar'
      ? 'عدّل السجلات الـ11 وأضف الأرقام والوثائق الرسمية عند استلامها. التعديلات تُحفظ محلياً فوراً وتُرسل للسحابة إن أمكن.'
      : 'Complete the 11 records with official NPNs, compositions and documents as they arrive. Edits save locally at once and are pushed to the cloud when possible.' }),
    el('div', { class: 'table-scroll' },
      el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {}, ...['ID', state.lang === 'ar' ? 'المنتج' : 'Product', 'NPN', state.lang === 'ar' ? 'العبوة' : 'Pack', state.lang === 'ar' ? 'مفعّل' : 'Active', ''].map((h) => el('th', { text: h })))),
        el('tbody', {}, ...state.products.map((p) => el('tr', {},
          el('td', { text: p.id, style: 'font-family:var(--font-en);font-size:11px' }),
          el('td', { text: state.lang === 'ar' ? (p.nameAr || p.nameEn) : p.nameEn }),
          el('td', { text: p.npn, style: 'font-size:11px' }),
          el('td', { text: p.packSize }),
          el('td', { text: p.active === false ? '—' : '✓' }),
          el('td', {}, el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => editProduct(p, rerender) }, t('portal.editProduct'))),
        ))),
      ),
    ),
  );

  container.append(sourcesPanel, tokenPanel, syncPanel, teamPanel, productsPanel);
  refreshIcons(container);
}

/* ------------------------------ editors -------------------------------- */

function editRep(member, rerender) {
  const m = member || { repId: '', repName: '', repNameAr: '', repTitle: 'Medical Representative', repTitleAr: 'مندوب طبي', whatsapp: '', email: '', district: 'aden', specialty: 'all', supervisorId: 'SUP-01', active: true };
  const inputs = {
    repId: el('input', { value: m.repId, dir: 'ltr', placeholder: 'REP-ADEN-03' }),
    repName: el('input', { value: m.repName }),
    repNameAr: el('input', { value: m.repNameAr || '', dir: 'rtl' }),
    repTitle: el('input', { value: m.repTitle || '' }),
    whatsapp: el('input', { value: m.whatsapp || '', dir: 'ltr', placeholder: '967771234567', inputmode: 'numeric' }),
    email: el('input', { value: m.email || '', dir: 'ltr', type: 'email' }),
    district: el('select', {}, ...DISTRICTS.map((d) => el('option', { value: d.id, selected: d.id === m.district ? 'selected' : null }, state.lang === 'ar' ? d.ar : d.en))),
    specialty: el('select', {}, ...SPECIALTIES.map((s) => el('option', { value: s.id, selected: s.id === m.specialty ? 'selected' : null }, state.lang === 'ar' ? s.ar : s.en))),
    active: el('select', {}, el('option', { value: 'true', selected: m.active !== false ? 'selected' : null }, t('common.yes')), el('option', { value: 'false', selected: m.active === false ? 'selected' : null }, t('common.no'))),
  };

  openModal({
    size: 'wide',
    title: t('portal.productEditor').replace('Product', state.lang === 'ar' ? 'المندوب' : 'Representative').replace('المنتج', 'المندوب'),
    subtitle: m.repId || '',
    body: [
      el('div', { class: 'form-grid' },
        field({ label: t('portal.repId'), input: inputs.repId, hint: t('portal.repIdHint') }),
        field({ label: state.lang === 'ar' ? 'الاسم (EN)' : 'Name (EN)', input: inputs.repName }),
        field({ label: state.lang === 'ar' ? 'الاسم (AR)' : 'Name (AR)', input: inputs.repNameAr }),
        field({ label: state.lang === 'ar' ? 'المسمى' : 'Job title', input: inputs.repTitle }),
        field({ label: 'WhatsApp', input: inputs.whatsapp, hint: t('portal.invalidPhone') }),
        field({ label: 'Email', input: inputs.email }),
        field({ label: t('portal.qrDistrict'), input: inputs.district }),
        field({ label: t('portal.qrSpecialty'), input: inputs.specialty }),
        field({ label: state.lang === 'ar' ? 'مفعّل' : 'Active', input: inputs.active }),
      ),
    ],
    foot: [
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => import('../../core/ui.js').then((x) => x.closeModal()) }, t('portal.cancel')),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: async () => {
        const repId = inputs.repId.value.trim();
        if (!/^[A-Za-z0-9._-]{2,40}$/.test(repId)) { toast(t('portal.validationError'), { type: 'err' }); return; }
        if (inputs.whatsapp.value.trim() && !isValidWhatsapp(inputs.whatsapp.value)) { toast(t('portal.invalidPhone'), { type: 'err' }); return; }

        const payload = {
          repId,
          repName: inputs.repName.value.trim(),
          repNameAr: inputs.repNameAr.value.trim(),
          repTitle: inputs.repTitle.value.trim(),
          whatsapp: normalizeWhatsapp(inputs.whatsapp.value),
          email: inputs.email.value.trim(),
          district: inputs.district.value,
          specialty: inputs.specialty.value,
          supervisorId: m.supervisorId || 'SUP-01',
          active: inputs.active.value === 'true',
          updatedAt: new Date().toISOString(),
        };
        if (!payload.repName) { toast(t('portal.validationError'), { type: 'err' }); return; }

        saveTeamOverride(payload);
        const pushed = await pushToCloud('team.upsert', payload);
        toast(pushed.ok ? t('portal.repSaved') : `${t('portal.repSaved')} · ${state.lang === 'ar' ? 'محلياً فقط' : 'local only'}`, { type: 'ok' });
        import('../../core/ui.js').then((x) => x.closeModal());
        window.dispatchEvent(new CustomEvent('data:changed'));
        rerender();
      } }, el('i', { 'data-lucide': 'save' }), el('span', { text: t('common.save') })),
    ],
  });
}

/**
 * Product image control: URL field + local file picker.
 * A chosen file is resized in-browser and stored as a data URL so the edit
 * works with no server and survives offline. Large originals are rejected.
 */
function imagePicker(currentUrl, { onChange } = {}) {
  let value = currentUrl || '';

  const preview = el('div', {
    style: 'width:74px;height:74px;border-radius:10px;border:1px solid var(--border);background:var(--cream);'
      + 'display:grid;place-items:center;overflow:hidden;flex-shrink:0',
  });
  const paint = () => {
    preview.innerHTML = '';
    if (value) preview.append(el('img', { src: value, alt: '', style: 'width:100%;height:100%;object-fit:contain' }));
    else preview.append(el('span', { style: 'font-size:10px;color:var(--muted);text-align:center', text: state.lang === 'ar' ? 'لا صورة' : 'No image' }));
  };

  const urlInput = el('input', {
    type: 'url', dir: 'ltr', value: /^https?:/.test(value) ? value : '',
    placeholder: 'https://… or upload a file',
    oninput: (e) => { value = e.target.value.trim(); paint(); onChange?.(value); },
  });

  const fileInput = el('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/webp', style: 'display:none',
    onchange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) {
        toast(state.lang === 'ar' ? 'حجم الصورة يجب أن يقل عن ٦ ميجابايت' : 'Image must be under 6 MB', { type: 'err' });
        return;
      }
      try {
        const dataUrl = await downscaleImage(file, 800);
        value = dataUrl;
        urlInput.value = '';
        paint();
        onChange?.(value);
        toast(state.lang === 'ar' ? 'تم تحميل الصورة' : 'Image loaded', { type: 'ok' });
      } catch (err) {
        toast(state.lang === 'ar' ? 'تعذّر قراءة الصورة' : 'Could not read the image', { type: 'err' });
      }
    },
  });

  const wrap = el('div', { style: 'display:flex;gap:12px;align-items:flex-start' },
    preview,
    el('div', { style: 'flex:1;display:grid;gap:7px;min-width:0' },
      urlInput,
      el('div', { style: 'display:flex;gap:7px;flex-wrap:wrap' },
        el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => fileInput.click() },
          el('i', { 'data-lucide': 'upload' }),
          el('span', { text: state.lang === 'ar' ? 'رفع صورة من الجهاز' : 'Upload from device' })),
        value ? el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => {
          value = ''; urlInput.value = ''; paint(); onChange?.('');
        } }, el('i', { 'data-lucide': 'trash-2' }), el('span', { text: state.lang === 'ar' ? 'إزالة' : 'Remove' })) : null,
      ),
      fileInput,
      el('div', { class: 'fh', text: state.lang === 'ar'
        ? 'PNG أو JPG أو WebP. تُصغَّر الصورة تلقائياً إلى ٨٠٠ بكسل وتُحفظ محلياً.'
        : 'PNG, JPG or WebP. The image is resized to 800px and stored locally.' }),
    ),
  );

  paint();
  return { node: wrap, get value() { return value; } };
}

/** Resize + re-encode an image file to a compact data URL (offline safe). */
function downscaleImage(file, maxSide = 800) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // WebP at q=0.82 keeps pack shots sharp while staying well inside
        // the localStorage budget.
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function editProduct(product, rerender) {
  const p = product;

  const input = (value, opts = {}) => el('input', { value: value || '', dir: opts.dir || null, type: opts.type || 'text', placeholder: opts.placeholder || '' });
  const ta = (value) => el('textarea', {}, value || '');

  let imageValue = p.imageUrl || '';
  const picker = imagePicker(p.imageUrl, { onChange: (v) => { imageValue = v; } });

  const f = {
    nameEn: input(p.nameEn),
    nameAr: input(p.nameAr, { dir: 'rtl' }),
    npn: input(p.npn, { dir: 'ltr', placeholder: '8 digits or "Not yet provided"' }),
    barcode: input(p.barcode, { dir: 'ltr' }),
    category: el('select', {}, ...CATEGORIES.map((c) => el('option', { value: c.id, selected: c.id === p.category ? 'selected' : null }, state.lang === 'ar' ? c.ar : c.en))),
    packSize: input(p.packSize),
    dosage: input(p.dosage),
    composition: ta(p.composition),
    pdfUrl: input(p.pdfUrl, { dir: 'ltr', type: 'url' }),
    physicianNotesEn: ta(p.physicianNotesEn),
    physicianNotesAr: ta(p.physicianNotesAr),
    pharmacistNotesEn: ta(p.pharmacistNotesEn),
    pharmacistNotesAr: ta(p.pharmacistNotesAr),
    clinicalEvidence: ta(p.clinicalEvidence),
    storageInstructions: input(p.storageInstructions),
    active: el('select', {}, el('option', { value: 'true', selected: p.active !== false ? 'selected' : null }, t('common.yes')), el('option', { value: 'false', selected: p.active === false ? 'selected' : null }, t('common.no'))),
    npnDoc: input((p.qualityDocuments || []).find((d) => d.key === 'npn')?.documentUrl || '', { dir: 'ltr', type: 'url' }),
    halalDoc: input(p.halalDocumentation?.documentUrl || '', { dir: 'ltr', type: 'url' }),
    halalNo: input(p.halalDocumentation?.certificateNo || '', { dir: 'ltr' }),
    gmpDoc: input((p.qualityDocuments || []).find((d) => d.key === 'gmp')?.documentUrl || '', { dir: 'ltr', type: 'url' }),
    hplcDoc: input((p.qualityDocuments || []).find((d) => d.key === 'hplc')?.documentUrl || '', { dir: 'ltr', type: 'url' }),
  };

  openModal({
    size: 'wide',
    title: p.nameEn,
    subtitle: p.id,
    body: [
      el('div', { class: 'alert info' },
        el('i', { 'data-lucide': 'info' }),
        el('div', { text: state.lang === 'ar'
          ? 'لا تُملأ أي خانة علمية بقيم غير موثّقة. أرفق رابط الوثيقة الرسمية قبل تعليمها كموثّقة — الخادم والواجهة يتحققان من وجود الرابط.'
          : 'Do not fill scientific fields with unverified values. Attach the official document URL before a claim can read as verified — both UI and validation require the link.' }),
      ),
      el('div', { class: 'form-grid' },
        field({ label: state.lang === 'ar' ? 'الاسم (EN)' : 'Name (EN)', input: f.nameEn }),
        field({ label: state.lang === 'ar' ? 'الاسم (AR)' : 'Name (AR)', input: f.nameAr }),
        field({ label: 'NPN', input: f.npn, hint: 'Health Canada NPN (8 digits)' }),
        field({ label: 'Barcode', input: f.barcode }),
        field({ label: t('modal.category'), input: f.category }),
        field({ label: t('modal.packSize'), input: f.packSize }),
        field({ label: t('modal.dosage'), input: f.dosage, full: true }),
        field({ label: t('modal.composition'), input: f.composition, full: true }),
        field({ label: t('modal.storage'), input: f.storageInstructions, full: true }),
        field({ label: 'Monograph PDF URL', input: f.pdfUrl }),
        field({ label: t('modal.evidence'), input: f.clinicalEvidence, full: true }),
        field({ label: state.lang === 'ar' ? 'صورة المنتج' : 'Product image', input: picker.node, full: true }),
        field({ label: `${t('modal.physicianNotes')} (EN)`, input: f.physicianNotesEn, full: true }),
        field({ label: `${t('modal.physicianNotes')} (AR)`, input: f.physicianNotesAr, full: true }),
        field({ label: `${t('modal.pharmacistNotes')} (EN)`, input: f.pharmacistNotesEn, full: true }),
        field({ label: `${t('modal.pharmacistNotes')} (AR)`, input: f.pharmacistNotesAr, full: true }),
      ),
      el('h3', { style: 'font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--teal);margin:18px 0 10px', text: t('modal.quality') }),
      el('div', { class: 'form-grid' },
        field({ label: `${t('modal.npn')} — document URL`, input: f.npnDoc }),
        field({ label: `${t('modal.gmp')} — document URL`, input: f.gmpDoc }),
        field({ label: `${t('modal.hplc')} — document URL`, input: f.hplcDoc }),
        field({ label: `${t('modal.halal')} — document URL`, input: f.halalDoc }),
        field({ label: `${t('modal.halal')} — certificate No.`, input: f.halalNo }),
        field({ label: state.lang === 'ar' ? 'مفعّل' : 'Active', input: f.active }),
      ),
    ],
    foot: [
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => import('../../core/ui.js').then((x) => x.closeModal()) }, t('portal.cancel')),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: async () => {
        const vault = (p.qualityDocuments && p.qualityDocuments.length ? p.qualityDocuments : emptyVault()).map((d) => {
          const urlMap = { npn: f.npnDoc.value.trim(), gmp: f.gmpDoc.value.trim(), hplc: f.hplcDoc.value.trim() };
          if (!(d.key in urlMap)) return d;
          const url = urlMap[d.key];
          return { ...d, documentUrl: url, verified: Boolean(url) };
        });

        const halalUrl = f.halalDoc.value.trim();
        const payload = {
          ...p,
          nameEn: f.nameEn.value.trim() || p.nameEn,
          nameAr: f.nameAr.value.trim(),
          npn: f.npn.value.trim() || p.npn,
          barcode: f.barcode.value.trim() || p.barcode,
          category: f.category.value,
          packSize: f.packSize.value.trim(),
          dosage: f.dosage.value.trim(),
          composition: f.composition.value.trim(),
          imageUrl: imageValue,
          pdfUrl: f.pdfUrl.value.trim(),
          clinicalEvidence: f.clinicalEvidence.value.trim(),
          physicianNotesEn: f.physicianNotesEn.value.trim(),
          physicianNotesAr: f.physicianNotesAr.value.trim(),
          pharmacistNotesEn: f.pharmacistNotesEn.value.trim(),
          pharmacistNotesAr: f.pharmacistNotesAr.value.trim(),
          storageInstructions: f.storageInstructions.value.trim(),
          active: f.active.value === 'true',
          qualityDocuments: vault,
          halalDocumentation: {
            verified: Boolean(halalUrl),
            documentUrl: halalUrl,
            certificateNo: f.halalNo.value.trim(),
            issuedDate: p.halalDocumentation?.issuedDate || '',
            expiryDate: p.halalDocumentation?.expiryDate || '',
          },
          updatedAt: new Date().toISOString(),
        };

        saveProductOverride(payload);
        const pushed = await pushToCloud('products.upsert', payload);
        toast(pushed.ok ? t('portal.productSaved') : `${t('portal.productSaved')} · ${state.lang === 'ar' ? 'محلياً فقط' : 'local only'}`, { type: 'ok' });
        import('../../core/ui.js').then((x) => x.closeModal());
        window.dispatchEvent(new CustomEvent('data:changed'));
        rerender();
      } }, el('i', { 'data-lucide': 'save' }), el('span', { text: t('common.save') })),
    ],
  });
}
