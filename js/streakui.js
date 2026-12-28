// Карточки серии на главной: «под угрозой», срыв и «Нет настроения» (день на минимальные версии).
// Сами правила серии — в schedule.js.
import { $, $$, esc, key, today, plural, toast, addDays } from './util.js';
import { S, save, dayLog } from './store.js';
import { streakInfo, judge, dayActs, dayMet, dayOff, easyDay, setEasy } from './schedule.js';
import { setTaskDone } from './recur.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { isShown } from './comeback.js';
import { needsStart } from './start.js';
import { UI, on, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const T = () => key(today()), days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
export function leftToday(now = new Date()) {
  const e = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), m = Math.max(1, Math.ceil((e - now) / 60e3)), h = Math.floor(m / 60);
  return [h ? h + ' ч' : '', m % 60 || !h ? m % 60 + ' мин' : ''].filter(Boolean).join(' ');
}
// Какое действие предложить: то, которое засчитает день. Сначала с минимальной версией.
export function pickAct(k = T()) {
  const j = judge(k), L = dayActs(k).filter(x => x.st === 0 || x.st === 2).filter(x => !j.linked || x.dir);
  return L.find(x => x.min) || (j.linked || j.left === 1 ? L[0] : null) || null;
}
const actBtn = () => {
  const a = pickAct(), any = dayActs(T()).some(x => x.st === 0 && x.kind !== 'task');
  if (a) return `<div class="sm st-a"><span class="mu">${a.min ? 'Минимум на сегодня' : 'Действие на сегодня'}</span><b>${esc(a.title)}${a.min ? ' — ' + esc(a.min) : ''}</b></div><button class="btn p big" data-a="do-min" data-k="${a.kind}" data-v="${esc(a.id)}">${ic('check')} ${a.min ? 'Минимум сделан' : 'Сделано'}</button>`;
  if (any && isOn('minimum')) return `<div class="mu sm">Минимальных версий пока нет. Задайте одну — и её хватит, чтобы засчитать день.</div><button class="btn p big" data-a="min-sheet">Задать минимум</button>`;
  return `<div class="mu sm">На сегодня ничего не стоит. Добавьте одно небольшое действие.</div><button class="btn p big" data-a="${isOn('habits') ? 'new-habit' : isOn('schedule') ? 'new-event' : 'new-task'}">${ic('plus')} Добавить действие</button>`;
};
// Что показать: 'risk', 'lost' или ''. Срыв после долгого перерыва показывает карточка возвращения.
export function streakAlert() {
  if (!isOn('h-streak') || needsStart()) return '';
  const s = streakInfo(); if (s.status === 'risk') return 'risk';
  return s.status === 'lost' && !(S.cfg.run && S.cfg.run.ack === s.lostAt) && !isShown() ? 'lost' : '';
}
export function streakCard() {
  const v = streakAlert(); if (!v) return '';
  const s = streakInfo();
  const late = s.missed && s.missed < key(addDays(today(), -1)); // между пропуском и сегодня был отпуск
  if (v === 'risk') return `<div class="card st-risk" id="streak-risk"><div class="row pr-h">${ic('flame', 'pr-i')}<div class="grow"><b>Серия под угрозой: ${days(s.n)}</b><div class="mu sm">${late ? 'Перед отпуском был' : 'Вчера'} пропуск. Сделайте минимум сегодня, иначе серия сгорит.</div></div>${rmX('h-streak')}</div>
    <div class="st-t">До конца дня <b data-left>${leftToday()}</b></div>${actBtn()}
    <div class="mu xs">Отметка за ${late ? 'тот день' : 'вчера'} попадёт в статистику, но серию не вернёт.</div></div>`;
  return `<div class="card" id="streak-lost"><div class="row pr-h">${ic('flame', 'pr-i')}<div class="grow"><b>Срыв. Серия: 0</b><div class="mu sm">Начните первый день сегодня. Было ${days(s.lost)} — отметки, рекорд и значки остались.</div></div>${rmX('h-streak')}</div>
    <button class="btn p big" data-a="streak-start">Начать первый день</button></div>`;
}
// «Нет настроения»: карточка видна, пока день не засчитан или уже переключён.
export function moodCard() {
  const k = T(); if (!isOn('minimum') || needsStart() || dayOff(k)) return '';
  const easy = easyDay(k), met = dayMet(k);
  if (!easy && (met || !dayActs(k).some(x => x.st === 0 && x.kind !== 'task'))) return '';
  return easy ? `<div class="card mood on"><div class="grow"><b class="sm">${met ? 'День засчитан' : 'Минимальный день'}</b><div class="mu xs">${met ? 'Продолжать не обязательно.' : 'Сегодня хватит короткой версии.'}</div></div><button class="btn sm ghost" data-a="mood-off">Вернуть полный</button></div>`
    : `<div class="card mood"><div class="grow mu sm">Тяжёлый день? Хватит минимума.</div><button class="btn sm" data-a="mood-on">${ic('moon')} Нет настроения</button></div>`;
}
// Минимальные версии одним списком: то, что стоит сегодня.
const sheetActs = () => dayActs(T()).filter(x => x.kind !== 'task' && x.st !== 1).sort((a, b) => !!b.dir - !!a.dir).slice(0, 12);
const findRef = (kind, id) => S.cfg[kind === 'habit' ? 'habits' : kind === 'event' ? 'events' : 'schedule'].find(x => x.id === id);
export function minSheet() {
  const L = sheetActs(); if (!L.length) { toast('На сегодня нет привычек и дел без отметки.'); return; }
  openModal(`<div class="card-h"><h2>Минимум на тяжёлый день</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">То, что вы сделаете даже без сил: 10 минут вместо часа. Достаточно заполнить одно. Запомнится и на следующие разы.</div>
    ${L.map((x, i) => `<label class="fl" for="ms-${i}">${esc(x.title)}</label><input class="in" id="ms-${i}" data-ms data-k="${x.kind}" data-v="${esc(x.id)}" maxlength="120" value="${esc(x.min)}" placeholder="${i ? '' : 'Например, 10 минут'}">`).join('')}
    <div class="acts"><button class="btn p" data-a="min-save">${ic('check')} Включить минимальный день</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
function easyOn() { setEasy(T(), true); save(); UI.render(); toastUndo('Сегодня — минимальные версии.', () => { setEasy(T(), false); save(); }, 'ok'); }
on({
  'mood-on': () => (dayActs(T()).some(x => x.st === 0 && x.min) ? easyOn() : minSheet()),
  'mood-off': () => { setEasy(T(), false); save(); UI.render(); },
  'min-sheet': minSheet,
  'min-save': () => {
    const L = $$('#modal [data-ms]'); if (!L.some(e => e.value.trim())) { toast('Заполните хотя бы одно поле.', 'bad'); const f = $('#ms-0'); if (f) f.focus(); return; }
    L.forEach(e => { const x = findRef(e.dataset.k, e.dataset.v), v = e.value.trim().slice(0, 120); if (x) { if (v) x.min = v; else delete x.min; } });
    closeModal(); easyOn();
  },
  // Сделать предложенное действие: минимальная версия, если она есть, иначе обычная отметка. День отдыха не мешает.
  'do-min': el => {
    const { k: kind, v: id } = el.dataset, k = T(), lg = dayLog(k, true), min = (pickAct() || {}).id === id ? pickAct().min : '';
    if (kind === 'task') { const t = S.cfg.tasks.find(x => x.id === id); if (!t) return; setTaskDone(t, true); }
    else { lg[kind === 'habit' ? 'h' : 's'][id] = 1; if (min) (lg.m = lg.m || {})[id] = 1; }
    save(); UI.render();
    toastUndo(min ? 'Минимум сделан, день засчитан.' : 'Сделано, день засчитан.', () => { if (kind === 'task') { const t = S.cfg.tasks.find(x => x.id === id); if (t) setTaskDone(t, false); } else delete dayLog(k, true)[kind === 'habit' ? 'h' : 's'][id]; save(); }, 'ok');
  },
  'streak-start': () => { const s = streakInfo(); if (S.cfg.run) S.cfg.run.ack = s.lostAt; save(); UI.render(); toast('Сделайте одно действие сегодня — это будет первый день.'); const p = $('#plan'); if (p) p.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
});
