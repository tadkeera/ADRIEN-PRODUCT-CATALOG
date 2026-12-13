/* TAB 2 — Smart QR generator */

import { el, copyToClipboard, refreshIcons } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state } from '../../core/store.js';
import { toast } from '../../core/ui.js';
import { trackingUrl, renderQr } from './qr.js';
import { DISTRICTS, SPECIALTIES } from '../../data/fallback-team.js';
import { activeTeam } from '../../data/helpers.js';

let selection = { repId: '', area: '', spec: '' };

export function renderQrSection(container) {
  container.append(el('div', { class: 'sec-head' },
    el('div', {},
      el('h2', { text: state.lang === 'ar' ? 'مولّد QR' : 'QR generator' }),
      el('p', { text: state.lang === 'ar'
        ? 'الرمز يحمل معرّف مندوب ثابتاً — تغيير الرقم لا يُبطل الأكواد المطبوعة.'
        : 'The code carries a stable representative ID — changing a number never invalidates printed codes.' }),
    ),
  ));
  const body = el('div', {});
  container.append(body);
  renderQrTab(body);
}

export function renderQrTab(container) {
  const reps = activeTeam();
  if (!selection.repId && reps[0]) selection.repId = reps[0].repId;

  const url = trackingUrl(selection);

  const repSelect = el('select', { onchange: (e) => { selection.repId = e.target.value; redraw(); } },
    ...reps.map((r) => el('option', { value: r.repId, selected: r.repId === selection.repId ? 'selected' : null },
      `${r.repName} · ${r.repId}`)));
  const areaSelect = el('select', { onchange: (e) => { selection.area = e.target.value; redraw(); } },
    el('option', { value: '', selected: !selection.area ? 'selected' : null }, t('common.all')),
    ...DISTRICTS.map((d) => el('option', { value: d.id, selected: selection.area === d.id ? 'selected' : null }, state.lang === 'ar' ? d.ar : d.en)));
  const specSelect = el('select', { onchange: (e) => { selection.spec = e.target.value; redraw(); } },
    el('option', { value: '', selected: !selection.spec ? 'selected' : null }, t('common.all')),
    ...SPECIALTIES.map((s) => el('option', { value: s.id, selected: selection.spec === s.id ? 'selected' : null }, state.lang === 'ar' ? s.ar : s.en)));

  const qrHolder = el('div', { class: 'qr-canvas-holder', id: 'qr-holder' });
  const urlBox = el('div', { class: 'url', id: 'qr-url', text: url });
  const rep = reps.find((r) => r.repId === selection.repId);

  const panel = el('div', {},
    el('div', { class: 'panel' },
      el('h2', { text: t('portal.qrTitle') }),
      el('p', { class: 'p-sub', text: t('portal.qrSub') }),
      el('div', { class: 'form-grid' },
        el('div', { class: 'field' }, el('label', { text: t('portal.qrRep') }), repSelect),
        el('div', { class: 'field' }, el('label', { text: t('portal.qrDistrict') }), areaSelect),
        el('div', { class: 'field' }, el('label', { text: t('portal.qrSpecialty') }), specSelect),
      ),
      el('div', { class: 'alert info', style: 'margin-top:14px' },
        el('i', { 'data-lucide': 'link-2' }),
        el('div', { text: state.lang === 'ar'
          ? 'الرابط يشفر معرّف المندوب الثابت فقط. تغيير رقم واتساب المندوب في Google Sheets لا يُبطل هذا الكود المطبوع.'
          : 'The URL encodes only the stable representative ID. Changing the representative\'s WhatsApp number in Google Sheets does not invalidate this printed code.' }),
      ),
    ),
    el('div', { class: 'qr-layout' },
      el('div', { class: 'qr-preview' },
        qrHolder,
        el('div', { style: 'margin-top:12px;font-size:12px;font-weight:700;color:var(--forest)' },
          rep ? (state.lang === 'ar' ? (rep.repNameAr || rep.repName) : rep.repName) : ''),
        el('div', { style: 'font-size:10.5px;color:var(--muted);font-family:var(--font-en)', text: selection.repId }),
        urlBox,
      ),
      el('div', {},
        el('div', { class: 'panel' },
          el('h2', { text: state.lang === 'ar' ? 'إجراءات' : 'Actions' }),
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
            el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => downloadPng(selection.repId) },
              el('i', { 'data-lucide': 'download' }), el('span', { text: t('portal.qrDownload') })),
            el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
              try { await copyToClipboard(url); toast(state.lang === 'ar' ? 'تم نسخ الرابط' : 'URL copied', { type: 'ok' }); }
              catch { toast('Copy failed', { type: 'err' }); }
            } }, el('i', { 'data-lucide': 'copy' }), el('span', { text: t('portal.qrCopy') })),
            el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => printSheet(url, rep) },
              el('i', { 'data-lucide': 'printer' }), el('span', { text: t('portal.qrPrint') })),
            el('a', { class: 'btn btn-outline btn-sm', href: url, target: '_blank', rel: 'noopener noreferrer' },
              el('i', { 'data-lucide': 'external-link' }), el('span', { text: t('portal.qrOpen') })),
          ),
        ),
        el('div', { class: 'panel' },
          el('h2', { text: state.lang === 'ar' ? 'كيف يعمل التتبع؟' : 'How tracking works' }),
          el('ul', { style: 'font-size:12.5px;color:var(--muted);line-height:1.9;padding-inline-start:18px;margin:8px 0 0' },
            el('li', { text: state.lang === 'ar' ? 'فتح الرابط يسجّل حدث مسح QR مع معرّف المندوب والمنطقة والتخصص.' : 'Opening the link records a QR scan event carrying the rep, district and specialty.' }),
            el('li', { text: state.lang === 'ar' ? 'تُخزَّن الأحداث محلياً فوراً وتُرسَل للسحابة عند توفر الاتصال.' : 'Events are stored locally instantly and pushed to the cloud when connectivity allows.' }),
            el('li', { text: state.lang === 'ar' ? 'لا يُشفَّر أي رقم هاتف داخل الكود.' : 'No phone number is ever encoded inside the code.' }),
          ),
        ),
      ),
    ),
  );

  container.append(panel);
  refreshIcons(container);

  requestAnimationFrame(() => {
    const holder = document.getElementById('qr-holder');
    if (holder) renderQr(holder, url, { size: 210 });
  });

  function redraw() {
    container.innerHTML = '';
    renderQrTab(container);
  }
}

function downloadPng(repId) {
  const holder = document.getElementById('qr-holder');
  const canvas = holder?.querySelector('canvas');
  const img = holder?.querySelector('img');
  if (canvas) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `adrien-qr-${repId || 'rep'}.png`;
    a.click();
    return;
  }
  if (img) {
    const a = document.createElement('a');
    a.href = img.src;
    a.download = `adrien-qr-${repId || 'rep'}.png`;
    a.click();
    return;
  }
  toast('QR not ready', { type: 'err' });
}

function printSheet(url, rep) {
  const holder = document.getElementById('qr-holder');
  const canvas = holder?.querySelector('canvas');
  const dataUrl = canvas ? canvas.toDataURL('image/png') : '';

  const win = window.open('', '_blank');
  if (!win) { toast('Popup blocked', { type: 'err' }); return; }
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${t('portal.qrPrintTitle')}</title>
    <style>
      body{font-family:system-ui,sans-serif;margin:0;padding:48px;display:grid;place-items:center;min-height:100vh;background:#fff;color:#05382C;text-align:center}
      .card{border:1px solid #DFD9C8;border-radius:20px;padding:38px 44px;max-width:420px}
      h1{font-size:19px;margin:0 0 4px;letter-spacing:.02em}
      .sub{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#5A6D67;margin-bottom:22px}
      img{width:240px;height:240px;display:block;margin:0 auto 18px}
      .rep{font-size:14px;font-weight:700}
      .id{font-size:11px;color:#5A6D67;font-family:monospace;margin-top:2px}
      .cta{font-size:12px;margin-top:18px;color:#0C5443}
      .foot{font-size:10px;color:#8A9A93;margin-top:22px;border-top:1px solid #EFEAD8;padding-top:14px}
    </style></head><body>
    <div class="card">
      <h1>Adrien Gagnon Canada</h1>
      <div class="sub">Since 1948 · Yemen</div>
      ${dataUrl ? `<img src="${dataUrl}" alt="QR">` : ''}
      <div class="rep">${escapeHtml(rep?.repName || '')}</div>
      <div class="id">${escapeHtml(rep?.repId || '')}</div>
      <div class="cta">${escapeHtml(t('portal.qrPrintTitle'))}</div>
      <div class="foot">${escapeHtml(url)}</div>
    </div>
    <script>window.onload=()=>{setTimeout(()=>window.print(),350)}</script>
    </body></html>`);
  win.document.close();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
