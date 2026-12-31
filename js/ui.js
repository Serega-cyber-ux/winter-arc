// Общее состояние интерфейса, реестр действий и переиспользуемые элементы.
import { $, esc, key, today, weekStart, WD_ORDER, WD_SHORT } from './util.js';
import { S, cat } from './store.js';
import { ic } from './icons.js';

export const UI = { tab: 'home', day: key(today()), weekOf: weekStart(today()), month: new Date(today().getFullYear(), today().getMonth(), 1), draft: null, pFiles: [], pText: '', pStyle: '', modal: null, render: () => {} };

// Реестр действий: data-a="имя" → обработчик(элемент, событие).
export const ACTIONS = {};
export const on = obj => Object.assign(ACTIONS, obj);

export const catDot = id => `<span class="dot" style="background:${esc(cat(id).color)}"></span>`;
// Галочка отметки: рисуется линией (css: .ck.draw).
export const TICK = '<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.7 4.7L19 7.5"/></svg>';
export const catOptions = sel => S.cfg.categories.map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
export const dayChips = (days, act, extra = '') => `<div class="dchips">${WD_ORDER.map(d => `<button type="button" class="${days.includes(d) ? 'on' : ''}" data-a="${act}" data-v="${d}" ${extra}>${WD_SHORT[d]}</button>`).join('')}</div>`;
export const head = (title, sub, right = '') => `<div class="top"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right ? `<div class="row wrap">${right}</div>` : ''}</div>`;
export const emptyBox = (icon, text, btn = '') => `<div class="empty">${ic(icon)}<div>${text}</div>${btn ? `<div style="margin-top:14px">${btn}</div>` : ''}</div>`;
export const sw = (id, checked, act) => `<label class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} data-c="${act}"><span></span></label>`;

// Уведомление с кнопкой «Отменить» (и, если нужно, ещё одной): живёт 8 секунд, отменяет только последнее действие.
export function toastUndo(text, undo, kind = '', extra = '') {
  UI.undo = undo;
  const box = $('#toasts'); if (!box) return;
  box.querySelectorAll('.toast.act').forEach(e => e.remove());
  const el = document.createElement('div');
  el.className = 'toast act ' + kind; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="grow">${esc(text)}</span><div class="row">${extra}<button class="btn sm" data-a="undo-last">${ic('undo')} Отменить</button></div>`;
  box.appendChild(el); setTimeout(() => el.remove(), 8000);
}

/* ---------- модальные окна ---------- */
// Случайно закрытое окно с набранным текстом не теряется: оно снимается с экрана целиком, и «Вернуть» ставит его обратно.
let sig0 = '', kept = null;
const signature = () => { const m = $('#modal .modal'); return m && m.querySelectorAll ? [...m.querySelectorAll('input,textarea,select')].map(e => e.type === 'checkbox' ? +e.checked : e.value).join('\u0001') + '|' + [...m.querySelectorAll('.dchips .on,#m-rems .on')].map(e => e.dataset.v).join() : ''; };
// Окно с data-auto сохраняет текст само — предупреждать не о чем.
const formOpen = () => !$('#modal [data-auto]') && !!($('#modal .modal .acts') && $('#modal .modal .in'));
export function dismissModal() {
  const ov = $('#modal .ov');
  if (!ov || !formOpen() || !(UI.formDirty || signature() !== sig0)) { closeModal(); return; }
  kept = { ov, modal: UI.modal, rem: UI.remTouched, drop: UI.remDropped, quick: UI.quick, why: UI.quickWhy };
  ov.remove(); closeModal();
  const box = $('#toasts'); if (!box) return;
  box.querySelectorAll('.toast.back').forEach(e => e.remove());
  const el = document.createElement('div'); el.className = 'toast act back'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="grow">Окно закрыто, введённое не сохранено.</span><div class="row"><button class="btn sm p" data-a="form-back">${ic('undo')} Вернуть</button></div>`;
  box.appendChild(el); setTimeout(() => el.remove(), 15000);
}
function restoreModal() {
  document.querySelectorAll('.toast.back').forEach(e => e.remove());
  if (!kept) return;
  const k = kept; kept = null;
  $('#modal').replaceChildren(k.ov); document.body.style.overflow = 'hidden';
  Object.assign(UI, { modal: k.modal, remTouched: k.rem, remDropped: k.drop, quick: k.quick, quickWhy: k.why, formDirty: true }); armBack();
}
// «Назад» телефона и браузера закрывает окно, а не приложение: пока окно открыто, в истории есть одна запасная запись.
let armed = false; try { armed = !!(history.state && history.state.wa); } catch (e) { /* нет истории */ }
function armBack() { if (armed) return; try { history.pushState({ wa: 1 }, ''); armed = true; } catch (e) { /* нет истории */ } }
try { window.addEventListener('popstate', e => { armed = !!(e.state && e.state.wa); if (!armed && $('#modal').innerHTML) dismissModal(); }); } catch (e) { /* нет окна */ }
export function openModal(html, wide = false) {
  $('#modal').innerHTML = `<div class="ov" data-a="close-ov"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.style.overflow = 'hidden';
  UI.formDirty = false; sig0 = ''; queueMicrotask(() => { sig0 = signature(); }); armBack();
  const old = $('#toasts .toast.back'); if (old) old.remove();
  const f = $('#modal [autofocus]') || $('#modal .in'); if (f && window.matchMedia('(pointer:fine)').matches) f.focus();
}
export function closeModal() { $('#modal').innerHTML = ''; document.body.style.overflow = ''; UI.modal = null; resetPage(); if (UI.stale) queueMicrotask(() => { if (UI.stale && !$('#modal').innerHTML) { UI.stale = false; UI.render(); } }); }
on({
  'close-ov': (el, e) => { if (e.target === el) dismissModal(); },
  // «Отмена» внизу формы — осознанное закрытие; крестик могли задеть случайно.
  'close': el => (el && el.closest && !el.closest('.acts') ? dismissModal() : closeModal()),
  'form-back': () => restoreModal()
});

/* ---------- видимая область и клавиатура ---------- */
// Окна занимают видимую часть экрана (--vvh, --vvt): когда открыта клавиатура, окно сжимается над ней,
// а кнопки «Сохранить» и «Отмена», закреплённые внизу окна, остаются видны.
const vv = typeof window !== 'undefined' ? window.visualViewport : null;
// Что прокручивается: на телефоне — только #main (навигация стоит отдельно), на широком экране — страница.
export const scroller = () => { const m = typeof document !== 'undefined' && document.getElementById && document.getElementById('main'); return m && typeof getComputedStyle === 'function' && /auto|scroll/.test(getComputedStyle(m).overflowY) ? m : (document.scrollingElement || document.documentElement); };
// iPhone после клавиатуры может оставить страницу сдвинутой — тогда под навигацией пустая полоса. Возвращаем на место.
const resetPage = () => { try { const f = document.activeElement; if (scroller() !== document.scrollingElement && (window.scrollY || window.scrollX) && !(f && /INPUT|TEXTAREA|SELECT/.test(f.tagName))) window.scrollTo(0, 0); } catch (e) {} };
// iPhone, экран «Домой»: после клавиатуры или системного окна iOS иногда оставляет окно короче экрана (873 из 932)
// и ниже него ничего не рисует. Страница занимает столько, сколько видно, а iOS просим пересчитать размер:
// на мгновение меняем viewport-fit. Не больше двух попыток подряд — если не помогло, панель всё равно видна целиком.
let tries = 0, busy = false;
function fitPage() {
  try {
    const f = document.activeElement, R = document.documentElement; if (busy || !R.classList.contains('pwa') || (f && /INPUT|TEXTAREA|SELECT/.test(f.tagName))) return;
    const h = Math.round(window.innerHeight), miss = window.screen.height - h; R.style.setProperty('--pageh', h + 'px');
    if (!navigator.standalone || h < window.innerWidth || miss <= 0 || miss > 150) { tries = 0; return; }
    if (tries >= 2) return; tries++; busy = true;
    const m = document.querySelector('meta[name=viewport]'), was = m.content; m.content = was.replace('viewport-fit=cover', 'viewport-fit=auto');
    setTimeout(() => { m.content = was; setTimeout(() => { busy = false; setVV(); }, 150); }, 60);
  } catch (e) { busy = false; }
}
const setVV = () => { try { const r = document.documentElement.style; r.setProperty('--vvh', Math.round(vv ? vv.height : innerHeight) + 'px'); r.setProperty('--vvt', Math.round(vv ? vv.offsetTop : 0) + 'px'); } catch (e) {} fitPage(); resetPage(); };
try { ['focusout', 'visibilitychange'].forEach(ev => document.addEventListener(ev, () => setTimeout(setVV, 60))); window.addEventListener('pageshow', setVV); window.addEventListener('orientationchange', () => setTimeout(setVV, 300)); } catch (e) {}
setVV();
// Приложение с экрана «Домой»: страница во весь экран (css: html.pwa), см. tests/navlayout.test.js.
try { document.documentElement.classList.toggle('pwa', !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches))); } catch (e) {}
setVV(); try { window.addEventListener('resize', setVV); } catch (e) {}
// После системного окна («Название темы», подтверждения) окно снова в фокусе — вернуть размеры и положение.
try { window.addEventListener('focus', () => setTimeout(setVV, 60)); } catch (e) {}
try { if (vv) { vv.addEventListener('resize', setVV); vv.addEventListener('scroll', setVV); } } catch (e) {}
// Поле в окне, получившее фокус, прокручивается в середину окна — его не закроют клавиатура и кнопки.
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('focusin', e => {
  const f = e.target; if (!f || !/INPUT|TEXTAREA|SELECT/.test(f.tagName) || !f.closest('#modal .modal')) return;
  if (window.matchMedia('(pointer:fine)').matches) return;
  setTimeout(() => { if (document.activeElement === f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 320);
});
