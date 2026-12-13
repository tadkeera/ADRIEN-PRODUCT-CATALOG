/* =========================================================================
   SECTION 5 — Documents
   The documentation vault across every product: health-Canada NPN record,
   HPLC, GMP, Halal, the product PDF and the research sources.
   HARD RULE (unchanged since v1): a certificate is only "verified" when a
   document URL exists. This screen can never upgrade a status by itself.
   ========================================================================= */

import { el, refreshIcons, fmtDateTime } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { toast } from '../../core/ui.js';
import { openProductEditor } from './product-editor.js';
import { downloadBlob } from '../../core/utils.js';

const L = () => state.lang === 'ar';
const VAULT_KEYS = ['npn', 'hplc', 'gmp', 'halal'];

const vaultLabel = (key) => ({
  npn: L() ? 'سجل NPN' : 'NPN record',
  hplc: 'HPLC',
  gmp: 'GMP',
  halal: L() ? 'شهادة حلال' : 'Halal',
}[key] || key);

export function renderDocuments(container) {
  const rerender = () => { container.innerHTML = ''; renderDocuments(container); };
  const products = state.products.slice();

  const totals = VAULT_KEYS.reduce((acc, k) => {
    const cells = products.map((p) => (p.qualityDocuments || []).find((d) => d.key === k) || {});
    acc[k] = { verified: cells.filter((c) => c.verified && c.documentUrl).length, total: products.length };
    return acc;
  }, {});

  const pdfs = products.filter((p) => p.pdfUrl);
  const withSources = products.filter((p) => (p.sources || []).length);

  const exportMissing = () => {
    const rows = [['product_id', 'product_name', 'missing_document']];
    products.forEach((p) => {
      VAULT_KEYS.forEach((k) => {
        const cell = (p.qualityDocuments || []).find((d) => d.key === k) || {};
        if (!cell.verified || !cell.documentUrl) rows.push([p.id, p.nameEn, k]);
      });
      if (!p.pdfUrl) rows.push([p.id, p.nameEn, 'product_pdf']);
    });
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), 'missing-documents.csv');
    toast(L() ? 'نُزّلت قائمة النواقص.' : 'Missing-document list downloaded.', { type: 'ok' });
  };

  const table = el('table', { class: 'data-table doc-table' },
    el('thead', {}, el('tr', {},
      el('th', { text: L() ? 'المنتج' : 'Product' }),
      ...VAULT_KEYS.map((k) => el('th', { text: vaultLabel(k) })),
      el('th', { text: 'PDF' }),
      el('th', { text: L() ? 'مصادر البحث' : 'Research sources' }),
      el('th', { text: '' }),
    )),
    el('tbody', {}, ...products.map((p) => el('tr', { 'data-doc-row': p.id },
      el('td', {}, el('strong', { text: p.id }), el('div', { class: 'doc-sub', text: L() ? (p.nameAr || p.nameEn) : p.nameEn })),
      ...VAULT_KEYS.map((k) => {
        const cell = (p.qualityDocuments || []).find((d) => d.key === k) || {};
        const ok = cell.verified && cell.documentUrl;
        return el('td', {}, ok
          ? el('a', { class: 'doc-link', href: cell.documentUrl, target: '_blank', rel: 'noopener noreferrer', title: cell.documentUrl },
              el('i', { 'data-lucide': 'check-circle' }), el('span', { text: L() ? 'موثّق' : 'Verified' }))
          : el('span', { class: 'pe-badge pe-muted', text: L() ? 'قيد التوثيق' : 'Pending' }));
      }),
      el('td', {}, p.pdfUrl
        ? el('a', { class: 'doc-link', href: p.pdfUrl, target: '_blank', rel: 'noopener noreferrer' },
            el('i', { 'data-lucide': 'file-text' }), el('span', { text: 'PDF' }))
        : el('span', { class: 'pe-badge pe-muted', text: L() ? 'لا ملف' : 'None' })),
      el('td', {}, (p.sources || []).length
        ? el('div', { class: 'doc-sources' }, ...p.sources.map((s) => el('a', {
            href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.label, text: s.type || 'source',
          })))
        : el('span', { class: 'pe-badge pe-warn', text: L() ? 'لا مصادر' : 'None' })),
      el('td', {}, el('button', { class: 'btn btn-outline btn-xs', type: 'button', onclick: () => openProductEditor(p, { host: container, onClose: rerender }) },
        el('i', { 'data-lucide': 'pencil' }), el('span', { text: L() ? 'فتح' : 'Open' }))),
    ))),
  );

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'المستندات وخزانة الجودة' : 'Documents & quality vault' }),
        el('p', { text: L()
          ? 'الشهادة لا تُصبح «موثّقة» إلا برابط مستند مرفوع. هذه الشاشة تعرض الحالة فقط ولا تمنح أي شهادة.'
          : 'A certificate only becomes “verified” with an attached document link. This screen reports status; it never grants one.' }),
      ),
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: exportMissing },
        el('i', { 'data-lucide': 'download' }), el('span', { text: L() ? 'تصدير النواقص' : 'Export missing list' })),
    ),

    el('div', { class: 'ov-stats' },
      ...VAULT_KEYS.map((k) => el('div', { class: `ov-stat ${totals[k].verified ? '' : 'warn'}` },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': k === 'halal' ? 'badge-check' : k === 'gmp' ? 'factory' : k === 'hplc' ? 'flask-conical' : 'shield-check' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: vaultLabel(k) }),
          el('strong', { class: 'ov-stat-value', text: `${totals[k].verified}/${totals[k].total}` }),
          el('span', { class: 'ov-stat-sub', text: L() ? 'موثّق' : 'verified' }))),
      ),
      el('div', { class: `ov-stat ${pdfs.length ? '' : 'warn'}` },
        el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': 'file-text' })),
        el('div', { class: 'ov-stat-body' },
          el('span', { class: 'ov-stat-label', text: 'PDF' }),
          el('strong', { class: 'ov-stat-value', text: `${pdfs.length}/${products.length}` }),
          el('span', { class: 'ov-stat-sub', text: L() ? 'ملف منتج مرتبط' : 'product files linked' }))),
    ),

    el('div', { class: 'panel' },
      el('div', { class: 'table-scroll' }, table),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'أين تُخزَّن الملفات' : 'Where files live' }),
      el('div', { class: 'alert', style: 'text-align:start' },
        el('i', { 'data-lucide': 'cloud' }),
        el('div', { text: L()
          ? 'الملفات تُرفع إلى Google Drive عبر Apps Script، ويُحفظ في الشيت رابط فقط. إذا لم تكن نقطة النهاية مُهيَّأة، يُرفض رفع PDF ولا يُخزَّن رابط وهمي.'
          : 'Files upload to Google Drive through Apps Script and only a link is kept in the Sheet. With no endpoint configured, PDF uploads are refused rather than stored with a fake link.' })),
      el('p', { class: 'ov-note', text: L()
        ? `${withSources.length}/${products.length} منتجاً يحمل مصادر بحث مسجّلة داخل سجله.`
        : `${withSources.length}/${products.length} products carry recorded research sources.` }),
    ),
  );
  refreshIcons(container);
}
