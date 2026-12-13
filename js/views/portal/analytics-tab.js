/* TAB 1 — Smart QR analytics.
   Two explicit scopes so local demo numbers are never presented as company-wide. */

import { el, fmtNumber, fmtDateTime, downloadBlob, refreshIcons } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state } from '../../core/store.js';
import { toast } from '../../core/ui.js';
import { localEvents, summarize, fetchCloudAnalytics, queueSize, flushQueue, clearLocalEvents } from '../../core/analytics.js';
import { Settings } from '../../config.js';

let scope = 'local'; // local | cloud
let cloudSummary = null;
let cloudError = '';

const COLORS = ['#05382C', '#0C5443', '#0E6E85', '#D94E1F', '#B4761B', '#5A6D67', '#8AA79C', '#E9C98F'];

function kpi(label, value, sub = '') {
  return el('div', { class: 'kpi' },
    el('span', { class: 'k-label', text: label }),
    el('span', { class: 'k-value', text: fmtNumber(value) }),
    sub ? el('span', { class: 'k-sub', text: sub }) : null,
  );
}

function chartCanvas(id) {
  return el('div', { class: 'chart-box' }, el('canvas', { id }));
}

function destroyChart(id) {
  const canvas = document.getElementById(id);
  if (canvas && window.Chart) {
    const existing = window.Chart.getChart(canvas);
    if (existing) existing.destroy();
  }
}

function barChart(id, data, { label } = {}) {
  if (!window.Chart) return;
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  new window.Chart(ctx, {
    type: 'bar',
    data: {
      labels: data.map((d) => d.name),
      datasets: [{ label: label || 'Events', data: data.map((d) => d.value), backgroundColor: COLORS[1], borderRadius: 6, maxBarThickness: 34 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxRotation: 40, minRotation: 0 } },
        y: { beginAtZero: true, grid: { color: '#EFEAD8' }, ticks: { precision: 0, font: { size: 10 } } },
      },
    },
  });
}

function doughnutChart(id, data) {
  if (!window.Chart) return;
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  new window.Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: data.map((d) => d.name),
      datasets: [{ data: data.map((d) => d.value), backgroundColor: COLORS, borderWidth: 2, borderColor: '#fff' }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '62%',
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 }, padding: 8 } } },
    },
  });
}

function lineChart(id, data) {
  if (!window.Chart) return;
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  new window.Chart(ctx, {
    type: 'line',
    data: {
      labels: data.map((d) => d.name),
      datasets: [{
        label: 'Events', data: data.map((d) => d.value),
        borderColor: COLORS[2], backgroundColor: 'rgba(14,110,133,.12)',
        fill: true, tension: 0.35, pointRadius: 2.5, borderWidth: 2,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 9 }, maxRotation: 45 } },
        y: { beginAtZero: true, grid: { color: '#EFEAD8' }, ticks: { precision: 0, font: { size: 10 } } },
      },
    },
  });
}

function table(headers, rows, emptyText) {
  if (!rows.length) return el('p', { style: 'color:var(--muted);font-size:12.5px;padding:14px 0', text: emptyText });
  return el('div', { class: 'table-scroll' },
    el('table', { class: 'data-table' },
      el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', { text: h })))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { text: String(c) }))))),
    ),
  );
}

function scopeSwitch(rerender) {
  return el('div', { class: 'scanner-tabs', style: 'margin-bottom:14px' },
    el('button', {
      type: 'button', 'aria-pressed': String(scope === 'local'),
      onclick: () => { scope = 'local'; rerender(); },
    }, el('i', { 'data-lucide': 'smartphone' }), el('span', { text: t('portal.sourceLocal') })),
    el('button', {
      type: 'button', 'aria-pressed': String(scope === 'cloud'),
      onclick: async () => {
        scope = 'cloud';
        rerender();
        try {
          cloudSummary = await fetchCloudAnalytics(30);
          cloudError = '';
        } catch (err) {
          cloudError = String(err.message || err);
        }
        rerender();
      },
    }, el('i', { 'data-lucide': 'cloud' }), el('span', { text: t('portal.sourceCloud') })),
  );
}

export function renderAnalyticsSection(container) {
  container.append(el('div', { class: 'sec-head' },
    el('div', {},
      el('h2', { text: state.lang === 'ar' ? 'التحليلات' : 'Analytics' }),
      el('p', { text: state.lang === 'ar'
        ? 'مصدران صريحان: هذا الجهاز، أو السحابة (كل الأجهزة). لا تُخلط الأرقام أبداً.'
        : 'Two explicit scopes: this device, or the cloud (all devices). Numbers are never mixed.' }),
    ),
  ));
  const body = el('div', {});
  container.append(body);
  renderAnalyticsTab(body);
}

export function renderAnalyticsTab(container) {
  const rerender = () => { container.innerHTML = ''; renderAnalyticsTab(container); refreshIcons(container); };
  const events = localEvents();
  const local = summarize(events);
  const s = scope === 'cloud' && cloudSummary ? cloudSummary : local;

  /* --------- scope notice --------- */
  const notice = el('div', { class: `alert ${scope === 'cloud' ? 'ok' : 'info'}` },
    el('i', { 'data-lucide': scope === 'cloud' ? 'cloud' : 'info' }),
    el('div', { text: scope === 'cloud' ? t('portal.cloudNotice') : t('portal.demoNotice') }),
  );

  const cloudBtn = Settings.gasConfigured()
    ? null
    : el('div', { class: 'alert' },
        el('i', { 'data-lucide': 'plug' }),
        el('div', { text: state.lang === 'ar'
          ? 'لم تُهيَّأ نقطة نهاية Apps Script بعد، لذلك التحليلات السحابية غير متاحة. أضف الرابط في تبويب «السحابة والفريق».'
          : 'No Apps Script endpoint is configured yet, so cloud analytics are unavailable. Add the endpoint in the Cloud & Team tab.' }));

  /* --------- header row --------- */
  const header = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:14px' },
    scopeSwitch(rerender),
    el('div', { style: 'display:flex;gap:7px;flex-wrap:wrap' },
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: async () => {
        const r = await flushQueue();
        toast(r.sent ? t('sync.queueFlushed', { n: r.sent }) : t('sync.failed'), { type: r.sent ? 'ok' : 'err' });
        rerender();
      } }, el('i', { 'data-lucide': 'upload-cloud' }), el('span', { text: t('portal.syncNow') })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
        const rows = [['eventId','eventType','productId','productName','repId','district','specialty','sessionId','deviceType','timestamp']];
        events.forEach((e) => rows.push([e.eventId, e.eventType, e.productId, e.productName, e.repId, e.district, e.specialty, e.sessionId, e.deviceType, e.timestamp]));
        const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), 'adrien-analytics-local.csv');
      } }, el('i', { 'data-lucide': 'download' }), el('span', { text: t('portal.exportCsv') })),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
        if (!confirm(state.lang === 'ar' ? 'حذف كل التحليلات المحلية على هذا الجهاز؟' : 'Delete all local analytics on this device?')) return;
        clearLocalEvents(); rerender();
      } }, el('i', { 'data-lucide': 'trash-2' })),
    ),
  );

  /* --------- KPIs --------- */
  const kpis = el('div', { class: 'kpi-grid' },
    kpi(t('portal.kpi.visits'), s.visits),
    kpi(t('portal.kpi.scans'), s.scans),
    kpi(t('portal.kpi.productViews'), s.productViews),
    kpi(t('portal.kpi.npnAttempts'), s.npnAttempts),
    kpi(t('portal.kpi.pdf'), s.pdfDownloads),
    kpi(t('portal.kpi.leads'), s.whatsappLeads),
    kpi(t('portal.kpi.contacts'), s.contactSaves),
    kpi(state.lang === 'ar' ? 'في الانتظار' : 'Queued', queueSize(), state.lang === 'ar' ? 'أحداث لم تُرسل' : 'unsent events'),
  );

  /* --------- charts --------- */
  const charts = el('div', { class: 'chart-grid' },
    el('div', { class: 'panel' }, el('h2', { text: t('portal.byRep') }), el('p', { class: 'p-sub', text: t('portal.breakdownTitle') }), chartCanvas('chart-rep')),
    el('div', { class: 'panel' }, el('h2', { text: t('portal.byDevice') }), el('p', { class: 'p-sub' }), chartCanvas('chart-device')),
    el('div', { class: 'panel' }, el('h2', { text: t('portal.byProduct') }), el('p', { class: 'p-sub' }), chartCanvas('chart-product')),
    el('div', { class: 'panel' }, el('h2', { text: t('portal.byDay') }), el('p', { class: 'p-sub' }), chartCanvas('chart-day')),
  );

  const tables = el('div', { class: 'chart-grid' },
    el('div', { class: 'panel' },
      el('h2', { text: t('portal.topProducts') }),
      table([state.lang === 'ar' ? 'المنتج' : 'Product', state.lang === 'ar' ? 'الأحداث' : 'Events'],
        (s.byProduct || []).map((p) => [p.name, p.value]), t('portal.noEvents'))),
    el('div', { class: 'panel' },
      el('h2', { text: t('portal.recent') }),
      table([state.lang === 'ar' ? 'الحدث' : 'Event', state.lang === 'ar' ? 'المنتج' : 'Product', state.lang === 'ar' ? 'الوقت' : 'Time'],
        (s.recent || []).map((e) => [e.eventType, e.productName || '—', fmtDateTime(e.timestamp, state.lang === 'ar' ? 'ar-YE' : 'en-GB')]), t('portal.noEvents'))),
  );

  const breakdown = el('div', { class: 'chart-grid' },
    el('div', { class: 'panel' },
      el('h2', { text: t('portal.byDistrict') }),
      table([state.lang === 'ar' ? 'المنطقة' : 'District', ''], (s.byDistrict || []).map((d) => [d.name || '—', d.value]), t('portal.noEvents'))),
    el('div', { class: 'panel' },
      el('h2', { text: t('portal.bySpecialty') }),
      table([state.lang === 'ar' ? 'التخصص' : 'Specialty', ''], (s.bySpecialty || []).map((d) => [d.name || '—', d.value]), t('portal.noEvents'))),
  );

  container.append(notice, cloudBtn || '', header, kpis, charts, tables, breakdown);
  refreshIcons(container);

  // Charts need the canvases in the DOM before instantiation.
  requestAnimationFrame(() => {
    barChart('chart-rep', (s.byRep || []).slice(0, 8));
    doughnutChart('chart-device', s.byDevice || []);
    barChart('chart-product', (s.byProduct || []).slice(0, 8));
    lineChart('chart-day', (s.byDay || []).slice(-21));
  });
}
