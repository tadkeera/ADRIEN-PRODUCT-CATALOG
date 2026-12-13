/* =========================================================================
   TIER 1 + TIER 2 data layer.
   Render immediately from embedded data → merge cached data → fetch cloud.

   Rules enforced here:
   • Valid local data is NEVER replaced by an invalid cloud response.
   • Records are validated field-by-field; unknown columns are ignored.
   • Duplicate ids are collapsed deterministically (last write wins by
     updatedAt, then by source priority).
   • Every record keeps a `_source` marker so the UI can be honest.
   ========================================================================= */

import { CONFIG, Settings } from '../config.js';
import { FALLBACK_PRODUCTS, PENDING, PRODUCT_COLUMNS } from './fallback-products.js';
import { FALLBACK_TEAM, TEAM_COLUMNS } from './fallback-team.js';
import { readLS, writeLS, csvToObjects, isOnline } from '../core/utils.js';
import { state, emit } from '../core/store.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

const CACHE_KEY = () => CONFIG.storage.cache;

export const VALID_CATEGORIES = ['ortho', 'internal', 'vitamins', 'pharmacy'];

/* ------------------------------------------------------------------ */
/* Schema helpers                                                     */
/* ------------------------------------------------------------------ */

export function emptyVault() {
  return [
    { key: 'npn', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'hplc', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'gmp', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'halal', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
  ];
}

export function newProduct(partial = {}) {
  return {
    id: '',
    nameEn: '', nameAr: '', originalName: '',
    npn: PENDING.npn, barcode: PENDING.barcode,
    category: 'vitamins', packSize: PENDING.pack,
    dosage: PENDING.dosage, composition: PENDING.composition,
    imageUrl: '', pdfUrl: '',
    physicianNotesEn: '', physicianNotesAr: '',
    pharmacistNotesEn: '', pharmacistNotesAr: '',
    clinicalEvidence: PENDING.evidence,
    qualityDocuments: emptyVault(),
    halalDocumentation: { verified: false, documentUrl: '', certificateNo: '', issuedDate: '', expiryDate: '' },
    storageInstructions: PENDING.storage,
    presentationScriptEn: '', presentationScriptAr: '',
    active: true,
    updatedAt: new Date().toISOString(),
    ...partial,
  };
}

const truthy = (v) => /^(true|1|yes|y|نعم)$/i.test(String(v ?? '').trim());

/** Public, safe URL check (http/https only) — protects against javascript: URLs. */
export function safeUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(String(raw).trim());
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    return u.toString();
  } catch {
    // Relative asset paths are not absolute URLs, and `new URL()` throws on
    // them. They are the app's own bundled files, so an explicit allow-list is
    // safe: anything with a scheme (javascript:, data:, //host) is still
    // rejected before we get here.
    const value = String(raw).trim();
    if (/^\.?\/?assets\/[A-Za-z0-9._\/-]+$/.test(value) && !value.includes('..')) return value;
    return '';
  }
}

/** Product images may also be a locally-stored data URL (uploaded offline). */
export function safeImageUrl(raw) {
  if (!raw) return '';
  const value = String(raw).trim();
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)) return value;
  return safeUrl(value);
}

/** Parse the JSON-ish document columns that come from a spreadsheet. */
function parseVault(raw, fallback) {
  if (!raw) return fallback;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) {
      // Normalise: accept both objects and [key,url] pairs.
      const byKey = new Map();
      parsed.forEach((entry) => {
        if (Array.isArray(entry) && entry.length >= 1) {
          byKey.set(String(entry[0]).toLowerCase(), { key: String(entry[0]).toLowerCase(), documentUrl: entry[1] || '', verified: Boolean(entry[1]) });
        } else if (entry && entry.key) {
          byKey.set(String(entry.key).toLowerCase(), { ...entry });
        }
      });
      const merged = emptyVault().map((base) => ({ ...base, ...(byKey.get(base.key) || {}) }));
      // Any extra keys present in the sheet survive too.
      byKey.forEach((v, k) => {
        if (!merged.some((m) => m.key === k)) merged.push({ ...v, key: k });
      });
      return merged;
    }
    if (parsed && typeof parsed === 'object') {
      return emptyVault().map((base) => ({ ...base, ...(parsed[base.key] || {}) }));
    }
  } catch {
    /* malformed JSON → keep the safe default */
  }
  return fallback;
}

/**
 * Validate + normalise one raw product record.
 * Returns null when the record cannot be trusted (no id / no name).
 */
export function validateProduct(raw, { source = 'cloud' } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id ?? '').trim();
  const nameEn = String(raw.nameEn ?? '').trim();
  if (!id || !/^[A-Za-z0-9._-]{2,32}$/.test(id)) return null;
  if (!nameEn || nameEn.length > 120) return null;

  const category = String(raw.category || '').trim().toLowerCase();
  const base = newProduct();

  const out = {
    ...base,
    id,
    nameEn,
    nameAr: String(raw.nameAr || '').trim().slice(0, 140),
    originalName: String(raw.originalName || nameEn).trim().slice(0, 140),
    npn: String(raw.npn || PENDING.npn).trim(),
    barcode: String(raw.barcode || PENDING.barcode).trim(),
    category: VALID_CATEGORIES.includes(category) ? category : 'vitamins',
    packSize: String(raw.packSize || PENDING.pack).trim().slice(0, 60),
    dosage: String(raw.dosage || PENDING.dosage).trim(),
    composition: String(raw.composition || PENDING.composition).trim(),
    imageUrl: safeImageUrl(raw.imageUrl),
    // Gallery: main image first. Sanitised exactly like imageUrl and capped so a
    // malformed sheet cell cannot blow up localStorage.
    gallery: (Array.isArray(raw.gallery) ? raw.gallery : String(raw.gallery || '').split('|'))
      .map((g) => safeImageUrl(g)).filter(Boolean).slice(0, 6),
    pdfUrl: safeUrl(raw.pdfUrl),
    physicianNotesEn: String(raw.physicianNotesEn || '').trim(),
    physicianNotesAr: String(raw.physicianNotesAr || '').trim(),
    pharmacistNotesEn: String(raw.pharmacistNotesEn || '').trim(),
    pharmacistNotesAr: String(raw.pharmacistNotesAr || '').trim(),
    clinicalEvidence: String(raw.clinicalEvidence || '').trim(),
    qualityDocuments: parseVault(raw.qualityDocuments, emptyVault()),
    halalDocumentation: (() => {
      const h = raw.halalDocumentation;
      if (h && typeof h === 'object' && !Array.isArray(h)) {
        return { verified: truthy(h.verified) && Boolean(safeUrl(h.documentUrl)), certificateNo: String(h.certificateNo || ''), documentUrl: safeUrl(h.documentUrl), issuedDate: String(h.issuedDate || ''), expiryDate: String(h.expiryDate || '') };
      }
      return { ...base.halalDocumentation };
    })(),
    storageInstructions: String(raw.storageInstructions || PENDING.storage).trim(),
    presentationScriptEn: String(raw.presentationScriptEn || '').trim(),
    presentationScriptAr: String(raw.presentationScriptAr || '').trim(),
    active: raw.active === undefined || raw.active === '' ? true : truthy(raw.active),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
    _source: source,
  };

  // A certification can only be "verified" when a document URL exists.
  out.qualityDocuments = out.qualityDocuments.map((doc) => {
    const verified = Boolean(doc.verified) && Boolean(safeUrl(doc.documentUrl));
    return { ...doc, verified, documentUrl: safeUrl(doc.documentUrl) };
  });

  return out;
}

export function validateTeamMember(raw, { source = 'cloud' } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const repId = String(raw.repId ?? '').trim();
  const repName = String(raw.repName ?? '').trim();
  if (!repId || !/^[A-Za-z0-9._-]{2,40}$/.test(repId)) return null;
  if (!repName) return null;

  return {
    repId,
    repName: repName.slice(0, 90),
    repNameAr: String(raw.repNameAr || '').trim().slice(0, 90),
    repTitle: String(raw.repTitle || 'Medical Representative').trim().slice(0, 60),
    repTitleAr: String(raw.repTitleAr || 'مندوب طبي').trim().slice(0, 60),
    whatsapp: String(raw.whatsapp || '').replace(/[^\d]/g, '').slice(0, 15),
    email: /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(String(raw.email || '')) ? String(raw.email).trim() : '',
    district: String(raw.district || '').trim().toLowerCase(),
    specialty: String(raw.specialty || 'all').trim().toLowerCase(),
    supervisorId: String(raw.supervisorId || '').trim(),
    active: raw.active === undefined || raw.active === '' ? true : truthy(raw.active),
    isSupervisor: truthy(raw.isSupervisor) || /^SUP/i.test(repId),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
    _source: source,
  };
}

/**
 * Collapse duplicates deterministically.
 *
 * Priority (highest first):
 *   local-edit  — an administrator edited this record on this device
 *   cloud       — an authoritative row from the Google Sheet
 *   cache       — the last cloud snapshot we managed to fetch
 *   embedded    — the compiled-in fallback (always present, never newest)
 *
 * Within the same priority, the record with the newer `updatedAt` wins.
 * `_source` is implicit for the embedded defaults, so they rank lowest by
 * definition — this is what stops a stale fallback from hiding live data.
 */
const SOURCE_RANK = { 'local-edit': 3, cloud: 2, cache: 1, embedded: 0 };

function rank(record) {
  return SOURCE_RANK[record?._source] ?? SOURCE_RANK.embedded;
}

function dedupe(records, key = 'id') {
  const map = new Map();
  records.forEach((r) => {
    if (!r) return;
    const existing = map.get(r[key]);
    if (!existing) { map.set(r[key], r); return; }
    const rankDelta = rank(r) - rank(existing);
    if (rankDelta > 0) { map.set(r[key], r); return; }
    if (rankDelta < 0) return;
    const a = Date.parse(existing.updatedAt || 0) || 0;
    const b = Date.parse(r.updatedAt || 0) || 0;
    if (b >= a) map.set(r[key], r);
  });
  return [...map.values()];
}

/* ------------------------------------------------------------------ */
/* Local overrides (management edits made offline)                     */
/* ------------------------------------------------------------------ */

function cache() {
  const c = readLS(CACHE_KEY(), {});
  return c && typeof c === 'object' ? c : {};
}

export function localOverrides() {
  const c = cache();
  return {
    products: Array.isArray(c.productOverrides) ? c.productOverrides : [],
    team: Array.isArray(c.teamOverrides) ? c.teamOverrides : [],
  };
}

export function saveProductOverride(product) {
  const c = cache();
  const list = Array.isArray(c.productOverrides) ? c.productOverrides.filter((p) => p.id !== product.id) : [];
  list.push({ ...product, updatedAt: new Date().toISOString(), _source: 'local-edit' });
  c.productOverrides = list;
  writeLS(CACHE_KEY(), c);
  // Keep the in-memory working set in step with storage so the catalogue and the
  // admin table never disagree right after a save.
  loadLocalData();
  emit();
}

/**
 * Remove a product from THIS DEVICE's working set.
 *
 * The id is written to `cache.deletedProducts`. `loadLocalData()` filters every
 * source (embedded, cache, cloud, local edits) through that list, so a delete
 * survives a reload and also hides a cloud row that still exists in the Sheet.
 *
 * Deliberately NOT a "delete from the Sheet" call: removing a row server-side is
 * an explicit, separate operation (see settings-tab → destructive actions) so an
 * offline delete can never silently wipe shared data.
 */
export function deleteProductOverride(id) {
  const c = cache();
  const list = Array.isArray(c.deletedProducts) ? c.deletedProducts : [];
  if (!list.includes(id)) list.push(id);
  c.deletedProducts = list;
  c.productOverrides = Array.isArray(c.productOverrides) ? c.productOverrides.filter((p) => p.id !== id) : [];
  writeLS(CACHE_KEY(), c);
  loadLocalData();
  emit();
}

/** Undo a local delete. */
export function restoreProductOverride(id) {
  const c = cache();
  c.deletedProducts = Array.isArray(c.deletedProducts) ? c.deletedProducts.filter((x) => x !== id) : [];
  writeLS(CACHE_KEY(), c);
  loadLocalData();
  emit();
}

/** Ids hidden on this device — used by the admin table to show a "removed" state. */
export function locallyDeletedIds() {
  return Array.isArray(cache().deletedProducts) ? cache().deletedProducts.slice() : [];
}

export function saveTeamOverride(member) {
  const c = cache();
  const list = Array.isArray(c.teamOverrides) ? c.teamOverrides.filter((m) => m.repId !== member.repId) : [];
  list.push({ ...member, updatedAt: new Date().toISOString(), _source: 'local-edit' });
  c.teamOverrides = list;
  writeLS(CACHE_KEY(), c);
  loadLocalData();
  emit();
}

/** Hide a contact on this device (same non-destructive pattern as products). */
export function deleteTeamOverride(repId) {
  const c = cache();
  const list = Array.isArray(c.deletedProducts) ? c.deletedProducts : [];
  if (!list.includes(repId)) list.push(repId);
  c.deletedProducts = list;
  c.teamOverrides = Array.isArray(c.teamOverrides) ? c.teamOverrides.filter((m) => m.repId !== repId) : [];
  writeLS(CACHE_KEY(), c);
  loadLocalData();
  emit();
}

export function restoreTeamOverride(repId) {
  const c = cache();
  c.deletedProducts = Array.isArray(c.deletedProducts) ? c.deletedProducts.filter((x) => x !== repId) : [];
  writeLS(CACHE_KEY(), c);
  loadLocalData();
  emit();
}

function saveCloudSnapshot(products, team) {
  const c = cache();
  c.products = products;
  c.team = team;
  c.fetchedAt = new Date().toISOString();
  writeLS(CACHE_KEY(), c);
}

export function lastFetchedAt() {
  return cache().fetchedAt || '';
}

/* ------------------------------------------------------------------ */
/* Public loaders                                                      */
/* ------------------------------------------------------------------ */

/**
 * Build the effective datasets synchronously from what we already have:
 * embedded fallback → cached cloud snapshot → local edits (highest priority).
 */
export function loadLocalData() {
  const c = cache();
  const cachedProducts = Array.isArray(c.products) ? c.products.map((p) => validateProduct(p, { source: 'cache' })).filter(Boolean) : [];
  const cachedTeam = Array.isArray(c.team) ? c.team.map((t) => validateTeamMember(t, { source: 'cache' })).filter(Boolean) : [];

  const edits = localOverrides();
  const editedProducts = edits.products.map((p) => validateProduct(p, { source: 'local-edit' })).filter(Boolean);
  const editedTeam = edits.team.map((t) => validateTeamMember(t, { source: 'local-edit' })).filter(Boolean);

  const deleted = new Set(Array.isArray(c.deletedProducts) ? c.deletedProducts : []);
  const products = dedupe([...FALLBACK_PRODUCTS, ...cachedProducts, ...editedProducts])
    .filter((p) => !deleted.has(p.id));
  const team = dedupe([...FALLBACK_TEAM, ...cachedTeam, ...editedTeam], 'repId')
    .filter((t) => !deleted.has(t.repId));

  state.products = products;
  state.team = team;
  state.dataSource = cachedProducts.length ? 'cache' : 'embedded';
  return { products, team };
}

/** Fetch + validate cloud CSVs, then merge. Never destructive on failure. */
export async function syncCloud({ silent = false } = {}) {
  const { productsCsv, teamCsv } = Settings.all().endpoints;
  if (!productsCsv && !teamCsv) {
    state.syncState = 'not-configured';
    if (!silent) emit();
    return { ok: false, reason: 'not-configured' };
  }
  if (!isOnline()) {
    state.syncState = 'offline';
    if (!silent) emit();
    return { ok: false, reason: 'offline' };
  }

  state.syncState = 'syncing';
  if (!silent) emit();

  const results = { products: null, team: null, errors: [] };

  const fetchCsv = async (url, validator, keyLabel) => {
    const safe = safeUrl(url);
    if (!safe) { results.errors.push(`${keyLabel}: invalid URL`); return null; }
    const res = await fetch(safe, { redirect: 'follow', cache: 'no-store' });
    if (!res.ok) throw new Error(`${keyLabel}: HTTP ${res.status}`);
    const text = await res.text();
    if (/^\s*</.test(text)) throw new Error(`${keyLabel}: received HTML, not CSV (is the sheet published?)`);
    const { objects, headers } = csvToObjects(text);
    return { objects, headers };
  };

  try {
    if (productsCsv) {
      const data = await fetchCsv(productsCsv, validateProduct, 'products');
      const valid = data.objects.map((o) => validateProduct(o, { source: 'cloud' })).filter(Boolean);
      // Guard: reject a suspiciously small payload (partial/broken sheet publish).
      if (valid.length === 0) results.errors.push('products: no valid rows — cloud response ignored');
      else if (valid.length < 3) results.errors.push(`products: only ${valid.length} valid rows — merged but flagged`);
      if (valid.length) results.products = valid;
    }
  } catch (err) {
    results.errors.push(String(err.message || err));
  }

  try {
    if (teamCsv) {
      const data = await fetchCsv(teamCsv, validateTeamMember, 'team');
      const valid = data.objects.map((o) => validateTeamMember(o, { source: 'cloud' })).filter(Boolean);
      if (valid.length === 0) results.errors.push('team: no valid rows — cloud response ignored');
      if (valid.length) results.team = valid;
    }
  } catch (err) {
    results.errors.push(String(err.message || err));
  }

  if (results.products || results.team) {
    saveCloudSnapshot(results.products || [], results.team || []);
    loadLocalData();
    state.syncState = 'synced';
  } else {
    state.syncState = 'failed';
  }

  emit();
  return { ok: state.syncState === 'synced', ...results };
}

/* ------------------------------------------------------------------ */
/* Lookups                                                            */
/* ------------------------------------------------------------------ */

export function activeProducts() {
  return state.products.filter((p) => p.active !== false);
}

export function productById(id) {
  return state.products.find((p) => p.id === id);
}

export function productByNpn(npn) {
  const digits = String(npn || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  return state.products.find((p) => String(p.npn || '').replace(/\D/g, '') === digits) || null;
}

export function productByBarcode(code) {
  const query = String(code || '').replace(/\D/g, '');
  if (!query) return null;

  // Normalise both sides so 12-digit UPC-A and 13-digit EAN-13 compare equal.
  const to13 = (v) => (v.length === 12 ? `0${v}` : v);
  const target = to13(query);

  return (
    state.products.find((p) => {
      const stored = String(p.barcode || '').replace(/\D/g, '');
      return stored && to13(stored) === target;
    }) || null
  );
}

/**
 * Resolve the representative for a route context.
 * Priority: explicit rep id → district+specialty → district → default → first active.
 * The repId is stable; the phone number is only ever looked up at call time.
 */
export function resolveRep({ repId, area, spec } = {}) {
  const team = state.team.filter((t) => t.active !== false && !t.isSupervisor);
  const byId = repId ? state.team.find((t) => t.repId === repId) : null;
  if (byId) return byId;

  if (area && spec) {
    const match = team.find((t) => t.district === area.toLowerCase() && t.specialty === spec.toLowerCase());
    if (match) return match;
  }
  if (area) {
    const match = team.find((t) => t.district === area.toLowerCase());
    if (match) return match;
  }
  const def = Settings.get('contacts.defaultRepId', CONFIG.contacts.defaultRepId);
  const defaultRep = team.find((t) => t.repId === def);
  if (defaultRep) return defaultRep;
  return team[0] || null;
}

export function resolveSupervisor(rep) {
  if (rep?.supervisorId) {
    const sup = state.team.find((t) => t.repId === rep.supervisorId);
    if (sup) return sup;
  }
  return state.team.find((t) => t.isSupervisor) || null;
}

export { PENDING, PRODUCT_COLUMNS, TEAM_COLUMNS };
