/* =========================================================================
   MODULE A — Health Canada NPN verification
   -------------------------------------------------------------------------
   Honest by construction. There are three distinct states and the UI must
   never conflate them:

     1. PRODUCT FOUND IN LOCAL CATALOG   (our data)
     2. OFFICIAL RECORD LINKED           (we build the real gov URL)
     3. VERIFIED                          (only a human reading the official
                                           page can assert this — the platform
                                           never claims it)

   We do not scrape, cache or fabricate government results.
   ========================================================================= */

import { Settings } from '../config.js';

export function normalizeNpn(raw) {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 8);
}

export function validateNpn(raw) {
  const digits = normalizeNpn(raw);
  if (digits.length === 0) return { ok: false, code: 'empty', digits };
  if (digits.length !== 8) return { ok: false, code: 'length', digits };
  return { ok: true, code: 'ok', digits };
}

/** Official LNHPD record URL for a given NPN. Returns '' if invalid. */
export function licenceUrl(npn) {
  const digits = normalizeNpn(npn);
  if (digits.length !== 8) return '';
  return `${Settings.get('healthCanada.licenceUrl')}${digits}`;
}

/** The official search portal (fallback when there is no usable NPN). */
export function searchUrl() {
  return Settings.get('healthCanada.searchUrl');
}

/**
 * Open the official record in a new tab.
 * `noopener` is mandatory: we are opening a third-party government page.
 */
export function openOfficial(npn) {
  const url = licenceUrl(npn);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

export function openSearch() {
  window.open(searchUrl(), '_blank', 'noopener,noreferrer');
}

/**
 * Human-readable verification status used everywhere in the UI.
 * NOTE: 'official-linked' is deliberately NOT called 'verified'.
 */
export function verificationState(product) {
  const npnDigits = normalizeNpn(product?.npn);
  const vaultNpn = (product?.qualityDocuments || []).find((d) => d.key === 'npn');
  const hasDocument = Boolean(vaultNpn?.verified && vaultNpn?.documentUrl);

  if (!npnDigits) {
    return { state: 'missing', hasNpn: false, hasDocument: false, labelKey: 'modal.missing' };
  }
  return {
    state: hasDocument ? 'documented' : 'linked',
    hasNpn: true,
    hasDocument,
    labelKey: hasDocument ? 'modal.verified' : 'modal.pending',
  };
}
