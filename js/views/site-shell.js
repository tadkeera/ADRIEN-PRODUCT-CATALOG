/* =========================================================================
   SITE SHELL — the effects of admin "Website settings" on the public page.
   -------------------------------------------------------------------------
   Everything here reads the merged Settings (defaults + local overrides), so
   the admin portal and the public site can never disagree. Nothing is stored
   twice: the portal writes, this module renders.

   Honest by construction: an announcement is only shown when it is switched
   ON *and* has text; maintenance mode hides the site but always keeps the
   emergency door (management + language) reachable.
   ========================================================================= */

import { Settings } from '../config.js';
import { state } from '../core/store.js';
import { el } from '../core/utils.js';
import { t } from '../core/t.js';

const BAR_ID = 'site-announcement';

/* ------------------------------------------------------------------ */
/* Announcement banner                                                 */
/* ------------------------------------------------------------------ */

export function renderAnnouncement() {
  const site = Settings.get('site', {}) || {};
  const text = (state.lang === 'ar' ? site.announcementAr : site.announcementEn) || '';
  const show = site.announcementActive === true && String(text).trim() !== '';

  let bar = document.getElementById(BAR_ID);
  if (!show) { bar?.remove(); return; }

  if (!bar) {
    bar = el('div', { id: BAR_ID, class: 'site-announcement', role: 'status' });
    document.querySelector('.site-header')?.after(bar) || document.body.prepend(bar);
  }
  bar.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  bar.innerHTML = '';
  bar.append(
    el('i', { 'data-lucide': 'megaphone' }),
    el('span', { text: String(text).slice(0, 180) }),
  );
  window.lucide?.createIcons?.({ nodes: bar.querySelectorAll('[data-lucide]') });
}

/* ------------------------------------------------------------------ */
/* Maintenance mode                                                    */
/* ------------------------------------------------------------------ */

export function applyMaintenanceMode() {
  const on = Settings.get('site.maintenanceMode', false) === true;
  document.body.classList.toggle('is-maintenance', on);
  if (!on) {
    document.getElementById('maintenance-screen')?.remove();
    return;
  }
  if (document.getElementById('maintenance-screen')) return;

  const ar = state.lang === 'ar';
  const screen = el('div', { id: 'maintenance-screen', class: 'maintenance-screen', role: 'alertdialog', 'aria-modal': 'true' },
    el('div', { class: 'maintenance-card' },
      el('div', { class: 'maintenance-badge' }, el('i', { 'data-lucide': 'wrench' })),
      el('h2', { text: ar ? 'الموقع قيد الصيانة' : 'Scheduled maintenance' }),
      el('p', { class: 'maintenance-note', text: ar
        ? 'نجري تحديثاً على الكتالوج والبيانات. الصفحة تعود بعد قليل — شكراً لتفهّمك.'
        : 'We are updating the catalogue and its data. The site will be back shortly — thank you for your patience.' }),
      el('div', { class: 'maintenance-actions' },
        el('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => {
          // Always leave a door open: management still works while the site is closed.
          document.getElementById('management-open')?.click();
        } }, el('i', { 'data-lucide': 'lock' }), el('span', { text: t('footer.management') })),
        el('button', { class: 'btn btn-ghost-light btn-sm', type: 'button', onclick: () => location.reload() },
          el('i', { 'data-lucide': 'refresh-cw' }), el('span', { text: ar ? 'إعادة المحاولة' : 'Try again' })),
      ),
    ),
  );
  document.body.append(screen);
  window.lucide?.createIcons?.({ nodes: screen.querySelectorAll('[data-lucide]') });
}

/* ------------------------------------------------------------------ */
/* Apply everything                                                    */
/* ------------------------------------------------------------------ */

export function applySiteShell() {
  renderAnnouncement();
  applyMaintenanceMode();
}
