// Отпуск заранее: даты «с … по …». Серия в эти дни на паузе, в проценты они не входят, напоминания молчат, кроме «Важное».
// Отпуск хранится в самих днях: off: 'rest' и tr: 1 (js/schedule.js tripOn), поэтому период — это дни подряд.
import { $, esc, key, parseKey, addDays, today, isKey, fmt, plural } from './util.js';
import { S, save } from './store.js';
import { tripOn, setDayOff } from './schedule.js';
import { isOn } from './features.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const MAX = 90, T = () => key(today()), plus = (k, n) => key(addDays(parseKey(k), n));
const range = (a, b) => { const L = []; for (let k = a; k <= b && L.length < 400; k = plus(k, 1)) L.push(k); return L; };
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`, date = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });
// Период, в который попадает день k, или null.
export function tripAt(k) {
  if (!tripOn(k)) return null;
  let from = k, to = k; while (tripOn(plus(from, -1))) from = plus(from, -1); while (tripOn(plus(to, 1))) to = plus(to, 1);
  return { from, to };
}
// Идущий и будущие отпуска.
export function trips() {
  const L = []; Object.keys(S.cfg.log).filter(k => k >= T() && tripOn(k)).sort().forEach(k => { if (!L.length || k > L[L.length - 1].to) L.push(tripAt(k)); });
  return L;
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

const note = (a, b) => {
  if (!isKey(a) || !isKey(b) || b < a) return '';
  const L = planned(a, b);
  return `<b>${days(Math.round((parseKey(b) - parseKey(a)) / 864e5) + 1)}</b>${L.length ? `<div class="mu xs" style="margin-top:4px">На эти дни уже запланировано: ${L.length} — ${esc(L.slice(0, 3).join(', '))}${L.length > 3 ? ' и другие' : ''}. Всё останется в плане, но напомнит только «Важное».</div>` : ''}`;
};
function form(x, start) {
  const from = x ? x.from : start && start >= T() ? start : plus(T(), 1), to = x ? x.to : plus(from, 6), run = !!x && x.from <= T();
  openModal(`<div class="card-h"><h2>Отпуск</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
  <div class="mu sm">Серия подождёт, в проценты эти дни не войдут, напоминания промолчат, кроме «Важное». Что всё-таки сделаете — засчитается.</div>
  <input type="hidden" id="tr-old" value="${x ? esc(x.from) : ''}">
  <div class="grid g2" style="margin-top:6px"><div><label class="fl" for="tr-from">С какого дня</label><input class="in" type="date" id="tr-from" value="${from}"${run ? ' disabled' : ` min="${T()}"`}></div><div><label class="fl" for="tr-to">По какой день</label><input class="in" type="date" id="tr-to" value="${to}" min="${T()}"></div></div>
  <div class="sm" id="tr-note" style="margin-top:10px">${note(from, to)}</div><div class="banner bad" id="tr-err" hidden style="margin-top:12px"></div>
  <div class="acts"><button class="btn p" data-a="trip-ok">${ic('check')} Сохранить</button>${x ? `<button class="btn ghost" data-a="trip-del">${run ? 'Закончить сегодня' : 'Отменить отпуск'}</button>` : '<button class="btn ghost" data-a="close">Отмена</button>'}</div>`);
}
const err = t => { const e = $('#tr-err'); e.textContent = t; e.hidden = false; };
const done = (text, back) => { save(); closeModal(); UI.render(); toastUndo(text, () => { back(); save(); UI.render(); }); };
const old = () => { const v = $('#tr-old').value; return v ? tripAt(v) : null; };

// Строка в плане дня: отпуск вместо обычного дня отдыха.
export function tripBar(k) {
  const x = tripAt(k); if (!x) return '';
  return `<div class="banner off">${ic('moon')}<div class="grow"><b>Отпуск по ${esc(date(x.to))}</b><div class="mu xs">Серия на паузе, в проценты день не входит, напоминания молчат, кроме «Важное». Что сделаете — засчитается.</div></div>${x.to >= T() ? `<button class="btn sm ghost" data-a="trip-edit" data-v="${x.from}">Изменить</button>` : `<button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="">Отменить</button>`}</div>`;
}
// Карточка в «Календаре».
export function tripCard() {
  const L = trips();
  return `<div class="card" id="trips" style="margin-top:14px"><div class="card-h"><h2>Отпуск</h2><button class="btn sm" data-a="trip-new">${ic('plus')} Добавить</button></div>${L.length
    ? L.map(x => `<div class="row between" style="gap:10px;padding:6px 0"><div class="grow"><b>${esc(date(x.from))} — ${esc(date(x.to))}</b><div class="mu xs">${days(range(x.from, x.to).length)}${x.from <= T() ? ' · идёт сейчас' : ''}</div></div><button class="ib" data-a="trip-edit" data-v="${x.from}" aria-label="Изменить отпуск">${ic('edit')}</button></div>`).join('')
    : '<div class="mu sm">Укажите даты заранее — серия и проценты не пострадают.</div>'}</div>`;
}
on({
  'trip-new': el => form(null, el.dataset.d),
  'trip-edit': el => { const x = tripAt(el.dataset.v); if (x) form(x); },
  'trip-ok': () => {
    const o = old(), a = $('#tr-from').value, b = $('#tr-to').value;
    if (!isKey(a) || !isKey(b)) return err('Укажите обе даты.');
    if (a < T() && !(o && o.from === a)) return err('Начать можно с сегодняшнего дня или позже.');
    if (b < T()) return err('Последний день уже прошёл.');
    if (b < a) return err('Последний день раньше первого.');
    if (b === a) return err('Отпуск — от двух дней. Для одного есть «День отдыха».');
    if (plus(a, MAX) <= b && !(o && b <= o.to)) return err(`Не больше ${MAX} дней за раз.`);
    done(`Отпуск: ${date(a)} — ${date(b)}`, setTrip(o, a, b));
  },
  'trip-del': () => { const o = old(); if (o) done(o.from <= T() ? 'С возвращением! Сегодня — обычный день.' : 'Отпуск отменён', setTrip(o, '', '')); else closeModal(); }
});
if (typeof document !== 'undefined') document.addEventListener('change', e => { if (e.target && /^tr-(from|to)$/.test(e.target.id || '')) { const n = $('#tr-note'); if (n) n.innerHTML = note($('#tr-from').value, $('#tr-to').value); $('#tr-err').hidden = true; } });
