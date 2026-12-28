// Последние недели привычки «N раз в неделю»: где норма набрана, а где нет. Считается по отметкам, ничего не хранит.
import { key, addDays, today, weekStart, fmt, plural, parseKey } from './util.js';
import { flexOn, weekState } from './schedule.js';

const N = 8;
// Недели от старой к текущей: { from, need, done, st }. st: ok — норма есть, miss — нет, now — неделя идёт, off — отпуск или пауза.
// Недели до перехода на «N раз в неделю» не входят: тогда у привычки были точные дни.
export function habitWeeks(h, n = N) {
  const L = [], m = weekStart(today());
  for (let i = n - 1; i >= 0; i--) {
    const a = addDays(m, -7 * i), end = key(addDays(a, 6)); if (!flexOn(h, end)) continue;
    const s = weekState(h, end); L.push({ from: key(a), need: s.need, done: s.done, st: !s.need && !s.done ? 'off' : s.done >= s.need ? 'ok' : i ? 'miss' : 'now' });
  }
  return L;
}
// Сколько недель с нормой из прошедших (текущая — только если уже набрана) и сколько подряд сейчас. Отпуск и пауза не в счёт.
export function weeksSum(L) {
  const D = L.filter(x => x.st === 'ok' || x.st === 'miss'); let run = 0;
  for (let i = D.length - 1; i >= 0 && D[i].st === 'ok'; i--) run++;
  return { ok: D.filter(x => x.st === 'ok').length, of: D.length, run };
}
const day = k => fmt(parseKey(k), { day: 'numeric', month: 'short' });
export function weeksRow(h) {
  if (!h.week) return ''; const L = habitWeeks(h), s = weeksSum(L); if (!L.length) return '';
  const say = x => `Неделя с ${day(x.from)}: ${x.st === 'off' ? 'отпуск или пауза' : `${x.done} из ${x.need}${x.st === 'now' ? ', ещё идёт' : ''}`}`;
  return `<div class="hweeks">${L.map(x => `<i class="${x.st}" role="img" title="${say(x)}" aria-label="${say(x)}">${x.st === 'off' ? '–' : x.done}</i>`).join('')}</div><div class="mu xs" style="margin-top:4px">${s.of ? `Норма набрана: ${s.ok} из ${s.of} ${plural(s.of, 'недели', 'недель', 'недель')}${s.run > 1 ? ` · ${s.run} ${plural(s.run, 'неделя', 'недели', 'недель')} подряд` : ''}` : 'Первая неделя ещё идёт'}</div>`;
}
