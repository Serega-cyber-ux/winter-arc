// Отпуск заранее: даты «с … по …». Два вида.
// «Без лишнего»: убраны только выбранные дела и привычки (работа, учёба), остальное и замены идут как обычно. Хранится в cfg.trips;
//   замены — обычные регулярные дела с датами from/until и пометкой trip (inst — вместо какого дела). Всё возвращается само.
// «Полный отдых»: дни не входят в проценты, напоминания молчат, кроме «Важное». Хранится в самих днях: off: 'rest' и tr: 1 (tripOn).
// В обоих видах день без отметок серию не прерывает.
import { $, $$, esc, uid, key, parseKey, addDays, today, isKey, fmt, plural, daysText, timesText } from './util.js';
import { S, save, cat } from './store.js';
import { tripOn, partTrip, inTrip, setDayOff } from './schedule.js';
import { isOn } from './features.js';
import { guessCat } from './parse.js';
import { clash } from './tomorrow.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const MAX = 90, T = () => key(today()), plus = (k, n) => key(addDays(parseKey(k), n));
const range = (a, b) => { const L = []; for (let k = a; k <= b && L.length < 400; k = plus(k, 1)) L.push(k); return L; };
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`, date = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });
// Период, в который попадает день k, или null. У отпуска «без лишнего» есть id и off.
const part = t => ({ from: t.start || t.from, to: t.to, id: t.id, off: t.off });
export function tripAt(k) {
  const p = partTrip(k); if (p) return part(p);
  if (!tripOn(k)) return null;
  let from = k, to = k; while (tripOn(plus(from, -1))) from = plus(from, -1); while (tripOn(plus(to, 1))) to = plus(to, 1);
  return { from, to };
}
// Идущий и будущие отпуска.
export function trips() {
  const L = []; Object.keys(S.cfg.log).filter(k => k >= T() && tripOn(k)).sort().forEach(k => { if (!L.length || k > L[L.length - 1].to) L.push(tripAt(k)); });
  (S.cfg.trips || []).forEach(t => { if (t.to >= T()) L.push(part(t)); });
  return L.sort((a, b) => a.from.localeCompare(b.from));
}
// Записать отпуск: old — прежний период (или null), from — '' значит отменить. Прошедшие дни не трогаются.
// Возвращает функцию, которая вернёт всё как было.
export function setTrip(old, from, to) {
  const was = new Map(), put = (k, f) => { if (k < T()) return; if (!was.has(k)) { const d = S.cfg.log[k] || {}; was.set(k, [d.off, d.tr]); } f(); };
  if (old) range(old.from, old.to).forEach(k => put(k, () => setDayOff(k, '')));
  if (from) range(from, to).forEach(k => put(k, () => { setDayOff(k, 'rest'); S.cfg.log[k].tr = 1; }));
  return () => was.forEach(([off, tr], k) => { setDayOff(k, off || ''); if (off && tr) S.cfg.log[k].tr = 1; });
}
// Что уже стоит на эти дни: разовые дела, задачи в плане и сроки. Они остаются на месте.
export function planned(from, to) {
  const c = S.cfg, hit = k => k && k >= from && k <= to;
  return [...(isOn('schedule') ? c.events.filter(e => hit(e.date) && (e.type || 'activity') === 'activity') : []), ...(isOn('tasks') ? c.tasks.filter(t => !t.done && (hit(t.due) || (t.plan && hit(t.plan.date)))) : [])].map(x => x.title);
}

// Дела на время отпуска: замены и свои.
const extras = id => S.cfg.schedule.filter(x => x.trip === id);
// Записать отпуск «без лишнего»: old — прежний (любого вида) или null; n — { from, to, off, add: [{ id, inst, title, start, end, days }] } или null, если закончить.
// Прошедшие дни остаются как были: прежний отпуск обрезается вчерашним днём, дальше идёт новый. Возвращает функцию отмены.
export function savePart(old, n) {
  const c = S.cfg, t = T(), y = plus(t, -1), was = JSON.stringify([c.trips || [], c.schedule.filter(x => x.trip)]), prev = old && old.id && c.trips.find(x => x.id === old.id);
  const back = old && !old.id ? setTrip(old, '', '') : null, mine = prev ? extras(prev.id) : [], keepId = new Set();
  if (prev) { if (prev.from < t) prev.to = prev.to < y ? prev.to : y; else c.trips = c.trips.filter(x => x !== prev); }
  if (n) {
    const from = n.from > t ? n.from : t, x = { id: uid('v'), from, to: n.to, off: [...n.off], ...(n.from < from ? { start: n.from } : {}) }; c.trips = [...(c.trips || []), x];
    n.add.forEach(a => {
      const o = mine.find(m => m.id === a.id), data = { title: a.title.slice(0, 120), start: a.start || '', end: a.start && a.end ? a.end : '', days: [...a.days], until: n.to, trip: x.id };
      if (o) { keepId.add(o.id); if (o.title !== data.title) o.cat = guessCat(data.title); Object.assign(o, data, o.from < t ? {} : { from }); return; }
      // Напоминание — как у дела, вместо которого стоит; если его не было — в момент начала.
      const src = a.inst && c.schedule.find(z => z.id === a.inst);
      c.schedule.push({ id: uid('s'), cat: guessCat(a.title), type: 'activity', note: '', remind: src && src.remind !== null && src.remind !== undefined ? src.remind : 0, important: !!(src && src.important), skip: [], from, ...data, ...(a.inst ? { inst: a.inst } : {}) });
    });
  }
  mine.filter(m => !keepId.has(m.id)).forEach(m => { if (m.from < t) { if (m.until > y) m.until = y; } else c.schedule = c.schedule.filter(z => z !== m); });
  return () => { const [a, b] = JSON.parse(was); S.cfg.trips = a; S.cfg.schedule = [...S.cfg.schedule.filter(z => !z.trip), ...b]; if (back) back(); };
}
// Что можно убрать на время отпуска: регулярные дела, которые в эти даты ещё действуют, и привычки.
export function choices(from, to) {
  const c = S.cfg, L = [];
  if (isOn('schedule')) c.schedule.filter(x => !x.trip && x.days.length && !(x.until && x.until < from) && !(x.from && x.from > to)).sort((a, b) => (a.start || '99').localeCompare(b.start || '99')).forEach(x => L.push({ id: x.id, title: x.title, cat: x.cat, days: x.days, start: x.start, end: x.end, sub: [x.start ? x.start + (x.end ? '–' + x.end : '') : '', daysText(x.days)].filter(Boolean).join(' · ') }));
  if (isOn('habits')) c.habits.forEach(h => L.push({ id: h.id, title: h.title, cat: h.cat, days: h.days, start: '', end: '', sub: 'привычка · ' + (h.week ? timesText(h.week) : daysText(h.days)) }));
  return L;
}

const note = (a, b, full) => {
  if (!isKey(a) || !isKey(b) || b < a) return '';
  const L = planned(a, b);
  return `<b>${days(Math.round((parseKey(b) - parseKey(a)) / 864e5) + 1)}</b>${L.length ? `<div class="mu xs" style="margin-top:4px">На эти дни уже запланировано: ${L.length} — ${esc(L.slice(0, 3).join(', '))}${L.length > 3 ? ' и другие' : ''}. ${full ? 'Всё останется в плане, но напомнит только «Важное».' : 'Всё останется в плане.'}</div>` : ''}`;
};
const repl = (inst, r, ph) => `<div class="tr-r" data-inst="${esc(inst)}" data-id="${esc(r.id || '')}"><input class="in" data-f="t" maxlength="120" value="${esc(r.title || '')}" placeholder="${ph}" aria-label="${ph}"><div class="tr-t"><input class="in" type="time" data-f="s" value="${esc(r.start || '')}" aria-label="Начало"><span class="mu">–</span><input class="in" type="time" data-f="e" value="${esc(r.end || '')}" aria-label="Конец"></div></div>`;
const isFull = () => { const e = $('#tr-full'); return !!e && e.value === '1'; };
const TEXT = ['Уберите то, чего не будет: работу, учёбу. Остальное идёт как обычно. Если в какой-то день ничего не сделаете, серия не сгорит.', 'Выключено всё: серия подождёт, в проценты эти дни не войдут, напоминания промолчат, кроме «Важное». Что всё-таки сделаете — засчитается.'];
function form(x, start) {
  const from = x ? x.from : start && start >= T() ? start : plus(T(), 1), to = x ? x.to : plus(from, 6), run = !!x && x.from <= T(), now = from > T() ? from : T();
  const C = choices(now, plus(now, MAX)), full = x ? !x.id : !C.length, off = new Set((x && x.off) || []), E = x && x.id ? extras(x.id) : [], cats = [...new Set(C.map(i => i.cat))], own = E.filter(e => !e.inst || !C.some(i => i.id === e.inst)), sched = isOn('schedule');
  openModal(`<div class="card-h"><h2>Отпуск</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
  <input type="hidden" id="tr-old" value="${x ? esc(now) : ''}"><input type="hidden" id="tr-full" value="${full ? 1 : ''}">
  <div class="grid g2"><div><label class="fl" for="tr-from">С какого дня</label><input class="in" type="date" id="tr-from" value="${from}"${run ? ' disabled' : ` min="${T()}"`}></div><div><label class="fl" for="tr-to">По какой день</label><input class="in" type="date" id="tr-to" value="${to}" min="${T()}"></div></div>
  <div class="sm" id="tr-note" style="margin-top:10px">${note(from, to, full)}</div>
  ${C.length ? `<div class="row wrap" id="tr-mode" style="gap:8px;margin-top:12px"><button type="button" class="chip${full ? '' : ' on'}" data-a="tr-mode" data-v="">Убрать только лишнее</button><button type="button" class="chip${full ? ' on' : ''}" data-a="tr-mode" data-v="1">Полный отдых</button></div>` : ''}
  <div class="mu sm" id="tr-text" style="margin-top:10px">${TEXT[full ? 1 : 0]}</div>
  <div id="tr-part"${full ? ' hidden' : ''}><h3 style="margin:16px 0 8px">Чего не будет в отпуске</h3>
    ${cats.length > 1 ? `<div class="row wrap" style="gap:6px;margin-bottom:8px">${cats.map(id => `<button type="button" class="chip" data-a="tr-cat" data-v="${esc(id)}">${esc(cat(id).name)}</button>`).join('')}</div>` : ''}
    ${C.map(i => { const r = E.find(e => e.inst === i.id), ck = off.has(i.id); return `<div class="tr-i" data-v="${esc(i.id)}" data-cat="${esc(i.cat)}" data-days="${i.days.join()}"><label class="row"><input type="checkbox" data-trc${ck ? ' checked' : ''}><span class="grow"><b class="sm">${esc(i.title)}</b><span class="mu xs">${esc(i.sub)}</span></span></label>${sched ? `<div data-rep${ck ? '' : ' hidden'}>${repl(i.id, r || { start: i.start, end: i.end }, 'Вместо этого (можно не заполнять)')}</div>` : ''}</div>`; }).join('')}
    ${sched ? `<h3 style="margin:16px 0 4px">Своё на время отпуска</h3><div class="mu xs" style="margin-bottom:8px">Каждый день отпуска. После него исчезнет само.</div><div id="tr-own">${own.map(e => `<div class="tr-i" data-days="${e.days.join()}">${repl('', e, 'Например, прогулка')}</div>`).join('')}</div><button type="button" class="btn sm" data-a="tr-add">${ic('plus')} Добавить дело</button>` : ''}
  </div>
  <div class="banner bad" id="tr-err" hidden style="margin-top:12px"></div>
  <div class="acts"><button class="btn p" data-a="trip-ok">${ic('check')} Сохранить</button>${x ? `<button class="btn ghost" data-a="trip-del">${run ? 'Закончить сегодня' : 'Отменить отпуск'}</button>` : '<button class="btn ghost" data-a="close">Отмена</button>'}</div>`, true);
  chips();
}
// Кнопка категории горит, когда отмечено всё в ней.
const chips = () => $$('#modal [data-a="tr-cat"]').forEach(b => { const L = $$('#modal .tr-i[data-cat]').filter(e => e.dataset.cat === b.dataset.v); b.classList.toggle('on', L.every(e => e.querySelector('[data-trc]').checked)); });
const check = (row, v) => { row.querySelector('[data-trc]').checked = v; const r = row.querySelector('[data-rep]'); if (r) r.hidden = !v; };
function read() {
  const off = [], add = [];
  $$('#modal .tr-i').forEach(e => {
    const c = e.querySelector('[data-trc]'); if (c) { if (!c.checked) return; off.push(e.dataset.v); }
    const r = e.querySelector('.tr-r'); if (!r) return; const g = f => r.querySelector(`[data-f="${f}"]`).value.trim(); if (!g('t')) return;
    add.push({ id: r.dataset.id, inst: r.dataset.inst, title: g('t'), start: g('s'), end: g('e'), days: e.dataset.days.split(',').map(Number) });
  });
  return { off, add };
}
const err = t => { const e = $('#tr-err'); e.textContent = t; e.hidden = false; if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest' }); };
const done = (text, back, kind) => { save(); closeModal(); UI.render(); toastUndo(text, () => { back(); save(); UI.render(); }, kind); };
const old = () => { const v = $('#tr-old').value; return v ? tripAt(v) : null; };
// Не занято ли время замены тем, что осталось: смотрим первую неделю отпуска.
function busy(from, to) {
  const t = partTrip(from); if (!t) return '';
  for (const x of extras(t.id)) for (let k = from, i = 0; k <= to && i < 7; k = plus(k, 1), i++) if (x.start && x.days.includes(parseKey(k).getDay())) { const c = clash(k, x, 'sched'); if (c) return `«${x.title}» пересекается с ${c}.`; }
  return '';
}
// Чего нет в этом отпуске — словами.
const offNames = x => { const c = S.cfg, L = [...new Set([...c.schedule, ...c.habits].filter(i => x.off.includes(i.id)).map(i => i.title))]; return L.length ? `Без: ${L.slice(0, 3).join(', ')}${L.length > 3 ? ` и ещё ${L.length - 3}` : ''}` : ''; };

// Строка в плане дня; '' — не отпуск.
export function tripBar(k) {
  const x = tripAt(k); if (!x) return ''; const cur = x.to >= T();
  return `<div class="banner off">${ic('moon')}<div class="grow"><b>Отпуск${cur ? ` по ${esc(date(x.to))}` : ''}</b><div class="mu xs">${x.id ? `${esc([offNames(x), 'остальное как обычно'].filter(Boolean).join('. ').replace(/\. о/, '. О').replace(/^о/, 'О'))}. Серия не сгорит.` : 'Серия на паузе, в проценты день не входит, напоминания молчат, кроме «Важное». Что сделаете — засчитается.'}</div></div>${cur ? `<button class="btn sm ghost" data-a="trip-edit" data-v="${k >= T() ? k : T()}">Изменить</button>` : x.id ? '' : `<button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="">Отменить</button>`}</div>`;
}
// Карточка в «Календаре».
export function tripCard() {
  const L = trips();
  return `<div class="card" id="trips" style="margin-top:14px"><div class="card-h"><h2>Отпуск</h2><button class="btn sm" data-a="trip-new">${ic('plus')} Добавить</button></div>${L.length
    ? L.map(x => `<div class="row between" style="gap:10px;padding:6px 0"><div class="grow"><b>${esc(date(x.from))} — ${esc(date(x.to))}</b><div class="mu xs">${days(range(x.from, x.to).length)}${x.from <= T() ? ' · идёт сейчас' : ''} · ${x.id ? esc(offNames(x).replace(/^Без/, 'без') || 'всё как обычно') : 'полный отдых'}</div></div><button class="ib" data-a="trip-edit" data-v="${x.from > T() ? x.from : T()}" aria-label="Изменить отпуск">${ic('edit')}</button></div>`).join('')
    : '<div class="mu sm">Укажите даты заранее и отметьте, чего не будет: работы, учёбы. Серия не пострадает.</div>'}</div>`;
}
on({
  'trip-new': el => form(null, el.dataset.d),
  'trip-edit': el => { const x = tripAt(el.dataset.v); if (x) form(x); },
  'tr-mode': el => { const f = !!el.dataset.v; $('#tr-full').value = f ? '1' : ''; $('#tr-part').hidden = f; $('#tr-text').textContent = TEXT[f ? 1 : 0]; $('#tr-err').hidden = true; $$('#tr-mode .chip').forEach(b => b.classList.toggle('on', b === el)); $('#tr-note').innerHTML = note($('#tr-from').value, $('#tr-to').value, f); },
  'tr-cat': el => { const v = !el.classList.contains('on'); $$('#modal .tr-i[data-cat]').forEach(e => { if (e.dataset.cat === el.dataset.v) check(e, v); }); chips(); },
  'tr-add': () => { $('#tr-own').insertAdjacentHTML('beforeend', `<div class="tr-i" data-days="0,1,2,3,4,5,6">${repl('', {}, 'Например, прогулка')}</div>`); const L = $$('#tr-own [data-f="t"]'); L[L.length - 1].focus(); },
  'trip-ok': () => {
    const o = old(), a = $('#tr-from').value, b = $('#tr-to').value, full = isFull();
    if (!isKey(a) || !isKey(b)) return err('Укажите обе даты.');
    if (a < T() && !(o && o.from === a)) return err('Начать можно с сегодняшнего дня или позже.');
    if (b < T()) return err('Последний день уже прошёл.');
    if (b < a) return err('Последний день раньше первого.');
    if (b === a) return err('Отпуск — от двух дней. Для одного есть «День отдыха».');
    if (plus(a, MAX) <= b && !(o && b <= o.to)) return err(`Не больше ${MAX} дней за раз.`);
    // Полный отдых можно продолжить другим таким же; остальное друг на друга не накладывается.
    const start = a > T() ? a : T(), hit = range(start, b).find(k => { const x = inTrip(k) && tripAt(k); return x && !(o && x.id === o.id && x.from === o.from) && !(full && !x.id); });
    if (hit) return err(`На ${date(hit)} уже есть другой отпуск. Измените его или выберите другие даты.`);
    const text = `Отпуск: ${date(a)} — ${date(b)}`;
    if (full) { const cut = o && o.id ? savePart(o, null) : null, put = setTrip(cut ? null : o, a, b); return done(text, () => { put(); if (cut) cut(); }); }
    const n = read(); if (!n.off.length && !n.add.length) return err('Отметьте, чего не будет в отпуске, или выберите «Полный отдых».');
    const back = savePart(o, { from: a, to: b, ...n }), w = busy(start, b); done(text + (w ? `. Внимание: ${w}` : ''), back, w ? 'warn' : undefined);
  },
  'trip-del': () => { const o = old(); if (o) done(o.from <= T() ? 'С возвращением! Сегодня — обычный день.' : 'Отпуск отменён', o.id ? savePart(o, null) : setTrip(o, '', '')); else closeModal(); }
});
if (typeof document !== 'undefined') document.addEventListener('change', e => {
  const t = e.target; if (!t) return;
  if (/^tr-(from|to)$/.test(t.id || '')) { const n = $('#tr-note'); if (n) n.innerHTML = note($('#tr-from').value, $('#tr-to').value, isFull()); $('#tr-err').hidden = true; }
  if (t.dataset && 'trc' in t.dataset) { check(t.closest('.tr-i'), t.checked); chips(); $('#tr-err').hidden = true; }
});
