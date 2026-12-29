// Возвращение после перерыва: 3 и больше дней без единой отметки. Спрашиваем один раз, что это было, и даём
// разобрать просроченное. Любой выбор можно отменить; ни один не возвращает серию.
// Решение хранится в profile.back: { from, to — дни перерыва; choice; open — карточка ещё на главной; at — когда
// выбрали; prev — прежнее to (для отмены); skip — разовые дела, которые решили не переносить }.
import { esc, key, parseKey, today, addDays, fmt, mins, plural } from './util.js';
import { S, save } from './store.js';
import { tripAt } from './trip.js';
import { dayOff, inTrip, dayLoad, hasMark, doneDays, beforeStart, setDayOff, dayProgress, itemState, counts, streakInfo } from './schedule.js';
import { toCheck, markRest, mark } from './daycheck.js';
import { dueText, dueDate, clash } from './tomorrow.js';
import { isOn } from './features.js';
import { season, badges } from './progress.js';
import { needsStart } from './start.js';
import { UI, on, catDot, toastUndo } from './ui.js';
import { ic } from './icons.js';

const MIN = 3, T = () => key(today());
const back = () => S.cfg.profile.back || null;
const blank = (o = {}) => ({ from: '', to: '', choice: '', open: false, at: '', prev: '', skip: [], ...o });
const nDays = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
const range = (a, b) => { const L = []; for (let d = parseKey(a); key(d) <= b; d = addDays(d, 1)) L.push(key(d)); return L; };

// Перерыв, о котором ещё не спрашивали: дни подряд до вчера включительно без отметок.
export function gapDays() {
  if (needsStart()) return [];
  const L = [], done = doneDays(), lim = (back() || {}).to || '';
  for (let d = addDays(today(), -1), i = 0; i < 730; i++, d = addDays(d, -1)) { const k = key(d); if (k <= lim || beforeStart(k) || inTrip(k) || hasMark(k, done)) break; L.unshift(k); }
  return L.length >= MIN ? L : [];
}
// Вернулись из отпуска: первые три дня после него. «Готово» убирает карточку (на этом устройстве).
const TRIP = 'wa3:trip-back';
export function tripEnd() {
  if (needsStart() || dayOff(T()) || inTrip(T())) return null; let seen = ''; try { seen = localStorage.getItem(TRIP) || ''; } catch (e) { /* нет хранилища */ }
  for (let i = 1; i <= 3; i++) { const x = tripAt(key(addDays(today(), -i))); if (x) return x.to > seen ? { ...x, trip: true, day: i, n: range(x.from, x.to).length } : null; }
  return null;
}
const span = () => { const g = gapDays(); if (g.length) return { from: g[0], to: g[g.length - 1], ask: true, n: g.length }; const t = tripEnd(); if (t) return t; const b = back(); return b && b.open ? { from: b.from, to: b.to, ask: false, n: range(b.from, b.to).length } : null; };
// Просроченные задачи и невыполненные разовые дела за перерыв.
export function leftovers(sp = span()) {
  if (!sp) return [];
  const c = S.cfg, t0 = T(), skip = new Set((back() || {}).skip || []), L = [];
  if (isOn('tasks')) c.tasks.forEach(t => { if (!t.done && !(t.plan && t.plan.date >= t0) && ((t.due && t.due < t0) || t.plan)) L.push({ kind: 'task', id: t.id, title: t.title, cat: t.cat, when: t.due && t.due < t0 ? dueText(t.due) : 'план на ' + dueDate(t.plan.date), d: t.due || t.plan.date }); });
  if (isOn('schedule')) c.events.forEach(e => { if (e.date >= sp.from && e.date <= sp.to && !skip.has(e.id) && counts(e) && !itemState(e.date, { kind: 'event', id: e.id })) L.push({ kind: 'event', id: e.id, title: e.title, cat: e.cat, when: dueDate(e.date) + (e.start ? ' ' + e.start : ''), d: e.date }); });
  return L.sort((a, b) => a.d.localeCompare(b.d));
}
const visible = () => { const sp = span(); if (!sp) return null; const L = leftovers(sp); return sp.ask || (sp.trip ? sp.day === 1 : back().at === T()) || L.length ? { sp, L } : null; };
// Что сейчас показано в карточке — чтобы не повторять это в «Срочно», «Не сделано» и «Отметить день».
export const shownIds = () => { const v = visible(); return new Set(v ? v.L.map(x => x.id) : []); };
export const isShown = () => !!visible();

const DONE = { rest: n => `Отмечено: отдых, ${nDays(n)}. В проценты не входит.`, sick: n => `Отмечено: болезнь, ${nDays(n)}. В проценты не входит.`, none: n => `${nDays(n)} — «нет данных». В проценты не входят, серия начнётся заново.`, keep: () => 'Продолжаем с сегодня. Прошлые дни не изменены.', mark: () => 'Отметьте, что помните. Остальные дни не изменятся.' };
function dayRows(sp) {
  const D = range(sp.from, sp.to).reverse(), N = 7;
  return (UI.backAll ? D : D.slice(0, N)).map(k => { const q = dayProgress(k), all = q.total && q.done === q.total;
    return `<div class="habit" data-d="${k}"><div class="grow"><div>${esc(fmt(parseKey(k), { weekday: 'short', day: 'numeric', month: 'long' }))}</div><div class="mu xs">${q.total ? `отмечено ${q.done} из ${q.total}` : 'нечего отмечать'}</div></div>${q.total && !all ? `<button class="btn sm ghost" data-a="back-day" data-d="${k}">Всё сделано</button>` : ''}<button class="btn sm" data-a="open-day" data-d="${k}">Открыть</button></div>`; }).join('')
    + (D.length > N && !UI.backAll ? `<button class="btn sm ghost" data-a="back-all">Ещё ${D.length - N}</button>` : '');
}
// Сначала — что осталось: идеальные дни, рекорд и значки перерыв не отнимает.
function kept_() {
  if (!isOn('challenge')) return 'Всё, что вы сделали раньше, на месте. Продолжим с сегодняшнего дня.';
  const si = season(), n = badges(si).filter(x => x.got).length, L = [si.perfect ? `${si.perfect} ${plural(si.perfect, 'идеальный день', 'идеальных дня', 'идеальных дней')}` : '', si.best ? `рекорд — ${nDays(si.best)} подряд` : '', n ? `${n} ${plural(n, 'значок', 'значка', 'значков')}` : ''].filter(Boolean);
  return L.length ? `Всё ваше осталось с вами: <b>${L.join(', ')}</b>. Вы уже это умеете — продолжим с сегодняшнего дня.` : 'Начать снова — уже шаг. Продолжим с сегодняшнего дня.';
}
export function comebackCard() {
  const v = visible(); if (!v) return '';
  const { sp, L } = v, b = back(), N = 4, lost = isOn('h-streak') ? streakInfo().lost : 0;
  const acts = id => [['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['drop', 'Снять с плана']].map(([m, n]) => `<button class="btn sm${id ? ' ghost' : ''}" data-a="back-left" data-m="${m}"${id ? ` data-v="${esc(id)}"` : ''}>${n}</button>`).join('');
  const st = sp.trip ? streakInfo() : null;
  const top = sp.trip ? `<div class="card-h"><h2>С возвращением из отпуска</h2><button class="btn sm" data-a="trip-back-ok">${ic('check')} Готово</button></div><div class="sm">${st.n ? `Серия ${nDays(st.n)} на месте. ${st.met ? 'И сегодня уже засчитан.' : 'Она продолжится, когда засчитаете сегодняшний день.'}` : 'Начните спокойно, с одного действия.'}${L.length ? '' : ' Ничего не накопилось.'}</div>`
    : sp.ask ? `<h2>${lost ? 'Срыв. Серия: 0' : 'С возвращением'}</h2>${lost ? `<div class="sm" style="margin-top:4px">Начните первый день сегодня. Было ${nDays(lost)} подряд.</div>` : ''}<div class="sm" style="margin-top:4px">${kept_()}</div>
      <button class="btn p big" data-a="back-set" data-v="keep">${lost ? 'Начать первый день' : 'Продолжить'}</button>
      ${UI.backMore ? '' : `<button class="btn sm ghost" data-a="back-more">Уточнить, что было эти ${nDays(sp.n)}</button>`}${UI.backMore ? `<div class="mu sm" style="margin-top:12px">Не было отметок ${nDays(sp.n)}. Что это было?</div><div class="bchoice"><button class="btn" data-a="back-set" data-v="mark">Отметить пропущенные дни</button><button class="btn" data-a="back-set" data-v="rest">Это был отдых</button><button class="btn" data-a="back-set" data-v="sick">Я болел</button><button class="btn" data-a="back-set" data-v="none">Не вёл записи</button></div>
      <div class="mu xs" style="margin-top:8px">Отдых, болезнь и дни без записей не входят в проценты. Серию вернуть нельзя — она растёт только от действий в сам день. Выбор можно отменить.</div>` : ''}`
    : `<div class="row between wrap" style="gap:10px"><span class="grow" style="flex-basis:220px">${esc(DONE[b.choice] ? DONE[b.choice](sp.n) : '')}</span><div class="row"><button class="btn sm ghost" data-a="back-undo">${ic('undo')} Отменить</button><button class="btn sm" data-a="back-close">${ic('check')} Готово</button></div></div>${b.choice === 'mark' ? `<div style="margin-top:8px">${dayRows(sp)}</div>` : ''}`;
  const left = L.length ? `<div class="prev-sec"><b>${sp.trip ? 'Накопилось' : 'Осталось с перерыва'}</b> <span class="mu sm">${L.length}</span>
      ${sp.trip && L.length > 1 ? `<button class="btn p big" data-a="back-left" data-m="spread">${ic('cal')} Разнести по дням</button><div class="mu xs" style="margin-top:6px">Не больше двух дел в день, важное — раньше. Можно отменить.</div>` : ''}
      ${L.length > 1 ? `<div class="row wrap uacts"><span class="mu xs">Для всех:</span>${acts('')}</div>` : ''}
      ${(UI.leftAll ? L : L.slice(0, N)).map(x => `<div class="bleft"><div class="row" style="gap:8px">${catDot(x.cat)}<span class="grow">${esc(x.title)}</span><span class="mu xs">${esc(x.when)}</span></div><div class="row wrap uacts">${acts(x.id)}</div></div>`).join('')}
      ${L.length > N && !UI.leftAll ? `<button class="btn sm ghost" style="margin-top:8px" data-a="left-all">Ещё ${L.length - N}</button>` : ''}
      <div class="mu xs" style="margin-top:8px">«Снять с плана»: задача останется в «Без плана» без прошедшего срока, разовое дело — в своём дне.</div></div>` : '';
  return `<div class="card" id="comeback">${top}${left}</div>`;
}

export function choose(v) {
  const g = gapDays(); if (!g.length || !DONE[v]) return;
  const old = blank(back() || {});
  if (v === 'rest' || v === 'sick' || v === 'none') g.forEach(k => setDayOff(k, v));
  const st = streakInfo(); if (S.cfg.run && st.lost) S.cfg.run.ack = st.lostAt; // о срыве уже сказано здесь
  S.cfg.profile.back = { from: g[0], to: g[g.length - 1], choice: v, open: true, at: T(), prev: old.to, skip: old.skip };
  save();
}
export function undoChoice() {
  const b = back(); if (!b || !b.open) return;
  range(b.from, b.to).forEach(k => { const d = S.cfg.log[k]; if (d && d.off && d.off === b.choice) delete d.off; });
  S.cfg.profile.back = blank({ to: b.prev, skip: b.skip }); save();
}
// Разнести по дням с сегодняшнего (или с from): не больше PER на день, важное — раньше. Дни отдыха и перегруженные пропускаются.
// Возвращает { id: день }.
const PER = 2;
export function spreadDays(L, from = today()) {
  const pr = x => (x.kind === 'event' ? 2 : (S.cfg.tasks.find(t => t.id === x.id) || {}).priority || 2), out = {}; let d = from, n = 0, tries = 0;
  [...L].sort((a, b) => pr(a) - pr(b) || a.d.localeCompare(b.d)).forEach(x => {
    if (n >= PER) { d = addDays(d, 1); n = 0; }
    while (tries < 60 && (dayOff(key(d)) || inTrip(key(d)) || dayLoad(key(d)).over)) { d = addDays(d, 1); n = 0; tries++; }
    out[x.id] = key(d); n++;
  });
  return out;
}
// Перенести или снять с плана одно (id) или всё; возвращает функцию отмены.
function resolve(m, id = '') {
  const c = S.cfg, t0 = T(), one = m === 'today' ? t0 : key(addDays(today(), 1)), L = leftovers().filter(x => !id || x.id === id), plan = m === 'spread' ? spreadDays(L) : null; let last = plan ? t0 : one;
  const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes(), was = [], prev = back() ? [...back().skip] : []; let warn = '';
  L.forEach(x => {
    const day = plan ? plan[x.id] : one; if (day > last) last = day;
    const o = c[x.kind === 'task' ? 'tasks' : 'events'].find(y => y.id === x.id); was.push([x.kind, x.id, JSON.stringify(x.kind === 'task' ? { plan: o.plan, due: o.due } : { date: o.date, start: o.start, end: o.end })]);
    if (m === 'drop') { if (x.kind === 'task') { o.plan = null; if (o.due && o.due < t0) o.due = ''; } else { c.profile.back = blank(back() || {}); c.profile.back.skip = [...c.profile.back.skip, o.id].slice(-200); } return; }
    // Сегодня — в то же время, если оно ещё не прошло; иначе без времени.
    const gone = s => day === t0 && s && mins(s) <= nowM;
    if (x.kind === 'task') { const s = o.plan ? o.plan.start : ''; o.plan = { date: day, start: gone(s) ? '' : s }; } else { o.date = day; if (gone(o.start)) o.start = o.end = ''; }
    // Разносим сами — значит, без накладок: время занято — ставим без времени.
    const busy = clash(day, o, x.kind); if (plan && busy) { if (x.kind === 'task') o.plan.start = ''; else o.start = o.end = ''; } else warn = warn || busy;
  });
  save();
  const undo = () => { was.forEach(([k, i, j]) => { const o = S.cfg[k === 'task' ? 'tasks' : 'events'].find(y => y.id === i); if (o) Object.assign(o, JSON.parse(j)); }); if (back()) back().skip = prev; save(); };
  return { n: L.length, first: L[0], undo, warn, last };
}
const redraw = () => UI.render();
on({
  'back-set': el => { choose(el.dataset.v); UI.backAll = false; UI.backMore = false; redraw(); },
  'back-more': () => { UI.backMore = true; redraw(); },
  'back-undo': () => { undoChoice(); redraw(); },
  'back-close': () => { const b = back(); if (b) { b.open = false; save(); } redraw(); },
  'trip-back-ok': () => { const x = tripEnd(); if (x) try { localStorage.setItem(TRIP, x.to); } catch (e) { /* нет хранилища */ } redraw(); },
  'back-all': () => { UI.backAll = true; redraw(); },
  'left-all': () => { UI.leftAll = true; redraw(); },
  'back-day': el => {
    const k = el.dataset.d, r = toCheck(k), did = markRest(k, [...r.items.map(i => [i.kind, i.id]), ...r.habits.map(h => ['habit', h.id])]);
    save(); redraw(); toastUndo(`Отмечено сделанным: ${did.length}.`, () => { did.forEach(([kind, id]) => mark(k, kind, id, 1)); // повторное нажатие снимает отметку
      save(); }, 'ok');
  },
  'back-left': el => {
    const m = el.dataset.m, r = resolve(m, el.dataset.v); if (!r.n) return; redraw();
    const what = r.n === 1 ? `«${r.first.title}»` : `Дел: ${r.n}`;
    toastUndo(`${what} — ${m === 'today' ? 'на сегодня' : m === 'tomorrow' ? 'на завтра' : m === 'spread' ? `по дням, последнее — ${fmt(parseKey(r.last), { day: 'numeric', month: 'long' })}` : 'снято с плана'}.${r.warn ? ` Внимание: время уже занимает ${r.warn}.` : ''}`, r.undo, r.warn ? 'warn' : 'ok');
  }
});
