/* =========================================================================
   Analytics — deliberately split into two clearly different scopes.

   LOCAL  : events kept in localStorage for THIS device only. Instant, works
            offline, powers the demo dashboard during a presentation.
   CLOUD  : the same events POSTed to the Google Apps Script endpoint. This is
            the only source of company-wide, cross-device numbers.

   The dashboard never mixes them silently: it shows which scope is displayed.
   ========================================================================= */

import { CONFIG, Settings } from '../config.js';
import { state } from './store.js';
import { readLS, writeLS, uid, deviceType, sessionId, deviceId, isOnline } from './utils.js';

const LOCAL_KEY = () => CONFIG.storage.events;
const QUEUE_KEY = () => CONFIG.storage.queue;

export const EVENT_TYPES = {
  VISIT: 'visit',
  QR_SCAN: 'qr_scan',
  PRODUCT_VIEW: 'product_view',
  NPN_ATTEMPT: 'npn_attempt',
  PDF_DOWNLOAD: 'pdf_download',
  WHATSAPP_LEAD: 'whatsapp_lead',
  CONTACT_SAVE: 'contact_save',
  CAMERA_BLOCKED: 'camera_blocked',
  OCR_SCAN: 'ocr_scan',
  SCAN_RESULT: 'scan_result',
};

function baseEvent(eventType, payload = {}) {
  return {
    eventId: uid('evt'),
    eventType,
    productId: payload.productId || '',
    productName: payload.productName || '',
    repId: payload.repId || state.route.repId || Settings.get('contacts.defaultRepId', ''),
    district: payload.district || state.route.area || Settings.get('contacts.defaultDistrict', ''),
    specialty: payload.specialty || state.route.spec || '',
    sessionId: sessionId(CONFIG.storage.session),
    deviceType: deviceType(),
    deviceId: deviceId(CONFIG.storage.device),
    timestamp: new Date().toISOString(),
    metadata: payload.metadata || {},
    synced: false,
  };
}

export function localEvents() {
  const list = readLS(LOCAL_KEY(), []);
  return Array.isArray(list) ? list : [];
}

function persistLocal(list) {
  const cap = Number(Settings.get('analytics.localEventCap', 800)) || 800;
  writeLS(LOCAL_KEY(), list.slice(-cap));
}

/** Record an event locally (always) and queue it for cloud (when configured). */
export function track(eventType, payload = {}) {
  const event = baseEvent(eventType, payload);

  const list = localEvents();
  list.push(event);
  persistLocal(list);

  if (Settings.gasConfigured() && eventType !== EVENT_TYPES.VISIT) {
    enqueue(event);
  }

  document.dispatchEvent(new CustomEvent('analytics:event', { detail: event }));
  return event;
}

/* ---------------------------- cloud queue ------------------------------- */

export function queue() {
  const q = readLS(QUEUE_KEY(), []);
  return Array.isArray(q) ? q : [];
}

function saveQueue(list) {
  writeLS(QUEUE_KEY(), list.slice(-400));
}

function enqueue(event) {
  const q = queue();
  q.push(event);
  saveQueue(q);
  if (isOnline()) flushQueue().catch(() => {});
}

export function queueSize() {
  return queue().length;
}

let flushing = false;

export async function flushQueue() {
  const endpoint = Settings.get('endpoints.gasApi');
  if (!endpoint || !isOnline() || flushing) return { sent: 0, remaining: queueSize() };

  flushing = true;
  let sent = 0;
  try {
    let q = queue();
    const batchSize = Number(Settings.get('analytics.cloudBatchSize', 25)) || 25;

    while (q.length) {
      const batch = q.slice(0, batchSize);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'analytics.batch', events: batch }),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json().catch(() => ({}));
      if (data?.ok === false) throw new Error(data.error || 'server rejected batch');

      sent += batch.length;
      q = queue().filter((e) => !batch.some((b) => b.eventId === e.eventId));
      saveQueue(q);
    }
    return { sent, remaining: 0 };
  } catch (err) {
    console.warn('[analytics] cloud flush failed, events kept in queue', err);
    return { sent, remaining: queueSize(), error: String(err.message || err) };
  } finally {
    flushing = false;
  }
}

/** Pull aggregated cloud analytics for the dashboard's "cloud" scope. */
export async function fetchCloudAnalytics(days = 30) {
  const endpoint = Settings.get('endpoints.gasApi');
  if (!endpoint) throw new Error('gas-endpoint-not-configured');
  const url = `${endpoint}${endpoint.includes('?') ? '&' : '?'}action=analytics.summary&days=${days}`;
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.ok) throw new Error(data?.error || 'analytics request failed');
  return data.summary;
}

/* --------------------------- aggregation -------------------------------- */

function tally(list, keyFn) {
  const map = new Map();
  list.forEach((e) => {
    const key = keyFn(e) || '—';
    map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function summarize(events) {
  const of = (type) => events.filter((e) => e.eventType === type).length;
  const visits = of(EVENT_TYPES.VISIT) + of(EVENT_TYPES.QR_SCAN);

  const byDayMap = new Map();
  events.forEach((e) => {
    const day = String(e.timestamp || '').slice(0, 10);
    if (!day) return;
    byDayMap.set(day, (byDayMap.get(day) || 0) + 1);
  });

  return {
    total: events.length,
    visits,
    scans: of(EVENT_TYPES.QR_SCAN),
    productViews: of(EVENT_TYPES.PRODUCT_VIEW),
    npnAttempts: of(EVENT_TYPES.NPN_ATTEMPT),
    pdfDownloads: of(EVENT_TYPES.PDF_DOWNLOAD),
    whatsappLeads: of(EVENT_TYPES.WHATSAPP_LEAD),
    contactSaves: of(EVENT_TYPES.CONTACT_SAVE),
    byRep: tally(events, (e) => e.repId),
    byDistrict: tally(events, (e) => e.district),
    bySpecialty: tally(events, (e) => e.specialty),
    byProduct: tally(events.filter((e) => e.productName), (e) => e.productName).slice(0, 8),
    byDevice: tally(events, (e) => e.deviceType),
    byDay: [...byDayMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, value]) => ({ name, value })),
    recent: events.slice(-12).reverse(),
  };
}

export function clearLocalEvents() {
  persistLocal([]);
}
