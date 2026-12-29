// «Куда поставить?»: человек говорит, что хочет добавить, приложение смотрит на ближайшие 4 недели
// и предлагает до трёх мест в расписании с объяснением. Считается на устройстве; дела не двигает.
// Просьбу своими словами разбирает js/placetalk.js — тоже на устройстве, без сервера и ключей.
import { $, $$, esc, uid, key, today, addDays, parseKey, fmt, mins, hhmm, daysText, timesText, WD_ORDER } from './util.js';
import { S, save } from './store.js';
import { timedSpans, dayItems, itemState, counts, dayLoad, dayOff } from './schedule.js';
import { guessCat } from './parse.js';
import { understand } from './placetalk.js';
import { isOn } from './features.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { schedForm } from './forms.js';
import { ic } from './icons.js';

const DAYS = 28, STEP = 15, LAST = 60, LONG = 240; // LAST — свободный конец дня, LONG — дело, после которого нужен час отдыха
const PARTS = [['', 'Не знаю'], ['am', 'Утром'], ['day', 'Днём'], ['eve', 'Вечером']], LEVELS = [['easy', 'Легко'], ['mid', 'Средне'], ['hard', 'Нужна свежая голова']];
const partOf = m => (m < 720 ? 'am' : m < 1020 ? 'day' : 'eve');
const dur = m => [Math.floor(m / 60) ? Math.floor(m / 60) + ' ч' : '', m % 60 ? m % 60 + ' мин' : ''].filter(Boolean).join(' ') || '0 мин';

/* ---------- расчёт ---------- */
// Ближайшие дни, в которые дело будет стоять (без дней полного отдыха), по дням недели.
function week({ until, only }) {
  const W = [[], [], [], [], [], [], []];
  for (let i = 1; i <= DAYS; i++) {
    const d = addDays(today(), i), k = key(d); if (until && k > until) break;
    if (dayOff(k) || (only && only.length && !only.includes(d.getDay()))) continue;
    W[d.getDay()].push({ k, L: timedSpans(k), hours: dayLoad(k).hours });
  }
  return W;
}
// Помещается ли отрезок [s, e] в этот день: пауза до и после, час отдыха после долгой занятости.
function fits(day, s, e) {
  const gap = Math.max(15, S.cfg.settings.bufferMin);
  if (day.hours + (e - s) / 60 > S.cfg.settings.overloadHours) return false;
  return day.L.every(x => { const end = Math.max(x.e, x.s + 15); return e + gap <= x.s || s >= end + (x.it.type === 'busy' && end - x.s >= LONG ? 60 : gap); });
}
// Как часто доводятся до конца дела утром, днём и вечером (за 60 дней; меньше 10 дел — не судим).
export function doneRates() {
  const R = { am: [0, 0], day: [0, 0], eve: [0, 0] };
  for (let i = 1; i <= 60; i++) { const k = key(addDays(today(), -i)); if (!S.cfg.log[k] || dayOff(k)) continue; dayItems(k).filter(x => counts(x) && x.start).forEach(x => { const r = R[partOf(mins(x.start))]; r[1]++; if (itemState(k, x) === 1) r[0]++; }); }
  return Object.fromEntries(Object.entries(R).map(([p, [a, n]]) => [p, n >= 10 ? a / n : null]));
}
const avgHours = W => { const L = W.flat(); return L.length ? L.reduce((s, x) => s + x.hours, 0) / L.length : 0; };
const adviseTimes = (min, W) => Math.max(2, (min <= 15 ? 5 : min <= 30 ? 4 : min <= 60 ? 3 : 2) - (avgHours(W) >= 6 ? 1 : 0));
const SETS = [...Array(128).keys()].map(b => WD_ORDER.filter(d => b & (1 << d)));
const near = days => days.filter(d => days.includes((d + 1) % 7)).length; // сколько пар дней идут подряд

function search(q, W, times, rates) {
  const st = S.cfg.settings, a = Math.ceil(mins(st.dayStart) / STEP) * STEP, z = mins(st.dayEnd) - LAST, all = [];
  for (let s = a; s + q.min <= z; s += STEP) {
    const can = new Set(WD_ORDER.filter(d => W[d].length && W[d].every(x => fits(x, s, s + q.min)))); if (can.size < times) continue;
    const p = partOf(s), load = Object.fromEntries([...can].map(d => [d, W[d].reduce((n, x) => n + x.hours, 0) / W[d].length]));
    let sc = s % 60 === 0 ? 0 : s % 30 === 0 ? -.3 : -.8;
    if (q.part && p !== q.part) sc -= 20;
    if (q.level === 'hard') sc -= s < 780 ? 0 : (s - 780) / 90;
    if (s < 480) sc -= (480 - s) / 40; // раньше восьми — только если просили утро и больше негде
    if (z - s - q.min < 60) sc -= 1;
    if (rates[p] !== null) sc += rates[p] * 4;
    // Самый удачный набор дней для этого времени: реже подряд и в менее занятые дни.
    let best = null; SETS.forEach(D => { if (D.length !== times || !D.every(d => can.has(d))) return; const v = -near(D) * 2 - D.reduce((n, d) => n + load[d], 0) / times * .4; if (!best || v > best.v) best = { v, D }; });
    all.push({ days: best.D, s, score: sc + best.v, start: hhmm(s), end: hhmm(s + q.min) });
  }
  all.sort((x, y) => y.score - x.score || x.s - y.s);
  // «Вечером устаю»: это время — только если другого нет.
  const good = all.filter(o => !(q.no || []).includes(partOf(o.s))), L = good.length ? good : all;
  const out = []; [90, 45].forEach(far => L.forEach(o => { if (out.length < 3 && out.every(x => Math.abs(x.s - o.s) >= far)) out.push(o); }));
  return out;
}
// q: { title, min, times (0 — посоветовать), part, level, until }. options — варианты, less — что поместится, если просили слишком много.
export function findPlaces(q) {
  const W = week(q), rates = doneRates(), have = W.filter(x => x.length).length;
  if (!have) return { options: [], less: null, why: 'off' };
  const times = Math.min(q.times || adviseTimes(q.min, W), q.only && q.only.length || (q.times ? 7 : have)), options = search(q, W, times, rates);
  if (options.length) return { options, less: null, why: '' };
  for (const min of [90, 60, 45, 30, 25, 20, 15, 10]) if (min < q.min && min >= q.min / 3 && search({ ...q, min }, W, times, rates).length) return { options, less: { ...q, min, times }, why: 'full' };
  for (let n = times - 1; n > 0; n--) if (search(q, W, n, rates).length) return { options, less: { ...q, times: n }, why: 'full' };
  for (const min of [30, 20, 15, 10]) if (min < q.min) for (let n = times - 1; n > 0; n--) if (search({ ...q, min }, W, n, rates).length) return { options, less: { ...q, min, times: n }, why: 'full' };
  return { options, less: null, why: 'full' };
}
// Почему здесь: только то, что посчитано по расписанию.
export function reasons(o, q) {
  const W = week(q), L = o.days.flatMap(d => W[d]), e = mins(o.end), out = [], n = Math.ceil(L.length / o.days.length);
  out.push(n > 1 ? `Свободно в эти дни на ${n >= 4 ? 'все 4 недели' : n + ' недели'} вперёд.` : 'Свободно в эти дни.');
  let prev = null; L.forEach(x => x.L.forEach(y => { const end = Math.max(y.e, y.s + 15); if (end <= o.s && y.it.type !== 'rest' && (!prev || o.s - end < prev.gap)) prev = { gap: o.s - end, t: y.it.title }; }));
  if (prev && prev.gap <= 240) out.push(`После «${prev.t}» остаётся ${dur(prev.gap)} на отдых.`);
  if (o.days.length > 1) out.push(near(o.days) ? (o.days.length < 7 ? 'Хотя бы один день в неделю без этого занятия.' : 'Каждый день, без перерыва: если станет тяжело, уберите один день.') : 'Между занятиями есть день перерыва.');
  const left = mins(S.cfg.settings.dayEnd) - e; if (partOf(o.s) === 'eve') out.push(`До конца дня останется ещё ${dur(left)}.`);
  const r = doneRates()[partOf(o.s)]; if (r !== null && r >= .5) out.push(`${{ am: 'Утром', day: 'Днём', eve: 'Вечером' }[partOf(o.s)]} вы доводите до конца ${Math.round(r * 100)}% дел.`);
  out.push(`Всего ${dur(q.min * o.days.length)} в неделю.`);
  return out;
}
export function addPlace(q, o) {
  const x = { id: uid('s'), ...itemOf(q, o) };
  S.cfg.schedule.push(x); save(); return x;
}
const itemOf = (q, o) => ({ title: q.title, cat: guessCat(q.title), type: 'activity', start: o.start, end: o.end, note: '', remind: isOn('notify') ? 10 : null, important: false, days: [...o.days], from: key(addDays(today(), 1)), until: q.until || '' });
export function removePlace(id) { S.cfg.schedule = S.cfg.schedule.filter(x => x.id !== id); save(); }

/* ---------- окно ---------- */
const blank = () => ({ title: '', min: 30, times: 0, part: '', level: 'mid', until: '', only: [] });
const q0 = () => UI.place || (UI.place = blank());
const chips = (f, L, cur) => `<div class="chips" id="pl-${f}" role="group">${L.map(([v, n]) => `<button type="button" class="chip ${v === cur ? 'on' : ''}" data-a="pl-set" data-f="${f}" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('')}</div>`;
const top = t => `<div class="card-h"><h2>${t}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>`;
export const placeBtn = (cls = 'btn sm ghost') => (isOn('place') ? `<button class="${cls}" data-a="place">${ic('magic')} Куда поставить?</button>` : '');
export const placeCard = () => (isOn('place') ? `<div class="card" id="place-card" style="margin-bottom:22px"><div class="card-h"><h2>Куда поставить?</h2></div><div class="mu sm">Хотите добавить учёбу, спорт или другое занятие? Приложение посмотрит на ваше расписание и подскажет дни и время, чтобы осталось место на отдых.</div><div style="margin-top:12px">${placeBtn('btn p')}</div></div>` : '');

function form() {
  const q = q0(), M = [15, 30, 45, 60, 90].map(m => [String(m), dur(m)]);
  openModal(`${top('Куда поставить?')}
  <label class="fl" for="pl-text">Расскажите своими словами</label><textarea class="in" id="pl-text" rows="3" maxlength="600" placeholder="Хочу подтянуть английский до лета, после работы устаю">${esc(q.text || '')}</textarea>
  <div style="margin-top:10px"><button class="btn p" data-a="pl-talk">${ic('spark')} Посоветуй</button></div><div class="mu xs" style="margin-top:6px">Помощник встроен в приложение: работает без интернета, ваш текст никуда не уходит.</div>
  <div class="card-h" style="margin:20px 0 0"><h2 style="font-size:16px">Или выберите сами</h2></div>
  <label class="fl" for="pl-title">Что добавить</label><input class="in" id="pl-title" maxlength="120" autocomplete="off" value="${esc(q.title)}" placeholder="Например, английский">
  <div class="fl">Сколько за раз</div>${chips('min', M, String(q.min))}<label class="row sm mu" style="margin-top:8px;gap:8px">Своё, минут <input class="in" type="number" inputmode="numeric" id="pl-own" min="10" max="180" style="width:90px" value="${M.some(x => x[0] === String(q.min)) ? '' : q.min}"></label>
  <div class="fl">Сколько раз в неделю</div>${chips('times', [['0', 'Посоветуй'], ...[1, 2, 3, 4, 5, 6, 7].map(n => [String(n), String(n)])], String(q.times))}
  <div class="fl">Когда вам легче</div>${chips('part', PARTS, q.part)}
  <div class="fl">Насколько это трудно</div>${chips('level', LEVELS, q.level)}
  <label class="fl" for="pl-until">До какого числа (можно пусто)</label><input class="in" type="date" id="pl-until" value="${esc(q.until)}">
  ${q.only.length ? `<div class="fl">Только в эти дни</div><div class="row wrap" id="pl-only" style="gap:8px"><b>${esc(daysText(q.only))}</b><button type="button" class="btn sm ghost" data-a="pl-any">Любые дни</button></div>` : ''}
  <div class="err" id="pl-err" role="alert" style="color:var(--bad);margin-top:8px" hidden></div>
  <div class="acts"><button class="btn" data-a="pl-find">${ic('search')} Подобрать время</button></div>`);
}
const fail = t => { const e = $('#pl-err'); if (e) { e.textContent = t; e.hidden = false; e.scrollIntoView && e.scrollIntoView({ block: 'center' }); } };
// Начали исправлять — прошлая ошибка больше не нужна.
if (typeof document !== 'undefined') document.addEventListener('input', e => { const x = $('#pl-err'); if (x && e.target && /^pl-/.test(e.target.id)) x.hidden = true; });
function read() {
  const q = q0(), v = id => { const e = $('#' + id); return e ? e.value.trim() : ''; };
  q.title = v('pl-title'); q.until = v('pl-until'); if (v('pl-own')) q.min = +v('pl-own'); q.text = v('pl-text');
  return q;
}
const what = q => `${dur(q.min)}, ${q.times ? timesText(q.times) : 'сколько раз в неделю — посоветует приложение'}${q.only && q.only.length ? ', только ' + daysText(q.only) : ''}${q.until ? ', до ' + fmt(parseKey(q.until), { day: 'numeric', month: 'long' }) : ''}`;
function results() {
  const q = q0(), r = findPlaces(q); UI.placeOpts = r.options; UI.placeLess = r.less;
  let h = `${top(esc(q.title))}<div class="mu sm">${esc(what(r.options.length ? { ...q, times: r.options[0].days.length } : q))}</div>`;
  if (q.why || (q.tips || []).length) h += `<div class="card" id="pl-tips" style="margin:12px 0 0"><b class="sm">Совет помощника</b>${q.why ? `<div class="sm" style="margin-top:6px">${esc(q.why)}</div>` : ''}${q.tips.length ? `<ul class="sm" style="margin:8px 0 0;padding-left:18px">${q.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>`;
  if (q.part && r.options.length && !r.options.some(o => partOf(o.s) === q.part)) h += `<div class="banner" style="margin-top:12px">${{ am: 'Утром', day: 'Днём', eve: 'Вечером' }[q.part]} свободного места не нашлось. Вот что есть в другое время.</div>`;
  r.options.forEach((o, i) => { h += `<div class="card pl-opt" style="margin:12px 0 0">${i ? '' : '<span class="tag">Лучший вариант</span>'}<div style="font-weight:700;margin-top:4px">${esc(daysText(o.days))} · ${o.start}–${o.end}</div><ul class="mu sm" style="margin:8px 0 0;padding-left:18px">${reasons(o, q).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="row wrap" style="margin-top:12px;gap:8px"><button class="btn ${i ? '' : 'p'}" data-a="pl-add" data-v="${i}">${ic('check')} Поставить так</button><button class="btn ghost" data-a="pl-edit" data-v="${i}">Поправить</button></div></div>`; });
  if (!r.options.length) h += r.less ? `<div class="banner" style="margin-top:12px"><div class="grow">Столько не помещается: ${esc(what({ ...q, times: q.times || r.less.times }))}. Зато есть место на ${esc(what(r.less))}.<div style="margin-top:8px"><button class="btn sm p" data-a="pl-less">Показать варианты</button></div></div></div>`
    : `<div class="banner" style="margin-top:12px">${r.why === 'off' ? 'В ближайшие 4 недели до выбранного срока только дни отдыха. Измените срок или вернитесь к этому после отдыха.' : 'Свободного места пока нет даже на короткое занятие. Можно сократить или перенести что-то в расписании и попробовать ещё раз.'}</div>`;
  openModal(`${h}<div class="acts"><button class="btn ghost" data-a="pl-back">${ic('left')} Изменить ответы</button></div>`);
}
function check(q) {
  if (!q.title) return fail('Напишите, что добавить.');
  if (!(q.min >= 10 && q.min <= 180)) return fail('Длительность — от 10 до 180 минут.');
  if (q.until && q.until <= key(today())) return fail('Дата окончания должна быть позже сегодняшней.');
  return true;
}
on({
  'place': () => { if (UI.place) { delete UI.place.why; delete UI.place.tips; } form(); },
  'pl-set': el => {
    const f = el.dataset.f, v = el.dataset.v, q = q0(); q[f] = f === 'min' || f === 'times' ? +v : v; if (f === 'part') q.no = []; if (f === 'min' && $('#pl-own')) $('#pl-own').value = '';
    $$('#pl-' + f + ' .chip').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); });
  },
  'pl-find': () => { const q = read(); delete q.why; delete q.tips; if (check(q)) results(); },
  'pl-back': () => form(),
  'pl-less': () => { UI.place = UI.placeLess; results(); },
  'pl-any': () => { read().only = []; const e = $('#pl-only'); if (e) { e.previousElementSibling.remove(); e.remove(); } },
  'pl-add': el => {
    const q = q0(), o = UI.placeOpts[+el.dataset.v]; if (!o) return;
    const x = addPlace(q, o); UI.place = null; closeModal(); UI.render();
    toastUndo(`Добавлено: «${x.title}» · ${daysText(x.days)} ${x.start}`, () => removePlace(x.id), 'ok');
  },
  'pl-edit': el => { const q = q0(), o = UI.placeOpts[+el.dataset.v]; if (o) { UI.place = null; schedForm(itemOf(q, o), 'sched'); } },
  'pl-talk': () => {
    const q = read(); if (!q.text) return fail('Напишите, что вы хотите добавить.');
    const r = understand(q.text); if (!r.title) { if (!q.title) return fail('Не понял, что добавить. Назовите занятие, например «английский 3 раза в неделю».'); r.title = q.title; }
    UI.place = { ...r, text: q.text }; results();
  }
});
