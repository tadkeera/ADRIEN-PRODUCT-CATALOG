/* =========================================================================
   SECTION 1 — Overview
   A single honest snapshot: what data exists, what is still undocumented,
   what the sync state is, and what needs the owner's attention.
   No invented metrics: every number is computed from the live store.
   ========================================================================= */

import { el, refreshIcons, fmtDateTime, fmtNumber } from '../../core/utils.js';
import { state } from '../../core/store.js';
import { Settings } from '../../config.js';
import { localEvents, summarize, queueSize } from '../../core/analytics.js';
import { lastFetchedAt, locallyDeletedIds } from '../../data/store.js';

const L = () => state.lang === 'ar';

const CONF = {
  'verified-primary': { ar: 'موثّق', en: 'Verified', cls: 'ok' },
  'verified-primary-partial': { ar: 'موثّق جزئياً', en: 'Partial', cls: 'warn' },
  'unverified-secondary': { ar: 'مصدر ثانوي', en: 'Secondary', cls: 'warn' },
  'no-documentation': { ar: 'لا توثيق', en: 'None', cls: 'muted' },
};

function statCard(label, value, sub, icon, tone = '') {
  return el('div', { class: `ov-stat ${tone}` },
    el('div', { class: 'ov-stat-icon' }, el('i', { 'data-lucide': icon })),
    el('div', { class: 'ov-stat-body' },
      el('span', { class: 'ov-stat-label', text: label }),
      el('strong', { class: 'ov-stat-value', text: value }),
      sub ? el('span', { class: 'ov-stat-sub', text: sub }) : null,
    ),
  );
}

function bar(label, value, total, tone = '') {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return el('div', { class: 'ov-bar-row' },
    el('div', { class: 'ov-bar-head' },
      el('span', { text: label }),
      el('strong', { text: `${value} · ${pct}%` }),
    ),
    el('div', { class: 'ov-bar-track' },
      el('div', { class: `ov-bar-fill ${tone}`, style: `width:${Math.max(pct, value ? 2 : 0)}%` }),
    ),
  );
}

export function renderOverview(container, { goTo } = {}) {
  const products = state.products;
  const live = products.filter((p) => p.active !== false);
  const hidden = products.length - live.length;
  const withNpn = products.filter((p) => String(p.npn || '').replace(/\D/g, '').length === 8);
  const verified = products.filter((p) => p.research?.confidence === 'verified-primary');
  const partial = products.filter((p) => p.research?.confidence === 'verified-primary-partial');
  const secondary = products.filter((p) => p.research?.confidence === 'unverified-secondary');
  const none = products.filter((p) => !p.research?.confidence || p.research.confidence === 'no-documentation');
  const withImage = products.filter((p) => p.imageUrl);
  const withPdf = products.filter((p) => p.pdfUrl);
  const deleted = locallyDeletedIds();
  const summary = summarize(localEvents());
  const gas = Settings.get('endpoints.gasApi');
  const docsMissing = products.reduce((acc, p) => acc + (p.qualityDocuments || []).filter((d) => !d.verified).length, 0);

  const needsAttention = [];
  if (none.length) needsAttention.push({
    icon: 'file-question',
    text: L()
      ? `${none.length} منتجاً بلا أي توثيق رسمي — بياناتها لا تظهر للمستخدم.`
      : `${none.length} product(s) have no official documentation — their fields stay hidden from users.`,
    tab: 'products',
  });
  if (products.some((p) => p.research?.mismatch)) needsAttention.push({
    icon: 'triangle-alert',
    text: L()
      ? 'هناك تعارضات موثّقة (حجم عبوة / شكل كبسولة) تحتاج قراراً من المالك.'
      : 'Documented mismatches (pack size / capsule shell) are waiting for an owner decision.',
    tab: 'products',
  });
  if (!gas) needsAttention.push({
    icon: 'plug-zap',
    text: L()
      ? 'لم تُهيَّأ نقطة نهاية Apps Script — كل التعديلات محلية على هذا الجهاز فقط.'
      : 'No Apps Script endpoint configured — every edit is local to this device only.',
    tab: 'settings',
  });
  if (docsMissing) needsAttention.push({
    icon: 'shield-x',
    text: L()
      ? `${docsMissing} شهادة (NPN/HPLC/GMP/حلال) بلا مستند مُرفق — لا شيء منها يظهر كـ«موثّق».`
      : `${docsMissing} certificate slot(s) (NPN/HPLC/GMP/Halal) have no attached document — none is shown as verified.`,
    tab: 'documents',
  });
  if (products.filter((p) => !p.imageUrl).length) needsAttention.push({
    icon: 'image-off',
    text: L()
      ? `${products.filter((p) => !p.imageUrl).length} منتجاً بلا صورة — يظهر بالأحرف الأولى فقط.`
      : `${products.filter((p) => !p.imageUrl).length} product(s) have no image — they render as initials only.`,
    tab: 'images',
  });

  container.append(
    el('div', { class: 'sec-head' },
      el('div', {},
        el('h2', { text: L() ? 'نظرة عامة' : 'Overview' }),
        el('p', { text: L()
          ? 'كل رقم هنا محسوب من البيانات الحقيقية المخزّنة الآن — لا أرقام تجريبية.'
          : 'Every figure below is computed from the data actually stored right now — no demo numbers.' }),
      ),
      el('span', { class: `sync-pill ${state.syncState}` },
        el('i', { 'data-lucide': state.syncState === 'synced' ? 'cloud-check' : gas ? 'cloud-off' : 'hard-drive' }),
        el('span', { text: gas ? (state.syncState === 'synced' ? (L() ? 'سحابة متزامنة' : 'Cloud synced') : (L() ? 'سحابة غير متزامنة' : 'Cloud not synced')) : (L() ? 'محلي فقط' : 'Local only') }),
      ),
    ),

    el('div', { class: 'ov-stats' },
      statCard(L() ? 'إجمالي السجلات' : 'Total records', fmtNumber(products.length), L() ? `${live.length} ظاهر · ${hidden} مخفي` : `${live.length} live · ${hidden} hidden`, 'package'),
      statCard(L() ? 'أرقام NPN مؤكدة' : 'Confirmed NPN', fmtNumber(withNpn.length), L() ? `من ${products.length} سجلاً` : `of ${products.length} records`, 'shield-check', withNpn.length ? 'ok' : 'warn'),
      statCard(L() ? 'صور' : 'Images', fmtNumber(withImage.length), L() ? `${products.length - withImage.length} بلا صورة` : `${products.length - withImage.length} missing`, 'image'),
      statCard(L() ? 'ملفات PDF' : 'PDF files', fmtNumber(withPdf.length), L() ? `${withPdf.length ? 'مرتبطة' : 'لا ملفات بعد'}` : `${withPdf.length ? 'linked' : 'none yet'}`, 'file-text'),
      statCard(L() ? 'جهات الاتصال' : 'Team contacts', fmtNumber(state.team.length), L() ? `${state.team.filter((t) => t.active !== false).length} مفعّل` : `${state.team.filter((t) => t.active !== false).length} active`, 'users'),
      statCard(L() ? 'أحداث محلية' : 'Local events', fmtNumber(summary.total), L() ? `${queueSize()} بالانتظار` : `${queueSize()} queued`, 'bar-chart-3'),
    ),

    el('div', { class: 'ov-grid' },
      el('div', { class: 'panel' },
        el('h3', { class: 'sec-title-sm', text: L() ? 'درجة توثيق المنتجات' : 'Product documentation level' }),
        el('p', { class: 'p-sub', text: L()
          ? 'المصدر: تقرير البحث الموثّق (المرحلة الثانية).'
          : 'Source: the documented research report (phase 2).' }),
        el('div', { class: 'ov-bars' },
          bar(L() ? 'موثّق بالكامل' : 'Fully verified', verified.length, products.length, 'ok'),
          bar(L() ? 'موثّق جزئياً' : 'Partially verified', partial.length, products.length, 'warn'),
          bar(L() ? 'مصدر ثانوي فقط' : 'Secondary only', secondary.length, products.length, 'warn'),
          bar(L() ? 'لا توثيق' : 'No documentation', none.length, products.length, 'muted'),
        ),
      ),
      el('div', { class: 'panel' },
        el('h3', { class: 'sec-title-sm', text: L() ? 'يحتاج انتباهك' : 'Needs your attention' }),
        needsAttention.length
          ? el('ul', { class: 'ov-attention' }, ...needsAttention.map((item) =>
              el('li', {},
                el('i', { 'data-lucide': item.icon }),
                el('span', { text: item.text }),
                item.tab ? el('button', {
                  class: 'btn btn-outline btn-xs', type: 'button',
                  onclick: () => goTo?.(item.tab),
                }, el('span', { text: L() ? 'فتح' : 'Open' })) : null,
              )))
          : el('p', { class: 'ov-empty', text: L() ? 'لا شيء يحتاج تدخلاً الآن.' : 'Nothing needs action right now.' }),
        deleted.length ? el('p', { class: 'ov-note', text: L()
          ? `${deleted.length} سجلاً محذوفاً محلياً على هذا الجهاز (يمكن استعادته).`
          : `${deleted.length} record(s) deleted on this device (still recoverable).` }) : null,
      ),
    ),

    el('div', { class: 'panel' },
      el('h3', { class: 'sec-title-sm', text: L() ? 'حالة النظام' : 'System state' }),
      el('table', { class: 'info-table' }, el('tbody', {},
        el('tr', {}, el('th', { text: L() ? 'مصدر البيانات' : 'Data source' }), el('td', { text: state.dataSource })),
        el('tr', {}, el('th', { text: L() ? 'آخر مزامنة' : 'Last sync' }), el('td', { text: lastFetchedAt() ? fmtDateTime(lastFetchedAt()) : (L() ? 'لم تحدث بعد' : 'never') })),
        el('tr', {}, el('th', { text: L() ? 'نقطة Apps Script' : 'Apps Script endpoint' }), el('td', { dir: 'ltr', text: gas || (L() ? 'غير مُهيَّأ' : 'not configured') })),
        el('tr', {}, el('th', { text: L() ? 'مجلد Drive' : 'Drive folder' }), el('td', { dir: 'ltr', text: Settings.get('endpoints.driveFolderId') || (L() ? 'غير مُهيَّأ (الافتراضي)' : 'not set (default)') })),
        el('tr', {}, el('th', { text: L() ? 'الإصدار' : 'Version' }), el('td', { text: Settings.get('version', '2.0.0') })),
      )),
    ),
  );
  refreshIcons(container);
}
