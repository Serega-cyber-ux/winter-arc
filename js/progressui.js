// Фокус и прогресс — интерфейс: таймер фокуса (кнопка в задаче и полоса внизу экрана), дневник дня,
// трекеры чисел, еженедельный обзор, сезон «Winter Arc». Расчёты — в progress.js.
import { $, $$, esc, uid, key, today, parseKey, addDays, fmt, toast, plural, pct, isTime } from './util.js';
import { S, save, dayLog, cat, HORIZONS } from './store.js';
import { isOn } from './features.js';
import { rmBtn, rmX } from './featureui.js';
import { UI, on, head, openModal, closeModal, emptyBox } from './ui.js';
import { ic } from './icons.js';
import { advice } from './praise.js';
import './share.js';
import { previewTone, notifyState } from './alarm.js';
import { parseQuick } from './quick.js';
import { addQuick } from './quicksave.js';
import { friendsCard } from './friends.js';
import { firstOnOrAfter } from './recur.js';
import { AVG_NAME, AVG_NOTE, streakInfo, ICE } from './schedule.js';
import {
  goalUnits, goalProgress, focusSeconds, addFocus, focusByTask, JOURNAL, journal, correlations,
  tval, series, lastValue, reviewData, reviewDue, reviewWeek, season, badges, recent, trackerSteps
} from './progress.js';
export { goalProgress };

const short = k => fmt(parseKey(k), { day: 'numeric', month: 'short' });
const mmss = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
export const durTxt = sec => { const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '') : m + ' мин'; };

/* =========================================================================
   Таймер фокуса
   ========================================================================= */
// Время считается от момента запуска (focus.run.start), а не тиками таймера: свёрнутое
// или перезапущенное приложение показывает верное время, а при остановке записывается реальная длительность.
const F = () => S.cfg.focus;
const running = id => F().run && F().run.task === id;
export function focusBtn(t) {
  if (!isOn('focus') || t.done) return '';
  return running(t.id) ? `<button class="btn sm p" data-a="fc-stop" title="Остановить и записать время">■ <span data-fc>${mmss((Date.now() - F().run.start) / 1000)}</span></button>`
    : `<button class="btn sm ghost" data-a="fc-start" data-v="${esc(t.id)}" title="Таймер фокуса: ${F().work} мин">${ic('timer')}<span class="hide-sm"> Фокус</span></button>`;
}
export function spentTag(t) {
  if (!isOn('focus') || !t.spent) return '';
  const over = t.spent / 60 > t.duration * 1.2;
  return `<span class="tag ${over ? 'warn' : ''}" title="Сколько ушло на задачу по таймеру">${ic('timer')}${esc(durTxt(t.spent))} из ${t.duration} мин</span>`;
}
function signal(title, body) {
  try { if (S.cfg.settings.alarmSound) previewTone(); } catch (e) {}
  toast(title + (body ? '. ' + body : ''), 'ok');
  if (notifyState() === 'granted') try { navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r => r && r.showNotification(title, { body, tag: 'focus', icon: 'icon-192.png' })); } catch (e) {}
}
function stopRun(mode = 'all') {
  const r = F().run; if (!r) return 0;
  const now = Date.now(), end = mode === 'pomo' ? Math.min(now, r.start + F().work * 60e3) : now;
  const sec = mode === 'none' ? 0 : addFocus(r.task, r.start, end);
  F().run = null; return sec;
}
export function renderFocusBar() {
  const box = $('#focusbar'); if (!box) return;
  const f = S.cfg && F();
  if (!f || !isOn('focus') || (!f.run && !f.brk)) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  if (f.run) {
    const t = S.cfg.tasks.find(x => x.id === f.run.task), el = (Date.now() - f.run.start) / 1000, w = f.work * 60, cyc = el % w, n = Math.floor(el / w);
    box.innerHTML = `<div class="fbar"><span class="fdot"></span><div class="grow" style="min-width:0"><div class="tt" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t ? t.title : 'Задача')}</div><div class="mu xs"><b data-fc>${mmss(el)}</b> · помодоро <span data-fcc>${n ? n + ' + ' : ''}${mmss(cyc)}</span> / ${f.work}:00</div></div>
      ${n ? `<button class="btn sm" data-a="fc-break">☕ Перерыв ${f.rest} мин</button>` : ''}<button class="btn sm p" data-a="fc-stop">■ Стоп</button></div>`;
  } else {
    const el = (Date.now() - f.brk.start) / 1000;
    box.innerHTML = `<div class="fbar"><span class="fdot brk"></span><div class="grow"><div class="tt">Перерыв</div><div class="mu xs"><b data-fc>${mmss(el)}</b> / ${f.brk.len}:00</div></div><button class="btn sm" data-a="fc-break-end">Закончить</button></div>`;
  }
}
function tickFocus() {
  if (!S.cfg || !isOn('focus')) return;
  const f = F(), now = Date.now();
  if (f.run) {
    const el = (now - f.run.start) / 1000, n = Math.floor(el / (f.work * 60));
    $$('[data-fc]').forEach(x => { x.textContent = mmss(el); });
    $$('[data-fcc]').forEach(x => { x.textContent = (n ? n + ' + ' : '') + mmss(el % (f.work * 60)); });
    if (n > f.run.sig) { f.run.sig = n; save(); signal(`Помодоро: ${f.work} мин фокуса`, `Можно сделать перерыв ${f.rest} мин`); renderFocusBar(); }
  } else if (f.brk) {
    const el = (now - f.brk.start) / 1000;
    $$('[data-fc]').forEach(x => { x.textContent = mmss(el); });
    if (el >= f.brk.len * 60) { f.brk = null; save(); signal('Перерыв окончен', 'Можно продолжать'); renderFocusBar(); }
  }
}
export function initFocus() { renderFocusBar(); setInterval(tickFocus, 1000); document.addEventListener('visibilitychange', tickFocus); }
on({
  'fc-start': el => {
    const f = F(), id = el.dataset.v; let rec = 0;
    if (f.run) rec = stopRun();
    f.run = { task: id, start: Date.now(), sig: 0 }; f.brk = null;
    save(); if (rec) toast('Записано по прошлой задаче: ' + durTxt(rec)); UI.render(); renderFocusBar();
  },
  'fc-stop': () => {
    const r = F().run; if (!r) return;
    const el = (Date.now() - r.start) / 1000;
    // Таймер шёл очень долго (например, забыли остановить) — спросить, сколько записать.
    if (el > 4 * 3600) {
      openModal(`<div class="card-h"><h2>Таймер шёл ${esc(durTxt(el))}</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div class="mu sm">Похоже, таймер забыли остановить. Сколько времени записать на задачу?</div>
        <div class="acts"><button class="btn p" data-a="fc-stop-ok" data-v="pomo">${F().work} мин (одно помодоро)</button><button class="btn" data-a="fc-stop-ok" data-v="all">Всё время</button><button class="btn ghost" data-a="fc-stop-ok" data-v="none">Ничего</button></div>`);
      return;
    }
    const sec = stopRun(); save(); toast('Записано: ' + durTxt(sec), 'ok'); UI.render(); renderFocusBar();
  },
  'fc-stop-ok': el => { const sec = stopRun(el.dataset.v); save(); closeModal(); toast('Записано: ' + durTxt(sec), 'ok'); UI.render(); renderFocusBar(); },
  'fc-break': () => { const sec = stopRun(); F().brk = { start: Date.now(), len: F().rest }; save(); toast('Записано: ' + durTxt(sec) + '. Перерыв ' + F().rest + ' мин'); UI.render(); renderFocusBar(); },
  'fc-break-end': () => { F().brk = null; save(); renderFocusBar(); }
});
// Статистика: время фокуса за период и «планировал / ушло».
export function focusStatsCard(from, to) {
  if (!isOn('focus')) return '';
  const L = focusByTask(from, to), total = L.reduce((s, x) => s + x.spent, 0);
  return `<div class="card" style="margin-top:14px"><div class="card-h"><h2>Фокус</h2><span class="mu sm">${total ? 'за период ' + esc(durTxt(total)) : ''}</span></div>
    ${L.length ? L.slice(0, 12).map(x => { const d = Math.round(x.total / 60) - x.plan; return `<div class="row between sm" style="padding:5px 0;gap:10px"><span class="grow">${esc(x.title)}${x.done ? ' <span class="tag ok">выполнена</span>' : ''}</span><span class="mu xs" style="text-align:right">планировал ${x.plan} мин, ушло ${esc(durTxt(x.total))}${x.plan ? ` <b class="${d > 0 ? 'warn-t' : ''}">${d > 0 ? '+' : ''}${d} мин</b>` : ''}</span></div>`; }).join('') : '<div class="mu sm">Запустите «Фокус» в задаче — здесь появится, сколько времени реально ушло.</div>'}</div>`;
}

/* =========================================================================
   Дневник дня
   ========================================================================= */
export function journalForm(k) {
  const j = journal(k) || {};
  const scale = (f, name) => `<div class="jrow"><span class="sm">${name}</span><div class="jsc">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${j[f] === n ? 'on' : ''}" data-a="j-set" data-f="${f}" data-v="${n}" data-d="${k}" aria-label="${name}: ${n}" aria-pressed="${j[f] === n}">${n}</button>`).join('')}</div></div>`;
  return `<div class="jform">${JOURNAL.map(([f, n]) => scale(f, n)).join('')}
    <div class="jrow"><label class="sm" for="j-sleep-${k}">Сон, часов</label><input class="in t" type="number" min="0" max="24" step="0.5" id="j-sleep-${k}" data-c="j-sleep" data-d="${k}" value="${j.sleepH || ''}" placeholder="7.5" style="width:90px;min-height:34px;padding:5px 8px"></div>
    <div class="mu xs">1 — очень плохо, 5 — отлично. Записи остаются на устройстве.</div></div>`;
}
export function journalHomeCard() {
  if (!isOn('h-journal')) return '';
  const k = key(today());
  return `<div class="card"><div class="card-h"><h2>Как день?</h2><div class="row"><button class="btn sm ghost" data-a="go" data-v="journal">Дневник</button>${rmX('h-journal')}</div></div>${journalForm(k)}</div>`;
}
function corrCard() {
  const r = correlations();
  const ok = r.list.filter(x => x.ok);
  return `<div class="card"><div class="card-h"><div><h2>Связи с выполнением</h2><div class="mu xs" style="margin-top:3px">Сравнение средних процентов выполнения в разные дни. Это совпадение во времени, а не доказательство причины.</div></div></div>
    ${ok.length ? ok.map(x => `<div class="corr"><div>В дни ${esc(x.a)} выполнено в среднем <b>${x.pa}%</b>, в дни ${esc(x.b)} — <b>${x.pb}%</b>${Math.abs(x.pa - x.pb) >= 3 ? ` (на ${Math.abs(x.pa - x.pb)} ${plural(Math.abs(x.pa - x.pb), 'пункт', 'пункта', 'пунктов')} ${x.pa < x.pb ? 'меньше' : 'больше'})` : ' — почти без разницы'}.</div><div class="mu xs">Посчитано по ${x.used} ${plural(x.used, 'дню', 'дням', 'дням')}: ${x.lo} и ${x.hi}.</div></div>`).join('')
      : `<div class="mu sm">Пока мало данных. Связи появятся, когда в дневнике будет хотя бы ${r.need} прошедших дней с отметками дел, и в каждой сравниваемой группе — не меньше 5 дней. Сейчас подходящих дней: ${r.days}.</div>`}</div>`;
}
export function viewJournal() {
  const k = UI.jday || key(today()), T = key(today());
  let h = head('Дневник', 'Настроение, энергия и сон — чтобы видеть, как самочувствие связано с выполнением.', rmBtn('journal'));
  h += `<div class="card"><div class="card-h"><div class="row"><button class="ib" data-a="j-day" data-v="-1" aria-label="Предыдущий день">${ic('left')}</button><div><h2>${k === T ? 'Сегодня' : esc(fmt(parseKey(k), { weekday: 'long' }))}</h2><div class="mu sm">${esc(fmt(parseKey(k), { day: 'numeric', month: 'long' }))}</div></div>${k < T ? `<button class="ib" data-a="j-day" data-v="1" aria-label="Следующий день">${ic('right')}</button>` : ''}</div>${journal(k) ? `<button class="btn sm ghost" data-a="j-clear" data-d="${k}">Очистить</button>` : ''}</div>${journalForm(k)}</div>`;
  const rows = []; for (let i = 0; i < 14; i++) { const d = key(addDays(today(), -i)), j = journal(d); if (j) rows.push([d, j]); }
  h += `<div class="card"><div class="card-h"><h2>Последние 14 дней</h2></div>${rows.length ? `<div class="jtab"><div class="mu xs">День</div>${JOURNAL.map(([, n]) => `<div class="mu xs">${n}</div>`).join('')}<div class="mu xs">Сон, ч</div>${rows.map(([d, j]) => `<div class="sm">${esc(short(d))}</div>${JOURNAL.map(([f]) => `<div class="sm">${j[f] || '—'}</div>`).join('')}<div class="sm">${j.sleepH || '—'}</div>`).join('')}</div>` : '<div class="mu sm">Записей пока нет.</div>'}</div>`;
  return h + corrCard();
}
const setJ = (k, f, v) => { const lg = dayLog(k, true); lg.j = lg.j || {}; if (v === null) delete lg.j[f]; else lg.j[f] = v; if (!Object.keys(lg.j).length) delete lg.j; save(); };
on({
  'j-set': el => { const k = el.dataset.d, f = el.dataset.f, v = +el.dataset.v, cur = journal(k); setJ(k, f, cur && cur[f] === v ? null : v); UI.render(); refreshDayModal(); },
  'j-day': el => { const k = UI.jday || key(today()), n = key(addDays(parseKey(k), +el.dataset.v)); UI.jday = n > key(today()) ? key(today()) : n; UI.render(); },
  'j-clear': el => { const lg = dayLog(el.dataset.d, true); delete lg.j; save(); UI.render(); }
});
const refreshDayModal = () => { if (UI.modal && UI.modal.day && UI.refreshDay) UI.refreshDay(); };
export const JCHANGES = {
  'j-sleep': el => { const v = +String(el.value).replace(',', '.'); if (el.value === '') setJ(el.dataset.d, 'sleepH', null); else if (v > 0 && v <= 24) setJ(el.dataset.d, 'sleepH', Math.round(v * 4) / 4); else { toast('Часы сна — от 0 до 24', 'bad'); return; } toast('Сохранено', 'ok'); }
};

/* =========================================================================
   Трекеры
   ========================================================================= */
const TR = () => S.cfg.trackers;
const fmtN = v => (Math.round(v * 100) / 100).toLocaleString('ru-RU');
function spark(id, goal) {
  const L = series(id, 30), V = L.filter(x => x.v !== null).map(x => x.v);
  if (V.length < 2) return '<div class="mu xs">График появится после двух записей.</div>';
  const all = goal !== null && goal !== undefined ? [...V, goal] : V, lo = Math.min(...all), hi = Math.max(...all), sp = hi - lo || 1;
  const X = i => (i / 29 * 296 + 2).toFixed(1), Y = v => (56 - (v - lo) / sp * 50).toFixed(1);
  const pts = L.map((x, i) => x.v === null ? null : `${X(i)},${Y(x.v)}`).filter(Boolean);
  return `<svg class="spark" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="График за 30 дней">${goal !== null && goal !== undefined ? `<line x1="0" x2="300" y1="${Y(goal)}" y2="${Y(goal)}" class="goal"/>` : ''}<polyline points="${pts.join(' ')}"/>${pts.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2"/>`).join('')}</svg><div class="row between mu xs"><span>${esc(short(L[0].k))}</span><span>мин ${fmtN(Math.min(...V))} · макс ${fmtN(Math.max(...V))}</span><span>сегодня</span></div>`;
}
export function viewTrackers() {
  const k = UI.tday || key(today()), T = key(today()), L = TR().filter(t => !t.off), off = TR().filter(t => t.off);
  let h = head('Трекеры', 'Свои числа: вес, вода, шаги и что угодно ещё. Только цифры и график, без оценок.', `<button class="btn p" data-a="t-new">${ic('plus')} Трекер</button>${rmBtn('trackers')}`);
  h += `<div class="card"><div class="row between"><div class="row"><button class="ib" data-a="t-day" data-v="-1" aria-label="Предыдущий день">${ic('left')}</button><div><b>${k === T ? 'Сегодня' : esc(fmt(parseKey(k), { weekday: 'long' }))}</b><div class="mu xs">${esc(fmt(parseKey(k), { day: 'numeric', month: 'long' }))}</div></div>${k < T ? `<button class="ib" data-a="t-day" data-v="1" aria-label="Следующий день">${ic('right')}</button>` : ''}</div><span class="mu xs">записи за выбранный день</span></div></div>`;
  if (!L.length) return head('Трекеры', 'Свои числа: вес, вода, шаги и что угодно ещё. Только цифры и график, без оценок.', rmBtn('trackers')) + `<div class="card"><h2>Выберите, за чем следить</h2><div class="mu sm" style="margin-top:4px">Можно один или несколько. Лишнее убирается так же легко, записи при этом остаются.</div><div class="tpick">${off.map(t => `<button type="button" class="btn" data-a="t-on" data-v="${esc(t.id)}">${ic('plus')} ${esc(t.name)}</button>`).join('')}<button type="button" class="btn ghost" data-a="t-new">Свой трекер</button></div></div>`;
  h += `<div class="grid g2">${L.map(t => { const v = tval(k, t.id), last = lastValue(t.id); return `<div class="card" style="margin:0"><div class="card-h"><div><h2>${esc(t.name)}</h2><div class="mu xs">${esc(t.unit)}${t.goal !== null ? ' · цель ' + fmtN(t.goal) + ' ' + esc(t.unit) : ''}${last && last.k !== k ? ' · последнее: ' + fmtN(last.v) + ' (' + esc(short(last.k)) + ')' : ''}</div></div><div class="row"><button class="ib" data-a="t-edit" data-v="${esc(t.id)}" aria-label="Изменить трекер">${ic('edit')}</button><button class="ib" data-a="t-off" data-v="${esc(t.id)}" aria-label="Убрать трекер" title="Убрать трекер. Вернуть — внизу этого раздела или в «Настройках» → «Функции приложения».">${ic('eyeoff')}</button></div></div>
    <div class="row" style="gap:8px"><input class="in grow" type="number" step="any" inputmode="decimal" data-c="t-val" data-v="${esc(t.id)}" data-d="${k}" value="${v === null ? '' : v}" placeholder="Значение" aria-label="${esc(t.name)}, ${esc(t.unit)}"><span class="mu sm">${esc(t.unit)}</span></div>
    ${trackerSteps(t).length ? `<div class="chips" style="margin-top:8px">${trackerSteps(t).map(n => `<button class="chip" data-a="t-add" data-v="${esc(t.id)}" data-n="${n}" data-d="${k}" aria-label="${esc(t.name)}: прибавить ${n}">+${fmtN(n)}</button>`).join('')}</div>` : ''}
    ${t.goal !== null && v !== null && !t.body ? `<div class="bar" style="margin-top:10px"><i style="width:${Math.max(0, Math.min(100, t.dir === 'down' ? (v <= t.goal ? 100 : t.goal / v * 100) : v / t.goal * 100)).toFixed(0)}%"></i></div>` : ''}
    <div style="margin-top:10px">${spark(t.id, t.goal)}</div></div>`; }).join('')}</div>`;
  if (off.length) h += `<div class="card" style="margin-top:14px"><div class="card-h"><h2>Ещё можно добавить</h2><span class="mu xs">прежние записи сохранены</span></div>${off.map(t => `<div class="row between" style="padding:6px 0"><span>${esc(t.name)}</span><button class="btn sm" data-a="t-on" data-v="${esc(t.id)}">Добавить</button></div>`).join('')}</div>`;
  return h;
}
function trackerForm(t) {
  openModal(`<div class="card-h"><h2>${t.id ? 'Трекер' : 'Новый трекер'}</h2><div class="row">${t.id ? `<button class="ib" data-a="t-del" data-v="${esc(t.id)}" aria-label="Удалить трекер">${ic('trash')}</button>` : ''}<button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div></div>
    <input type="hidden" id="tr-id" value="${esc(t.id || '')}">
    <div class="grid g2"><div><label class="fl" for="tr-name" style="margin-top:0">Название</label><input class="in" id="tr-name" maxlength="40" value="${esc(t.name || '')}" placeholder="Например: Сон" autofocus></div><div><label class="fl" for="tr-unit" style="margin-top:0">Единица</label><input class="in" id="tr-unit" maxlength="20" value="${esc(t.unit || '')}" placeholder="ч, км, стр."></div></div>
    <div class="grid g2"><div><label class="fl" for="tr-goal">Цель (необязательно)</label><input class="in" type="number" step="any" id="tr-goal" value="${t.goal === null || t.goal === undefined ? '' : t.goal}"></div><div><label class="fl" for="tr-dir">Что лучше</label><select class="in" id="tr-dir">${[['up', 'Больше — лучше'], ['down', 'Меньше — лучше'], ['', 'Без оценки']].map(([v, n]) => `<option value="${v}"${(t.dir || '') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <label class="row sm" style="margin-top:10px;gap:8px"><input type="checkbox" id="tr-body" ${t.body ? 'checked' : ''} style="width:18px;height:18px"> Показатель тела — показывать без оценок; ИИ-коучу отправляется только с отдельного разрешения</label>
    <div class="banner bad" id="tr-err" hidden style="margin-top:12px"></div>
    <div class="acts"><button class="btn p" data-a="t-save">${ic('check')} Сохранить</button><button class="btn ghost" data-a="close">Отмена</button></div>`);
}
on({
  't-day': el => { const k = UI.tday || key(today()), n = key(addDays(parseKey(k), +el.dataset.v)); UI.tday = n > key(today()) ? key(today()) : n; UI.render(); },
  't-add': el => {
    const lg = dayLog(el.dataset.d, true), id = el.dataset.v; lg.t = lg.t || {};
    lg.t[id] = Math.round(((lg.t[id] || 0) + +el.dataset.n) * 1e4) / 1e4; save(); UI.render();
  },
  't-new': () => trackerForm({ dir: 'up', goal: null }),
  't-edit': el => { const t = TR().find(x => x.id === el.dataset.v); if (t) trackerForm(t); },
  't-off': el => { const t = TR().find(x => x.id === el.dataset.v); if (!t) return; t.off = true; save(); toast(`«${t.name}» убран. Вернуть — внизу раздела «Трекеры» или в «Настройках» → «Функции приложения».`); UI.render(); },
  't-on': el => { const t = TR().find(x => x.id === el.dataset.v); if (t) { t.off = false; save(); UI.render(); } },
  't-save': () => {
    const name = $('#tr-name').value.trim().slice(0, 40), unit = $('#tr-unit').value.trim().slice(0, 20), g = $('#tr-goal').value.trim(), id = $('#tr-id').value, e = $('#tr-err');
    if (!name) { e.textContent = 'Введите название.'; e.hidden = false; return; }
    const goal = g === '' ? null : +g.replace(',', '.'); if (goal !== null && !Number.isFinite(goal)) { e.textContent = 'Цель — число.'; e.hidden = false; return; }
    const data = { name, unit, goal, dir: $('#tr-dir').value, body: $('#tr-body').checked };
    const t = id && TR().find(x => x.id === id); if (t) Object.assign(t, data); else TR().push({ id: uid('tr'), ...data, off: false });
    save(); closeModal(); toast('Сохранено', 'ok'); UI.render();
  },
  't-del': el => {
    const id = el.dataset.v, t = TR().find(x => x.id === id); if (!t) return;
    if (!window.confirm(`Удалить трекер «${t.name}» и все его записи? Это нельзя отменить — чтобы только скрыть, нажмите «Убрать».`)) return;
    S.cfg.trackers = TR().filter(x => x.id !== id); Object.values(S.cfg.log).forEach(d => { if (d.t) { delete d.t[id]; if (!Object.keys(d.t).length) delete d.t; } });
    save(); closeModal(); UI.render();
  }
});
export const TCHANGES = {
  't-val': el => {
    const k = el.dataset.d, id = el.dataset.v, raw = String(el.value).trim().replace(',', '.'), lg = dayLog(k, true);
    if (raw === '') { if (lg.t) { delete lg.t[id]; if (!Object.keys(lg.t).length) delete lg.t; } }
    else { const v = +raw; if (!Number.isFinite(v)) { toast('Нужно число', 'bad'); return; } lg.t = lg.t || {}; lg.t[id] = v; }
    save(); toast('Сохранено', 'ok'); UI.render();
  },
  'trk-sw': el => { const t = TR().find(x => x.id === el.dataset.v); if (t) { t.off = !el.checked; save(); UI.render(); } }
};
// Отдельные трекеры в «Функциях приложения».
export const trackerRows = () => isOn('trackers') ? TR().map(t => `<div class="feat sub"><div class="grow"><b>${esc(t.name)}</b><div class="mu xs">трекер${t.unit ? ' · ' + esc(t.unit) : ''}</div></div><label class="switch"><input type="checkbox" data-c="trk-sw" data-v="${esc(t.id)}" ${t.off ? '' : 'checked'} aria-label="${esc(t.name)}"><span></span></label></div>`).join('') : '';

/* =========================================================================
   Цели: прогресс из шагов и задач
   ========================================================================= */
export function goalUnitsLine(g) {
  const u = goalUnits(g); if (!u.length) return '';
  const st = u.filter(x => x.kind !== 'task'), tk = u.filter(x => x.kind === 'task'), both = u.filter(x => x.kind === 'both').length;
  return `<div class="mu xs" style="margin-top:8px">Прогресс: ${[st.length ? `шаги ${st.filter(x => x.done).length}/${st.length}` : '', tk.length ? `задачи ${tk.filter(x => x.done).length}/${tk.length}` : ''].filter(Boolean).join(' · ')}${both ? ` · ${both} ${plural(both, 'задача совпадает', 'задачи совпадают', 'задач совпадают')} с шагами и ${plural(both, 'считается', 'считаются', 'считаются')} один раз` : ''}</div>`;
}

/* =========================================================================
   Еженедельный обзор
   ========================================================================= */
const R = () => S.cfg.review;
export function reviewCard() {
  if (!isOn('review') || !reviewDue()) return '';
  return `<div class="card hero"><div class="row between wrap" style="gap:10px"><div><h2>Обзор недели</h2><div class="mu sm">Пять минут: что получилось, что проседает, план на следующую неделю.</div></div><div class="row"><button class="btn p" data-a="rv-open">${ic('stats')} Открыть обзор</button>${rmX('review')}</div></div></div>`;
}
export const reviewBtn = () => isOn('review') ? `<button class="btn sm" data-a="rv-open">${ic('stats')} Обзор недели</button>` : '';
function reviewModal() {
  const d = reviewData(), stalled = d.stalled.filter(g => !d.zero.includes(g)), WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  openModal(`<div class="card-h"><div><h2>Обзор недели</h2><div class="mu sm">${esc(short(d.from))} — ${esc(short(d.to))}</div></div><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="grid g3"><div class="stat"><b>${d.p === null ? '—' : d.p + '%'}</b><span>${AVG_NAME} · сделано ${d.done} из ${d.tot}</span></div>${isOn('tasks') ? `<div class="stat"><b>${d.tasks.length}</b><span>${plural(d.tasks.length, 'задача сделана', 'задачи сделаны', 'задач сделано')}</span></div>` : ''}${isOn('focus') ? `<div class="stat"><b>${esc(durTxt(d.focus))}</b><span>фокуса</span></div>` : ''}</div>
    ${d.tasks.length ? `<div class="prev-sec"><b>Сделано</b><div class="chips" style="margin-top:8px">${d.tasks.slice(0, 12).map(t => `<span class="chip">${esc(t.title)}</span>`).join('')}${d.tasks.length > 12 ? `<span class="mu xs">и ещё ${d.tasks.length - 12}</span>` : ''}</div></div>` : ''}
    ${d.rates.length ? `<div class="prev-sec"><b>Привычки за неделю</b>${d.rates.map(x => { const w = d.habits.find(y => y.hb.id === x.hb.id), r = x.done / x.n; return `<div class="row between sm rv-r"><span class="grow">${esc(x.hb.title)}${w && w.was ? ` <span class="mu xs">было ${w.was.r}%</span>` : ''}</span><span class="tag ${r >= .8 ? 'ok' : r < .6 ? 'warn' : ''}">${x.done} из ${x.n}</span></div>`; }).join('')}</div>` : ''}
    ${d.p === null ? '' : `<div class="prev-sec rv-w">${ic(d.p >= 60 ? 'flame' : 'bolt')}<span class="sm">${d.p >= 80 ? 'Сильная неделя, вы молодец. Держите тот же темп.' : d.p >= 60 ? 'Хорошая неделя, вы молодец. Есть куда расти — начните с верхней строчки.' : 'Вы молодец, что дошли до обзора. Неделя вышла слабее, чем хотелось: можно поднажать.'}${d.p < 80 ? ' ' + esc(advice()[0].text) : ''}</span></div>`}
    ${d.zero.length ? `<div class="prev-sec"><b>Цели, которые ещё на нуле</b>${d.zero.map(g => `<div class="row between sm rv-r"><span class="grow">${esc(g.title)}</span><span class="tag warn">0%</span></div>`).join('')}<div class="mu xs">Добавьте один маленький шаг на эту неделю — цель сдвинется.</div></div>` : ''}
    ${stalled.length ? `<div class="prev-sec"><b>Цели без движения больше недели</b>${stalled.map(g => `<div class="row between sm rv-r"><span class="grow">${esc(g.title)}</span><span class="tag">${goalProgress(g)}%</span></div>`).join('')}</div>` : ''}
    <div class="prev-sec"><b>План на следующую неделю</b><div class="mu xs" style="margin:3px 0 8px">По одному делу в строке, как в быстром вводе: «пн 19:00 тренировка», «отчёт до пятницы», «купить подарок».</div>
      <textarea class="in" id="rv-plan" rows="4" placeholder="пн 19:00 тренировка&#10;отчёт до пятницы&#10;купить подарок"></textarea>
      <div class="row wrap" style="margin-top:8px;gap:8px"><button class="btn sm p" data-a="rv-plan">${ic('plus')} Добавить в план</button>${UI.rvUndo ? `<button class="btn sm ghost" data-a="rv-plan-undo">${ic('undo')} Убрать добавленное (${UI.rvUndo.length})</button>` : ''}</div></div>
    <div class="prev-sec"><b>Когда обзор</b><div class="row wrap" style="gap:10px;margin-top:8px"><select class="in t" data-c="rv-set" data-f="day" aria-label="День обзора">${[1, 2, 3, 4, 5, 6, 0].map(n => `<option value="${n}"${R().day === n ? ' selected' : ''}>${WD[n]}</option>`).join('')}</select><input class="in t" type="time" data-c="rv-set" data-f="time" value="${esc(R().time)}" style="min-height:34px;padding:5px 8px" aria-label="Время обзора"></div>
      <div class="mu xs" style="margin-top:6px">В это время на главной появится карточка обзора${isOn('notify') ? ' и придёт напоминание' : ''}.</div></div>
    <div class="acts"><button class="btn p" data-a="rv-done">${ic('check')} Готово</button><button class="btn ghost" data-a="close">Закрыть</button></div>`, true);
}
// Строки плана → задачи и дела (как быстрый ввод, но сразу сохраняются; можно убрать одной кнопкой).
export function planLines(text, now = new Date()) {
  const ids = [];
  String(text || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 30).forEach(line => {
    const q = parseQuick(line, now); if (!q.title) return;
    const r = addQuick(q); if (r) ids.push(r.id);
  });
  return ids;
}
on({
  'rv-open': () => reviewModal(),
  'rv-plan': () => {
    const ids = planLines($('#rv-plan').value);
    if (!ids.length) { toast('Напишите хотя бы одно дело'); return; }
    UI.rvUndo = [...(UI.rvUndo || []), ...ids]; save();
    toast(`Добавлено в план: ${ids.length}`, 'ok'); reviewModal(); UI.render();
  },
  'rv-plan-undo': () => {
    const L = new Set(UI.rvUndo || []), c = S.cfg;
    c.tasks = c.tasks.filter(x => !L.has(x.id)); c.events = c.events.filter(x => !L.has(x.id)); c.schedule = c.schedule.filter(x => !L.has(x.id));
    UI.rvUndo = null; save(); toast('Добавленное убрано'); reviewModal(); UI.render();
  },
  'rv-done': () => { R().last = key(today()); UI.rvUndo = null; save(); closeModal(); toast('Обзор недели завершён', 'ok'); UI.render(); }
});
export const RCHANGES = {
  'rv-set': el => { const f = el.dataset.f; if (f === 'day') R().day = +el.value; else if (isTime(el.value)) R().time = el.value; save(); toast('Сохранено', 'ok'); }
};

/* =========================================================================
   Сезон «Winter Arc»
   ========================================================================= */
export function viewSeason() {
  const si = season(), B = badges(si), got = B.filter(b => b.got), r = recent(), ice = streakInfo();
  let h = head('Сезон «Winter Arc»', `${esc(fmt(parseKey(si.start), { day: 'numeric', month: 'long' }))} — ${esc(fmt(parseKey(si.end), { day: 'numeric', month: 'long', year: 'numeric' }))} Даты сезона — в «Настройках».`, `<button class="btn sm" data-a="share-pic">${ic('share')} Картинка</button>${rmBtn('challenge')}`);
  if (si.over) h += `<div class="banner">${ic('trophy')}<div class="grow"><b>Сезон завершён.</b> Ниже — итоги. Даты можно поменять и в «Настройках» → «День и планировщик».</div><div class="row wrap"><button class="btn sm p" data-a="fin-open">Посмотреть итоги</button><button class="btn sm" data-a="fin-new">Следующий сезон</button></div></div>`;
  h += `<div class="grid g4"><div class="stat"><b>${Math.min(si.passed + 1, si.len)}<small class="mu" style="font-size:14px"> / ${si.len}</small></b><span>день сезона</span></div><div class="stat"><b>${si.p === null ? '—' : si.p + '%'}</b><span>${AVG_NAME}${r.week === null || si.over ? '' : `<br>последние 7 дней: <strong>${r.week}%</strong>`}${r.back === null || si.over ? '' : `<br>с возвращения: <strong>${r.back}%</strong>`}</span></div><div class="stat"><b>${si.best}</b><span>лучшая серия от 60%</span></div><div class="stat"><b>${si.perfect}</b><span>${plural(si.perfect, 'идеальный день', 'идеальных дня', 'идеальных дней')}</span></div></div>`;
  h += `<details class="why"><summary>Как считается</summary><div class="mu sm">${AVG_NOTE} Серия — дни подряд, где сделано от 60%. ${ICE} слабых дня в месяц закрывают заморозки: серия не обрывается, но и не растёт. ${si.over ? '' : `В этом месяце осталось заморозок: ${ice.left}.`}</div></details>`;
  h += friendsCard();
  h += `<div class="card" style="margin-top:14px"><div class="card-h"><h2>Этапы</h2><span class="mu xs">этап пройден, если среднее по дням в нём — от 60%</span></div>${si.stages.map((s, i) => `<div class="stage ${s.st}"><div class="row between"><b>${i + 1}. ${esc(s.name)}</b><span class="tag ${s.st === 'done' ? (s.passed ? 'ok' : 'warn') : s.st === 'now' ? 'ok' : ''}">${s.st === 'done' ? (s.passed ? 'пройден' : 'завершён') : s.st === 'now' ? 'идёт сейчас' : 'впереди'}</span></div><div class="mu xs">${esc(short(s.from))} — ${esc(short(s.to))}${s.p !== null ? ' · среднее по дням ' + s.p + '%' : ''}</div><div class="bar" style="margin-top:6px"><i style="width:${s.p || 0}%"></i></div></div>`).join('')}</div>`;
  h += `<div class="card"><div class="card-h"><h2>Значки</h2><span class="mu sm">${got.length} из ${B.length}</span></div><div class="badges">${B.map(b => `<div class="badge ${b.got ? 'got' : ''}" title="${esc(b.name)}">${ic(b.got ? 'trophy' : 'flame')}<b>${esc(b.name)}</b><span class="mu xs">${b.got ? 'получен' : Math.min(b.have, b.need) + ' из ' + b.need}</span></div>`).join('')}</div></div>`;
  h += `<div class="card" id="season-final"><div class="card-h"><h2>${si.over ? 'Итоги сезона' : 'Итоги сезона на сегодня'}</h2></div><div class="stack sm">
    <div>Прошло дней: <b>${si.passed}</b> из ${si.len}${si.over ? '' : `, осталось ${si.left}`}.</div>
    <div>${AVG_NAME}: <b>${si.p === null ? 'нет отметок' : si.p + '%'}</b>. Лучшая серия: <b>${si.best}</b> ${plural(si.best, 'день', 'дня', 'дней')}. Идеальных дней: <b>${si.perfect}</b>.</div>
    ${isOn('tasks') ? `<div>Задач выполнено: <b>${si.tasks}</b>.</div>` : ''}${isOn('focus') ? `<div>Время фокуса: <b>${esc(durTxt(si.focus))}</b>.</div>` : ''}${isOn('journal') ? `<div>Дней в дневнике: <b>${si.jdays}</b>.</div>` : ''}
    <div>Этапов пройдено: <b>${si.stages.filter(s => s.passed).length}</b> из ${si.stages.length}. Значков: <b>${got.length}</b>${got.length ? ' — ' + got.map(b => esc(b.name)).join(', ') : ''}.</div></div></div>`;
  return h;
}
export { HORIZONS, cat, pct };
