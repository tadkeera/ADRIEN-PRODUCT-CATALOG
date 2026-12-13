/* =========================================================================
   ADRIEN GAGNON CANADA — YEMEN
   Central configuration. Everything operational lives here, never inline
   inside UI components.
   -------------------------------------------------------------------------
   Any value below can be overridden at runtime by an administrator through
   Management Portal → Cloud & Team Settings. Overrides are stored in
   localStorage under CONFIG.STORAGE.settings and merged over these defaults.
   ========================================================================= */

export const CONFIG = {
  brand: {
    nameEn: 'Adrien Gagnon Canada',
    nameAr: 'أدريان غانيون كندا',
    since: 1948,
    market: 'Yemen',
    taglineEn: 'Clinical Formulary & Smart NPN Verification Hub',
    taglineAr: 'الدليل السريري ومنصة التحقق الذكي من رخص NPN',
  },

  /* Where the app is publicly hosted (used for QR generation).
     Leave empty to auto-detect from window.location. */
  publicBaseUrl: '',

  /* ---------------------------------------------------------------------
     Cloud endpoints. Empty = not configured = local-only mode.
     --------------------------------------------------------------------- */
  endpoints: {
    productsCsv: '', // Google Sheets "Products" published CSV URL
    teamCsv: '',     // Google Sheets "Team_Contacts" published CSV URL
    gasApi: '',      // Google Apps Script Web App /exec URL
    driveFolderId: '1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm', // Drive folder "Adrien Gagnon Yemen" (created 2026-12-12)
  },

  /* ---------------------------------------------------------------------
     Website settings (section 6 of the admin portal).
     These are safe, content-only strings — never evaluated as HTML.
     --------------------------------------------------------------------- */
  site: {
    contactWhatsapp: '',   // general enquiries number, digits only
    contactEmail: '',
    notifyEmail: '',       // where the "new lead" notifications would go
    announcementEn: '',
    announcementAr: '',
    announcementActive: false,
    maintenanceMode: false,
    pdfEnabled: true,
  },

  /* ---------------------------------------------------------------------
     Health Canada. We only ever build the official LNHPD URL.
     --------------------------------------------------------------------- */
  healthCanada: {
    licenceUrl: 'https://health-products.canada.ca/lnhpd-bdpsnh/info?licence=',
    searchUrl: 'https://health-products.canada.ca/lnhpd-bdpsnh/',
    searchLabel: 'health-products.canada.ca/lnhpd-bdpsnh',
  },

  /* ---------------------------------------------------------------------
     Default routing targets. Real numbers are configured by management.
     `needsConfiguration` makes the UI show an honest "not configured"
     state instead of silently opening a wrong WhatsApp chat.
     --------------------------------------------------------------------- */
  contacts: {
    defaultRepId: 'REP-ADEN-01',
    defaultDistrict: 'aden',
    repWhatsapp: '',        // e.g. 967771234567 (no + and no leading 00)
    supervisorWhatsapp: '',
    supervisorNameEn: 'Scientific Supervisor',
    supervisorNameAr: 'المشرف العلمي',
  },

  /* ---------------------------------------------------------------------
     Management portal.
     The PIN gate below is a LOCAL DEMONSTRATION gate only: it hides the
     dashboard from casual visitors. It is NOT authentication. Real
     authorisation happens server-side in Code.gs (ADMIN_PIN Script
     Property) and every privileged write is rejected without it.
     --------------------------------------------------------------------- */
  admin: {
    demoPin: '1948',
    demoOnly: true,
    cloudTokenKey: 'ag.admin.token',
  },

  storage: {
    settings: 'ag.settings.v1',
    cache: 'ag.cache.v1',
    events: 'ag.events.v1',
    device: 'ag.device.v1',
    lang: 'ag.lang.v1',
    session: 'ag.session.v1',
    queue: 'ag.queue.v1',
  },

  analytics: {
    localEventCap: 800,
    cloudBatchSize: 25,
  },

  version: '2.0.0',
};

/* ------------------------------------------------------------------------- */
/* Runtime settings (defaults + administrator overrides)                      */
/* ------------------------------------------------------------------------- */

const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

function deepMerge(base, override) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!isPlainObject(override)) return out;
  for (const [k, v] of Object.entries(override)) {
    if (isPlainObject(v) && isPlainObject(base[k])) out[k] = deepMerge(base[k], v);
    else if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

export const Settings = {
  get overrides() {
    try {
      return JSON.parse(localStorage.getItem(CONFIG.storage.settings) || '{}');
    } catch {
      return {};
    }
  },

  /** Always read the live, merged configuration through this. */
  all() {
    return deepMerge(CONFIG, Settings.overrides);
  },

  get(path, fallback = '') {
    const value = path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), Settings.all());
    return value === undefined || value === null ? fallback : value;
  },

  save(partial) {
    const next = deepMerge(Settings.overrides, partial);
    try {
      localStorage.setItem(CONFIG.storage.settings, JSON.stringify(next));
    } catch (err) {
      console.warn('[settings] could not persist', err);
    }
    return next;
  },

  reset() {
    localStorage.removeItem(CONFIG.storage.settings);
  },

  /** True when cloud features have usable endpoints. */
  cloudConfigured() {
    const e = Settings.all().endpoints;
    return Boolean(e.productsCsv || e.teamCsv || e.gasApi);
  },

  gasConfigured() {
    return Boolean(Settings.get('endpoints.gasApi'));
  },

  publicBaseUrl() {
    const configured = Settings.get('publicBaseUrl');
    if (configured) return String(configured).replace(/\/+$/, '');
    return `${location.origin}${location.pathname.replace(/index\.html?$/, '').replace(/\/$/, '')}`;
  },
};

/* Normalise any human-entered phone number to WhatsApp international digits. */
export function normalizeWhatsapp(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d+]/g, '');
  digits = digits.replace(/^\+/, '');
  digits = digits.replace(/^00/, '');
  if (!/^\d{7,15}$/.test(digits)) return '';
  return digits;
}

export function isValidWhatsapp(raw) {
  return normalizeWhatsapp(raw).length > 0;
}
