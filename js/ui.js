// Общее состояние интерфейса, реестр действий и переиспользуемые элементы.
import { $, esc, key, today, weekStart, WD_ORDER, WD_SHORT } from './util.js';
import { S, cat } from './store.js';
import { ic } from './icons.js';

export const UI = { tab: 'home', day: key(today()), weekOf: weekStart(today()), month: new Date(today().getFullYear(), today().getMonth(), 1), draft: null, pFiles: [], pText: '', pStyle: '', modal: null, render: () => {} };

// Реестр действий: data-a="имя" → обработчик(элемент, событие).
export const ACTIONS = {};
export const on = obj => Object.assign(ACTIONS, obj);

export const catDot = id => `<span class="dot" style="background:${esc(cat(id).color)}"></span>`;
export const catOptions = sel => S.cfg.categories.map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
export const dayChips = (days, act, extra = '') => `<div class="dchips">${WD_ORDER.map(d => `<button type="button" class="${days.includes(d) ? 'on' : ''}" data-a="${act}" data-v="${d}" ${extra}>${WD_SHORT[d]}</button>`).join('')}</div>`;
export const head = (title, sub, right = '') => `<div class="top"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right ? `<div class="row wrap">${right}</div>` : ''}</div>`;
export const emptyBox = (icon, text, btn = '') => `<div class="empty">${ic(icon)}<div>${text}</div>${btn ? `<div style="margin-top:14px">${btn}</div>` : ''}</div>`;
export const sw = (id, checked, act) => `<label class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} data-c="${act}"><span></span></label>`;

/* ---------- модальные окна ---------- */
export function openModal(html, wide = false) {
  $('#modal').innerHTML = `<div class="ov" data-a="close-ov"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.style.overflow = 'hidden';
  const f = $('#modal [autofocus]') || $('#modal .in'); if (f && window.matchMedia('(pointer:fine)').matches) f.focus();
}
export function closeModal() { $('#modal').innerHTML = ''; document.body.style.overflow = ''; UI.modal = null; }
on({
  'close-ov': (el, e) => { if (e.target === el) closeModal(); },
  'close': () => closeModal()
});
