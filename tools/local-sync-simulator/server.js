/**
 * =========================================================================
 * LOCAL SIMULATOR of Code.gs  —  NOT FOR PRODUCTION
 * =========================================================================
 * A dependency-free Node server that mirrors the behaviour of the Google
 * Apps Script backend, including its validation and its CORS constraints.
 * It exists so the sync engine, the offline queue and the admin-token gate
 * can be TESTED without a Google account.
 *
 * Run:   node tools/local-sync-simulator/server.js            (port 8787)
 *        node tools/local-sync-simulator/server.js 9000       (custom port)
 *
 * Endpoints
 *   GET  /products.csv        published-sheet style CSV (Products)
 *   GET  /team.csv            published-sheet style CSV (Team_Contacts)
 *   GET  /exec?action=…       same verbs as doGet()   (not CORS-open)
 *   POST /exec                same verbs as doPost()  (not CORS-open)
 *   GET  /cors/exec?...       identical, but sends permissive CORS headers
 *   POST /cors/exec           identical, but sends permissive CORS headers
 *   POST /__test/reset        wipe analytics and restore seed data
 *
 * v2.0: also mirrors action 'drive.upload' (see Code.gs → driveUpload).
 * Files are NOT written anywhere; the simulator only validates the request and
 * returns a fake Drive URL, so the client contract can be tested end-to-end.
 *
 * ADMIN_PIN comes from the environment (default: simulator-admin-pin).
 * =========================================================================
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2] || process.env.PORT || 8787);
const ADMIN_PIN = process.env.ADMIN_PIN || 'simulator-admin-pin';

/* ------------------------------------------------------------------ */
/* Seed data                                                          */
/* ------------------------------------------------------------------ */

const SEED_PRODUCTS = [
  ['AG-001', 'Ginkgo Biloba Cap', 'جينكو بيلوبا كبسولات', 'Ginkgo Biloba Cap', 'vitamins', ''],
  ['AG-002', 'Super Energex Cap', 'سوبر إنيرجكس كبسولات', 'Super Energex Cap', 'internal', ''],
  ['AG-003', 'Fibre Plus Cap', 'فايبر بلس كبسولات', 'Fibre Plus Cap', 'pharmacy', ''],
  ['AG-004', 'GO-Goint Syrup 450 ml', 'جو-جوينت شراب ٤٥٠ مل', 'GO-Goint Syrup 450 ml', 'ortho', '450 ml'],
  ['AG-005', 'Feminex Caranberry Caps', 'فيمينكس كرانبيري كبسولات', 'Feminex Caranberry Caps', 'vitamins', ''],
  ['AG-006', 'NeoFlex Joint Repair 90 Tabs', 'نيوفليكس لترميم المفاصل ٩٠ قرصاً', 'NeoFlex Joint Repair 90 Tabs', 'ortho', '90 Tablets'],
  ['AG-007', 'Lutein 40 Caps', 'لوتين ٤٠ كبسولة', 'Lutein 40 Caps', 'vitamins', '40 Capsules'],
  ['AG-008', 'Digest 365 30 Caps', 'دايجست ٣٦٥ ٣٠ كبسولة', 'Digest 365 30 Caps', 'pharmacy', '30 Capsules'],
  ['AG-009', 'Energex To Go', 'إنيرجكس تو جو', 'Energex To Go', 'internal', ''],
  ['AG-010', 'Melatonin 10', 'ميلاتونين ١٠', 'Melatonin 10', 'vitamins', ''],
  ['AG-011', 'Milk Thistle', 'شوك الحليب (ميلك ثيسل)', 'Milk Thistle', 'vitamins', ''],
];

const SEED_TEAM = [
  ['REP-ADEN-01', 'Adrien Gagnon — Aden (Mansoura)', 'أدريان غانيون — عدن (المنصورة)', 'Medical Representative', 'مندوب طبي', '967771111111', 'aden@example.com', 'aden', 'all', 'SUP-01', 'TRUE'],
  ['REP-ADEN-02', 'Adrien Gagnon — Aden (Crater)', 'أدريان غانيون — عدن (كريتر)', 'Medical Representative', 'مندوب طبي', '967772222222', 'crater@example.com', 'crater', 'ortho', 'SUP-01', 'TRUE'],
  ['REP-LHJ-01', 'Adrien Gagnon — Lahij', 'أدريان غانيون — لحج', 'Medical Representative', 'مندوب طبي', '', '', 'lahij', 'all', 'SUP-01', 'TRUE'],
  ['SUP-01', 'Scientific Supervisor — Aden', 'المشرف العلمي — عدن', 'Scientific Supervisor', 'مشرف علمي', '967770000000', 'science@example.com', 'aden', 'all', '', 'TRUE'],
];

const PRODUCT_HEADERS = ['id', 'nameEn', 'nameAr', 'originalName', 'npn', 'barcode', 'category', 'packSize', 'dosage', 'composition', 'imageUrl', 'pdfUrl', 'physicianNotesEn', 'physicianNotesAr', 'pharmacistNotesEn', 'pharmacistNotesAr', 'clinicalEvidence', 'qualityDocuments', 'halalDocumentation', 'storageInstructions', 'active', 'updatedAt'];
const TEAM_HEADERS = ['repId', 'repName', 'repNameAr', 'repTitle', 'repTitleAr', 'whatsapp', 'email', 'district', 'specialty', 'supervisorId', 'active'];
const ANALYTICS_HEADERS = ['eventId', 'eventType', 'productId', 'productName', 'repId', 'district', 'specialty', 'sessionId', 'deviceType', 'timestamp', 'metadata'];

let products = [];
let team = [];
let analytics = [];
let requests = [];

function reset() {
  products = SEED_PRODUCTS.map(([id, nameEn, nameAr, originalName, category, packSize]) =>
    buildProductRow({
      id, nameEn, nameAr, originalName, category, packSize,
      npn: 'Not yet provided', barcode: 'Not provided',
      dosage: 'Pending official documentation', composition: 'Pending verification',
      imageUrl: '', pdfUrl: '', clinicalEvidence: 'Documentation required',
      storageInstructions: 'Pending official documentation', active: 'TRUE',
    }),
  );
  team = SEED_TEAM.map((row) => Object.fromEntries(TEAM_HEADERS.map((h, i) => [h, row[i] || ''])));
  analytics = [];
  requests = [];
}

/* ------------------------------------------------------------------ */
/* Helpers that mirror Code.gs                                        */
/* ------------------------------------------------------------------ */

const clean = (v) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();

function isHttpUrl(v) {
  if (!v) return true;
  const s = String(v).trim();
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return true;
  if (!/^https?:\/\//i.test(s)) return false;
  try { new URL(s); return true; } catch { return false; }
}

function sanitiseVault(raw) {
  const base = ['npn', 'hplc', 'gmp', 'halal'];
  let incoming = [];
  try { incoming = Array.isArray(raw) ? raw : JSON.parse(raw || '[]'); } catch { incoming = []; }
  if (!Array.isArray(incoming)) incoming = [];
  return base.map((key) => {
    const found = incoming.find((e) => e && String(e.key).toLowerCase() === key);
    const url = found && isHttpUrl(found.documentUrl) ? String(found.documentUrl).trim() : '';
    return {
      key,
      verified: Boolean(url), // a document must exist before anything is verified
      documentUrl: url,
      issuedDate: found ? clean(found.issuedDate).slice(0, 24) : '',
      expiryDate: found ? clean(found.expiryDate).slice(0, 24) : '',
    };
  });
}

function sanitiseHalal(raw) {
  const h = raw && typeof raw === 'object' ? raw : {};
  const url = isHttpUrl(h.documentUrl) ? String(h.documentUrl).trim() : '';
  return {
    verified: Boolean(url),
    documentUrl: url,
    certificateNo: clean(h.certificateNo).slice(0, 60),
    issuedDate: clean(h.issuedDate).slice(0, 24),
    expiryDate: clean(h.expiryDate).slice(0, 24),
  };
}

function buildProductRow(p) {
  const npn = clean(p.npn);
  const digits = npn.replace(/\D/g, '');
  if (digits && digits.length !== 8) throw new Error('NPN must be 8 digits (or a pending marker)');
  const category = clean(p.category).toLowerCase();
  if (!['ortho', 'internal', 'vitamins', 'pharmacy'].includes(category)) throw new Error('invalid category');
  if (!clean(p.nameEn)) throw new Error('nameEn is required');
  if (!isHttpUrl(p.imageUrl) || !isHttpUrl(p.pdfUrl)) throw new Error('links must be http(s) or data:image');

  return {
    id: clean(p.id),
    nameEn: clean(p.nameEn).slice(0, 120),
    nameAr: clean(p.nameAr).slice(0, 140),
    originalName: clean(p.originalName || p.nameEn).slice(0, 140),
    npn,
    barcode: clean(p.barcode),
    category,
    packSize: clean(p.packSize).slice(0, 60),
    dosage: clean(p.dosage),
    composition: clean(p.composition),
    imageUrl: clean(p.imageUrl),
    pdfUrl: clean(p.pdfUrl),
    physicianNotesEn: clean(p.physicianNotesEn),
    physicianNotesAr: clean(p.physicianNotesAr),
    pharmacistNotesEn: clean(p.pharmacistNotesEn),
    pharmacistNotesAr: clean(p.pharmacistNotesAr),
    clinicalEvidence: clean(p.clinicalEvidence),
    qualityDocuments: JSON.stringify(sanitiseVault(p.qualityDocuments)),
    halalDocumentation: JSON.stringify(sanitiseHalal(p.halalDocumentation)),
    storageInstructions: clean(p.storageInstructions),
    active: String(p.active).toLowerCase() === 'false' ? 'FALSE' : 'TRUE',
    updatedAt: new Date().toISOString(),
  };
}

function requireAdmin(token) {
  if (!token || typeof token !== 'string') throw new Error('Administrator authorisation required.');
  if (token !== ADMIN_PIN) throw new Error('Administrator authorisation failed.');
  return true;
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers, rows) {
  return [headers.join(',')]
    .concat(rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')))
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* Analytics                                                          */
/* ------------------------------------------------------------------ */

function ingestAnalytics(events) {
  if (!Array.isArray(events) || !events.length) return { ok: false, error: 'no events' };
  if (events.length > 200) return { ok: false, error: 'batch too large' };

  const seen = new Set(analytics.map((a) => a.eventId));
  let accepted = 0;
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const id = clean(ev.eventId).slice(0, 60);
    if (!id || seen.has(id)) continue; // idempotent
    const type = clean(ev.eventType).slice(0, 40);
    if (!/^[a-z_]{3,40}$/.test(type)) continue;
    analytics.push({
      eventId: id,
      eventType: type,
      productId: clean(ev.productId).slice(0, 40),
      productName: clean(ev.productName).slice(0, 120),
      repId: clean(ev.repId).slice(0, 40),
      district: clean(ev.district).slice(0, 40),
      specialty: clean(ev.specialty).slice(0, 40),
      sessionId: clean(ev.sessionId).slice(0, 60),
      deviceType: clean(ev.deviceType).slice(0, 20),
      timestamp: ev.timestamp ? new Date(ev.timestamp).toISOString() : new Date().toISOString(),
      metadata: JSON.stringify(ev.metadata || {}).slice(0, 900),
    });
    seen.add(id);
    accepted += 1;
  }
  return { ok: true, accepted, received: events.length };
}

function tally(rows, key) {
  const map = {};
  rows.forEach((r) => { const k = r[key] || '—'; map[k] = (map[k] || 0) + 1; });
  return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

function analyticsSummary(days) {
  const cutoff = Date.now() - days * 86400000;
  const rows = analytics.filter((r) => Date.parse(r.timestamp) >= cutoff);
  const count = (t) => rows.filter((r) => r.eventType === t).length;
  const byDayMap = {};
  rows.forEach((r) => { const d = r.timestamp.slice(0, 10); byDayMap[d] = (byDayMap[d] || 0) + 1; });

  return {
    scope: 'cloud', days, total: rows.length,
    visits: count('visit') + count('qr_scan'),
    scans: count('qr_scan'), productViews: count('product_view'),
    npnAttempts: count('npn_attempt'), pdfDownloads: count('pdf_download'),
    whatsappLeads: count('whatsapp_lead'), contactSaves: count('contact_save'),
    byRep: tally(rows, 'repId'), byDistrict: tally(rows, 'district'),
    bySpecialty: tally(rows, 'specialty'), byDevice: tally(rows, 'deviceType'),
    byProduct: tally(rows.filter((r) => r.productName), 'productName').slice(0, 8),
    byDay: Object.keys(byDayMap).sort().map((d) => ({ name: d, value: byDayMap[d] })),
  };
}

/* ------------------------------------------------------------------ */
/* HTTP                                                               */
/* ------------------------------------------------------------------ */

function send(res, code, body, contentType = 'application/json; charset=utf-8', cors = false) {
  const headers = { 'Content-Type': contentType, 'Cache-Control': 'no-store' };
  if (cors) {
    headers['Access-Control-Allow-Origin'] = '*';
    headers['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  res.writeHead(code, headers);
  res.end(body);
}

const json = (res, obj, cors) => send(res, 200, JSON.stringify(obj), 'application/json; charset=utf-8', cors);

function handleGet(action, res, cors, params) {
  try {
    switch (action) {
      case 'ping':
        return json(res, { ok: true, service: 'simulator', version: '1.0.0' }, cors);
      case 'products.list':
        return json(res, { ok: true, products }, cors);
      case 'team.list':
        return json(res, { ok: true, team }, cors);
      case 'analytics.summary':
        return json(res, { ok: true, summary: analyticsSummary(Number(params.days) || 30) }, cors);
      case 'analytics.recent':
        return json(res, { ok: true, events: analytics.slice(-100) }, cors);
      default:
        return json(res, { ok: false, error: `unknown action: ${action}` }, cors);
    }
  } catch (err) {
    return json(res, { ok: false, error: String(err.message || err) }, cors);
  }
}

function handlePost(action, body, res, cors) {
  try {
    switch (action) {
      case 'analytics.batch':
        return json(res, ingestAnalytics(body.events), cors);
      case 'products.upsert': {
        requireAdmin(body.adminToken);
        const row = buildProductRow(body.payload);
        const i = products.findIndex((p) => p.id === row.id);
        if (i >= 0) products[i] = row; else products.push(row);
        return json(res, { ok: true, action: i >= 0 ? 'updated' : 'created', key: row.id }, cors);
      }
      case 'team.upsert': {
        requireAdmin(body.adminToken);
        const p = body.payload || {};
        const whatsapp = clean(p.whatsapp).replace(/[^\d]/g, '');
        if (whatsapp && (whatsapp.length < 7 || whatsapp.length > 15)) throw new Error('invalid WhatsApp number');
        if (clean(p.email) && !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(clean(p.email))) throw new Error('invalid email');
        if (!clean(p.repName)) throw new Error('repName is required');
        const row = {
          repId: clean(p.repId), repName: clean(p.repName), repNameAr: clean(p.repNameAr),
          repTitle: clean(p.repTitle || 'Medical Representative'), repTitleAr: clean(p.repTitleAr || 'مندوب طبي'),
          whatsapp, email: clean(p.email), district: clean(p.district).toLowerCase(),
          specialty: clean(p.specialty || 'all').toLowerCase(), supervisorId: clean(p.supervisorId),
          active: String(p.active).toLowerCase() === 'false' ? 'FALSE' : 'TRUE',
        };
        if (!/^[A-Za-z0-9._-]{2,40}$/.test(row.repId)) throw new Error('invalid repId');
        const i = team.findIndex((t) => t.repId === row.repId);
        if (i >= 0) team[i] = row; else team.push(row);
        return json(res, { ok: true, action: i >= 0 ? 'updated' : 'created', key: row.repId }, cors);
      }
      case 'auth.check':
        requireAdmin(body.adminToken);
        return json(res, { ok: true }, cors);

      /* v2.0 — file storage contract (Google Drive in production). */
      case 'drive.upload': {
        requireAdmin(body.adminToken);
        const p = body.payload || {};
        const name = clean(p.name).slice(0, 160);
        const mime = clean(p.mimeType);
        const b64 = String(p.dataBase64 || '');
        if (!name) throw new Error('name is required');
        if (!/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(mime)) throw new Error('unsupported mimeType');
        if (!/^[A-Za-z0-9+/=]+$/.test(b64)) throw new Error('invalid base64 payload');
        if (b64.length * 0.75 > 12 * 1024 * 1024) throw new Error('file too large');
        // v2.0 phase 4.4: the portal sends 'products/images' / 'products/pdfs';
        // the simulator must accept the path so the client contract is realistic.
        const folder = clean(p.folder || 'products').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 60) || 'products';
        const id = 'SIM' + Math.random().toString(36).slice(2, 12);
        return json(res, {
          ok: true,
          id,
          name,
          mimeType: mime,
          folder,
          bytes: Math.round(b64.length * 0.75),
          url: `https://drive.google.com/file/d/${id}/view`,
          note: 'simulator — no file was actually stored',
        }, cors);
      }
      default:
        return json(res, { ok: false, error: `unknown action: ${action}` }, cors);
    }
  } catch (err) {
    return json(res, { ok: false, error: String(err.message || err) }, cors);
  }
}

reset();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const cors = url.pathname.startsWith('/cors/');
  const route = cors ? url.pathname.replace('/cors', '') : url.pathname;

  requests.push({ at: Date.now(), method: req.method, path: url.pathname });

  if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain', cors);

  // Published Sheets CSVs are CORS-open in real life, so they are here too.
  if (req.method === 'GET' && route === '/products.csv') {
    return send(res, 200, toCsv(PRODUCT_HEADERS, products), 'text/csv; charset=utf-8', true);
  }
  if (req.method === 'GET' && route === '/team.csv') {
    return send(res, 200, toCsv(TEAM_HEADERS, team), 'text/csv; charset=utf-8', true);
  }
  if (req.method === 'GET' && route === '/admin.css') {
    return send(res, 200, 'body{}', 'text/css; charset=utf-8', cors);
  }
  if (req.method === 'GET' && route === '/__test/analytics') {
    return json(res, { ok: true, count: analytics.length, events: analytics.slice(-20) }, cors);
  }
  if (req.method === 'GET' && route === '/__test/requests') {
    return json(res, { ok: true, count: requests.length, requests: requests.slice(-30) }, cors);
  }

  if (req.method === 'GET' && route === '/exec') {
    return handleGet(url.searchParams.get('action') || 'products.list', res, cors, Object.fromEntries(url.searchParams));
  }
  if (req.method === 'POST' && route === '/exec') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(raw || '{}'); } catch { return json(res, { ok: false, error: 'invalid JSON body' }, cors); }
      if (route === '/__test/reset' || url.pathname === '/__test/reset') { reset(); return json(res, { ok: true, reset: true }, cors); }
      return handlePost(body.action || '', body, res, cors);
    });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/__test/reset') {
    reset();
    return json(res, { ok: true, reset: true }, cors);
  }

  send(res, 404, 'not found', 'text/plain', cors);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[simulator] listening on http://0.0.0.0:${PORT}`);
  console.log(`[simulator] admin PIN: ${ADMIN_PIN}`);
  console.log(`[simulator] CSV:  /products.csv  /team.csv`);
  console.log(`[simulator] GAS:  /exec  (no CORS)   /cors/exec  (CORS open)`);
});
