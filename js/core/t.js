import { state } from './store.js';
import { translate } from './i18n.js';

/** Shorthand translator bound to the current language. */
export function t(key, vars) {
  return translate(state.lang || 'en', key, vars);
}

/** Pick the correct language variant of a bilingual field. */
export function bi(obj, base) {
  if (!obj) return '';
  if (state.lang === 'ar') return obj[`${base}Ar`] || obj[`${base}En`] || '';
  return obj[`${base}En`] || obj[`${base}Ar`] || '';
}
