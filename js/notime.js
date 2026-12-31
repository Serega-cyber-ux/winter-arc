// Дело без времени: спросить до сохранения и не потерять после. Плюс «показать новое»: расписание само переходит к тому, что только что сохранили.
import { esc, key, today, addDays, parseKey, weekStart, daysText, fmt } from './util.js';
import { S } from './store.js';
import { isOn } from './features.js';
import { dayItems } from './schedule.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';

export const NT = 'Время не указано.', NT_WHY = 'Без времени дело будет в списке «Без времени» над расписанием, а не в самой сетке.';

/* ---------- список над сеткой расписания ---------- */
// Дела показанной недели без времени и задачи, которым не назначен день. Регулярное дело — одной строкой.
export function noTimeItems(w0 = UI.weekOf) {
  const L = [], ids = new Set();
  for (let i = 0; i < 7; i++) { const k = key(addDays(w0, i)); dayItems(k).forEach(x => { if (x.start || ids.has(x.id) || x.past || (x.kind === 'task' && x.ref.done)) return; ids.add(x.id); L.push({ kind: x.kind, id: x.id, title: x.title, k, days: x.kind === 'sched' ? x.ref.days : null }); }); }
  if (isOn('tasks')) S.cfg.tasks.forEach(t => { if (!t.done && !t.plan) L.push({ kind: 'task', id: t.id, title: t.title, k: '' }); });
  return L;
}
export function noTimeCard() {
  const L = noTimeItems(), N = 5; if (!L.length) return '';
  const when = x => (x.days ? daysText(x.days) : !x.k ? 'без дня' : x.k === key(today()) ? 'сегодня' : fmt(parseKey(x.k), { weekday: 'short', day: 'numeric', month: 'short' }));
  return `<div class="card" id="no-time"><div class="card-h"><h2>Без времени</h2><span class="mu sm">${L.length}</span></div>${(UI.ntAll ? L : L.slice(0, N)).map(x => `<div class="habit" data-nt="${esc(x.id)}"><div class="grow"><div>${esc(x.title)}</div><div class="mu xs">${esc(when(x))}</div></div><button class="btn sm" data-a="edit-item" data-k="${x.kind}" data-v="${esc(x.id)}">${ic('clock')} Время</button></div>`).join('')}${L.length > N ? `<button class="btn sm ghost" style="margin-top:8px" data-a="nt-all">${UI.ntAll ? 'Свернуть' : 'Ещё ' + (L.length - N)}</button>` : ''}<i id="no-time-end" hidden></i></div>`;
}
on({ 'nt-all': () => { UI.ntAll = !UI.ntAll; UI.render(); } });

/* ---------- показать только что сохранённое ---------- */
const dayOf = (kind, x) => {
  if (kind === 'event') return x.date;
  if (kind === 'task') return x.plan ? x.plan.date : '';
  const T = key(today()), k0 = x.from && x.from > T ? x.from : T; for (let i = 0; i < 7; i++) { const d = addDays(parseKey(k0), i); if (x.days.includes(d.getDay())) return key(d); } return '';
};
const flash = e => { e.classList.add('fresh'); setTimeout(() => e.classList.remove('fresh'), 1800); };
export function showNew(kind, x) {
  if (UI.tab !== 'schedule' || !x) { UI.render(); return; }
  const k = dayOf(kind, x); if (k) UI.weekOf = weekStart(parseKey(k));
  const start = kind === 'task' ? (x.plan || {}).start : x.start;
  if (!start) { const i = noTimeItems().findIndex(y => y.id === x.id); if (i >= 5) UI.ntAll = true; }
  UI.render();
  const all = q => [...document.querySelectorAll(q)];
  if (!start) { const r = all('#no-time [data-nt]').find(e => e.dataset.nt === x.id); if (r) { r.scrollIntoView({ block: 'center' }); flash(r); } return; }
  // У регулярного дела плашек несколько — нужна та, что в найденный день.
  const cols = all('#main .week .col'), heads = all('#main .week .wh'), col = cols[heads.findIndex(e => e.dataset.d === k)], e = col && [...col.querySelectorAll('.blk')].find(b => b.dataset.v === x.id);
  if (!e) return;
  const sc = document.getElementById('wscroll');
  if (sc) {
    const r = e.getBoundingClientRect(), q = sc.getBoundingClientRect(), hr = sc.querySelector('.hrs'), hd = sc.querySelector('.wh'), L = q.left + hr.offsetWidth, T = q.top + hd.offsetHeight;
    if (r.left < L - 2 || r.right > q.right + 2) sc.scrollLeft += r.left - L - 4;
    if (r.top < T || r.top + 40 > q.bottom) sc.scrollTop += r.top - T - 60;
  }
  const r = e.getBoundingClientRect(); if (r.top < 60 || r.top + 40 > innerHeight - 110) e.scrollIntoView({ block: 'center', inline: 'nearest' });
  flash(e);
}
