/* =========================================================================
   SECTION 7b — Cloud & data sources (absorbed from the old settings tab)
   Endpoints, the server-side admin PIN, the sync state, and the destructive
   reset. Kept as its own section so the "settings" tab can stay about the
   website itself.
   ========================================================================= */

import { el, refreshIcons, fmtDateTime } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { toast, field } from '../../core/ui.js';
import { Settings, CONFIG } from '../../config.js';
import { syncCloud, lastFetchedAt } from '../../data/store.js';
import { queueSize } from '../../core/analytics.js';
import { getAdminToken, setAdminToken, gasCall } from './product-editor.js';

const L = () => state.lang === 'ar';
/** Accept a bare folder ID or any Google Drive folder URL and open it. */
function openDriveFolder(raw) {
  const value = String(raw || '').trim();
  if (!value) return;
  const fromUrl = value.match(/folders\/([A-Za-z0-9_-]{10,})/) || value.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  const id = fromUrl ? fromUrl[1] : (/^[A-Za-z0-9_-]{10,}$/.test(value) ? value : '');
  const url = id ? `https://drive.google.com/drive/folders/${id}` : value;
  window.open(url, '_blank', 'noopener');
}

const urlOk = (v) => {
  if (!v) return true;
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
};

async function probe(label, url, { csv = false } = {}) {
  if (!url) return { label, ok: null, msg: L() ? 'غير مُهيَّأ' : 'not set' };
  try {
    const res = await fetch(url, { redirect: 'follow', cache: 'no-store' });
    if (!res.ok) return { label, ok: false, msg: `HTTP ${res.status}` };
    const text = await res.text();
    if (csv && /^\s*</.test(text)) return { label, ok: false, msg: L() ? 'HTML وليس CSV — استخدم Publish to web' : 'HTML, not CSV — use Publish to web' };
    if (csv) {
      const rows = text.trim().split(/\r?\n/).length - 1;
      return { label, ok: rows > 0, msg: rows > 0 ? `${rows} ${L() ? 'صفاً' : 'row(s)'}` : (L() ? 'رأس بلا صفوف' : 'header but no rows') };
    }
    return { label, ok: true, msg: 'reachable' };
  } catch (err) {
    return { label, ok: false, msg: String(err.message || err).slice(0, 60) };
  }
}

export function renderCloud(container) {
  const rerender = () => { container.innerHTML = ''; renderCloud(container); };
  const cfg = Settings.all();

  const inputs = {};
  const srcField = (key, label, placeholder, hint) => {
    const input = el('input', { type: 'url', name: key, dir: 'ltr', value: cfg.endpoints[key] || '', placeholder });
    inputs[key] = input;
    return field({ label, input, hint });
  };

  const baseUrl = el('input', { type: 'url', name: 'publicBaseUrl', dir: 'ltr', value: cfg.publicBaseUrl || '', placeholder: location.origin });
  const tokenInput = el('input', { type: 'password', name: 'adminToken', dir: 'ltr', value: getAdminToken(), placeholder: '••••••', autocomplete: 'off', maxlength: '64' });
  tokenInput.addEventListener('input', () => setAdminToken(tokenInput.value));

  const probeBox = el('div', { class: 'probe-box', hidden: 'hidden' });

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'السحابة ومصادر البيانات' : 'Cloud & data sources' }),
        el('p', { text: L()
          ? 'اربط جداول Google Sheets ونقطة نهاية Apps Script. اتركها فارغة للعمل محلياً بالكامل.'
          : 'Connect the Google Sheets CSVs and the Apps Script endpoint. Leave empty to run fully local.' }),
      ),
      el('span', { class: `sync-pill ${state.syncState}` },
        el('i', { 'data-lucide': state.syncState === 'synced' ? 'cloud-check' : 'cloud-off' }),
        el('span', { text: state.syncState })),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'نقاط النهاية' : 'Endpoints' }),
      el('div', { class: 'form-grid' },
        srcField('productsCsv', L() ? 'رابط CSV للمنتجات' : 'Products CSV URL', 'https://docs.google.com/spreadsheets/d/e/…/pub?gid=0&single=true&output=csv'),
        srcField('teamCsv', L() ? 'رابط CSV لفريق الاتصال' : 'Team CSV URL', 'https://docs.google.com/spreadsheets/d/e/…/pub?gid=1&single=true&output=csv'),
        srcField('gasApi', L() ? 'نقطة Apps Script (/exec)' : 'Apps Script endpoint (/exec)', 'https://script.google.com/macros/s/AKfy…/exec'),
        srcField('driveFolderId', L() ? 'معرّف مجلد Google Drive (اختياري)' : 'Google Drive folder ID (optional)', '1AbC…', L()
          ? 'حيث تُرفع الصور وملفات PDF. يُقرأ من Script Property إن تُرك فارغاً.'
          : 'Where images and PDFs are uploaded. Falls back to a Script Property when empty.'),
        field({ label: L() ? 'رابط الموقع العام (لأكواد QR)' : 'Public site URL (for QR)', input: baseUrl, full: true }),
      ),
      // Google Drive: the app can never sign in to Google by itself. This is the
      // single, explicit, device-local handshake — click it once in the browser
      // you manage the catalogue from, then the shared folder opens for upload.
      el('div', { class: 'drive-auth' },
        el('h4', {}, el('i', { 'data-lucide': 'folder-sync' }), el('span', { text: L() ? 'خطوة تفويض Drive (مرة واحدة لكل جهاز)' : 'Drive authorisation (once per device)' })),
        el('p', { text: L()
          ? 'التطبيق لا يسجّل الدخول إلى Google نيابةً عنك — ولا يمكنه ذلك بأمان. اضغط الزر أدناه: تُفتح صفحة مجلد المنتجات في Drive في هذا المتصفح، وسيُطلب منك اختيار حسابك ثم السماح بالوصول. بعدها يستخدم الرفع مجلد Drive عند صلاحية الرمز.'
          : 'The app never signs in to Google on your behalf — and safely cannot. Press the button below: the shared product folder opens in this browser, Google asks you to pick the account and allow access, and from then on uploads use Drive while that session is valid.' }),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
            const url = String(inputs.driveFolderId.value || '').trim();
            if (!url) { toast(L() ? 'أدخل رابط أو معرّف مجلد Drive أولاً.' : 'Enter the Drive folder link or ID first.', { type: 'err' }); return; }
            openDriveFolder(url);
          } }, el('i', { 'data-lucide': 'external-link' }), el('span', { text: L() ? 'فتح المجلد وتفويض هذا المتصفح' : 'Open folder & authorise this browser' })),
          el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => {
            Settings.save({ endpoints: { ...Settings.get('endpoints', {}), driveFolderId: String(inputs.driveFolderId.value || '').trim() } });
            openDriveFolder(String(inputs.driveFolderId.value || '').trim());
          } }, el('i', { 'data-lucide': 'shield-check' }), el('span', { text: L() ? 'حفظ ثم تفويض' : 'Save & authorise' })),
        ),
        el('p', { class: 'drive-hint', text: L()
          ? 'بدون هذه الصلاحية يبقى الرفع محلياً على هذا الجهاز، والملف لا يُخزَّن رابط وهمي — وهذا ما يفعله التطبيق الآن بصراحة.'
          : 'Without that permission uploads stay on this device and no fake link is ever stored — that is exactly what the app reports today, honestly.' }),
      ),
      // Readiness checklist — the two server pieces that cannot be created from
      // the browser, each with the exact value to paste. No guesswork.
      el('div', { class: 'drive-ready' },
        el('h4', {}, el('i', { 'data-lucide': 'list-checks' }), el('span', { text: L() ? 'حالة التهيئة' : 'Setup status' })),
        ...[
          { ok: Boolean(String(inputs.gasApi.value || '').trim()),
            label: L() ? 'نقطة Apps Script (/exec)' : 'Apps Script endpoint (/exec)',
            todo: L() ? 'أنشئها من محرّر Apps Script كما في دليل التركيب ثم الصقها هنا.'
                      : 'Create it in the Apps Script editor as described in the setup guide, then paste it here.' },
          { ok: /^[A-Za-z0-9_-]{10,}$/.test(String(inputs.driveFolderId.value || '').trim()),
            label: L() ? 'مجلد Drive مُهيّأ' : 'Drive folder set',
            todo: L() ? 'مضبوط مسبقاً — لا تحتاج تغييره.' : 'Already configured — you do not need to change it.' },
          { ok: Boolean(getAdminToken()),
            label: L() ? 'رمز الإدارة (ADMIN_PIN) مُدخل' : 'Admin PIN entered',
            todo: L() ? 'ضعه في حقل رمز الإدارة أعلى اللوحة.' : 'Type it into the admin token field in the top bar.' },
        ].map((row) => el('div', { class: `ready-row ${row.ok ? 'is-ok' : 'is-todo'}` },
          el('i', { 'data-lucide': row.ok ? 'check-circle' : 'circle-dashed' }),
          el('div', {},
            el('strong', { text: row.label }),
            row.ok ? null : el('span', { text: row.todo })))),
      ),

      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:14px' },
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => {
          const values = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value.trim()]));
          // driveFolderId may be a bare folder ID, so it is validated separately.
          const urlValues = { ...values }; delete urlValues.driveFolderId;
          if (!Object.values(urlValues).every(urlOk) || !urlOk(baseUrl.value.trim())) {
            toast(L() ? 'أحد الروابط غير صالح (http/https فقط).' : 'One of the URLs is invalid (http/https only).', { type: 'err' });
            return;
          }
          Settings.save({ endpoints: values, publicBaseUrl: baseUrl.value.trim() });
          toast(L() ? 'حُفظت الإعدادات.' : 'Settings saved.', { type: 'ok' });
          rerender();
        } }, el('i', { 'data-lucide': 'save' }), el('span', { text: L() ? 'حفظ' : 'Save' })),
        el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
          toast(L() ? 'جارٍ المزامنة…' : 'Syncing…');
          const res = await syncCloud();
          toast(res.ok ? (L() ? 'تمت المزامنة.' : 'Synced.') : (L() ? `فشلت المزامنة: ${res.reason || 'غير مُهيَّأ'}` : `Sync failed: ${res.reason || 'not configured'}`),
            { type: res.ok ? 'ok' : 'err' });
          rerender();
        } }, el('i', { 'data-lucide': 'refresh-cw' }), el('span', { text: L() ? 'مزامنة الآن' : 'Sync now' })),
        el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
          probeBox.hidden = false;
          probeBox.innerHTML = '';
          probeBox.append(el('div', { class: 'ov-note', text: L() ? 'جارٍ الفحص…' : 'Probing…' }));
          const results = [];
          results.push(await probe(L() ? 'منتجات CSV' : 'Products CSV', inputs.productsCsv.value.trim(), { csv: true }));
          results.push(await probe(L() ? 'فريق CSV' : 'Team CSV', inputs.teamCsv.value.trim(), { csv: true }));
          const gas = inputs.gasApi.value.trim();
          if (gas) {
            try {
              const r = await fetch(`${gas}${gas.includes('?') ? '&' : '?'}action=ping`, { redirect: 'follow' });
              const d = await r.json().catch(() => ({}));
              results.push({ label: 'Apps Script', ok: r.ok && d.ok !== false, msg: d.service || (r.ok ? 'reachable' : `HTTP ${r.status}`) });
            } catch (err) {
              results.push({ label: 'Apps Script', ok: false, msg: String(err.message || err).slice(0, 60) });
            }
            const auth = await gasCall('auth.check', {});
            results.push({ label: 'Admin PIN', ok: auth.ok, msg: auth.ok ? (L() ? 'مقبول من الخادم' : 'accepted by server') : auth.reason });
          } else {
            results.push({ label: 'Apps Script', ok: null, msg: L() ? 'غير مُهيَّأ' : 'not set' });
          }
          probeBox.innerHTML = '';
          results.forEach((r) => probeBox.append(el('div', { class: 'probe-row' },
            el('i', { 'data-lucide': r.ok === null ? 'minus-circle' : r.ok ? 'check-circle' : 'x-circle',
              class: r.ok === null ? 'muted' : r.ok ? 'ok' : 'err' }),
            el('strong', { text: r.label }),
            el('span', { text: r.msg }),
          )));
          refreshIcons(probeBox);
        } }, el('i', { 'data-lucide': 'activity' }), el('span', { text: L() ? 'فحص الاتصال' : 'Test connection' })),
      ),
      probeBox,
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'رمز الإدارة (جهة الخادم)' : 'Server-side admin PIN' }),
      el('p', { class: 'p-sub', text: L()
        ? 'يُرسل مع كل عملية حساسة ويقارنه الخادم بخصائص السكربت ADMIN_PIN. لا يُحفظ في المتصفح.'
        : 'Sent with every privileged write and compared server-side against the ADMIN_PIN Script Property. Never persisted in the browser.' }),
      el('div', { class: 'form-grid' }, field({ label: 'Admin PIN', input: tokenInput, full: true })),
      el('div', { class: 'alert', style: 'margin-top:12px' },
        el('i', { 'data-lucide': 'shield-alert' }),
        el('div', { text: L()
          ? 'رمز الدخول التجريبي 1948 في الواجهة ليس أماناً. الحماية الحقيقية هي رمز الخادم هذا.'
          : 'The demo gate PIN 1948 in the UI is not security. The real protection is this server-side token.' })),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'حالة المزامنة' : 'Sync state' }),
      el('table', { class: 'info-table' }, el('tbody', {},
        el('tr', {}, el('th', { text: L() ? 'المصدر' : 'Data source' }), el('td', { text: state.dataSource })),
        el('tr', {}, el('th', { text: L() ? 'الحالة' : 'State' }), el('td', { text: state.syncState })),
        el('tr', {}, el('th', { text: L() ? 'آخر جلب' : 'Last fetch' }), el('td', { text: lastFetchedAt() ? fmtDateTime(lastFetchedAt()) : '—' })),
        el('tr', {}, el('th', { text: L() ? 'أحداث بالانتظار' : 'Queued events' }), el('td', { text: String(queueSize()) })),
        el('tr', {}, el('th', { text: L() ? 'المنتجات' : 'Products' }), el('td', { text: String(state.products.length) })),
        el('tr', {}, el('th', { text: L() ? 'جهات الاتصال' : 'Contacts' }), el('td', { text: String(state.team.length) })),
      )),
    ),

    el('div', { class: 'panel danger-zone' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'منطقة الخطر' : 'Danger zone' }),
      el('p', { class: 'p-sub', text: L()
        ? 'يمسح كل التعديلات المحلية على هذا الجهاز فقط (لا يمس الشيت).'
        : 'Clears every local override on THIS device only (the Sheet is untouched).' }),
      el('button', { class: 'btn pe-danger btn-sm', type: 'button', onclick: () => {
        if (!confirm(L() ? 'مسح كل التخصيصات المحلية وإعادة التحميل؟' : 'Clear every local override and reload?')) return;
        Settings.reset();
        localStorage.removeItem(CONFIG.storage.cache);
        location.reload();
      } }, el('i', { 'data-lucide': 'rotate-ccw' }), el('span', { text: L() ? 'إعادة ضبط كاملة' : 'Full reset' })),
    ),
  );
  refreshIcons(container);
}
