// Поиск по задачам, делам, привычкам, целям и дневнику. Целиком на устройстве: работает без интернета.
// Выключенные функции в поиск не попадают.
import { $, esc, key, parseKey, today, fmt } from './util.js';
import { S } from './store.js';
import { isOn } from './features.js';
import { repeatText } from './recur.js';
import { UI, on, ACTIONS, openModal, closeModal, catDot } from './ui.js';
import { ic } from './icons.js';

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
const day = k => { const d = parseKey(k); return fmt(d, { day: 'numeric', month: 'long', ...(d.getFullYear() === today().getFullYear() ? {} : { year: 'numeric' }) }); };
const MOOD = { mood: 'настроение', energy: 'энергия', sleep: 'сон', sleepH: 'часы сна' };

export function search(text) {
  const W = norm(text).split(/\s+/).filter(Boolean), c = S.cfg, T = key(today()); if (!W.length) return [];
  const hit = (...f) => { const s = norm(f.flat().join(' ')); return W.every(w => s.includes(w)); }, G = [];
  const add = (id, name, items) => { if (items.length) G.push({ id, name, items }); };
  if (isOn('tasks')) add('tasks', 'Задачи', c.tasks.filter(t => hit(t.title, (t.sub || []).map(x => x.t))).sort((a, b) => a.done - b.done || (b.doneAt || 0) - (a.doneAt || 0))
    .map(t => ({ v: t.id, title: t.title, cat: t.cat, sub: t.done ? 'выполнена' : t.plan ? day(t.plan.date) + (t.plan.start ? ', ' + t.plan.start : '') : t.due ? 'срок ' + day(t.due) : 'без плана' })));
  // Ближайшие дела — первыми, затем прошедшие от новых к старым.
  if (isOn('schedule')) add('schedule', 'Дела', [...c.events.filter(e => e.date >= T).sort((a, b) => a.date.localeCompare(b.date)).map(e => ['event', e]), ...c.schedule.map(e => ['sched', e]), ...c.events.filter(e => e.date < T).sort((a, b) => b.date.localeCompare(a.date)).map(e => ['event', e])].filter(([, e]) => hit(e.title, e.note))
    .map(([k, e]) => ({ v: e.id, k, title: e.title, cat: e.cat, sub: (k === 'event' ? day(e.date) : repeatText({ k: 'week', days: e.days })) + (e.start ? ', ' + e.start : '') })));
  if (isOn('habits')) add('habits', 'Привычки', c.habits.filter(h => hit(h.title)).map(h => ({ v: h.id, title: h.title, cat: h.cat, sub: '' })));
  if (isOn('goals')) add('goals', 'Цели', c.goals.filter(g => hit(g.title, g.note, (g.steps || []).map(s => s.t))).map(g => ({ v: g.id, title: g.title, cat: g.cat, sub: '' })));
  if (isOn('journal')) add('journal', 'Дневник', Object.keys(c.log).filter(k => (c.log[k].note || c.log[k].j) && hit(c.log[k].note, day(k), Object.keys(c.log[k].j || {}).map(f => MOOD[f]))).sort().reverse()
    .map(k => ({ v: k, title: c.log[k].note ? c.log[k].note.replace(/\s+/g, ' ').slice(0, 90) : 'Отметки самочувствия', cat: '', sub: day(k) })));
  return G;
}
const N = 6;
export function searchHtml(text) {
  if (!norm(text).trim()) return '<div class="mu sm" style="padding:10px 2px">Введите слово или его часть. Поиск работает без интернета.</div>';
  const G = search(text); if (!G.length) return '<div class="mu sm" style="padding:10px 2px">Ничего не нашлось.</div>';
  return G.map(g => { const all = (UI.sAll || []).includes(g.id), L = all ? g.items : g.items.slice(0, N);
    return `<div class="prev-sec"><b>${g.name}</b> <span class="mu sm">${g.items.length}</span>${L.map(x => `<button type="button" class="sres" data-a="s-open" data-g="${g.id}"${x.k ? ` data-k="${x.k}"` : ''} data-v="${esc(x.v)}">${x.cat ? catDot(x.cat) : ''}<span class="grow">${esc(x.title)}</span><span class="mu xs">${esc(x.sub)}</span></button>`).join('')}${g.items.length > L.length ? `<button type="button" class="btn sm ghost" style="margin-top:6px" data-a="s-all" data-g="${g.id}">Ещё ${g.items.length - L.length}</button>` : ''}</div>`; }).join('');
}
const show = () => { const o = $('#s-out'), i = $('#s-in'); if (o && i) o.innerHTML = searchHtml(i.value); };
on({
  'search': () => {
    UI.sAll = [];
    openModal(`<div class="card-h"><h2>Поиск</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <input class="in" id="s-in" type="search" maxlength="80" autocomplete="off" enterkeyhint="search" placeholder="Название, заметка, дата в дневнике" aria-label="Поиск" autofocus><div id="s-out" aria-live="polite">${searchHtml('')}</div>`);
    const i = $('#s-in'); if (i && i.focus) i.focus();
  },
  's-all': el => { UI.sAll = [...(UI.sAll || []), el.dataset.g]; show(); },
  's-open': el => {
    const { g, k, v } = el.dataset; closeModal();
    if (g === 'schedule') ACTIONS['edit-item']({ dataset: { k, v } });
    else if (g === 'journal') ACTIONS['open-day']({ dataset: { d: v } });
    else ACTIONS[{ tasks: 'edit-task', habits: 'edit-habit', goals: 'edit-goal' }[g]]({ dataset: { v } });
  }
});
document.addEventListener('input', e => { if (e.target && e.target.id === 's-in') { UI.sAll = []; show(); } });
