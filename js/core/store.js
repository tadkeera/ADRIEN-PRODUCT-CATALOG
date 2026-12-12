/* =========================================================================
   Application state store: current language, persona, filters, route params.
   A single tiny observable so views can re-render without a framework.
   ========================================================================= */

import { CONFIG, Settings } from '../config.js';
import { readLS, writeLS } from './utils.js';

const listeners = new Set();

const url = new URL(location.href);
const params = url.searchParams;

export const state = {
  lang: (() => {
    const saved = readLS(CONFIG.storage.lang, null);
    if (saved === 'ar' || saved === 'en') return saved;
    return (navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  })(),
  persona: 'physician', // physician | pharmacist
  categoryFilter: 'all',
  query: '',
  products: [],
  team: [],
  /* Route context carried by QR codes and shared links. */
  route: {
    repId: (params.get('rep') || '').trim(),
    area: (params.get('area') || '').trim().toLowerCase(),
    spec: (params.get('spec') || '').trim().toLowerCase(),
  },
  dataSource: 'local',
  syncState: 'local',
  online: navigator.onLine !== false,
};

export function setState(patch, { silent = false } = {}) {
  Object.assign(state, patch);
  if (!silent) emit();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit() {
  listeners.forEach((fn) => {
    try { fn(state); } catch (err) { console.error('[store] listener failed', err); }
  });
}

export function setLang(lang) {
  state.lang = lang === 'ar' ? 'ar' : 'en';
  writeLS(CONFIG.storage.lang, state.lang);
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  emit();
}

export function isRtl() {
  return state.lang === 'ar';
}

/** Label helper: picks the right language for a bilingual field with fallback. */
export function pick(obj, base) {
  if (!obj) return '';
  const other = state.lang === 'ar' ? 'En' : 'Ar';
  const current = state.lang === 'ar' ? 'Ar' : 'En';
  return obj[`${base}${current}`] || obj[`${base}${other}`] || obj[base] || '';
}

export function trackingBase() {
  return Settings.publicBaseUrl();
}
