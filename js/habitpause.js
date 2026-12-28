// Пауза одной привычки: травма, поездка без зала. Хранится в самой привычке: ps: [{ from, to }], to '' — пока не вернут.
// В дни паузы привычка не показывается, не напоминает и не входит в проценты; серия и прошлые отметки остаются.
import { esc, key, parseKey, addDays, today, fmt } from './util.js';
import { S, save } from './store.js';
import { pausedOn } from './schedule.js';
import { UI, on, toastUndo } from './ui.js';

const T = () => key(today()), day = k => fmt(parseKey(k), { day: 'numeric', month: 'long' });
export const pauseNow = h => (h.ps || []).find(p => T() >= p.from && (!p.to || T() <= p.to)) || null;
export const pauseText = p => (p.to ? `на паузе, вернётся ${day(key(addDays(parseKey(p.to), 1)))}` : 'на паузе');
// v: число дней, считая сегодня; 'open' — пока не вернут; 'end' — вернуть сейчас. Идущая пауза меняет конец, а не заводится заново.
export function setPause(h, v) {
  const p = pauseNow(h);
  if (v === 'end') {
    if (!p) return; if (p.from === T()) h.ps = h.ps.filter(x => x !== p); else p.to = key(addDays(today(), -1));
    if (!h.ps.length) delete h.ps; return;
  }
  const to = v === 'open' ? '' : key(addDays(today(), +v - 1));
  if (p) p.to = to; else h.ps = [...(h.ps || []), { from: T(), to }].slice(-50);
}
export function pauseField(h) {
  if (!h.id) return ''; const p = pauseNow(h);
  return `<label class="fl" for="m-pause">Пауза</label><select class="in" id="m-pause"><option value="">${p ? esc(pauseText(p)).replace(/^н/, 'Н') : 'Нет'}</option>${p ? '<option value="end">Вернуть сейчас</option>' : ''}${[['7', 'На неделю'], ['14', 'На две недели'], ['30', 'На 30 дней'], ['open', 'Пока не верну']].map(([v, t]) => `<option value="${v}">${t}${p ? ' с сегодняшнего дня' : ''}</option>`).join('')}</select>
  <div class="mu xs" style="margin-top:6px">На паузе привычка не появляется в плане, не напоминает и не снижает процент. Серия и отметки остаются.</div>`;
}
on({
  'hp-end': el => {
    const id = el.dataset.v, h = S.cfg.habits.find(x => x.id === id); if (!h || !pausedOn(h, T())) return;
    const was = JSON.stringify(h.ps); setPause(h, 'end'); save(); UI.render();
    toastUndo(`«${h.title}» снова в плане.`, () => { const x = S.cfg.habits.find(y => y.id === id); if (x) { x.ps = JSON.parse(was); save(); UI.render(); } }, 'ok');
  }
});
