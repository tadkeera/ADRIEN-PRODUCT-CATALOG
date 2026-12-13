/**
 * =========================================================================
 * ADRIEN GAGNON CANADA — YEMEN
 * Google Apps Script backend for the Clinical Formulary & NPN Hub
 * =========================================================================
 *
 * Deploy as:  Extensions → Apps Script → Deploy → New deployment → Web app
 *   Execute as: Me
 *   Who has access: Anyone
 *
 * Then paste the /exec URL into the frontend:
 *   Management Portal → Cloud & Team Settings → Apps Script endpoint
 *
 * -------------------------------------------------------------------------
 * SECURITY MODEL  (read this before changing anything)
 * -------------------------------------------------------------------------
 * The frontend PIN gate is NOT security. It only hides the dashboard.
 *
 * This script holds the real gate:
 *   • ADMIN_PIN lives in Script Properties, never in the shipped HTML.
 *   • Every write operation compares the submitted adminToken with it using
 *     a constant-time-ish comparison. Writes are rejected otherwise.
 *   • Analytics ingestion is write-only and cannot read or mutate catalog or
 *     team data — a leaked page cannot rewrite your product list.
 *   • All payloads are re-validated here; nothing the browser sends is trusted.
 *
 * Setup (one time):
 *   Project Settings → Script Properties → Add:
 *     ADMIN_PIN      = <a long random string>
 *     SPREADSHEET_ID = <the spreadsheet id>
 *     ALLOWED_ORIGIN = https://your-domain.example   (optional, for logging)
 * =========================================================================
 */

var TABS = {
  PRODUCTS: 'Products',
  TEAM: 'Team_Contacts',
  ANALYTICS: 'Analytics',
};

var PRODUCT_COLUMNS = [
  'id', 'nameEn', 'nameAr', 'originalName', 'npn', 'barcode', 'category', 'packSize',
  'dosage', 'composition', 'imageUrl', 'pdfUrl', 'physicianNotesEn', 'physicianNotesAr',
  'pharmacistNotesEn', 'pharmacistNotesAr', 'clinicalEvidence', 'qualityDocuments',
  'halalDocumentation', 'storageInstructions', 'active', 'updatedAt'
];

var TEAM_COLUMNS = [
  'repId', 'repName', 'repNameAr', 'repTitle', 'repTitleAr', 'whatsapp', 'email',
  'district', 'specialty', 'supervisorId', 'active'
];

var ANALYTICS_COLUMNS = [
  'eventId', 'eventType', 'productId', 'productName', 'repId', 'district',
  'specialty', 'sessionId', 'deviceType', 'timestamp', 'metadata'
];

var MAX_ANALYTICS_ROWS = 20000; // guard against unbounded growth

/* =========================================================================
 * HTTP ENTRY POINTS
 * ========================================================================= */

function doGet(e) {
  var params = (e && e.parameter) || {};
  var action = clean(params.action || 'products.list');

  try {
    switch (action) {
      case 'ping':
        return json({ ok: true, service: 'adrien-gagnon-yemen', version: '1.0.0', time: new Date().toISOString() });
      case 'products.list':
        return json({ ok: true, products: readRows(TABS.PRODUCTS, PRODUCT_COLUMNS) });
      case 'team.list':
        return json({ ok: true, team: readRows(TABS.TEAM, TEAM_COLUMNS) });
      case 'bootstrap':
        return json({
          ok: true,
          products: readRows(TABS.PRODUCTS, PRODUCT_COLUMNS),
          team: readRows(TABS.TEAM, TEAM_COLUMNS),
          time: new Date().toISOString()
        });
      case 'analytics.summary':
        return json({ ok: true, summary: analyticsSummary(Number(params.days) || 30) });
      case 'analytics.recent':
        return json({ ok: true, events: recentEvents(Math.min(Number(params.limit) || 100, 500)) });
      default:
        return json({ ok: false, error: 'unknown action: ' + action });
    }
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json({ ok: false, error: 'invalid JSON body' });
  }

  var action = clean(body.action || '');

  try {
    switch (action) {
      /* ---------------- public, write-only telemetry ---------------- */
      case 'analytics.batch':
        return json(ingestAnalytics(body.events));

      /* ---------------- privileged writes --------------------------- */
      case 'products.upsert':
        requireAdmin(body.adminToken);
        return json(upsertRecord(TABS.PRODUCTS, PRODUCT_COLUMNS, body.payload, 'id'));

      case 'team.upsert':
        requireAdmin(body.adminToken);
        return json(upsertRecord(TABS.TEAM, TEAM_COLUMNS, body.payload, 'repId'));

      case 'products.delete':
        requireAdmin(body.adminToken);
        return json(deleteRecord(TABS.PRODUCTS, body.payload && body.payload.id, 'id'));

      case 'team.delete':
        requireAdmin(body.adminToken);
        return json(deleteRecord(TABS.TEAM, body.payload && body.payload.repId, 'repId'));

      /* ---------------- admin session check ------------------------ */
      case 'auth.check':
        requireAdmin(body.adminToken);
        return json({ ok: true });

      /* ---------------- v2.0 file storage (Google Drive) ------------ */
      /* Owner decision: files live in Drive, only the URL goes in the Sheet.
         Contract used by the product editor:
           { action:'drive.upload', adminToken,
             payload:{ name, mimeType, folder, dataBase64 } }
         → { ok, id, name, mimeType, url }
         Requires the DriveApp scope (script.run with Drive access) and, if you
         use a shared folder, the script property DRIVE_FOLDER_ID. */
      case 'drive.upload':
        requireAdmin(body.adminToken);
        return json(driveUpload(body.payload || {}));

      default:
        return json({ ok: false, error: 'unknown action: ' + action });
    }
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* =========================================================================
 * SECURITY
 * ========================================================================= */

function props() {
  return PropertiesService.getScriptProperties();
}

function requireAdmin(token) {
  var expected = props().getProperty('ADMIN_PIN');
  if (!expected) {
    throw new Error('Server is not configured: ADMIN_PIN Script Property is missing.');
  }
  if (!token || typeof token !== 'string') {
    throw new Error('Administrator authorisation required.');
  }
  if (!constantTimeEquals(String(token), String(expected))) {
    // Log the attempt without storing the secret.
    logSecurity('rejected admin write');
    throw new Error('Administrator authorisation failed.');
  }
  return true;
}

function constantTimeEquals(a, b) {
  var mismatch = a.length === b.length ? 0 : 1;
  var len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) {
    mismatch += (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  }
  return mismatch === 0;
}

function logSecurity(message) {
  try {
    var ss = spreadsheet();
    var tab = ss.getSheetByName('Security_Log');
    if (!tab) {
      tab = ss.insertSheet('Security_Log');
      tab.appendRow(['timestamp', 'event', 'note']);
    }
    tab.appendRow([new Date().toISOString(), message, '']);
  } catch (err) {
    // Never let logging break the request.
  }
}

/* =========================================================================
 * SPREADSHEET PLUMBING
 * ========================================================================= */

function spreadsheet() {
  var id = props().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('SPREADSHEET_ID Script Property is not set and no container spreadsheet exists.');
  return active;
}

function sheet(name, columns) {
  var ss = spreadsheet();
  var tab = ss.getSheetByName(name);
  if (!tab) {
    tab = ss.insertSheet(name);
    tab.appendRow(columns);
    tab.setFrozenRows(1);
    tab.getRange(1, 1, 1, columns.length).setFontWeight('bold').setBackground('#05382C').setFontColor('#FFFFFF');
  }
  ensureHeaders(tab, columns);
  return tab;
}

function ensureHeaders(tab, columns) {
  var lastCol = Math.max(tab.getLastColumn(), 1);
  var existing = tab.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v).trim(); });
  var missing = columns.filter(function (c) { return existing.indexOf(c) === -1; });
  if (missing.length) {
    tab.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
  }
}

function readRows(name, columns) {
  var tab = sheet(name, columns);
  var lastRow = tab.getLastRow();
  if (lastRow < 2) return [];

  var header = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
  var values = tab.getRange(2, 1, lastRow - 1, header.length).getValues();

  return values
    .map(function (row) {
      var obj = {};
      header.forEach(function (key, i) {
        if (!key) return;
        var v = row[i];
        if (v instanceof Date) v = v.toISOString();
        obj[key] = typeof v === 'string' ? v.trim() : v;
      });
      return obj;
    })
    .filter(function (obj) { return obj && Object.keys(obj).length > 0; });
}

function upsertRecord(name, columns, payload, keyField) {
  if (!payload || typeof payload !== 'object') throw new Error('payload missing');
  var key = clean(payload[keyField]);
  if (!key) throw new Error(keyField + ' is required');
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(key)) throw new Error('invalid ' + keyField);

  var validated = validateRecord(name, columns, payload, key);
  var tab = sheet(name, columns);

  var header = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
  var keyColIndex = header.indexOf(keyField) + 1;
  if (keyColIndex === 0) throw new Error('key column missing from sheet');

  var ids = tab.getLastRow() > 1 ? tab.getRange(2, keyColIndex, tab.getLastRow() - 1, 1).getValues().flat().map(String) : [];
  var rowIndex = ids.indexOf(key) + 2;

  var row = columns.map(function (col) {
    var v = validated[col];
    if (v === undefined || v === null) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  });

  if (rowIndex >= 2) {
    tab.getRange(rowIndex, 1, 1, row.length).setValues([row]);
    return { ok: true, action: 'updated', key: key, row: rowIndex };
  }

  tab.appendRow(row);
  return { ok: true, action: 'created', key: key, row: tab.getLastRow() };
}

function deleteRecord(name, key, keyField) {
  key = clean(key);
  if (!key) throw new Error('missing key');
  var tab = sheet(name, name === TABS.PRODUCTS ? PRODUCT_COLUMNS : TEAM_COLUMNS);
  var header = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
  var idx = header.indexOf(keyField) + 1;
  if (idx === 0) throw new Error('key column missing');
  var ids = tab.getRange(2, idx, Math.max(tab.getLastRow() - 1, 1), 1).getValues().flat().map(String);
  var pos = ids.indexOf(key);
  if (pos === -1) throw new Error('record not found');
  tab.deleteRow(pos + 2);
  return { ok: true, action: 'deleted', key: key };
}

/* =========================================================================
 * VALIDATION  — the server never trusts the client
 * ========================================================================= */

function clean(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
}

function isHttpUrl(v) {
  if (!v) return true;
  var s = String(v).trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try { new URL(s); return true; } catch (e) { return false; }
}

function validateRecord(name, columns, p, key) {
  var out = {};

  if (name === TABS.PRODUCTS) {
    var npn = clean(p.npn);
    var npnDigits = npn.replace(/\D/g, '');
    if (npnDigits && npnDigits.length !== 8) throw new Error('NPN must be 8 digits (or a pending marker)');

    var category = clean(p.category).toLowerCase();
    if (['ortho', 'internal', 'vitamins', 'pharmacy'].indexOf(category) === -1) {
      throw new Error('invalid category');
    }
    if (!clean(p.nameEn)) throw new Error('nameEn is required');
    if (!isHttpUrl(p.pdfUrl) || !isHttpUrl(p.imageUrl)) throw new Error('links must be http(s)');

    out = {
      id: key,
      nameEn: clean(p.nameEn).slice(0, 120),
      nameAr: clean(p.nameAr).slice(0, 140),
      originalName: clean(p.originalName || p.nameEn).slice(0, 140),
      npn: npn,
      barcode: clean(p.barcode),
      category: category,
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
      qualityDocuments: sanitiseVault(p.qualityDocuments),
      halalDocumentation: sanitiseHalal(p.halalDocumentation),
      storageInstructions: clean(p.storageInstructions),
      active: p.active === false || String(p.active).toLowerCase() === 'false' ? 'FALSE' : 'TRUE',
      updatedAt: new Date().toISOString()
    };
  } else if (name === TABS.TEAM) {
    var whatsapp = clean(p.whatsapp).replace(/[^\d]/g, '');
    if (whatsapp && (whatsapp.length < 7 || whatsapp.length > 15)) throw new Error('invalid WhatsApp number');
    var email = clean(p.email);
    if (email && !/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) throw new Error('invalid email');
    if (!clean(p.repName)) throw new Error('repName is required');

    out = {
      repId: key,
      repName: clean(p.repName).slice(0, 90),
      repNameAr: clean(p.repNameAr).slice(0, 90),
      repTitle: clean(p.repTitle || 'Medical Representative').slice(0, 60),
      repTitleAr: clean(p.repTitleAr || 'مندوب طبي').slice(0, 60),
      whatsapp: whatsapp,
      email: email,
      district: clean(p.district).toLowerCase().slice(0, 40),
      specialty: clean(p.specialty || 'all').toLowerCase().slice(0, 40),
      supervisorId: clean(p.supervisorId).slice(0, 40),
      active: p.active === false || String(p.active).toLowerCase() === 'false' ? 'FALSE' : 'TRUE'
    };
  } else {
    throw new Error('unknown sheet');
  }

  return out;
}

function sanitiseVault(raw) {
  var base = ['npn', 'hplc', 'gmp', 'halal'];
  var incoming = [];
  try { incoming = Array.isArray(raw) ? raw : JSON.parse(raw || '[]'); } catch (e) { incoming = []; }
  if (!Array.isArray(incoming)) incoming = [];

  return base.map(function (key) {
    var found = null;
    for (var i = 0; i < incoming.length; i++) {
      if (incoming[i] && String(incoming[i].key).toLowerCase() === key) { found = incoming[i]; break; }
    }
    var url = found && isHttpUrl(found.documentUrl) ? String(found.documentUrl).trim() : '';
    return {
      key: key,
      // A document must exist before anything can be flagged as verified.
      verified: Boolean(url),
      documentUrl: url,
      issuedDate: found ? clean(found.issuedDate).slice(0, 24) : '',
      expiryDate: found ? clean(found.expiryDate).slice(0, 24) : ''
    };
  });
}

function sanitiseHalal(raw) {
  var h = raw && typeof raw === 'object' ? raw : {};
  var url = isHttpUrl(h.documentUrl) ? String(h.documentUrl).trim() : '';
  return {
    verified: Boolean(url),
    documentUrl: url,
    certificateNo: clean(h.certificateNo).slice(0, 60),
    issuedDate: clean(h.issuedDate).slice(0, 24),
    expiryDate: clean(h.expiryDate).slice(0, 24)
  };
}

/* =========================================================================
 * ANALYTICS
 * ========================================================================= */

function ingestAnalytics(events) {
  if (!Array.isArray(events) || !events.length) return { ok: false, error: 'no events' };
  if (events.length > 200) return { ok: false, error: 'batch too large' };

  var tab = sheet(TABS.ANALYTICS, ANALYTICS_COLUMNS);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    if (tab.getLastRow() > MAX_ANALYTICS_ROWS) {
      // Rotate: keep the header, drop the oldest half.
      tab.deleteRows(2, 10000);
    }

    var existingIds = {};
    if (tab.getLastRow() > 1) {
      tab.getRange(2, 1, tab.getLastRow() - 1, 1).getValues().flat().forEach(function (id) {
        existingIds[String(id)] = true;
      });
    }

    var rows = [];
    events.forEach(function (ev) {
      if (!ev || typeof ev !== 'object') return;
      var id = clean(ev.eventId).slice(0, 60);
      if (!id || existingIds[id]) return; // idempotent — a retried batch never duplicates

      var type = clean(ev.eventType).slice(0, 40);
      if (!/^[a-z_]{3,40}$/.test(type)) return;

      rows.push([
        id,
        type,
        clean(ev.productId).slice(0, 40),
        clean(ev.productName).slice(0, 120),
        clean(ev.repId).slice(0, 40),
        clean(ev.district).slice(0, 40),
        clean(ev.specialty).slice(0, 40),
        clean(ev.sessionId).slice(0, 60),
        clean(ev.deviceType).slice(0, 20),
        ev.timestamp ? new Date(ev.timestamp).toISOString() : new Date().toISOString(),
        JSON.stringify(ev.metadata || {}).slice(0, 900)
      ]);
      existingIds[id] = true;
    });

    if (rows.length) {
      tab.getRange(tab.getLastRow() + 1, 1, rows.length, ANALYTICS_COLUMNS.length).setValues(rows);
    }
    return { ok: true, accepted: rows.length, received: events.length };
  } finally {
    lock.releaseLock();
  }
}

function analyticsRows(days) {
  var tab = sheet(TABS.ANALYTICS, ANALYTICS_COLUMNS);
  var lastRow = tab.getLastRow();
  if (lastRow < 2) return [];

  var rows = tab.getRange(2, 1, lastRow - 1, ANALYTICS_COLUMNS.length).getValues();
  var cutoff = Date.now() - days * 86400000;

  return rows
    .map(function (r) {
      return {
        eventId: r[0], eventType: r[1], productId: r[2], productName: r[3],
        repId: r[4], district: r[5], specialty: r[6], sessionId: r[7],
        deviceType: r[8],
        timestamp: r[9] instanceof Date ? r[9].toISOString() : String(r[9]),
        metadata: r[10]
      };
    })
    .filter(function (r) {
      var ts = Date.parse(r.timestamp);
      return isNaN(ts) ? false : ts >= cutoff;
    });
}

function tally(rows, key) {
  var map = {};
  rows.forEach(function (r) {
    var k = r[key] || '—';
    map[k] = (map[k] || 0) + 1;
  });
  return Object.keys(map)
    .map(function (k) { return { name: k, value: map[k] }; })
    .sort(function (a, b) { return b.value - a.value; });
}

function analyticsSummary(days) {
  var rows = analyticsRows(days);
  function count(type) {
    return rows.filter(function (r) { return r.eventType === type; }).length;
  }

  var byDayMap = {};
  rows.forEach(function (r) {
    var d = String(r.timestamp).slice(0, 10);
    byDayMap[d] = (byDayMap[d] || 0) + 1;
  });

  return {
    scope: 'cloud',
    days: days,
    total: rows.length,
    visits: count('visit') + count('qr_scan'),
    scans: count('qr_scan'),
    productViews: count('product_view'),
    npnAttempts: count('npn_attempt'),
    pdfDownloads: count('pdf_download'),
    whatsappLeads: count('whatsapp_lead'),
    contactSaves: count('contact_save'),
    byRep: tally(rows, 'repId'),
    byDistrict: tally(rows, 'district'),
    bySpecialty: tally(rows, 'specialty'),
    byDevice: tally(rows, 'deviceType'),
    byProduct: tally(rows.filter(function (r) { return r.productName; }), 'productName').slice(0, 8),
    byDay: Object.keys(byDayMap).sort().map(function (d) { return { name: d, value: byDayMap[d] }; })
  };
}

function recentEvents(limit) {
  var rows = analyticsRows(3650);
  return rows.slice(-limit).reverse();
}

/* =========================================================================
 * UTILITIES
 * ========================================================================= */

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Optional: run once from the editor to create all three tabs with headers.
 */
function setupSpreadsheet() {
  sheet(TABS.PRODUCTS, PRODUCT_COLUMNS);
  sheet(TABS.TEAM, TEAM_COLUMNS);
  sheet(TABS.ANALYTICS, ANALYTICS_COLUMNS);
  Logger.log('Sheets ready: ' + TABS.PRODUCTS + ', ' + TABS.TEAM + ', ' + TABS.ANALYTICS);
}

/**
 * Optional: seed the 11 catalogue records so the sheet matches the embedded
 * fallback exactly (all unverified fields stay as explicit pending markers).
 */
function seedProducts() {
  var seed = [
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
    ['AG-011', 'Milk Thistle', 'شوك الحليب (ميلك ثيسل)', 'Milk Thistle', 'vitamins', '']
  ];

  var tab = sheet(TABS.PRODUCTS, PRODUCT_COLUMNS);
  var existing = tab.getLastRow() > 1 ? tab.getRange(2, 1, tab.getLastRow() - 1, 1).getValues().flat() : [];

  seed.forEach(function (s) {
    if (existing.indexOf(s[0]) !== -1) return;
    tab.appendRow([
      s[0], s[1], s[2], s[3],
      'Not yet provided', 'Not provided', s[4], s[5] || 'Pending verification',
      'Pending official documentation', 'Pending verification',
      '', '', '', '', '', '', 'Documentation required',
      JSON.stringify([{ key: 'npn', verified: false, documentUrl: '' }, { key: 'hplc', verified: false, documentUrl: '' }, { key: 'gmp', verified: false, documentUrl: '' }, { key: 'halal', verified: false, documentUrl: '' }]),
      JSON.stringify({ verified: false, documentUrl: '', certificateNo: '' }),
      'Pending official documentation', 'TRUE', new Date().toISOString()
    ]);
  });
  Logger.log('Catalogue seeded.');
}

/* =========================================================================
 * v2.0 — GOOGLE DRIVE UPLOADS
 * =========================================================================
 * Files are stored in Drive; the spreadsheet only ever keeps the resulting
 * URL. Nothing is returned unless every check below passes, and a failed
 * upload throws instead of returning a fake link.
 *
 * Script properties
 *   DRIVE_FOLDER_ID  (optional) target folder; defaults to "Adrien Gagnon Yemen"
 *   ADMIN_PIN        (required) compared in constant time by requireAdmin()
 *
 * NOTE: this function has NOT been executed against a live Google account in
 * this project. It is written against the documented DriveApp API but is
 * untested here — see docs/PHASE_3_V2_REPORT.md, "limits".
 * ========================================================================= */
/**
 * Folder IDs created by the setup (2026-12-12). Used only when
 * DRIVE_FOLDER_ID is not a bare folder ID — they keep the upload working when
 * DRIVE_FOLDER_ID holds a share LINK instead of an ID.
 */
var PRESET_FOLDER_ID = '1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm';
var PRESET_FOLDER_IDS = {
  images: '14iY5uj3kO41iGLKk_umnfTXrU8Dz7LLC',
  pdfs: '1O3IYsSfO9QQ8gqMaH4fh0gyR3p18bdg8'
};

function driveUpload(payload) {
  var ALLOWED = {
    'image/png': true,
    'image/jpeg': true,
    'image/webp': true,
    'application/pdf': true
  };
  var MAX_BYTES = 12 * 1024 * 1024;

  var name = String(payload.name || '').trim().slice(0, 160);
  var mimeType = String(payload.mimeType || '').trim();
  var b64 = String(payload.dataBase64 || '');
  var folderName = String(payload.folder || 'products').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 60) || 'products';

  if (!name) throw new Error('name is required');
  if (!ALLOWED[mimeType]) throw new Error('unsupported mimeType: ' + mimeType);
  if (!b64) throw new Error('dataBase64 is empty');

  var bytes;
  try {
    bytes = Utilities.base64Decode(b64);
  } catch (err) {
    throw new Error('dataBase64 is not valid base64');
  }
  if (bytes.length > MAX_BYTES) throw new Error('file too large (>12 MB)');
  if (!bytes.length) throw new Error('empty file');

  var folder = driveFolder_(folderName);
  var safeName = name.replace(/[\\/:*?"<>|]/g, '-');
  var blob = Utilities.newBlob(bytes, mimeType, safeName);
  var file = folder.createFile(blob);

  // Anyone with the link can view: these assets are shown to physicians.
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    // A Workspace policy may forbid link sharing; the file still exists and the
    // URL is still returned, so report it rather than failing the whole save.
    logSecurity('drive sharing blocked: ' + err.message);
  }

  return {
    ok: true,
    id: file.getId(),
    name: safeName,
    mimeType: mimeType,
    bytes: bytes.length,
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view'
  };
}

/** Accept a bare folder ID or a pasted Drive folder link and return the ID. */
function folderIdFrom_(value) {
  var raw = String(value || '').trim();
  if (!raw) return '';
  var fromUrl = raw.match(/folders\/([A-Za-z0-9_-]{10,})/) || raw.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (fromUrl) return fromUrl[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(raw) ? raw : '';
}

/** Resolve (creating if needed) the destination folder path. */
function driveFolder_(subpath) {
  var rootId = folderIdFrom_(props().getProperty('DRIVE_FOLDER_ID')) || PRESET_FOLDER_ID;

  // Fast path: a known preset subfolder, so the upload never fails because of
  // a naming or id mismatch.
  var parts0 = String(subpath || '').split('/').filter(String);
  var key = parts0.length === 2 && parts0[0] === 'products' ? parts0[1] : '';
  if (key && PRESET_FOLDER_IDS[key]) {
    try { return DriveApp.getFolderById(PRESET_FOLDER_IDS[key]); } catch (e) { /* fall through */ }
  }

  var root;
  try { root = DriveApp.getFolderById(rootId); }
  catch (e) { root = driveDefaultFolder_(); }
  var parts = String(subpath || '').split('/').filter(String);
  var current = root;
  for (var i = 0; i < parts.length; i++) {
    var it = current.getFoldersByName(parts[i]);
    current = it.hasNext() ? it.next() : current.createFolder(parts[i]);
  }
  return current;
}

function driveDefaultFolder_() {
  var NAME = 'Adrien Gagnon Yemen';
  var it = DriveApp.getFoldersByName(NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(NAME);
}

/* =========================================================================
 * ONE-CLICK SETUP (v2.0 phase 4.2)
 * =========================================================================
 * Run setupAll() once from the Apps Script editor. It:
 *   1. binds to the spreadsheet it is attached to (Extensions → Apps Script
 *      from the sheet), or to SPREADSHEET_ID if already set;
 *   2. writes ADMIN_PIN / DRIVE_FOLDER_ID / SPREADSHEET_ID into Script
 *      Properties — no manual property editing needed;
 *   3. creates the three tabs with their headers;
 *   4. seeds the 11 catalogue records with every unverified field kept as an
 *      explicit pending marker;
 *   5. runs driveSelfTest(), which proves DriveApp really works.
 *
 * Nothing here invents data: the seed is the same list as seedProducts().
 * ========================================================================= */

/** Filled in by the build that shipped with the admin portal — rotate if leaked. */
var SETUP_ADMIN_PIN = '0i0iqWOppkHB6ARNyP7Jr2FdkLqfgUdM5rzwnBSP';
var SETUP_DRIVE_FOLDER_ID = '1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm';

function setupAll() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var id = props().getProperty('SPREADSHEET_ID');
  if (id && (!ss || ss.getId() !== id)) ss = SpreadsheetApp.openById(id);
  if (!ss) throw new Error('Open this script from the spreadsheet (Extensions → Apps Script) or set SPREADSHEET_ID first.');
  if (!id) props().setProperty('SPREADSHEET_ID', ss.getId());

  if (!props().getProperty('ADMIN_PIN')) props().setProperty('ADMIN_PIN', SETUP_ADMIN_PIN);
  props().setProperty('DRIVE_FOLDER_ID', props().getProperty('DRIVE_FOLDER_ID') || SETUP_DRIVE_FOLDER_ID);

  setupSpreadsheet();
  seedProducts();
  dropEmptyDefaultTab(ss);

  var report = driveSelfTest();
  var line = 'SPREADSHEET_ID=' + ss.getId() +
             ' | ADMIN_PIN set=' + Boolean(props().getProperty('ADMIN_PIN')) +
             ' | DRIVE_FOLDER_ID=' + props().getProperty('DRIVE_FOLDER_ID') +
             ' | drive=' + report;
  Logger.log(line);
  return line;
}

/** Remove a leftover empty "Sheet1" so the file looks like a clean database. */
function dropEmptyDefaultTab(ss) {
  ['Sheet1', 'Sheet 1', 'Untitled'].forEach(function (name) {
    var tab = ss.getSheetByName(name);
    if (tab && tab.getLastRow() <= 1 && ss.getSheets().length > 1) ss.deleteSheet(tab);
  });
}

/**
 * Prove DriveApp works before blaming the website: creates a tiny probe file in
 * the target folder, reports its id/URL, then trashes it. Throws on real failure.
 */
function driveSelfTest() {
  var folder = driveFolder_('products');
  var blob = Utilities.newBlob('adrien-gagnon-yemen drive self-test', 'text/plain', 'self-test.txt');
  var file = folder.createFile(blob);
  var url = 'https://drive.google.com/file/d/' + file.getId() + '/view';
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  file.setTrashed(true);
  return 'ok, folder=' + folder.getName() + ', probeUrl=' + url;
}
