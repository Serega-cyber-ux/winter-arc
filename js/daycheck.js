// «Сейчас / Далее» и «Отметить день»: что идёт сейчас, что следующее и какие прошедшие дела ещё не отмечены.
import { esc, key, parseKey, today, addDays, fmt, mins, hhmm, toast } from './util.js';
import { S, save, dayLog, cat } from './store.js';
import { dayItems, itemState, itemRange, counts, dayHabits, dayOff, beforeStart, nextItem } from './schedule.js';
import { setTaskDone } from './recur.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { isShown } from './comeback.js';
import { UI, on, catDot, TICK } from './ui.js';
import { ic } from './icons.js';

const nowMin = d => d.getHours() * 60 + d.getMinutes();
const left = m => m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : '') : m + ' мин';

/* ---------- сейчас и далее ---------- */
// Идущее дело: началось и не закончилось (без времени конца — полчаса), не выполнено и не пропущено.
// Дело через полночь считается идущим и после полуночи (это дело вчерашнего дня). Из нескольких — начатое последним.
export function nowNext(now = new Date()) {
  const m = nowMin(now), T = key(now), Y = key(addDays(parseKey(T), -1)), run = [];
  [[Y, m + 1440], [T, m]].forEach(([k, at]) => dayItems(k).forEach(it => {
    if (!it.start || itemState(k, it) !== 0) return;
    const [s, e] = itemRange(it); if (s <= at && e > at) run.push({ ...it, k, from: at - s, left: e - at, len: e - s });
  }));
  const next = nextItem(T, m);
  return { cur: run.sort((a, b) => a.from - b.from)[0] || null, next: next && { ...next, k: T, wait: mins(next.start) - m } };
}
export function nowNextInner(now = new Date()) {
  const { cur, next } = nowNext(now);
  const row = (label, it, note, extra = '') => `<div class="nn"><div class="grow"><div class="mu xs">${label} · ${esc(note)}</div><div class="row" style="margin-top:3px">${catDot(it.cat)}<b class="grow">${esc(it.title)}</b><span class="tag">${esc(it.start)}${it.end ? '–' + esc(it.end) : ''}</span></div>${extra}</div>${it === cur && counts(it) ? `<button class="ck" data-a="tog-item" data-k="${it.kind}" data-v="${esc(it.id)}" data-d="${it.k}" aria-label="Не отмечено — нажмите: сделано"></button>` : ''}</div>`;
  return (cur ? row('Сейчас', cur, 'осталось ' + left(cur.left), `<div class="bar" style="margin-top:8px"><i style="width:${Math.round(cur.from / cur.len * 100)}%"></i></div>`) : '')
    + (next ? row('Далее', next, 'через ' + left(next.wait)) : '');
}
export function nowNextCard() {
  if (!isOn('h-next')) return '';
  const h = nowNextInner(); if (!h) return '';
  return `<div class="card nncard"><div id="nownext">${h}</div>${rmX('h-next')}</div>`;
}

/* ---------- отметить день ---------- */
// «✕» у привычки и задачи: у них нет отметки «пропущено», поэтому пункт только убирается из этой карточки (на этом устройстве).
const HKEY = 'wa3:check-hide';
function hidden(k) { try { const o = JSON.parse(localStorage.getItem(HKEY) || '{}'); return Array.isArray(o[k]) ? o[k] : []; } catch (e) { return []; } }
function setHidden(k, L) {
  try { const o = JSON.parse(localStorage.getItem(HKEY) || '{}'), from = key(addDays(today(), -2)); Object.keys(o).forEach(d => { if (d < from) delete o[d]; }); if (L.length) o[k] = L; else delete o[k]; localStorage.setItem(HKEY, JSON.stringify(o)); } catch (e) { /* нет хранилища */ }
}
// Что спросить за день: дела, которые уже закончились и не отмечены. Привычки и дела без времени — вечером
// (со времени «Итога дня», по умолчанию с 19:00) или когда день прошёл.
export function toCheck(k, now = new Date()) {
  const T = key(now), none = { k, items: [], habits: [] };
  if (k > T || dayOff(k) || beforeStart(k)) return none;
  const past = k < T, m = nowMin(now) + (past ? 1440 : 0), hid = hidden(k);
  const late = past || m >= mins(S.cfg.settings.notify.evening || '19:00');
  return {
    k,
    items: dayItems(k).filter(it => counts(it) && itemState(k, it) === 0 && !hid.includes(it.id) && (it.start ? itemRange(it)[1] <= m : late)),
    habits: late ? dayHabits(k).filter(h => !dayLog(k).h[h.id] && !hid.includes(h.id)) : []
  };
}
// Вчерашний день спрашивается до 14:00: вечером забыли — утром одно касание.
export function checkDays(now = new Date()) {
  const T = key(now), Y = key(addDays(parseKey(T), -1));
  return (now.getHours() < 14 ? [Y, T] : [T]).map(k => toCheck(k, now)).filter(r => r.items.length + r.habits.length);
}
// Отметка: s = 1 — сделано, 2 — пропущено. Такое же повторное нажатие снимает её.
export function mark(k, kind, id, s) {
  if (kind === 'habit') { const h = dayLog(k, true).h; if (h[id]) delete h[id]; else h[id] = 1; return; }
  if (kind === 'task') { const t = S.cfg.tasks.find(x => x.id === id); if (t) setTaskDone(t, !t.done); return; }
  const lg = dayLog(k, true); if (lg.s[id] === s) delete lg.s[id]; else lg.s[id] = s;
}
const isMarked = (k, kind, id) => kind === 'habit' ? !!dayLog(k).h[id] : kind === 'task' ? !!(S.cfg.tasks.find(x => x.id === id) || {}).done : !!dayLog(k).s[id];
// Отмечает «сделано» только то, что ещё не отмечено; возвращает отмеченное — для «Отменить».
export function markRest(k, list) {
  const did = list.filter(([kind, id]) => !isMarked(k, kind, id));
  did.forEach(([kind, id]) => mark(k, kind, id, 1));
  return did;
}
const all = r => [...r.items.map(i => [i.kind, i.id]), ...r.habits.map(h => ['habit', h.id])];
export function checkCard(now = new Date()) {
  if (!isOn('h-check')) return '';
  // Вчера входит в перерыв, о котором спрашивает карточка возвращения, — второй раз не спрашиваем.
  const back = isShown(), D = checkDays(now).filter(r => !back || r.k === key(now)), u = UI.checkUndo && UI.checkUndo.k >= key(addDays(parseKey(key(now)), now.getHours() < 14 ? -1 : 0)) ? UI.checkUndo : null;
  const undo = u ? `<div class="row between wrap" style="gap:10px"><span class="mu sm">${esc(u.text)}</span><button class="btn sm ghost" data-a="chk-undo">${ic('undo')} Отменить</button></div>` : '';
  if (!D.length) return u ? `<div class="card"><div class="row" style="margin-bottom:8px">${ic('check')}<b>Всё отмечено</b></div>${undo}</div>` : '';
  const T = key(now);
  const row = (k, kind, id, title, ct, when) => `<div class="habit">${catDot(ct)}<div class="grow"><div>${esc(title)}</div><div class="mu xs">${esc(when)}</div></div>
    <button class="ck no" data-a="chk" data-s="2" data-k="${kind}" data-v="${esc(id)}" data-d="${k}" aria-label="Не сделано: ${esc(title)}">✕</button><button class="ck yes" data-a="chk" data-s="1" data-k="${kind}" data-v="${esc(id)}" data-d="${k}" aria-label="Сделано: ${esc(title)}">${TICK}</button></div>`;
  return `<div class="card" id="daycheck">${D.map((r, i) => { const n = r.items.length + r.habits.length;
    return `<div class="card-h"${i ? ' style="margin-top:16px"' : ''}><div><h2>${r.k === T ? 'Отметить сегодня' : 'Отметить вчера'}</h2><div class="mu xs" style="margin-top:3px">${esc(fmt(parseKey(r.k), { weekday: 'long', day: 'numeric', month: 'long' }))} · без отметки: ${n}</div></div>${i ? '' : rmX('h-check')}</div>
    ${r.items.map(it => row(r.k, it.kind, it.id, it.title, it.cat, (it.start ? it.start + (it.end ? '–' + it.end : '') : 'весь день') + (it.kind === 'task' ? ' · задача' : ''))).join('')}${r.habits.map(h => row(r.k, 'habit', h.id, h.title, h.cat, 'привычка')).join('')}
    ${n > 1 ? `<button class="btn sm" style="margin-top:10px" data-a="chk-all" data-d="${r.k}">${ic('check')} Всё сделано (${n})</button>` : ''}`; }).join('')}${undo ? `<div style="margin-top:12px">${undo}</div>` : ''}</div>`;
}
on({
  'chk': el => {
    const { d: k, k: kind, v: id } = el.dataset, s = +el.dataset.s, was = hidden(k);
    if (s === 2 && (kind === 'habit' || kind === 'task')) { setHidden(k, [...was, id]); UI.checkUndo = { k, list: [], hid: was, text: 'Не сделано — убрано из списка' }; }
    else { mark(k, kind, id, s); UI.checkUndo = { k, list: [[kind, id, s]], hid: was, text: s === 1 ? 'Отмечено: сделано' : 'Отмечено: пропущено' }; save(); }
    UI.render();
  },
  'chk-all': el => {
    const k = el.dataset.d, list = markRest(k, all(toCheck(k)));
    UI.checkUndo = { k, list: list.map(x => [...x, 1]), hid: hidden(k), text: 'Отмечено сделанным: ' + list.length };
    save(); toast('Отмечено: ' + list.length, 'ok'); UI.render();
  },
  'chk-undo': () => {
    const u = UI.checkUndo; if (!u) return;
    u.list.forEach(([kind, id, s]) => { if (kind === 'habit' || kind === 'task' ? isMarked(u.k, kind, id) : dayLog(u.k).s[id] === s) mark(u.k, kind, id, s); });
    setHidden(u.k, u.hid); UI.checkUndo = null; save(); UI.render();
  }
});
