/* =========================================================================
   SECTION 6 — Website settings
   Brand text, announcement banner, maintenance switch, public contact targets
   and feature toggles. Everything here is CONTENT ONLY: values are rendered as
   text nodes, never as HTML, and URLs go through the same sanitiser as the
   product records.
   ========================================================================= */

import { el, refreshIcons } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { toast, field } from '../../core/ui.js';
import { Settings, normalizeWhatsapp, isValidWhatsapp } from '../../config.js';
import { gasCall } from './product-editor.js';

const L = () => state.lang === 'ar';
const EMAIL_RE = /^[^@\s]+@[^@\s.]+\.[^@\s]+$/;

export function renderWebsite(container) {
  const rerender = () => { container.innerHTML = ''; renderWebsite(container); };
  const cfg = Settings.all();
  const site = cfg.site || {};
  const brand = cfg.brand || {};

  const announcement = (lang) => {
    const node = el('textarea', { name: `announcement${lang}`, rows: '2', maxlength: '180', dir: lang === 'Ar' ? 'rtl' : 'ltr' },
      site[`announcement${lang}`] || '');
    return node;
  };
  const annAr = announcement('Ar');
  const annEn = announcement('En');
  const annActive = el('input', { type: 'checkbox', name: 'announcementActive', checked: site.announcementActive ? 'checked' : null });
  const maintenance = el('input', { type: 'checkbox', name: 'maintenanceMode', checked: site.maintenanceMode ? 'checked' : null });
  const pdfEnabled = el('input', { type: 'checkbox', name: 'pdfEnabled', checked: site.pdfEnabled !== false ? 'checked' : null });

  const waInput = el('input', { type: 'text', dir: 'ltr', inputmode: 'numeric', value: site.contactWhatsapp || '', placeholder: '967771234567', maxlength: '20' });
  const emailInput = el('input', { type: 'email', dir: 'ltr', value: site.contactEmail || '', placeholder: 'info@example.com', maxlength: '120' });
  const notifyInput = el('input', { type: 'email', dir: 'ltr', value: site.notifyEmail || '', placeholder: 'sales@example.com', maxlength: '120' });

  const saveSite = async () => {
    const wa = waInput.value.trim();
    const email = emailInput.value.trim();
    const notify = notifyInput.value.trim();
    if (wa && !isValidWhatsapp(wa)) { toast(L() ? 'رقم الواتساب غير صالح.' : 'The WhatsApp number is invalid.', { type: 'err' }); return; }
    if (email && !EMAIL_RE.test(email)) { toast(L() ? 'البريد الإلكتروني غير صالح.' : 'The e-mail address is invalid.', { type: 'err' }); return; }
    if (notify && !EMAIL_RE.test(notify)) { toast(L() ? 'بريد الإشعارات غير صالح.' : 'The notification e-mail is invalid.', { type: 'err' }); return; }

    Settings.save({ site: {
      contactWhatsapp: normalizeWhatsapp(wa),
      contactEmail: email,
      notifyEmail: notify,
      announcementAr: annAr.value.trim().slice(0, 180),
      announcementEn: annEn.value.trim().slice(0, 180),
      announcementActive: annActive.checked,
      maintenanceMode: maintenance.checked,
      pdfEnabled: pdfEnabled.checked,
    } });

    let msg = L() ? 'حُفظت إعدادات الموقع على هذا الجهاز.' : 'Website settings saved on this device.';
    if (Settings.get('endpoints.gasApi')) {
      const res = await gasCall('settings.save', { site: Settings.get('site') });
      msg = res.ok ? (L() ? 'حُفظت في الشيت أيضاً.' : 'Also saved to the Sheet.')
                   : (L() ? `حُفظت محلياً فقط (${res.reason}).` : `Saved locally only (${res.reason}).`);
    }
    toast(msg, { type: 'ok' });
    document.dispatchEvent(new CustomEvent('site:changed'));
    document.dispatchEvent(new CustomEvent('portal:site-changed'));
    rerender();
  };

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'إعدادات الموقع' : 'Website settings' }),
        el('p', { text: L()
          ? 'نصوص وإشعارات وأرقام تواصل. كل القيم تُعرض كنص عادي — لا HTML ولا سكربتات.'
          : 'Copy, banners and contact targets. Every value renders as plain text — never HTML or script.' }),
      ),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'الهوية' : 'Identity' }),
      el('table', { class: 'info-table' }, el('tbody', {},
        el('tr', {}, el('th', { text: L() ? 'الاسم' : 'Brand name' }), el('td', { text: L() ? brand.nameAr : brand.nameEn })),
        el('tr', {}, el('th', { text: L() ? 'السوق' : 'Market' }), el('td', { text: brand.market })),
        el('tr', {}, el('th', { text: L() ? 'الوصف' : 'Tagline' }), el('td', { text: L() ? brand.taglineAr : brand.taglineEn })),
        el('tr', {}, el('th', { text: L() ? 'التأسيس' : 'Since' }), el('td', { text: String(brand.since) })),
      )),
      el('p', { class: 'ov-note', text: L()
        ? 'هذه القيم ثابتة في الكود (config.js) — تغييرها يحتاج تعديل ملف الإعدادات وإعادة النشر.'
        : 'These values live in config.js — changing them requires editing that file and redeploying.' }),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'شريط الإعلان' : 'Announcement banner' }),
      el('p', { class: 'p-sub', text: L()
        ? 'يظهر أعلى الصفحة للزوار. اتركه فارغاً لإخفائه بغض النظر عن المفتاح.'
        : 'Shown at the top of the page to visitors. An empty text hides it regardless of the switch.' }),
      el('div', { class: 'form-grid' },
        field({ label: L() ? 'النص (عربي)' : 'Text (Arabic)', input: annAr, full: true }),
        field({ label: L() ? 'النص (إنجليزي)' : 'Text (English)', input: annEn, full: true }),
      ),
      el('div', { class: 'pe-row' },
        el('label', { class: 'pe-check' }, annActive, el('span', { text: L() ? 'تشغيل الشريط' : 'Show the banner' })),
      ),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'أرقام التواصل العامة' : 'Public contact targets' }),
      el('div', { class: 'form-grid' },
        field({ label: L() ? 'واتساب الاستفسارات' : 'Enquiries WhatsApp', input: waInput, hint: L() ? 'أرقام فقط مع رمز الدولة.' : 'Digits only with the country code.' }),
        field({ label: L() ? 'البريد العام' : 'Public e-mail', input: emailInput }),
        field({ label: L() ? 'بريد إشعارات العملاء' : 'Lead notification e-mail', input: notifyInput, hint: L() ? 'يُستخدم في إعداد Apps Script للإشعارات.' : 'Used by the Apps Script notification hook.' }),
      ),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'المفاتيح التشغيلية' : 'Operational switches' }),
      el('div', { class: 'pe-row' },
        el('label', { class: 'pe-check' }, maintenance, el('span', { text: L() ? 'وضع الصيانة (لافتة للزوار)' : 'Maintenance mode (visitor notice)' })),
      ),
      el('div', { class: 'pe-row' },
        el('label', { class: 'pe-check' }, pdfEnabled, el('span', { text: L() ? 'إظهار قسم PDF في بطاقة المنتج' : 'Show the PDF row in the product card' })),
      ),
      el('div', { class: 'alert', style: 'margin-top:12px' },
        el('i', { 'data-lucide': 'info' }),
        el('div', { text: L()
          ? 'وضع الصيانة يضيف لافتة واضحة فقط — لا يمنع الوصول ولا يعطّل التطبيق.'
          : 'Maintenance mode only adds a clear notice — it does not block access or disable the app.' })),
    ),

    el('div', { class: 'panel', style: 'display:flex;gap:8px;flex-wrap:wrap' },
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: saveSite },
        el('i', { 'data-lucide': 'save' }), el('span', { text: L() ? 'حفظ إعدادات الموقع' : 'Save website settings' })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
        Settings.save({ site: { announcementActive: false, maintenanceMode: false } });
        toast(L() ? 'أُوقفت اللافتات.' : 'Banners switched off.', { type: 'ok' });
        rerender();
      } }, el('i', { 'data-lucide': 'bell-off' }), el('span', { text: L() ? 'إيقاف كل اللافتات' : 'Clear all banners' })),
    ),
  );
  refreshIcons(container);
}
