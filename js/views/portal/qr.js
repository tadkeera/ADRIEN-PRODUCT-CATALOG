/* QR URL construction + QR code rendering (qrcodejs).
   The encoded payload is a stable representative ID, never a phone number,
   so printed codes survive any change to the central directory. */

import { Settings } from '../../config.js';

export function trackingUrl({ repId, area, spec } = {}) {
  const base = Settings.publicBaseUrl();
  const params = new URLSearchParams();
  if (repId) params.set('rep', repId);
  if (area) params.set('area', area);
  if (spec) params.set('spec', spec);
  const qs = params.toString();
  return qs ? `${base}/?${qs}` : `${base}/`;
}

export function renderQr(container, text, { size = 220 } = {}) {
  container.innerHTML = '';
  if (!window.QRCode) {
    container.append(Object.assign(document.createElement('p'), { textContent: 'QR library unavailable' }));
    return null;
  }
  // qrcodejs replaces its host element, so give it a throwaway child.
  const holder = document.createElement('div');
  container.append(holder);
  return new window.QRCode(holder, {
    text,
    width: size,
    height: size,
    colorDark: '#05382C',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M,
  });
}
