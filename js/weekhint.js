// Подсказка на неделю: с четверга главная говорит о привычках «N раз в неделю», которые скоро будет некуда отложить.
// Не показывается в отпуск и день отдыха, если сегодня уже отмечено или успеть за неделю нельзя: упрекать незачем.
import { esc, key, today, plural } from './util.js';
import { S, dayLog } from './store.js';
import { flexOn, weekState, dayOff, pausedOn } from './schedule.js';
import { isOn } from './features.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:week-hint', FROM = 3; // 0 — понедельник, 3 — четверг
// more — сколько раз осталось, left — сколько дней, считая сегодня.
export function weekHints(now = today()) {
  const k = key(now); if (!isOn('habits') || dayOff(k) || (now.getDay() + 6) % 7 < FROM) return [];
  return S.cfg.habits.filter(h => flexOn(h, k) && !pausedOn(h, k) && !dayLog(k).h[h.id]).map(h => { const s = weekState(h, k); return { h, more: s.need - s.done, left: s.left }; })
    .filter(x => x.more > 0 && x.more <= x.left && x.left - x.more <= 1).sort((a, b) => (a.left - a.more) - (b.left - b.more)).slice(0, 3);
}
const times = n => `${n} ${plural(n, 'раз', 'раза', 'раз')}`;
export const hintText = x => (x.left === 1 ? 'Осталось 1 раз, сегодня последний день' : `Осталось ${times(x.more)} за ${x.left} ${plural(x.left, 'день', 'дня', 'дней')}${x.more === x.left ? ', откладывать уже некуда' : ''}`);
// «Скрыть» — на сегодня: завтра подсказка вернётся, если дело не сдвинулось.
const hidden = () => { try { return localStorage.getItem(LS) === key(today()); } catch (e) { return false; } };
export function weekHintCard() {
  if (!isOn('h-week') || hidden()) return ''; const L = weekHints(); if (!L.length) return '';
  const T = key(today());
  return `<div class="card" id="week-hint"><div class="card-h"><h2>До конца недели</h2><button class="btn sm ghost" data-a="wk-hide">Скрыть</button></div>${L.map(x => `<div class="habit"><div class="grow"><b class="sm">${esc(x.h.title)}</b><div class="mu xs">${hintText(x)}</div></div><button class="btn sm" data-a="tog-habit" data-v="${esc(x.h.id)}" data-d="${T}">${ic('check')} Сделано</button></div>`).join('')}</div>`;
}
on({ 'wk-hide': () => { try { localStorage.setItem(LS, key(today())); } catch (e) { /* нет хранилища */ } UI.render(); } });
