/* Small, dependency-free helpers shared by every module. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const esc = (str) =>
  String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function debounce(fn, wait = 220) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

export function safeJson(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function readLS(key, fallback) {
  try {
    return safeJson(localStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

export function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('[storage] write failed', key, err);
    return false;
  }
}

export function uid(prefix = 'evt') {
  const rand = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
  return `${prefix}_${rand.replace(/-/g, '').slice(0, 16)}`;
}

export function deviceType() {
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** Stable-ish session id so one visit is not counted as many. */
export function sessionId(storageKey) {
  let id = sessionStorage.getItem(storageKey);
  if (!id) {
    id = uid('ses');
    try { sessionStorage.setItem(storageKey, id); } catch { /* private mode */ }
  }
  return id;
}

/** Deterministic device id (used to distinguish this device's local analytics). */
export function deviceId(storageKey) {
  let id = localStorage.getItem(storageKey);
  if (!id) {
    id = uid('dev');
    try { localStorage.setItem(storageKey, id); } catch { /* ignore */ }
  }
  return id;
}

export const isOnline = () => navigator.onLine !== false;

export function fmtNumber(n) {
  const num = Number(n) || 0;
  return new Intl.NumberFormat(document.documentElement.lang === 'ar' ? 'ar-EG' : 'en-US').format(num);
}

export function fmtDateTime(iso, locale) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale || (document.documentElement.lang === 'ar' ? 'ar-YE' : 'en-GB'), {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

export function daysUntil(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86400000);
}

/** Very small, robust CSV parser (RFC 4180-ish, handles quotes + newlines). */
export function parseCsv(text) {
  if (typeof text !== 'string') return [];
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/** Convert CSV text into objects using the header row (case/space tolerant). */
export function csvToObjects(text) {
  const rows = parseCsv(text);
  if (rows.length < 1) return { objects: [], headers: [] };
  const headers = rows[0].map((h) => String(h).replace(/^\uFEFF/, '').trim());
  const objects = rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (r[i] ?? '').trim(); });
    return obj;
  });
  return { objects, headers };
}

export function slug(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();
}

export function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      resolve();
    } catch (err) { reject(err); }
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/** Refresh Lucide icons inside a given subtree (icons are rendered from data-lucide). */
export function refreshIcons(root = document) {
  if (window.lucide?.createIcons) {
    window.lucide.createIcons({ nameAttr: 'data-lucide', attrs: {}, root });
  }
}
