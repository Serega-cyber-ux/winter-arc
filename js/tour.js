// «Знакомство за минуту»: три экрана сразу после старта. На каждом одно нажатие на готовом примере.
// Пример живёт только здесь: в записи, отметки, серию и копии ничего не попадает.
// Шаг хранится на устройстве, поэтому закрытое посередине знакомство продолжается с того же экрана.
import { esc } from './util.js';
import { S } from './store.js';
import { isOn } from './features.js';
import { ACTIONS, UI, on, closeModal, scroller } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:tour', LAST = 3;
let mem = null; // хранилище запрещено — знакомство всё равно идёт, только без продолжения
const read = () => { try { const v = JSON.parse(localStorage.getItem(LS)); if (v) return v; } catch (e) { /* нет хранилища */ } return mem; };
const write = v => { mem = v; try { if (v) localStorage.setItem(LS, JSON.stringify(v)); else localStorage.removeItem(LS); } catch (e) { /* нет хранилища */ } };
// Относится к своей конфигурации: в другом профиле не всплывает.
export const tourStep = () => { const v = read(), n = v && v.id === S.cfg.meta.id ? Math.round(+v.n) : 0; return n >= 1 && n <= LAST ? n : 0; };
const go = n => { write({ id: S.cfg.meta.id, n }); UI.tourDone = false; };
export const startTour = () => go(1);
export const endTour = () => { write(null); UI.tourDone = false; };

// Ответ для третьего экрана. tests/tour.test.js сверяет его с тем, что отвечает настоящий помощник.
export const EX = { ask: 'Хочу учить английский, после работы устаю', title: 'Учить английский', days: [2, 4, 0], start: '08:00', end: '08:30', why: 'Вечером вам тяжело, ищу место раньше.', work: ['09:00', '18:00'] };
const WD = [['Пн', 1], ['Вт', 2], ['Ср', 3], ['Чт', 4], ['Пт', 5], ['Сб', 6], ['Вс', 0]];

const ring = (p, s, t) => `<div class="tr-d"><span class="ring big${p ? ' full' : ''}" style="--p:${p}"><b>${p}%</b></span><div class="grow"><div class="pl-s ${p ? 'f1' : 'f0'}">${ic('flame')}<span>${s}</span></div><div class="mu sm">${t}</div></div></div>`;
const row = (t, right) => `<div class="habit"><div class="grow"><b>${t}</b></div>${right}</div>`;
const week = d => `<div class="tr-w" role="img" aria-label="${d ? 'Английский стоит во вторник, четверг и воскресенье, с 8:00 до 8:30' : 'Неделя: работа с понедельника по пятницу'}">${WD.map(([n, w]) => `<div><i class="${d && EX.days.includes(w) ? 'on' : ''}"></i><i class="${w && w < 6 ? 'busy' : ''}"></i><span>${n}</span></div>`).join('')}</div><div class="mu xs">Сверху утро, ниже день. Серое — работа${d ? ', цветное — английский' : ''}.</div>`;

const SCREENS = [
  { t: 'Отметьте дело', p: 'День складывается из простых отметок.', a: 'Нажмите на кружок.', ok: 'Готово: день засчитан, серия началась. Завтра будет 2 дня.',
    body: d => ring(d ? 100 : 0, d ? '<b>1</b> день подряд' : 'Серия начнётся сегодня', d ? 'сегодня 1 из 1' : 'сегодня 0 из 1') + row('Чтение 20 минут', `<button class="ck${d ? ' s1' : ''}" data-a="tour-do" aria-label="Отметить: Чтение 20 минут" aria-pressed="${d}">${d ? ic('check') : ''}</button>`) },
  { t: 'Нет сил? Есть минимум', p: 'Тяжёлый день не обнуляет серию.', a: 'Нажмите «Нет сил».', ok: 'Хватит десяти минут: день засчитается, и серия продолжится.',
    body: d => row(d ? 'Тренировка, 10 минут' : 'Тренировка, 1 час', d ? '<span class="tag ok">минимум</span>' : '') + `<div class="pl-s f1" style="margin:12px 0">${ic('flame')}<span><b>6</b> дней подряд</span></div>` + (d ? '' : `<button class="btn" data-a="tour-do">${ic('moon')} Нет сил</button>`) },
  { t: 'Куда поставить?', p: 'Помощник сам ищет время в расписании.', a: 'Нажмите на фразу.', ok: `${EX.why} Работа не задета.`,
    body: d => `<button class="btn tr-q" data-a="tour-do"${d ? ' disabled' : ''}>«${esc(EX.ask)}»</button>${week(d)}${d ? `<div class="tr-a"><b>${EX.title}</b><div>вт, чт, вс · ${EX.start}–${EX.end}</div></div>` : ''}` }
];
export function tourCard() {
  const n = tourStep(), x = SCREENS[n - 1], d = !!UI.tourDone, last = n === LAST;
  const next = !d ? '' : !last ? `<button class="btn p" data-a="tour-next">Дальше</button>` : (isOn('place') ? `<button class="btn p" data-a="tour-place">${ic('magic')} Подобрать время для своего занятия</button>` : '') + `<button class="btn" data-a="tour-end">На главную</button>`;
  return `<div class="card hero" id="tour"><div class="card-h"><div><div class="mu xs">Знакомство: ${n} из ${LAST}</div><h2 style="font-size:20px">${x.t}</h2></div><button class="btn sm ghost" data-a="tour-end">${d && last ? 'Закрыть' : 'Пропустить'}</button></div>
    <div class="steps" aria-hidden="true">${SCREENS.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>
    <div class="mu" style="margin:12px 0">${x.p}${d ? '' : ` <b style="color:var(--text)">${x.a}</b>`}</div><div class="tr-b">${x.body(d)}</div><div class="tr-ok" aria-live="polite">${d ? x.ok : ''}</div>
    ${next ? `<div class="acts2">${next}</div>` : ''}<div class="mu xs" style="margin-top:12px">Это пример. В ваши записи он не попадёт.</div></div>`;
}
const show = () => { UI.render(); const sc = scroller(); if (sc) sc.scrollTop = 0; };
on({
  'tour-do': () => { UI.tourDone = true; UI.render(); },
  'tour-next': () => { go(Math.min(tourStep() + 1, LAST)); show(); },
  'tour-end': () => { endTour(); show(); },
  'tour-place': () => { endTour(); show(); ACTIONS.place(); },
  'tour-start': () => { startTour(); closeModal(); UI.tab = 'home'; show(); }
});
