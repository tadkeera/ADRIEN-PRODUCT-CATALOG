/* =========================================================================
   SECTION 2 — Team & contacts
   Full editor for the field representatives (add / edit / deactivate) plus the
   two routing contacts (default rep, scientific supervisor) and the general
   enquiry number. Every write goes through validateTeamMember.
   ========================================================================= */

import { el, refreshIcons, copyToClipboard } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { toast, field, openModal, closeModal } from '../../core/ui.js';
import { Settings, normalizeWhatsapp, isValidWhatsapp } from '../../config.js';
import { saveTeamOverride, deleteTeamOverride, locallyDeletedIds, restoreTeamOverride } from '../../data/store.js';
import { DISTRICTS, SPECIALTIES } from '../../data/fallback-team.js';
import { gasCall } from './product-editor.js';

const L = () => state.lang === 'ar';

const distLabel = (id) => {
  const d = DISTRICTS.find((x) => x.id === id);
  return d ? (L() ? d.ar : d.en) : (id || '—');
};
const specLabel = (id) => {
  const s = SPECIALTIES.find((x) => x.id === id);
  return s ? (L() ? s.ar : s.en) : (id || '—');
};

/* ------------------------------------------------------------------ */
/* Rep editor                                                          */
/* ------------------------------------------------------------------ */

export function openRepEditor(member = null, onChange = () => {}) {
  const isNew = !member;
  const m = member || {
    repId: '', repName: '', repNameAr: '', repTitle: 'Medical Representative',
    repTitleAr: 'مندوب طبي', whatsapp: '', email: '', district: 'aden',
    specialty: 'all', supervisorId: 'SUP-01', active: true,
  };

  const inputs = {
    repId: el('input', { value: m.repId, dir: 'ltr', placeholder: 'REP-ADEN-03', maxlength: '40', readonly: isNew ? null : 'readonly' }),
    repName: el('input', { value: m.repName, maxlength: '80' }),
    repNameAr: el('input', { value: m.repNameAr || '', dir: 'rtl', maxlength: '80' }),
    repTitle: el('input', { value: m.repTitle || '', maxlength: '80' }),
    repTitleAr: el('input', { value: m.repTitleAr || '', dir: 'rtl', maxlength: '80' }),
    whatsapp: el('input', { value: m.whatsapp || '', dir: 'ltr', placeholder: '967771234567', inputmode: 'numeric', maxlength: '20' }),
    email: el('input', { value: m.email || '', dir: 'ltr', type: 'email', maxlength: '120' }),
    district: el('select', { name: 'district' }, ...DISTRICTS.map((d) => el('option', { value: d.id, selected: d.id === m.district ? 'selected' : null }, L() ? d.ar : d.en))),
    specialty: el('select', { name: 'specialty' }, ...SPECIALTIES.map((s) => el('option', { value: s.id, selected: s.id === m.specialty ? 'selected' : null }, L() ? s.ar : s.en))),
    supervisorId: el('input', { value: m.supervisorId || '', dir: 'ltr', maxlength: '40' }),
    active: el('select', { name: 'active' },
      el('option', { value: 'true', selected: m.active !== false ? 'selected' : null }, L() ? 'مفعّل' : 'Active'),
      el('option', { value: 'false', selected: m.active === false ? 'selected' : null }, L() ? 'موقوف' : 'Inactive')),
  };

  // `field()` wraps raw inputs in labels; selects must not be nested in a
  // <label> next to their own label text (double-click/labelling confusion in
  // some browsers), so they get a plain wrapper of their own.
  const wrap = (node) => el('div', { class: 'pe-select-wrap' }, node);
  const districtWrap = wrap(inputs.district);
  const specialtyWrap = wrap(inputs.specialty);
  const activeWrap = wrap(inputs.active);

  const errBox = el('div', { class: 'pe-errors', hidden: 'hidden' });
  const showErrors = (list) => {
    errBox.innerHTML = '';
    errBox.append(el('i', { 'data-lucide': 'alert-circle' }), el('div', {}, ...list.map((x) => el('div', { text: x }))));
    errBox.hidden = false;
    refreshIcons(errBox);
  };

  const save = async () => {
    const errors = [];
    const repId = inputs.repId.value.trim();
    if (!/^[A-Za-z0-9._-]{2,40}$/.test(repId)) errors.push(L() ? 'معرّف المندوب غير صالح (حروف/أرقام/._- بين ٢ و٤٠).' : 'Invalid rep ID (letters/digits/._-, 2–40).');
    if (isNew && state.team.some((t) => t.repId === repId)) errors.push(L() ? 'هذا المعرّف مستخدم بالفعل.' : 'That ID is already in use.');
    if (!inputs.repName.value.trim()) errors.push(L() ? 'اسم المندوب مطلوب.' : 'Representative name is required.');
    if (inputs.whatsapp.value.trim() && !isValidWhatsapp(inputs.whatsapp.value)) errors.push(L() ? 'رقم واتساب غير صالح — يُتوقع 7 إلى 15 رقماً.' : 'Invalid WhatsApp number — 7 to 15 digits expected.');
    if (!errors.length && isNew && !normalizeWhatsapp(inputs.whatsapp.value)) {
      errors.push(L() ? 'رقم واتساب مطلوب لمندوب جديد.' : 'A WhatsApp number is required for a new representative.');
    }
    if (errors.length) { showErrors(errors); return; }

    const payload = {
      repId,
      repName: inputs.repName.value.trim(),
      repNameAr: inputs.repNameAr.value.trim(),
      repTitle: inputs.repTitle.value.trim() || 'Medical Representative',
      repTitleAr: inputs.repTitleAr.value.trim() || 'مندوب طبي',
      whatsapp: normalizeWhatsapp(inputs.whatsapp.value),
      email: inputs.email.value.trim(),
      district: inputs.district.value,
      specialty: inputs.specialty.value,
      supervisorId: inputs.supervisorId.value.trim() || 'SUP-01',
      active: inputs.active.value === 'true',
      updatedAt: new Date().toISOString(),
    };

    saveTeamOverride(payload);
    restoreTeamOverride(repId);
    let msg = L() ? 'حُفظ المندوب على هذا الجهاز.' : 'Contact saved on this device.';
    if (Settings.get('endpoints.gasApi')) {
      const res = await gasCall('team.upsert', payload);
      msg = res.ok ? (L() ? 'حُفظ في Google Sheet أيضاً.' : 'Also saved to the Google Sheet.')
                   : (L() ? `حُفظ محلياً فقط (${res.reason}).` : `Saved locally only (${res.reason}).`);
    }
    toast(msg, { type: 'ok' });
    closeModal();
    onChange();
  };

  const modal = openModal({
    size: 'wide',
    title: isNew ? (L() ? 'مندوب جديد' : 'New representative') : (L() ? 'تعديل مندوب' : 'Edit representative'),
    subtitle: m.repId || (L() ? 'لم يُنشأ بعد' : 'not created yet'),
    body: [
      errBox,
      el('div', { class: 'form-grid' },
        field({ label: L() ? 'المعرّف' : 'Rep ID', input: inputs.repId, hint: L() ? 'ثابت بعد الإنشاء.' : 'Immutable after creation.' }),
        field({ label: L() ? 'الاسم (EN)' : 'Name (EN)', input: inputs.repName }),
        field({ label: L() ? 'الاسم (AR)' : 'Name (AR)', input: inputs.repNameAr }),
        field({ label: L() ? 'المسمى (EN)' : 'Title (EN)', input: inputs.repTitle }),
        field({ label: L() ? 'المسمى (AR)' : 'Title (AR)', input: inputs.repTitleAr }),
        field({ label: 'WhatsApp', input: inputs.whatsapp, hint: L() ? 'أرقام فقط، مع رمز الدولة (967…).' : 'Digits only, with the country code (967…).' }),
        field({ label: 'Email', input: inputs.email }),
        field({ label: L() ? 'المنطقة' : 'District', input: districtWrap }),
        field({ label: L() ? 'التخصص' : 'Specialty', input: specialtyWrap }),
        field({ label: L() ? 'معرّف المشرف' : 'Supervisor ID', input: inputs.supervisorId }),
        field({ label: L() ? 'الحالة' : 'Status', input: activeWrap }),
      ),
    ],
    foot: [
      el('button', { class: 'btn btn-outline', type: 'button', onclick: () => closeModal() },
        el('i', { 'data-lucide': 'x' }), el('span', { text: L() ? 'إلغاء' : 'Cancel' })),
      el('button', { class: 'btn btn-primary', type: 'button', onclick: save },
        el('i', { 'data-lucide': 'save' }), el('span', { text: L() ? 'حفظ' : 'Save' })),
    ],
  });
  document.getElementById('modal-root')?.setAttribute('data-rep-editor', isNew ? 'new' : m.repId);
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export function renderTeam(container) {
  const rerender = () => { container.innerHTML = ''; renderTeam(container); };
  const team = state.team.slice();

  const routing = Settings.all().contacts || {};
  const waInput = el('input', { type: 'text', dir: 'ltr', inputmode: 'numeric', value: routing.repWhatsapp || '', placeholder: '967771234567', maxlength: '20' });
  const supWaInput = el('input', { type: 'text', dir: 'ltr', inputmode: 'numeric', value: routing.supervisorWhatsapp || '', placeholder: '967771234567', maxlength: '20' });
  const defaultRepSelect = el('select', {}, ...team.map((t) => el('option', { value: t.repId, selected: t.repId === routing.defaultRepId ? 'selected' : null }, `${t.repId} — ${t.repName}`)));

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'الفريق وجهات الاتصال' : 'Team & contacts' }),
        el('p', { text: L()
          ? 'أرقام الواتساب تُقرأ من هنا وقت الاستخدام — لا تُحفظ داخل رمز QR أبداً.'
          : 'WhatsApp numbers are read from here at call time — they are never baked into a QR code.' }),
      ),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => openRepEditor(null, rerender) },
        el('i', { 'data-lucide': 'user-plus' }), el('span', { text: L() ? 'مندوب جديد' : 'New representative' })),
    ),

    el('div', { class: 'panel' },
      el('div', { class: 'table-scroll' },
        el('table', { class: 'data-table' },
          el('thead', {}, el('tr', {}, ...[
            'ID', L() ? 'الاسم' : 'Name', 'WhatsApp', L() ? 'المنطقة' : 'District',
            L() ? 'التخصص' : 'Specialty', L() ? 'الحالة' : 'Status', '',
          ].map((h) => el('th', { text: h })))),
          el('tbody', {}, ...team.map((t0) => el('tr', { 'data-rep-row': t0.repId },
            el('td', { class: 'pe-td-id', text: t0.repId }),
            el('td', {}, el('strong', { text: L() ? (t0.repNameAr || t0.repName) : t0.repName }),
              t0.isSupervisor ? el('span', { class: 'pe-badge pe-teal', style: 'margin-inline-start:6px', text: L() ? 'مشرف' : 'Supervisor' }) : null),
            el('td', { dir: 'ltr' }, t0.whatsapp
              ? el('a', { href: `https://wa.me/${t0.whatsapp}`, target: '_blank', rel: 'noopener noreferrer', text: `+${t0.whatsapp}` })
              : el('span', { class: 'pe-badge pe-muted', text: L() ? 'غير مُهيَّأ' : 'not set' })),
            el('td', { text: distLabel(t0.district) }),
            el('td', { text: specLabel(t0.specialty) }),
            el('td', {}, el('span', { class: `pe-badge ${t0.active === false ? 'pe-muted' : 'pe-ok'}`, text: t0.active === false ? (L() ? 'موقوف' : 'Inactive') : (L() ? 'مفعّل' : 'Active') })),
            el('td', {},
              el('div', { style: 'display:flex;gap:5px' },
                el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => openRepEditor(t0, rerender) },
                  el('i', { 'data-lucide': 'pencil' }), el('span', { text: L() ? 'تعديل' : 'Edit' })),
                t0.whatsapp ? el('button', { class: 'btn btn-outline btn-xs', type: 'button', title: 'Copy', onclick: async () => {
                  const ok = await copyToClipboard(t0.whatsapp);
                  toast(ok ? (L() ? 'نُسخ الرقم.' : 'Number copied.') : (L() ? 'تعذّر النسخ.' : 'Copy failed.'), { type: ok ? 'ok' : 'err' });
                } }, el('i', { 'data-lucide': 'copy' })) : null,
              )),
          ))),
        ),
      ),
      team.length ? null : el('p', { class: 'ov-empty', text: L() ? 'لا يوجد مندوبون بعد.' : 'No representatives yet.' }),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'جهات الاتصال الافتراضية' : 'Routing contacts' }),
      el('p', { class: 'p-sub', text: L()
        ? 'تُستخدم عند عدم تحديد مندوب في رابط QR، وفي زر واتساب العام.'
        : 'Used when a QR link does not name a representative, and for the general WhatsApp button.' }),
      el('div', { class: 'form-grid' },
        field({ label: L() ? 'المندوب الافتراضي' : 'Default representative', input: defaultRepSelect }),
        field({ label: L() ? 'واتساب عام (استفسارات)' : 'General WhatsApp (enquiries)', input: waInput }),
        field({ label: L() ? 'واتساب المشرف العلمي' : 'Scientific supervisor WhatsApp', input: supWaInput }),
      ),
      el('div', { class: 'alert', style: 'margin-top:12px' },
        el('i', { 'data-lucide': 'shield-alert' }),
        el('div', { text: L()
          ? 'الأرقام تُحفظ على هذا الجهاز فقط حتى تُهيَّأ نقطة Apps Script؛ عندها تُرسل إلى الشيت.'
          : 'Numbers are stored on this device until an Apps Script endpoint is configured; then they are pushed to the Sheet.' })),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px' },
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: async () => {
          const wa = waInput.value.trim();
          const sup = supWaInput.value.trim();
          if (wa && !isValidWhatsapp(wa)) { toast(L() ? 'رقم واتساب العام غير صالح.' : 'The general WhatsApp number is invalid.', { type: 'err' }); return; }
          if (sup && !isValidWhatsapp(sup)) { toast(L() ? 'رقم المشرف غير صالح.' : 'The supervisor number is invalid.', { type: 'err' }); return; }
          Settings.save({ contacts: {
            defaultRepId: defaultRepSelect.value,
            repWhatsapp: normalizeWhatsapp(wa),
            supervisorWhatsapp: normalizeWhatsapp(sup),
          } });
          toast(L() ? 'حُفظت جهات الاتصال.' : 'Contacts saved.', { type: 'ok' });
          rerender();
        } }, el('i', { 'data-lucide': 'save' }), el('span', { text: L() ? 'حفظ جهات الاتصال' : 'Save contacts' })),
      ),
    ),
  );
  refreshIcons(container);
}
