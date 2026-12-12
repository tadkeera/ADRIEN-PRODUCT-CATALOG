/* =========================================================================
   MODULE H — Management portal
   Three tabs: QR analytics · QR generator · Cloud & team settings.

   SECURITY NOTE (deliberate and visible in the UI):
   The PIN gate below is a LOCAL DEMONSTRATION gate. It is compiled into the
   client and is not a security boundary. Every privileged write is sent to
   Google Apps Script together with an administrator token that the SERVER
   compares to its own ADMIN_PIN Script Property. Nothing privileged is
   trusted because the browser said so.
   ========================================================================= */

import { CONFIG, Settings, normalizeWhatsapp } from '../../config.js';
import { el, fmtNumber, fmtDateTime, copyToClipboard, downloadBlob, refreshIcons } from '../../core/utils.js';
import { t } from '../../core/t.js';
import { state, setLang } from '../../core/store.js';
import { toast, openModal, field } from '../../core/ui.js';
import { localEvents, summarize, fetchCloudAnalytics, queueSize, flushQueue, clearLocalEvents, EVENT_TYPES } from '../../core/analytics.js';
import { activeProducts, saveProductOverride, saveTeamOverride, syncCloud, resolveRep } from '../../data/store.js';
import { CATEGORIES } from '../../data/fallback-products.js';
import { DISTRICTS, SPECIALTIES, FALLBACK_TEAM } from '../../data/fallback-team.js';
import { trackingUrl } from './qr.js';
import { renderAnalyticsTab } from './analytics-tab.js';
import { renderQrTab } from './qr-tab.js';
import { renderSettingsTab } from './settings-tab.js';

const root = () => document.getElementById('portal-root');

let unlocked = false;
let activeTab = 'analytics';

export function isPortalOpen() {
  return Boolean(root() && !root().hidden);
}

export function openPortal() {
  const host = root();
  if (!host) return;
  host.hidden = false;
  document.body.classList.add('no-scroll');
  if (!unlocked) renderGate();
  else renderShell();
}

export function closePortal() {
  const host = root();
  if (!host) return;
  host.hidden = true;
  host.innerHTML = '';
  document.body.classList.remove('no-scroll');
  if (location.hash === '#portal') history.replaceState(null, '', location.pathname + location.search);
}

/* ------------------------------- gate ---------------------------------- */

function renderGate() {
  const host = root();
  host.innerHTML = '';
  const portal = el('div', { class: 'portal' },
    portalBar(),
    el('div', { class: 'pin-gate' },
      el('div', { class: 'pin-card' },
        el('div', { class: 'lock' }, el('i', { 'data-lucide': 'lock' })),
        el('h2', { text: t('portal.pinTitle') }),
        el('p', { text: t('portal.pinHint') }),
        el('div', { class: 'alert', style: 'text-align:start;margin-bottom:16px' },
          el('i', { 'data-lucide': 'shield-alert' }),
          el('div', { text: state.lang === 'ar'
            ? 'بوابة تجريبية محلية: الرمز الافتراضي 1948. هذه ليست حماية أمنية حقيقية.'
            : 'Local demonstration gate: default PIN 1948. This is not real security — see the documentation.' }),
        ),
        (() => {
          const input = el('input', { class: 'pin-input', type: 'password', inputmode: 'numeric', maxlength: '8', placeholder: '••••', autocomplete: 'off', 'aria-label': t('portal.pinTitle') });
          const err = el('p', { style: 'color:var(--danger);font-size:12px;min-height:18px;margin:8px 0 0' });
          const submit = () => {
            const expected = Settings.get('admin.demoPin', '1948');
            if (String(input.value).trim() === String(expected)) {
              unlocked = true;
              renderShell();
            } else {
              err.textContent = t('portal.wrongPin');
              input.setAttribute('aria-invalid', 'true');
              input.select();
            }
          };
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
          const wrap = el('div', {},
            input,
            err,
            el('button', { class: 'btn btn-primary btn-block', style: 'margin-top:12px', type: 'button', onclick: submit },
              el('i', { 'data-lucide': 'unlock' }), el('span', { text: t('portal.unlock') })),
          );
          setTimeout(() => input.focus(), 120);
          return wrap;
        })(),
      ),
    ),
  );
  host.append(portal);
  refreshIcons(portal);
}

/* ------------------------------- shell --------------------------------- */

function portalBar() {
  return el('div', { class: 'portal-bar' },
    el('div', { class: 'wrap' },
      el('h1', { text: t('portal.title') }),
      el('span', { class: 'badge-demo', text: t('portal.demoBadge') }),
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn btn-ghost-light btn-xs', type: 'button', onclick: () => { unlocked = false; closePortal(); } },
        el('i', { 'data-lucide': 'lock' }), el('span', { text: t('portal.logout') })),
      el('button', { class: 'btn btn-ghost-light btn-xs', type: 'button', onclick: closePortal },
        el('i', { 'data-lucide': 'x' }), el('span', { text: t('common.close') })),
    ),
  );
}

function renderShell() {
  const host = root();
  host.innerHTML = '';
  const content = el('div', { class: 'wrap', style: 'padding-block:22px' });

  const tabs = el('div', { class: 'portal-tabs', style: 'margin-bottom:20px' },
    ...[['analytics', 'bar-chart-3', t('portal.tabs.analytics')],
        ['qr', 'qr-code', t('portal.tabs.qr')],
        ['settings', 'settings', t('portal.tabs.settings')]].map(([id, icon, label]) =>
      el('button', {
        type: 'button', 'data-tab': id, 'aria-pressed': String(activeTab === id),
        onclick: () => { activeTab = id; renderShell(); },
      }, el('i', { 'data-lucide': icon }), el('span', { text: label })),
    ),
  );

  host.append(el('div', { class: 'portal' }, portalBar(), el('div', { class: 'wrap', style: 'padding-top:16px' }, tabs), content));
  host.querySelector('.portal').append(content);

  if (activeTab === 'analytics') renderAnalyticsTab(content);
  else if (activeTab === 'qr') renderQrTab(content);
  else renderSettingsTab(content);

  refreshIcons(host);
}

/* ------------------------------- wiring -------------------------------- */

export function bindPortal() {
  document.getElementById('management-open')?.addEventListener('click', openPortal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPortalOpen() && !document.querySelector('.modal-backdrop.open')) closePortal();
  });
  if (location.hash === '#portal') openPortal();
}

export { renderShell, portalBar };
