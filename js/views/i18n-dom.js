/* Applies the dictionary to the static shell (data-i18n / data-i18n-html). */

import { state } from '../core/store.js';
import { t } from '../core/t.js';
import { $$ } from '../core/utils.js';

export function applyDomTranslations(root = document) {
  $$('[data-i18n]', root).forEach((node) => {
    const key = node.dataset.i18n;
    const value = t(key);
    if (value !== key) node.textContent = value;
  });

  $$('[data-i18n-html]', root).forEach((node) => {
    const key = node.dataset.i18nHtml;
    const value = t(key);
    if (value !== key) node.innerHTML = value;
  });

  $$('[data-i18n-placeholder]', root).forEach((node) => {
    const value = t(node.dataset.i18nPlaceholder);
    if (value) node.setAttribute('placeholder', value);
  });

  // Section heads are re-rendered dynamically, so re-apply their copy here too.
  const sectionCopy = [
    ['#catalog .kicker', 'catalog.kicker'],
    ['#catalog .section-head h2', 'catalog.title'],
    ['#catalog .section-head p', 'catalog.lead'],
    ['#scanner .kicker', 'scanner.kicker'],
    ['#scanner .section-head h2', 'scanner.title'],
    ['#scanner .section-head p', 'scanner.lead'],
    ['#team .kicker', 'team.kicker'],
    ['#team .section-head h2', 'team.title'],
    ['#team .section-head p', 'team.lead'],
  ];
  sectionCopy.forEach(([sel, key]) => {
    const node = document.querySelector(sel);
    const value = t(key);
    if (node && value !== key) node.textContent = value;
  });

  // Placeholders that live on inputs rather than data attributes.
  const map = [
    ['#catalog-search', 'catalog.searchPlaceholder'],
    ['#barcode-manual', 'scanner.manualBarcode'],
    ['#ocr-manual', 'scanner.manualNpn'],
  ];
  map.forEach(([sel, key]) => {
    const node = document.querySelector(sel);
    const value = t(key);
    if (node && value !== key) node.setAttribute('placeholder', value);
  });

  const search = document.querySelector('[data-catalog-search]');
  if (search) search.placeholder = t('catalog.searchPlaceholder');

  const counter = document.getElementById('npn-counter');
  if (counter && !document.getElementById('npn-input')?.value) counter.textContent = '0/8';

  document.title = state.lang === 'ar'
    ? 'أدريان غانيون كندا — الدليل السريري | اليمن'
    : 'Adrien Gagnon Canada — Yemen Clinical Formulary';
}
