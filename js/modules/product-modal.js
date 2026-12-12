/* =========================================================================
   MODULE D — Product clinical detail modal
   Four sections: Quality & Halal vault · Official verification ·
   Scientific documentation · Smart product contact.
   ========================================================================= */

import { el, fmtDateTime, refreshIcons } from '../core/utils.js';
import { t, bi } from '../core/t.js';
import { state } from '../core/store.js';
import { openModal, toast } from '../core/ui.js';
import { CATEGORIES } from '../data/fallback-products.js';
import { licenceUrl, openOfficial, verificationState } from './health-canada.js';
import { openWhatsapp, target } from './whatsapp.js';
import { saveContact } from './vcard.js';
import { currentRep } from './whatsapp.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

const DOC_META = {
  npn: { labelKey: 'modal.npn', icon: 'shield-check' },
  hplc: { labelKey: 'modal.hplc', icon: 'flask-conical' },
  gmp: { labelKey: 'modal.gmp', icon: 'factory' },
  halal: { labelKey: 'modal.halal', icon: 'badge-check' },
};

const PENDING_TEXT = /not yet provided|pending|not provided|documentation required|not uploaded|^$/i;
const PENDING_AR = /لم يُقدَّم|قيد الانتظار|غير متوفر|بانتظار|غير مرفوع/i;

const isPendingValue = (v) => !v || PENDING_TEXT.test(String(v).trim()) || PENDING_AR.test(String(v));

/**
 * Pending placeholders are stored in English in the data layer. Showing the raw
 * string inside an Arabic interface is a defect, so map each known sentinel to
 * the localised phrasing and keep anything else untouched.
 */
export function pendingLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return t('common.notProvided');
  if (/documentation/i.test(raw)) return t('common.pendingDoc');
  if (/pending|verification/i.test(raw)) return t('common.pending');
  return isPendingValue(raw) ? t('common.notProvided') : raw;
}

/** A table cell that visually marks unverified values. */
function valueCell(value) {
  if (isPendingValue(value)) return el('td', { class: 'pending-value', text: pendingLabel(value) });
  return el('td', { text: value });
}

function row(label, value) {
  return el('tr', {}, el('th', { text: label }), valueCell(value));
}

function alertBox(message, icon = 'info', kind = 'info') {
  return el('div', { class: `alert ${kind}` }, el('i', { 'data-lucide': icon }), el('div', { text: message }));
}

function docCard(product, doc) {
  const meta = DOC_META[doc.key] || { labelKey: doc.key, icon: 'file-text' };
  const url = doc.documentUrl || '';
  const verified = Boolean(doc.verified && url);
  const statusClass = verified ? 'verified' : url ? 'pending' : 'missing';
  const statusText = verified ? t('modal.verified') : url ? t('modal.pending') : t('modal.missing');

  // The NPN card can borrow the catalogue NPN even before a PDF is attached —
  // but it is still shown as "pending" until a supporting document exists.
  const displayValue = doc.key === 'npn' && !url && !isPendingValue(product.npn) ? product.npn : '';

  return el('div', { class: 'doc-card' },
    el('div', { class: 'dc-top' },
      el('div', { class: 'dc-name' }, el('i', { 'data-lucide': meta.icon }), el('span', { text: t(meta.labelKey) })),
      el('span', { class: `status-dot ${statusClass}`, text: statusText }),
    ),
    el('div', { class: 'dc-meta' },
      url ? t('modal.docAttached') : el('span', { class: 'pending-value', text: t('modal.noDoc') }),
      displayValue ? el('div', { style: 'margin-top:4px;font-family:var(--font-en);font-weight:700;color:var(--forest)' }, displayValue) : null,
    ),
    (doc.issuedDate || doc.expiryDate)
      ? el('div', { class: 'dc-dates', text: [doc.issuedDate ? `${t('modal.issued')}: ${doc.issuedDate}` : '', doc.expiryDate ? `${t('modal.expires')}: ${doc.expiryDate}` : ''].filter(Boolean).join(' · ') })
      : null,
    url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: t('modal.viewDoc') }) : null,
  );
}

function section(title, ...children) {
  return el('div', { class: 'clinical-section' },
    el('h3', { text: title }),
    children.filter(Boolean),
  );
}

function contactButton({ icon, label, onclick, variant = 'btn-outline' }) {
  return el('button', { class: `btn ${variant} btn-sm`, type: 'button', onclick },
    el('i', { 'data-lucide': icon }), el('span', { text: label }));
}

export function openProduct(product, { persona = state.persona, trigger = 'catalog' } = {}) {
  if (!product) return;

  track(EVENT_TYPES.PRODUCT_VIEW, {
    productId: product.id,
    productName: product.nameEn,
    metadata: { category: product.category, trigger },
  });

  const lang = state.lang;
  const name = lang === 'ar' ? (product.nameAr || product.nameEn) : product.nameEn;
  const category = CATEGORIES.find((c) => c.id === product.category);
  const vState = verificationState(product);
  const rep = currentRep();
  const halal = product.halalDocumentation || {};

  /* ---------------- Section 0: identity + documented data ---------------- */
  const identity = el('div', {},
    el('table', { class: 'info-table' },
      el('tbody', {},
        row(t('modal.originalName'), product.originalName),
        row(t('modal.packSize'), product.packSize),
        row(t('modal.category'), category ? (lang === 'ar' ? category.ar : category.en) : product.category),
        row(t('modal.composition'), product.composition),
        row(t('modal.dosage'), product.dosage),
        row(t('modal.storage'), product.storageInstructions),
      ),
    ),
    isPendingValue(product.composition) || isPendingValue(product.dosage)
      ? el('div', { style: 'margin-top:10px' },
          alertBox(
            lang === 'ar'
              ? 'حقول التركيب والجرعة غير موثّقة بعد. لم تُخترع أي قيم — ستُضاف عند استلام الوثائق الرسمية من الشركة المصنّعة.'
              : 'Composition and dosage are not yet documented. No values were invented — they will be added once the manufacturer supplies official documentation.',
            'info', 'info',
          ),
        )
      : null,
  );

  /* ------------------ Persona-specific clinical content ------------------ */
  const physicianBlock = [
    product.physicianNotesAr || product.physicianNotesEn
      ? el('div', { class: 'note-box', text: bi(product, 'physicianNotes') })
      : el('div', { class: 'note-box pending', text: lang === 'ar'
          ? 'لم تُرفع بعد ملاحظات الطبيب الموثّقة. يلزم إرفاق دراسات سريرية معتمدة من الشركة المصنّعة قبل عرض أي ادعاء علاجي.'
          : 'Documented physician notes have not been uploaded yet. Approved clinical studies must be attached before any therapeutic claim is shown.' }),
    el('div', { style: 'margin-top:10px;font-size:12px;color:var(--muted)' },
      el('strong', { text: `${t('modal.evidence')}: ` }),
      el('span', { text: pendingLabel(product.clinicalEvidence) }),
    ),
  ];

  const pharmacistBlock = product.pharmacistNotesAr || product.pharmacistNotesEn
    ? el('div', { class: 'note-box', text: bi(product, 'pharmacistNotes') })
    : el('div', { class: 'note-box pending', text: lang === 'ar'
      ? 'لم تُرفع بعد نقاط الإرشاد الصيدلاني أو نص التقديم القصير. يمكن للإدارة إضافتها من لوحة التحكم.'
      : 'Counselling points and the short presentation script have not been uploaded yet. Management can add them from the dashboard.' });

  const scriptBlock = (product.presentationScriptAr || product.presentationScriptEn)
    ? el('div', { class: 'note-box', style: 'margin-top:10px', text: bi(product, 'presentationScript') })
    : null;

  /* ---------------------- Section 1: Quality & Halal --------------------- */
  const vaultDocs = (product.qualityDocuments || []).map((d) => docCard(product, d));

  const halalVerified = Boolean(halal.verified && halal.documentUrl);
  const halalCard = el('div', { class: 'doc-card' },
    el('div', { class: 'dc-top' },
      el('div', { class: 'dc-name' }, el('i', { 'data-lucide': 'badge-check' }), el('span', { text: t('modal.halal') })),
      el('span', { class: `status-dot ${halalVerified ? 'verified' : halal.documentUrl ? 'pending' : 'missing'}`,
        text: halalVerified ? t('modal.verified') : halal.documentUrl ? t('modal.pending') : t('modal.missing') }),
    ),
    el('div', { class: 'dc-meta' },
      halal.certificateNo ? el('div', { text: `№ ${halal.certificateNo}` }) : null,
      halalVerified ? t('modal.docAttached') : el('span', { class: 'pending-value', text: t('modal.noDoc') }),
    ),
    halal.documentUrl ? el('a', { href: halal.documentUrl, target: '_blank', rel: 'noopener noreferrer', text: t('modal.viewDoc') }) : null,
  );

  const vaultSection = section(t('modal.quality'),
    el('div', { class: 'doc-grid' }, [...vaultDocs.slice(0, 3), halalCard]),
    el('div', { style: 'margin-top:12px' },
      alertBox(
        lang === 'ar'
          ? 'تظهر الشهادات كـ«موثّقة» فقط عند إرفاق وثيقة داعمة. ما دون ذلك يظهر كـ«قيد الانتظار» أو «لا توجد وثيقة» — ولا تُمنح أي شهادة بشكل افتراضي.'
          : 'A certificate is shown as “Verified” only when a supporting document is attached. Otherwise it reads “Pending” or “No document” — nothing is badged by default.',
        'shield', 'info',
      ),
    ),
  );

  /* ------------------- Section 2: Official verification ------------------ */
  const npnDigits = String(product.npn || '').replace(/\D/g, '');
  const govSection = section(t('modal.gov'),
    npnDigits.length === 8
      ? el('div', {},
          el('div', { class: 'note-box', style: 'font-family:var(--font-en);font-weight:700;letter-spacing:.1em;color:var(--forest);margin-bottom:10px' }, npnDigits),
          alertBox(t('modal.govNote'), 'info', 'info'),
          el('a', {
            class: 'btn btn-primary btn-sm', target: '_blank', rel: 'noopener noreferrer',
            href: licenceUrl(npnDigits),
            onclick: () => track(EVENT_TYPES.NPN_ATTEMPT, { productId: product.id, productName: product.nameEn, metadata: { npn: npnDigits, from: 'modal' } }),
          }, el('i', { 'data-lucide': 'external-link' }), el('span', { text: t('modal.openHealthCanada') })),
        )
      : el('div', {},
          alertBox(t('modal.noNpn'), 'alert-triangle', 'danger'),
          el('button', {
            class: 'btn btn-outline btn-sm', type: 'button',
            onclick: () => openProductDocsRequest(product),
          }, el('i', { 'data-lucide': 'message-circle' }), el('span', { text: t('modal.requestDocs') })),
        ),
  );

  /* --------------------- Section 3: Scientific docs ---------------------- */
  const docsSection = section(t('modal.science'),
    el('div', { class: 'doc-grid' },
      el('div', { class: 'doc-card' },
        el('div', { class: 'dc-top' },
          el('div', { class: 'dc-name' }, el('i', { 'data-lucide': 'file-text' }), el('span', { text: t('modal.monograph') })),
        ),
        el('div', { class: 'dc-meta', text: product.pdfUrl ? t('modal.docAttached') : t('modal.notUploaded') }),
        product.pdfUrl
          ? el('a', { href: product.pdfUrl, target: '_blank', rel: 'noopener noreferrer',
              onclick: () => track(EVENT_TYPES.PDF_DOWNLOAD, { productId: product.id, productName: product.nameEn }),
              text: t('modal.viewDoc') })
          : el('button', { class: 'btn btn-outline btn-xs', type: 'button', style: 'align-self:flex-start',
              onclick: () => openProductDocsRequest(product) }, t('modal.requestDocs')),
      ),
    ),
  );

  /* ---------------------- Section 4: Smart contact ----------------------- */
  const contactSection = section(t('modal.contact'),
    el('div', { class: 'contact-grid' },
      contactButton({ icon: 'package', label: t('modal.reqSample'), variant: 'btn-primary',
        onclick: () => lead(product, 'rep', 'sample') }),
      contactButton({ icon: 'book-open', label: t('modal.reqInfo'), variant: 'btn-outline',
        onclick: () => lead(product, 'rep', 'info') }),
      contactButton({ icon: 'graduation-cap', label: t('modal.reqSupervisor'), variant: 'btn-outline',
        onclick: () => lead(product, 'supervisor', 'science') }),
      contactButton({ icon: 'user-plus', label: t('modal.saveContact'), variant: 'btn-outline',
        onclick: async () => {
          const res = await saveContact(rep, { productName: product.nameEn });
          if (res.via === 'cancelled') return;
          if (res.via === 'failed') { toast(t('vcard.failed'), { type: 'err' }); return; }
          track(EVENT_TYPES.CONTACT_SAVE, { productId: product.id, productName: product.nameEn, metadata: { via: res.via } });
          toast(t('vcard.saved'), { type: 'ok' });
        } }),
    ),
    el('div', { style: 'margin-top:12px;font-size:11.5px;color:var(--muted)' },
      `${t('modal.updated')}: ${fmtDateTime(product.updatedAt, lang === 'ar' ? 'ar-YE' : 'en-GB')}`),
  );

  /* ------------------------------- assemble ------------------------------ */
  const body = [
    identity,
    persona === 'physician'
      ? section(t('modal.physicianNotes'), ...physicianBlock)
      : section(t('modal.positioning'), pharmacistBlock, scriptBlock),
    vaultSection,
    govSection,
    docsSection,
    contactSection,
  ];

  const { dialog } = openModal({
    title: name,
    subtitle: `${product.nameEn} · ${product.id}`,
    body,
    foot: [
      el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => import('../core/ui.js').then((m) => m.closeModal()) },
        el('i', { 'data-lucide': 'x' }), el('span', { text: t('common.close') })),
    ],
  });

  refreshIcons(dialog);
}

function lead(product, audience, reason) {
  const tgt = target({ audience, productName: product.nameEn });
  if (!tgt.configured) {
    toast(t('team.notConfiguredHint'), { type: 'err' });
    return;
  }
  track(EVENT_TYPES.WHATSAPP_LEAD, {
    productId: product.id,
    productName: product.nameEn,
    metadata: { audience, reason, repId: tgt.repId },
  });
  openWhatsapp({ audience, productName: product.nameEn });
}

function openProductDocsRequest(product) {
  lead(product, 'rep', 'documentation');
}
