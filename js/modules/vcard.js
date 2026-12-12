/* =========================================================================
   MODULE F — One-tap vCard 3.0 contact save
   -------------------------------------------------------------------------
   navigator.canShare() is used when the browser exposes a real share sheet;
   otherwise we hand over a .vcf download. No browser is assumed to show a
   native contact picker — we only claim what actually happened.
   ========================================================================= */

import { normalizeWhatsapp, Settings } from '../config.js';
import { state } from '../core/store.js';
import { t } from '../core/t.js';
import { downloadBlob } from '../core/utils.js';

/** RFC 2426 escaping for text values. */
function esc(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function fold(line) {
  // RFC 2426: fold at 75 octets. Simple, safe approximation.
  if (line.length <= 75) return line;
  const parts = [];
  let rest = line;
  parts.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length) {
    parts.push(` ${rest.slice(0, 74)}`);
    rest = rest.slice(74);
  }
  return parts.join('\r\n');
}

export function buildVcard(member, { productName = '' } = {}) {
  if (!member) return '';
  const org = 'Adrien Gagnon Canada';
  const title = state.lang === 'ar' ? (member.repTitleAr || member.repTitle) : member.repTitle;
  const number = normalizeWhatsapp(member.whatsapp);
  const district = member.district || Settings.get('contacts.defaultDistrict', '');
  const noteParts = [
    `${org} — Yemen`,
    `${state.lang === 'ar' ? 'المنطقة' : 'Territory'}: ${district}`,
    member.repId ? `ID: ${member.repId}` : '',
    productName ? `${state.lang === 'ar' ? 'المنتج' : 'Product'}: ${productName}` : '',
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc('')};${esc(member.repName)};;;`,
    `FN:${esc(member.repName)}`,
    `ORG:${esc(org)};${esc('Medical Division')}`,
    `TITLE:${esc(title)}`,
    number ? `TEL;TYPE=CELL,VOICE:+${number}` : '',
    member.email ? `EMAIL;TYPE=INTERNET:${esc(member.email)}` : '',
    `NOTE:${esc(noteParts.join(' · '))}`,
    `REV:${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    'END:VCARD',
  ].filter(Boolean);

  return lines.map(fold).join('\r\n') + '\r\n';
}

export function vcardFileName(member) {
  const clean = String(member?.repName || 'Adrien-Gagnon')
    .replace(/[^\w\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${clean || 'Adrien-Gagnon'}.vcf`;
}

/**
 * Attempt the native share path, fall back to a download.
 * Resolves to { via: 'share' | 'download' | 'cancelled' | 'failed' }.
 */
export async function saveContact(member, { productName = '' } = {}) {
  if (!member) return { via: 'failed' };
  const card = buildVcard(member, { productName });
  if (!card) return { via: 'failed' };

  const file = new File([card], vcardFileName(member), { type: 'text/vcard' });

  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: t('vcard.shareTitle'),
        text: member.repName,
      });
      return { via: 'share' };
    }
  } catch (err) {
    // AbortError = the user closed the share sheet. Not a failure.
    if (err?.name === 'AbortError') return { via: 'cancelled' };
    console.warn('[vcard] share failed, falling back to download', err);
  }

  try {
    downloadBlob(new Blob([card], { type: 'text/vcard;charset=utf-8' }), vcardFileName(member));
    return { via: 'download' };
  } catch (err) {
    console.error('[vcard] download failed', err);
    return { via: 'failed' };
  }
}
