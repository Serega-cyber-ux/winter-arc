// «На завтра» одним нажатием с отменой и блок «Срочно» на главной.
import { esc, key, parseKey, today, addDays, fmt, mins, plural, toast } from './util.js';
import { S, save, cat } from './store.js';
import { timedSpans, itemRange } from './schedule.js';
import { setTaskDone } from './recur.js';
import { shownIds } from './comeback.js';
import { isOn } from './features.js';
import { UI, on, toastUndo } from './ui.js';
import { ic } from './icons.js';

/* ---------- срок задачи словами ---------- */
export const dueDate = d => fmt(parseKey(d), { day: 'numeric', month: 'short' });
export function dueText(d) {
  const n = Math.round((parseKey(d) - today()) / 864e5);
  return n < 0 ? `просрочено ${-n} ${plural(-n, 'день', 'дня', 'дней')}` : n === 0 ? 'срок сегодня' : n === 1 ? 'срок завтра' : 'срок ' + dueDate(d);
}

/* ---------- перенос одного дела ---------- */
const TM = () => key(addDays(today(), 1));
const find = (kind, id) => S.cfg[kind === 'task' ? 'tasks' : 'events'].find(x => x.id === id);
const dateOf = (kind, x) => kind === 'task' ? (x.plan ? x.plan.date : '') : x.date;
// Что ещё стоит в дне k в это время (время дел, а не запас между ними); '' — свободно или время не указано.
export function clash(k, x, kind) {
  const start = kind === 'task' ? x.plan && x.plan.start : x.start; if (!start) return '';
  const [s, e] = kind === 'task' ? [mins(start), mins(start) + x.duration] : itemRange(x);
  const hit = timedSpans(k, x.id).find(y => s < Math.max(y.e, y.s + 15) && Math.max(e, s + 15) > y.s);
  return hit ? `«${hit.it.title}» (${hit.it.start}${hit.it.end ? '–' + hit.it.end : ''})` : '';
}
// Кнопка есть у невыполненных разовых дел и задач, которые ещё не стоят на завтра. Регулярные так не переносятся.
export const canMove = (kind, x, done) => (kind === 'task' || kind === 'event') && !!x && !done && dateOf(kind, x) !== TM();
export const moveBtn = (kind, id, cls = 'btn sm ghost') => `<button type="button" class="${cls}" data-a="move-tomorrow" data-k="${kind}" data-v="${esc(id)}">${ic('right')} На завтра</button>`;
function place(kind, x, date, keepTime = true) {
  const id = x.id, was = kind === 'task' ? (x.plan ? { ...x.plan } : null) : x.date;
  if (kind === 'task') x.plan = { date, start: keepTime && x.plan ? x.plan.start : '' }; else x.date = date;
  save();
  return () => { const y = find(kind, id); if (!y) return; if (kind === 'task') y.plan = was; else y.date = was; save(); };
}
export function moveTomorrow(kind, id) {
  const x = find(kind, id); if (!x) return null;
  const undo = place(kind, x, TM());
  return { undo, title: x.title, start: kind === 'task' ? x.plan.start : x.start, warn: clash(TM(), x, kind) };
}

/* ---------- «Срочно» ---------- */
// Просроченные и со сроком сегодня. Задача, которая уже стоит в плане на сегодня, видна там (с пометкой о сроке),
// а перенесённая на будущий день сегодня не торопит.
export function urgentTasks() {
  if (!isOn('tasks')) return [];
  const T = key(today());
  return S.cfg.tasks.filter(t => !t.done && t.due && t.due <= T && !(t.plan && t.plan.date >= T)).sort((a, b) => a.due.localeCompare(b.due) || a.priority - b.priority);
}
export function urgentCard() {
  const shown = shownIds(), L = urgentTasks().filter(t => !shown.has(t.id)), N = 3; if (!L.length) return '';
  const row = t => `<div class="item urg"><span class="bd" style="background:${esc(cat(t.cat).color)}"></span><div class="grow"><div data-a="edit-task" data-v="${esc(t.id)}" style="cursor:pointer"><span class="tt">${esc(t.title)}</span> <span class="tag warn">${esc(dueText(t.due))}</span></div>
    <div class="row wrap uacts"><button class="btn sm" data-a="move-today" data-v="${esc(t.id)}">Сегодня</button><button class="btn sm" data-a="move-tomorrow" data-k="task" data-v="${esc(t.id)}">Завтра</button><button class="btn sm" data-a="urgent-done" data-v="${esc(t.id)}">${ic('check')} Готово</button></div></div></div>`;
  const more = L.length - N;
  return `<div class="card" id="urgent"><div class="card-h"><h2>Срочно</h2><span class="mu sm">${L.length}</span></div><div class="items">${(UI.urgAll ? L : L.slice(0, N)).map(row).join('')}</div>${more > 0 ? `<button class="btn sm ghost" style="margin-top:8px" data-a="urgent-all">${UI.urgAll ? 'Свернуть' : `Ещё ${more}`}</button>` : ''}</div>`;
}

// Невыполненные задачи, которым не назначен день: раньше на главной от них оставалось одно число.
// Со сроком дальше недели (например, повтор раз в месяц) пока не показываем. Новые — выше старых.
export function looseTasks() {
  if (!isOn('tasks')) return [];
  const T = key(today()), W = key(addDays(today(), 7));
  return S.cfg.tasks.map((t, i) => ({ t, i })).filter(({ t }) => !t.done && !t.plan && (!t.due || (t.due > T && t.due <= W))).sort((a, b) => (a.t.due || '9').localeCompare(b.t.due || '9') || a.t.priority - b.t.priority || b.i - a.i).map(x => x.t);
}
export function looseCard() {
  const L = looseTasks(), N = 3; if (!L.length) return '';
  const row = t => `<div class="habit">${`<button class="ck" data-a="tog-task" data-v="${esc(t.id)}" aria-label="Сделано: ${esc(t.title)}"></button>`}<div class="grow" data-a="edit-task" data-v="${esc(t.id)}" style="cursor:pointer">${esc(t.title)}${t.due ? ` <span class="tag">${esc(dueText(t.due))}</span>` : ''}</div><button class="btn sm ghost" data-a="plan-today" data-v="${esc(t.id)}">На сегодня</button></div>`;
  return `<div class="card" id="nodate"><div class="card-h"><h2>Ждут своего дня</h2><span class="mu sm">${L.length}</span></div>${L.slice(0, N).map(row).join('')}${L.length > N ? `<button class="btn sm ghost" style="margin-top:8px" data-a="go" data-v="tasks">Ещё ${L.length - N}</button>` : ''}</div>`;
}

const redraw = () => { if (UI.refreshDay) UI.refreshDay(); UI.render(); };
on({
  'move-tomorrow': el => {
    const r = moveTomorrow(el.dataset.k, el.dataset.v); if (!r) return;
    redraw();
    toastUndo(`«${r.title}» — на завтра${r.start ? ' в ' + r.start : ''}.${r.warn ? ` Внимание: в это время уже ${r.warn}.` : ''}`, r.undo, r.warn ? 'warn' : 'ok');
  },
  'move-today': el => {
    const t = find('task', el.dataset.v); if (!t) return;
    const undo = place('task', t, key(today()), false); redraw(); toastUndo(`«${t.title}» — в плане на сегодня.`, undo, 'ok');
  },
  'urgent-done': el => {
    const t = find('task', el.dataset.v); if (!t) return;
    const n = setTaskDone(t, true), id = t.id; save(); redraw();
    toastUndo(`«${t.title}» — готово.${n ? ' Следующий раз: ' + dueDate(n.due || n.plan.date) + '.' : ''}`, () => { const y = find('task', id); if (y) { setTaskDone(y, false); save(); } }, 'ok');
  },
  'urgent-all': () => { UI.urgAll = !UI.urgAll; UI.render(); },
  'undo-last': () => { const f = UI.undo; UI.undo = null; const b = document.querySelector('#toasts .toast.act'); if (b) b.remove(); if (!f) return; f(); redraw(); toast('Отменено'); }
});
