// Накопительный эффект: что сделано за всё время — по дням и по направлениям.
// Отметки прошлых дней лежат в cfg.log, сделанные задачи — в cfg.tasks. Когда сделанное убирают из списка,
// в cfg.gone остаётся короткая запись без названия: { id, dir, day } (day — только у задач). Поэтому итог не уменьшается.
import { S } from './store.js';
import { key, today, addDays, parseKey } from './util.js';
import { dirOf } from './schedule.js';

const dayOf = t => (t.done && +t.doneAt > 0 ? key(new Date(+t.doneAt)) : '');
const LISTS = ['schedule', 'events', 'habits', 'tasks'];
function state(c) {
  const m = new Map();
  LISTS.forEach(L => c[L].forEach(x => m.set(x.id, { dir: dirOf(x), day: L === 'tasks' ? dayOf(x) : '', task: L === 'tasks' })));
  return m;
}
let prev = null, prevCfg = null;
// При каждом сохранении: пропавшее из списков запоминается, вернувшееся («Отменить») забывается.
export function keepGone() {
  const c = S.cfg; if (!c) return; const cur = state(c), G = c.gone || (c.gone = []);
  if (prev && prevCfg === c) {
    const have = new Set(G.map(x => x.id));
    prev.forEach((x, id) => { if (!cur.has(id) && !have.has(id) && (x.task ? x.day : x.dir)) G.push({ id, dir: x.dir, ...(x.day ? { day: x.day } : {}) }); });
    if (G.some(x => cur.has(x.id))) c.gone = G.filter(x => !cur.has(x.id));
  }
  prev = cur; prevCfg = c;
}
// После «Удалить данные функции» удалённое запоминать не нужно.
export const forgetPrev = () => { prev = null; };

// Все сделанные действия: Map(день → { n, d: Map(направление → сколько) }). Один проход, без пересчёта прошлых дней.
export function doneByDay() {
  const c = S.cfg, T = key(today()), out = new Map(), dir = new Map((c.gone || []).map(x => [x.id, x.dir])), live = state(c);
  live.forEach((x, id) => dir.set(id, x.dir));
  const busy = new Set([...c.schedule, ...c.events].filter(x => x.type !== 'activity').map(x => x.id));
  const add = (k, id) => { if (!k || k > T) return; let d = out.get(k); if (!d) out.set(k, d = { n: 0, d: new Map() }); d.n++; const v = dir.get(id); if (v) d.d.set(v, (d.d.get(v) || 0) + 1); };
  Object.keys(c.log).forEach(k => { const l = c.log[k]; Object.keys(l.h || {}).forEach(id => add(k, id)); Object.keys(l.s || {}).forEach(id => { if (l.s[id] === 1 && !busy.has(id)) add(k, id); }); });
  live.forEach((x, id) => add(x.day, id));
  (c.gone || []).forEach(x => { if (x.day && !live.has(x.id)) add(x.day, x.id); });
  return out;
}
// Итог за период (границы входят; пустая граница — без ограничения): действия, активные дни, по направлениям.
export function totals(from = '', to = '', M = doneByDay()) {
  const r = { n: 0, days: 0, dirs: {} };
  M.forEach((x, k) => {
    if ((from && k < from) || (to && k > to)) return; r.n += x.n; r.days++;
    x.d.forEach((n, id) => { const d = r.dirs[id] || (r.dirs[id] = { n: 0, days: 0 }); d.n += n; d.days++; });
  });
  return r;
}
// Тот же день через год; 29 февраля — 28-е.
export function nextYear(k) { const [y, m, d] = k.split('-'); return `${+y + 1}-${m}-${m === '02' && d === '29' ? '28' : d}`; }
export const daysTo = k => Math.max(0, Math.round((parseKey(k) - today()) / 864e5));
export const before = (k, n) => key(addDays(parseKey(k), -n));
