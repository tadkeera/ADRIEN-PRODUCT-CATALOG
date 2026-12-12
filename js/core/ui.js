/* Shared UI primitives: toasts, modal shell, focus trapping. */

import { el, refreshIcons, $ } from './utils.js';

/* ------------------------------- toasts -------------------------------- */

let stack;

export function toast(message, { type = 'info', timeout = 3800 } = {}) {
  if (!stack) {
    stack = el('div', { class: 'toast-stack', role: 'status', 'aria-live': 'polite' });
    document.body.append(stack);
  }
  const icon = type === 'err' ? 'alert-circle' : type === 'ok' ? 'check-circle' : 'info';
  const node = el('div', { class: `toast ${type === 'err' ? 'err' : type === 'ok' ? 'ok' : ''}` },
    el('i', { 'data-lucide': icon }),
    el('span', { text: message }),
  );
  stack.append(node);
  refreshIcons(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(8px)';
    setTimeout(() => node.remove(), 260);
  }, timeout);
}

/* -------------------------------- modal -------------------------------- */

let modalRoot;
let lastFocused;
let onCloseHook;

export function ensureModal() {
  if (modalRoot) return modalRoot;
  modalRoot = el('div', { class: 'modal-backdrop', id: 'modal-root', role: 'presentation' },
    el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title' }),
  );
  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (!modalRoot.classList.contains('open')) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') trapFocus(e);
  });
  document.body.append(modalRoot);
  return modalRoot;
}

function trapFocus(e) {
  const focusables = modalRoot.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/**
 * Open the shared modal with a full layout.
 * head: { title, subtitle }
 * body: Node | Node[]
 * foot: Node | Node[]
 */
export function openModal({ title, subtitle = '', body, foot = [], onClose = null, size = '' } = {}) {
  const root = ensureModal();
  const dialog = root.firstElementChild;
  dialog.style.width = size === 'wide' ? 'min(1080px, 100%)' : size === 'narrow' ? 'min(520px, 100%)' : '';

  dialog.innerHTML = '';
  const closeBtn = el('button', { class: 'modal-close', 'aria-label': 'Close', type: 'button', onclick: () => closeModal() },
    el('i', { 'data-lucide': 'x' }));

  const head = el('div', { class: 'modal-head' },
    el('div', { class: 'mh-text' },
      el('h2', { id: 'modal-title', text: title || '' }),
      subtitle ? el('div', { class: 'mh-sub', text: subtitle }) : null,
    ),
    closeBtn,
  );

  const bodyNode = el('div', { class: 'modal-body' });
  [body].flat().filter(Boolean).forEach((n) => bodyNode.append(n));

  const footNode = el('div', { class: 'modal-foot' });
  [foot].flat().filter(Boolean).forEach((n) => footNode.append(n));

  dialog.append(head, bodyNode);
  if (footNode.childElementCount) dialog.append(footNode);

  lastFocused = document.activeElement;
  onCloseHook = onClose;
  root.classList.add('open');
  document.body.classList.add('no-scroll');
  refreshIcons(dialog);
  setTimeout(() => {
    const focusable = dialog.querySelector('button, a, input');
    focusable?.focus({ preventScroll: true });
  }, 90);
  return { dialog, bodyNode, footNode };
}

export function closeModal() {
  if (!modalRoot) return;
  modalRoot.classList.remove('open');
  document.body.classList.remove('no-scroll');
  if (typeof onCloseHook === 'function') {
    try { onCloseHook(); } catch (err) { console.warn(err); }
    onCloseHook = null;
  }
  lastFocused?.focus?.({ preventScroll: true });
}

/* ------------------------------ skeletons ------------------------------ */

export function skeletonGrid(count = 6) {
  return el('div', { class: 'skeleton-grid', 'aria-hidden': 'true' },
    Array.from({ length: count }, () =>
      el('div', { class: 'sk-card' },
        el('div', { class: 'sk-visual sk-line' }),
        el('div', { class: 'sk-pad' },
          el('div', { class: 'sk-line', style: 'height:14px;width:78%' }),
          el('div', { class: 'sk-line', style: 'height:11px;width:52%' }),
          el('div', { class: 'sk-line', style: 'height:11px;width:40%' }),
        ),
      ),
    ),
  );
}

/* ------------------------------ form bits ------------------------------ */

export function field({ label, hint = '', input, full = false }) {
  return el('div', { class: `field ${full ? 'full' : ''}` },
    el('label', { text: label }),
    input,
    hint ? el('div', { class: 'fh', text: hint }) : null,
  );
}

export function textInput({ value = '', placeholder = '', type = 'text', name = '', dir, maxlength, required = false, inputmode } = {}) {
  return el('input', {
    type, value, placeholder, name,
    ...(dir ? { dir } : {}),
    ...(maxlength ? { maxlength } : {}),
    ...(required ? { required: 'required' } : {}),
    ...(inputmode ? { inputmode } : {}),
  });
}

export function selectInput({ options = [], value = '', name = '' } = {}) {
  const sel = el('select', { name });
  options.forEach((o) => sel.append(el('option', { value: o.value, selected: String(o.value) === String(value) ? 'selected' : null }, o.label)));
  return sel;
}

export function scrollToId(id) {
  const node = document.getElementById(id);
  if (!node) return;
  const headerH = $('.site-header')?.offsetHeight || 0;
  const y = node.getBoundingClientRect().top + window.scrollY - headerH - 8;
  window.scrollTo({ top: y, behavior: 'smooth' });
}
