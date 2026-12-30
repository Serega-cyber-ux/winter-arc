// Полезное на виду: быстрые кнопки на главной, список «Что умеет приложение» и подсказка к месту.
// Подсказка — карточка внутри приложения, а не уведомление: не чаще раза в два дня, и только о том, чем ещё не пользовались.
import { $$, esc, key, today, addDays, parseKey, mins, toast } from './util.js';
import { S, save, hasPersonalData } from './store.js';
import { isOn, ownOn, setFeature, FMAP, offByMode } from './features.js';
import { dayItems, dayActs, dayMet, dayOff, easyDay, beforeStart, streakInfo } from './schedule.js';
import { streakAlert } from './streakui.js';
import { isShown } from './comeback.js';
import { groups } from './friends.js';
import { needsStart } from './start.js';
import { ACTIONS, UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';

const T = () => key(today()), MAX = 4, GAP = 2, AGAIN = 14;
const act = (a, d = {}) => ACTIONS[a]({ dataset: d }), go = (v, s) => () => act('go', { v, s });
// id, функция (без неё не работает), подпись кнопки, название и польза в списке, что открыть, used — видно по данным, что уже пользуются.
export const CATALOG = [
  { id: 'place', f: 'place', icon: 'magic', s: 'Куда поставить?', n: 'Куда поставить?', t: 'Найдёт в расписании время для нового занятия.', run: () => act('place') },
  { id: 'easy', f: 'minimum', icon: 'moon', s: 'Нет сил', n: 'Минимум на день', t: 'Короткая версия дня вместо пропуска: серия сохранится.', run: () => (easyDay(T()) ? toast('Минимальный день уже включён.') : act('mood-on')), used: () => Object.values(S.cfg.log).some(d => d.low) },
  { id: 'trip', icon: 'cal', s: 'Отпуск', n: 'Отпуск', t: 'Укажите даты — и серия не сгорит.', run: () => act('trip-new'), used: () => S.cfg.trips.length > 0 || Object.values(S.cfg.log).some(d => d.tr) },
  { id: 'friends', f: 'friends', icon: 'share', s: 'С друзьями', n: 'Челлендж с друзьями', t: 'Общая группа по ссылке: видно, как идёт день у каждого.', run: go('season', 'friends'), used: () => groups().length > 0 },
  { id: 'autoplan', f: 'autoplan', icon: 'bolt', s: 'Распла\u00adнировать', n: 'Распланировать задачи', t: 'Разложит задачи без даты по свободным окнам.', run: () => act('autoplan') },
  { id: 'month', f: 'month', icon: 'book', s: 'Итог месяца', n: 'Итог месяца', t: 'Пять вопросов, факты рядом и одно изменение на следующий месяц.', run: go('stats', 'month-card'), used: () => S.cfg.months.some(m => m.done) },
  { id: 'audit', f: 'audit', icon: 'clock', s: 'Аудит времени', n: 'Аудит времени', t: 'Покажет, что за день было с пользой, а что по привычке.', run: go('stats', 'audit-card'), used: () => S.cfg.audits.length > 0 },
  { id: 'year', f: 'year', icon: 'layers', s: 'Мой год', n: 'Мой год', t: 'Карта года с каждым активным днём.', run: go('year') },
  { id: 'theme', icon: 'palette', s: 'Тема', n: 'Сменить тему', t: 'Больше двадцати готовых тем: светлые, тёмные, яркие.', run: () => act('theme-all') },
  { id: 'letter', f: 'letter', icon: 'edit', s: 'Письмо себе', n: 'Письмо себе', t: 'Напишите сейчас, откроется через год.', run: go('year', 'letter-card'), used: () => S.cfg.letters.length > 0 }
];
const CMAP = Object.fromEntries(CATALOG.map(x => [x.id, x])), PINS = ['place', 'easy', 'trip', 'friends'];

const st = () => S.cfg.profile.disc || {};
const put = o => { S.cfg.profile.disc = { ...st(), ...o }; save(); };
const list = k => st()[k] || [];
export const used = id => list('tried').includes(id) || !!(CMAP[id].used && CMAP[id].used());
export const markUsed = id => { if (CMAP[id] && !list('tried').includes(id)) put({ tried: [...list('tried'), id] }); };
// Обычное нажатие в любом месте приложения тоже считается знакомством с функцией.
const BY = { place: 'place', 'tour-place': 'place', 'mood-on': 'easy', 'trip-ok': 'trip', autoplan: 'autoplan', 'mo-open': 'month' };
export const noteUse = a => { if (BY[a]) markUsed(BY[a]); };

// Функцию убрали сами — на главную и в подсказки она не лезет. Выключенную режимом «Просто» показать можно.
const chain = id => [id, ...((FMAP[id] || {}).deps || []).flatMap(chain)];
const welcome = x => !x.f || chain(x.f).every(id => ownOn(id) || offByMode(id));
function run(id) {
  const x = CMAP[id]; if (!x) return;
  const off = x.f && !isOn(x.f); if (off) chain(x.f).forEach(i => setFeature(i, true));
  markUsed(id); if (off) save();
  closeModal(); UI.render(); x.run();
  if (off) toast(`«${x.n}» включено. Убрать можно в «Настройках».`, 'ok');
}

/* ---------- кнопки на главной ---------- */
export const pins = () => (st().pins || PINS).filter(id => CMAP[id] && welcome(CMAP[id])).slice(0, MAX);
export const pinned = id => isOn('h-quick') && pins().includes(id);
export function quickRow() {
  if (!isOn('h-quick') || needsStart()) return ''; const L = pins();
  return `<section class="ds" id="ds-row" aria-label="Быстрые кнопки">${L.length ? `<div class="ds-g" style="--n:${L.length}">${L.map(id => `<button class="ds-b" data-a="ds-run" data-v="${id}">${ic(CMAP[id].icon)}<span>${CMAP[id].s}</span></button>`).join('')}</div>` : ''}<button class="btn sm ghost ds-all" data-a="ds-all">Что умеет приложение ${ic('right')}</button></section>`;
}

/* ---------- «Что умеет приложение» ---------- */
const top = t => `<div class="card-h"><h2>${t}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>`;
export const allBtn = () => `<button class="nav-btn" data-a="ds-all" title="Что умеет приложение" aria-label="Что умеет приложение">${ic('spark')}<span data-s="Умеет">Что умеет приложение</span></button>`;
const allSheet = () => openModal(`${top('Что умеет приложение')}<div class="ds-l"><div class="ds-i" data-i="tour"><span class="hi">${ic('spark')}</span><div class="grow"><b>Знакомство за минуту</b><div class="mu sm">Три экрана на готовом примере.</div></div><button class="btn sm" data-a="tour-start">Посмотреть</button></div>${CATALOG.map(x => `<div class="ds-i" data-i="${x.id}"><span class="hi">${ic(x.icon)}</span><div class="grow"><b>${esc(x.n)}</b>${used(x.id) ? ` <span class="ds-ok" role="img" aria-label="уже пробовали">${ic('check')}</span>` : ''}<div class="mu sm">${esc(x.t)}</div></div><button class="btn sm${used(x.id) ? ' ghost' : ''}" data-a="ds-run" data-v="${x.id}">${used(x.id) ? 'Открыть' : 'Попробовать'}</button></div>`).join('')}</div>
  <div class="acts"><button class="btn" data-a="ds-pins">${ic('edit')} Кнопки на главной</button></div>`);
const pinSheet = () => { const L = pins(); openModal(`${top('Кнопки на главной')}<div class="mu sm">Выберите до четырёх. Ничего не выбрано — ряда кнопок не будет.</div>
  <div class="chips" id="ds-p" style="margin-top:12px">${CATALOG.map(x => { const v = isOn('h-quick') && L.includes(x.id); return `<button type="button" class="chip${v ? ' on' : ''}" data-a="ds-pin" data-v="${x.id}" aria-pressed="${v}">${esc(x.n)}</button>`; }).join('')}</div>
  <div class="acts"><button class="btn p" data-a="ds-save">${ic('check')} Сохранить</button><button class="btn ghost" data-a="ds-all">Назад</button></div>`); };

/* ---------- подсказка к месту ---------- */
// Три дела, которые в один и тот же момент идут одновременно: сегодня и шесть дней вперёд.
export function crowded() {
  for (let i = 0; i < 7; i++) {
    const L = dayItems(key(addDays(today(), i))).filter(x => x.start && x.end && mins(x.end) > mins(x.start));
    if (L.some(a => L.filter(b => mins(b.start) <= mins(a.start) && mins(b.end) > mins(a.start)).length >= 3)) return true;
  }
  return false;
}
const missed = () => { let n = 0; for (let i = 1; i <= 5; i++) { const k = key(addDays(today(), -i)); if (!beforeStart(k) && !dayOff(k) && dayActs(k).length && !dayMet(k)) n++; } return n; };
const NUDGES = [
  { id: 'easy', t: 'Последние дни идут тяжело. Можно включить минимум: короткую версию дня, которая тоже засчитается.', when: () => !streakAlert() && !isShown() && !dayOff(T()) && !easyDay(T()) && missed() >= 2 && dayActs(T()).some(x => x.st === 0 && x.kind !== 'task') },
  { id: 'place', t: 'В расписании три дела стоят на одно время. Помощник подскажет, где есть свободное место.', when: crowded },
  { id: 'month', t: 'Месяц заканчивается. Можно подвести итог: пять вопросов и факты рядом.', when: () => !isOn('month') && (today().getDate() >= 28 || today().getDate() <= 3) },
  { id: 'autoplan', t: 'Накопились задачи без даты. Приложение разложит их по свободным окнам, а вы проверите.', when: () => S.cfg.tasks.filter(t => !t.done && !t.plan).length >= 5 },
  { id: 'friends', t: 'Серия уже больше недели. Можно позвать друга и идти вместе.', when: () => streakInfo().n >= 7 }
];
const ago = k => Math.round((parseKey(T()) - parseKey(k)) / 864e5);
export function nudge() {
  if (needsStart() || !hasPersonalData()) return null;
  const seen = st().seen || {}, fit = x => !used(x.id) && !list('no').includes(x.id) && welcome(CMAP[x.id]) && x.when();
  const now = NUDGES.find(x => seen[x.id] === T()); if (now) return fit(now) ? now : null;
  if (Object.values(seen).some(k => ago(k) < GAP)) return null;
  return NUDGES.find(x => !(seen[x.id] && ago(seen[x.id]) < AGAIN) && fit(x)) || null;
}
export function nudgeCard() {
  const x = nudge(); if (!x) return '';
  if ((st().seen || {})[x.id] !== T()) put({ seen: { ...st().seen, [x.id]: T() } });
  return `<div class="card" id="nudge" data-f="${x.id}"><div class="row" style="gap:10px;align-items:flex-start">${ic(CMAP[x.id].icon)}<div class="grow"><b class="sm">${esc(CMAP[x.id].n)}</b><div class="mu sm">${x.t}</div></div></div><div class="row wrap uacts"><button class="btn sm p" data-a="ds-run" data-v="${x.id}">Попробовать</button><button class="btn sm ghost" data-a="ds-no" data-v="${x.id}">Не показывать</button></div></div>`;
}

on({
  'ds-run': el => run(el.dataset.v),
  'ds-all': allSheet,
  'ds-pins': pinSheet,
  'ds-pin': el => {
    const v = !el.classList.contains('on'); if (v && $$('#ds-p .on').length >= MAX) { toast('Помещается четыре. Сначала уберите одну.'); return; }
    el.classList.toggle('on', v); el.setAttribute('aria-pressed', v);
  },
  'ds-save': () => {
    const L = $$('#ds-p .on').map(b => b.dataset.v), was = pins().filter(id => L.includes(id));
    L.forEach(id => { const f = CMAP[id].f; if (f && !isOn(f) && !welcome(CMAP[id])) chain(f).forEach(i => setFeature(i, true)); });
    setFeature('h-quick', L.length > 0); if (L.length) put({ pins: [...was, ...L.filter(id => !was.includes(id))] }); else save();
    closeModal(); UI.render(); toast(L.length ? 'Кнопки сохранены.' : 'Ряд кнопок убран. Вернуть можно в «Ещё → Что умеет приложение».', 'ok');
  },
  'ds-no': el => { put({ no: [...new Set([...list('no'), el.dataset.v])] }); UI.render(); toast('Больше не покажу. Функция есть в «Ещё → Что умеет приложение».'); }
});
