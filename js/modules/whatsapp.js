/* =========================================================================
   MODULE E — Smart WhatsApp routing
   -------------------------------------------------------------------------
   The *routing decision* is what carries the intelligence: a QR code encodes
   ?rep=REP-ID&area=…&spec=…, we resolve the representative from the central
   directory, and only at message time do we look up the phone number.

   Consequence: changing a representative's number in Google Sheets keeps
   every printed QR code working. Numbers are never embedded in QR URLs.
   ========================================================================= */

import { Settings, normalizeWhatsapp } from '../config.js';
import { resolveRep, resolveSupervisor } from '../data/store.js';
import { state } from '../core/store.js';
import { t } from '../core/t.js';

export function whatsappLink(number, message) {
  const digits = normalizeWhatsapp(number);
  if (!digits) return '';
  const text = encodeURIComponent(message || '');
  return `https://wa.me/${digits}${text ? `?text=${text}` : ''}`;
}

export function buildMessage({ audience = 'rep', productName, doctorName = '' } = {}) {
  const lang = state.lang;
  const product = productName || t('wa.generic');
  const key = audience === 'supervisor'
    ? (lang === 'ar' ? 'wa.msgSupZh' : 'wa.msgSupEn')
    : (lang === 'ar' ? 'wa.msgRepZh' : 'wa.msgRepEn');
  const name = doctorName || (lang === 'ar' ? 'اسمك' : 'your name');
  return t(key, { name, product });
}

/** Current route context + explicit overrides → resolved representative. */
export function currentRep(overrides = {}) {
  return resolveRep({ ...state.route, ...overrides });
}

export function currentSupervisor(rep) {
  return resolveSupervisor(rep || currentRep());
}

/**
 * Build a WhatsApp target description without opening anything, so the UI can
 * show an honest "number not configured" state instead of a dead button.
 */
export function target({ audience = 'rep', productName = '', doctorName = '' } = {}) {
  const rep = currentRep();
  const sup = currentSupervisor(rep);

  if (audience === 'supervisor') {
    const number = sup?.whatsapp || Settings.get('contacts.supervisorWhatsapp', '');
    const name = sup ? (state.lang === 'ar' ? (sup.repNameAr || sup.repName) : sup.repName) : t('team.supervisor');
    return {
      audience,
      name,
      repId: sup?.repId || '',
      number,
      configured: Boolean(normalizeWhatsapp(number)),
      message: buildMessage({ audience: 'supervisor', productName, doctorName }),
      url: normalizeWhatsapp(number) ? whatsappLink(number, buildMessage({ audience: 'supervisor', productName, doctorName })) : '',
    };
  }

  const number = rep?.whatsapp || Settings.get('contacts.repWhatsapp', '');
  return {
    audience: 'rep',
    name: rep ? (state.lang === 'ar' ? (rep.repNameAr || rep.repName) : rep.repName) : '',
    repId: rep?.repId || '',
    number,
    configured: Boolean(normalizeWhatsapp(number)),
    message: buildMessage({ audience: 'rep', productName, doctorName }),
    url: normalizeWhatsapp(number) ? whatsappLink(number, buildMessage({ audience: 'rep', productName, doctorName })) : '',
  };
}

/** Open (or return false when nothing is configured — caller shows a toast). */
export function openWhatsapp(opts = {}) {
  const tgt = target(opts);
  if (!tgt.configured) return { opened: false, ...tgt };
  window.open(tgt.url, '_blank', 'noopener,noreferrer');
  return { opened: true, ...tgt };
}
