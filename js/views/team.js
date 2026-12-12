/* Field team section: resolved from the central directory, with vCard + WhatsApp. */
import { el, refreshIcons } from '../core/utils.js';
import { t } from '../core/t.js';
import { state } from '../core/store.js';
import { activeTeam } from '../data/helpers.js';
import { saveContact } from '../modules/vcard.js';
import { openWhatsapp, target } from '../modules/whatsapp.js';
import { toast } from '../core/ui.js';
import { track, EVENT_TYPES } from '../core/analytics.js';

export function renderTeam() {
  const grid = document.getElementById('team-grid');
  if (!grid) return;
  const members = activeTeam();
  grid.innerHTML = '';

  if (!members.length) {
    grid.append(el('p', { style: 'color:var(--muted)', text: state.lang === 'ar' ? 'لم تُضف أي جهات اتصال بعد.' : 'No contacts have been added yet.' }));
    return;
  }

  members.forEach((member) => {
    const name = state.lang === 'ar' ? (member.repNameAr || member.repName) : member.repName;
    const title = state.lang === 'ar' ? (member.repTitleAr || member.repTitle) : member.repTitle;
    const isAssigned = member.repId === state.route.repId || member.repId === (state.assignedRepId || '');
    const tgt = target({ audience: member.isSupervisor ? 'supervisor' : 'rep' });

    const card = el('div', { class: 'module-card', style: isAssigned ? 'border-color:var(--forest-2);box-shadow:0 0 0 3px rgba(12,84,67,.08)' : '' },
      el('div', { class: 'module-icon' }, el('i', { 'data-lucide': member.isSupervisor ? 'graduation-cap' : 'user-round' })),
      el('h3', { text: name }),
      el('p', { text: title }),
      el('div', { class: 'pc-meta', style: 'margin-bottom:8px' },
        member.district ? el('span', { class: 'tag' }, el('i', { 'data-lucide': 'map-pin' }), el('span', { text: member.district })) : null,
        member.whatsapp
          ? el('span', { class: 'tag tag-ok' }, el('i', { 'data-lucide': 'phone' }), el('span', { dir: 'ltr', text: `+${member.whatsapp}` }))
          : el('span', { class: 'tag tag-pending', title: t('team.notConfiguredHint') }, el('i', { 'data-lucide': 'phone-off' }), el('span', { text: t('team.notConfigured') })),
        isAssigned ? el('span', { class: 'tag tag-teal' }, el('i', { 'data-lucide': 'check' }), el('span', { text: t('team.assignedTo') })) : null,
      ),
      el('div', { style: 'display:flex;gap:7px;flex-wrap:wrap;margin-top:auto;padding-top:10px' },
        el('button', {
          class: 'btn btn-wa btn-xs', type: 'button',
          onclick: () => {
            const res = openWhatsapp({ audience: member.isSupervisor ? 'supervisor' : 'rep' });
            if (!res.opened) { toast(t('team.notConfiguredHint'), { type: 'err' }); return; }
            track(EVENT_TYPES.WHATSAPP_LEAD, { metadata: { audience: member.isSupervisor ? 'supervisor' : 'rep', repId: member.repId, from: 'team' } });
          },
        }, el('i', { 'data-lucide': 'message-circle' }), el('span', { text: t('team.whatsapp') })),
        el('button', {
          class: 'btn btn-outline btn-xs', type: 'button',
          onclick: async () => {
            const res = await saveContact(member);
            if (res.via === 'cancelled') return;
            if (res.via === 'failed') { toast(t('vcard.failed'), { type: 'err' }); return; }
            track(EVENT_TYPES.CONTACT_SAVE, { metadata: { repId: member.repId, via: res.via } });
            toast(t('vcard.saved'), { type: 'ok' });
          },
        }, el('i', { 'data-lucide': 'user-plus' }), el('span', { text: t('team.saveContact') })),
      ),
    );
    grid.append(card);
  });

  refreshIcons(grid);
}
