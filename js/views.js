// Основные разделы: главная, расписание, календарь, цели, привычки, задачи, статистика.
import { placeBtn } from './place.js';
import { esc, key, parseKey, today, addDays, weekStart, fmt, mins, hhmm, pct, daysText, timesText, plural, WD_SHORT, WD_LONG, WD_ORDER, normRemind } from './util.js';
import { remindLabel } from './remind.js';
import { S, save, cat, dayLog, hasPersonalData, legacyData, TYPES, HORIZONS, PRIORITY } from './store.js';
import { dayItems, itemState, counts, dayProgress, dayLoad, freeSlots, seasonInfo, streak, streakInfo, taskHours, itemRange, dayHabits, optHabits, flexOn, weekState, habitDue, movedFrom, dayOff, setDayOff, tripOn, partTrip, tripCut, noData, avgOf, AVG_NAME, AVG_NOTE } from './schedule.js';
import { needsStart, startCard, hintCard, firstWinCard } from './start.js';
import { praiseCard } from './praise.js';
import { later, quiet } from './asks.js';
import { finaleCard, seasonOver } from './finale.js';
import { isOn } from './features.js';
import { rmBtn, rmX } from './featureui.js';
import { weekHintCard } from './weekhint.js';
import { pauseNow, pauseText } from './habitpause.js';
import { weeksRow } from './habitweeks.js';
import { tripBar, tripCard } from './trip.js';
import { quickBar, carryCard, tplButton, tplUndoBar, templatesCard } from './planning.js';
import { repeatText } from './recur.js';
import { goalProgress, goalUnits } from './progress.js';
import { focusBtn, spentTag, focusStatsCard, journalForm, journalHomeCard, reviewCard, reviewBtn, goalUnitsLine } from './progressui.js';
import { zoomOf, vScale, bindZoom, keepPos } from './weekzoom.js';
import { nowNextCard, checkCard } from './daycheck.js';
import { comebackCard } from './comeback.js';
import { dueDate, dueText, canMove, moveBtn, urgentCard, looseCard } from './tomorrow.js';
import { tourStep, tourCard } from './tour.js';
import { noTimeCard } from './notime.js';
import { quickRow, nudgeCard, pinned } from './discover.js';
import { streakCard, streakAlert, moodCard } from './streakui.js';
import { dirTag, dirsHint } from './dirs.js';
import { actTag, actBtn, splitCard } from './actprep.js';
import { auditCard } from './audit.js';
import { letterCard } from './year.js';
import { monthCard, monthStats, changeCard, changeAsk } from './month.js';
import { easyDay, byMin, minOf } from './schedule.js';
import { UI, on, catDot, head, emptyBox, TICK } from './ui.js';
import { ic } from './icons.js';

const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'; };
const prioTag = p => `<span class="tag ${p === 1 ? 'bad' : p === 3 ? '' : 'warn'}">${PRIORITY[p]} приоритет</span>`;
const dur = m => m >= 60 ? (Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '')) : m + ' мин';

// Подзадачи: «2/5» и сами пункты (в разделе «Задачи»).
const subOn = t => isOn('subtasks') && t.sub && t.sub.length;
const subTag = t => subOn(t) ? `<span class="tag ${t.sub.every(x => x.d) ? 'ok' : ''}" title="Подзадачи">${ic('list')}${t.sub.filter(x => x.d).length}/${t.sub.length}</span>` : '';
const repTag = t => isOn('recur') && t.repeat ? `<span class="tag" title="Повтор">${ic('repeat')}${esc(repeatText(t.repeat))}</span>` : '';

// Минимальная версия: видна в минимальный день и у того, что сделано минимумом.
const minTag = (k, x) => { const m = minOf(x); return m && byMin(k, x.id) ? `<span class="tag ok">минимум: ${esc(m)}</span>` : m && easyDay(k) ? `<span class="tag warn">минимум: ${esc(m)}</span>` : ''; };
/* ---------- строка плана дня ---------- */
// Нажатие — сделано или снять. «Пропущено» — отдельно: подержать кружок, смахнуть влево или кнопка в окне дела.
const CK_LABEL = ['Не отмечено — нажмите: сделано', 'Сделано — нажмите: снять отметку', 'Пропущено — нажмите: сделано'];
// Спрятанные кнопки жестов (js/motion.js): обычные действия, до которых можно дойти и без жеста.
const hid = (cls, a, d) => `<button type="button" hidden class="${cls}" data-a="${a}" ${Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}></button>`;
export function itemRow(k, it, nowId = '') {
  const s = itemState(k, it), c = cat(it.cat), canCheck = counts(it);
  const kind = it.kind === 'task' ? 'задача' : it.kind === 'event' ? 'разовое' : '';
  const mv = canMove(it.kind, it.ref, s === 1), D = { k: it.kind, v: it.id, d: k }, reg = it.kind !== 'task';
  return `<div class="item ${it.type} s${s} ${it.id === nowId ? 'now' : ''}${canCheck ? ' swipe" data-r="' + (s === 1 ? 'Снять' : 'Сделано') + '" data-l="' + (mv ? 'Завтра' : s === 2 ? 'Вернуть' : 'Пропустить') : ''}">${canCheck ? hid('swr', 'tog-item', D) + (mv ? hid('swl', 'move-tomorrow', D) : reg ? hid('swl', 'skip-item', D) : '') + (reg ? hid('hld', 'skip-item', D) : '') : ''}
    <div class="tm">${it.start ? `<b>${esc(it.start)}</b>${esc(it.end)}` : '<b>—</b>весь день'}</div>
    <span class="bd" style="background:${esc(c.color)}"></span>
    <div class="grow" data-a="edit-item" data-k="${it.kind}" data-v="${esc(it.id)}" data-d="${k}" style="cursor:pointer">
      <div class="tt">${esc(it.title)}</div>
      <div class="meta"><span>${esc(c.name)}</span>${canCheck ? minTag(k, it.ref) + dirTag(it.ref) : ''}${it.type !== 'activity' ? `<span class="tag ${it.type === 'busy' ? 'busy' : ''}">${TYPES[it.type]}</span>` : ''}${kind ? `<span class="tag">${kind}</span>` : ''}${it.kind === 'task' ? subTag(it.ref) + repTag(it.ref) : ''}${isOn('notify') && normRemind(it.ref && it.ref.remind) !== null && it.start ? `<span class="tag bell" title="Напоминание">${ic('bell')}${esc(remindLabel(it.ref.remind))}</span>` : ''}${it.ref && it.ref.important ? '<span class="tag warn">важное</span>' : ''}${it.id === nowId ? '<span class="tag ok">сейчас</span>' : ''}${canCheck && s === 2 ? '<span class="tag skip">пропущено</span>' : ''}${it.kind === 'task' && !it.ref.done && it.ref.due && it.ref.due <= key(today()) ? `<span class="tag warn">${esc(dueText(it.ref.due))}</span>` : ''}${mv ? moveBtn(it.kind, it.id, 'tag mv') : ''}</div>
    </div>
    ${canCheck ? `<button class="ck s${s}" data-a="tog-item" data-k="${it.kind}" data-v="${esc(it.id)}" data-d="${k}"${reg ? ' data-hold' : ''} aria-label="${CK_LABEL[s]}" title="${CK_LABEL[s]}">${s === 1 ? TICK : s === 2 ? '✕' : ''}</button>` : ''}
  </div>`;
}

// Перенесённые с дня дела: в плане их нет, но в итоге дня они считаются невыполненными.
export function movedLine(k) {
  const M = movedFrom(k); if (!M.length) return '';
  return `<div class="mu xs" style="margin:0 0 10px">Перенесено с этого дня (в итоге дня — невыполненные): ${M.map(m => esc(m.t)).join(', ')}</div>`;
}
// День отдыха или болезни: ставится с главной и из календаря; не входит в проценты и серию, напоминания молчат, кроме «Важное».
const OFF_NAME = { rest: 'День отдыха', sick: 'День болезни' }, offName = k => (tripOn(k) ? 'Отпуск' : OFF_NAME[dayOff(k)]);
export function offBar(k) {
  const o = dayOff(k);
  if (noData(k)) return `<div class="banner off">${ic('cal')}<div class="grow"><b>Нет данных</b><div class="mu xs">В этот день вы не вели записи: он не входит в проценты. Любая отметка вернёт его в расчёт.</div></div><button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="">Отменить</button></div>`;
  if (tripOn(k)) return tripBar(k);
  if (o) return `<div class="banner off">${ic(o === 'sick' ? 'shield' : 'moon')}<div class="grow"><b>${OFF_NAME[o]}</b><div class="mu xs">Не входит в проценты, напоминания молчат, кроме «Важное». Для серии хватит одного минимума — без него день считается пропуском.</div></div><button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="">Отменить</button></div>`;
  return `<div class="row wrap offset" style="gap:6px;margin:0 0 10px"><span class="mu xs">Не получится ${k === key(today()) ? 'сегодня' : 'в этот день'}?</span><button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="rest">${ic('moon')} День отдыха</button><button class="btn sm ghost" data-a="day-off" data-d="${k}" data-v="sick">${ic('shield')} Болею</button>${k >= key(today()) && !partTrip(k) ? `<button class="btn sm ghost" data-a="trip-new" data-d="${k}">${ic('cal')} Отпуск</button>` : ''}</div>`;
}
on({ 'day-off': el => { setDayOff(el.dataset.d, el.dataset.v); save(); if (UI.refreshDay) UI.refreshDay(); if (UI.render) UI.render(); } });
// Кнопки под планом: новая задача, планировщик, все открытые задачи.
function planActs(k) {
  const n = S.cfg.tasks.filter(t => !t.done).length, ts = isOn('tasks');
  const h = (ts ? `<button class="btn sm" data-a="new-task">${ic('plus')} Задача</button>${isOn('autoplan') && S.cfg.tasks.filter(t => !t.done && !t.plan).length >= 3 ? `<button class="btn sm" data-a="autoplan">${ic('bolt')} Распланировать задачи</button>` : ''}` : '') + tplButton(k) + (ts && n ? `<button class="btn sm ghost" data-a="go" data-v="tasks">Открытых задач: ${n}</button>` : '');
  return h ? `<div class="row wrap pacts">${h}</div>` : '';
}
function dayPlan(k) {
  const L = dayItems(k), t = key(today()) === k, ld = dayLoad(k);
  let nowId = '';
  if (t) { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); L.forEach(it => { if (!it.start) return; const [a, b] = itemRange(it); if (a <= m && b > m && itemState(k, it) === 0) nowId = it.id; }); }
  const d = parseKey(k);
  return `<div class="card" id="plan"><div class="card-h"><div class="row"><button class="ib" data-a="day-prev" aria-label="Предыдущий день">${ic('left')}</button><div><h2>${t ? 'Сегодня' : esc(fmt(d, { weekday: 'long' }))}</h2><div class="mu sm">${esc(fmt(d, { day: 'numeric', month: 'long' }))}</div></div><button class="ib" data-a="day-next" aria-label="Следующий день">${ic('right')}</button></div>
    <div class="row wrap">${ld.hours ? `<span class="tag ${ld.over ? 'bad' : ''}">${ld.over ? 'день перегружен · ' : 'занято '}${Math.round(ld.hours * 10) / 10} ч</span>` : ''}${t ? '' : '<button class="btn sm ghost" data-a="day-today">К сегодня</button>'}</div></div>
    ${dayOff(k) || noData(k) ? offBar(k) : tripBar(k)}${tplUndoBar(k)}${movedLine(k)}${L.length ? `<div class="items">${L.map(it => itemRow(k, it, nowId)).join('')}</div>` : emptyBox('week', !isOn('schedule') && !isOn('tasks') ? 'План дня пуст: «Расписание» и «Задачи» убраны. Вернуть их можно в «Настройках» → «Функции приложения».' : 'На этот день ничего не запланировано.', !isOn('schedule') && !isOn('tasks') ? `<button class="btn sm" data-a="go" data-v="settings" data-s="feats">${ic('apps')} Функции приложения</button>` : isOn('schedule') ? '<button class="btn sm" data-a="new-event" data-d="' + k + '">' + ic('plus') + ' Добавить дело</button>' : isOn('tasks') ? '<button class="btn sm" data-a="new-task">' + ic('plus') + ' Добавить задачу</button>' : '')}
  ${planActs(k)}${dayOff(k) || noData(k) ? '' : offBar(k)}</div>`;
}

// «1 из 3 на этой неделе» — у привычки без точных дней.
const weekTag = (h, k) => { if (!flexOn(h, k)) return ''; const s = weekState(h, k), ok = s.need && s.done >= s.need; return s.need ? `<span class="tag ${ok ? 'ok' : ''}">${s.done} из ${s.need} за неделю</span>` : ''; };
function habitsCard(k, home = false) {
  if (!isOn('habits') || (home && !isOn('h-habits'))) return '';
  const D = dayHabits(k), O = optHabits(k), lg = dayLog(k), at = h => S.cfg.habits.indexOf(h), H = O.length || D.some(h => flexOn(h, k)) ? [...D, ...O].sort((a, b) => at(a) - at(b)) : D;
  if (!H.length && !S.cfg.habits.length) return '';
  return `<div class="card"${home ? ' id="home-habits"' : ''}><div class="card-h"><h2>Привычки</h2><div class="row"><span class="mu sm">${D.length ? `${D.filter(h => lg.h[h.id]).length} из ${D.length}` : ''}</span>${home ? rmX('h-habits') : ''}</div></div>
  ${H.length ? H.map(h => `<div class="habit tap" data-a="tog-habit" data-v="${esc(h.id)}" data-d="${k}">${catDot(h.cat)}<div class="grow">${esc(h.title)}${minTag(k, h) || dirTag(h) || flexOn(h, k) ? `<div class="meta">${weekTag(h, k)}${minTag(k, h)}${dirTag(h)}</div>` : ''}</div><button class="ck ${lg.h[h.id] ? 's1' : ''}" data-a="tog-habit" data-v="${esc(h.id)}" data-d="${k}" aria-label="${lg.h[h.id] ? 'Сделано' : 'Отметить'}: ${esc(h.title)}">${lg.h[h.id] ? TICK : ''}</button></div>`).join('') : '<div class="mu sm">На этот день привычек нет.</div>'}</div>`;
}

/* ---------- главная ---------- */
// Когда просить сохранить копию: не сразу, а через 2 дня пользования или после 10 записей, затем раз в две недели.
// «Позже» убирает просьбу тоже на две недели. Совсем она не убирается.
function askBackup() {
  const c = S.cfg; if (!hasPersonalData() || quiet('b')) return false;
  let sync = false; try { sync = !!(JSON.parse(localStorage.getItem('wa3:sync')) || {}).on; } catch (e) { /* нет */ }
  if (c.meta.lastBackup) return Date.now() - c.meta.lastBackup > 14 * 864e5;
  const days = c.hist.start ? Math.round((today() - parseKey(c.hist.start)) / 864e5) : 99;
  if (days >= (sync ? 14 : 2)) return true;
  if (sync) return false;
  const n = c.schedule.length + c.events.length + c.tasks.length + c.habits.length + c.goals.length + Object.values(c.log).reduce((s, d) => s + Object.keys(d.s || {}).length + Object.keys(d.h || {}).length, 0);
  return n >= 10;
}
// Кольцо дня, серия и день сезона. Кольцо открывает «Статистику», день сезона — «Сезон».
// Огонёк серии растёт на 7, 30 и 60 днях; о пропуске и срыве говорит карточка ниже (streakui.js).
const FLAME = n => n >= 60 ? 3 : n >= 30 ? 2 : n >= 7 ? 1 : 0;
function progressLine(q, st, si, sk) {
  if (!isOn('h-tiles')) return '';
  const p = q.total ? pct(q.done, q.total) : 0, stats = isOn('stats'), season = isOn('challenge');
  const box = (yes, v, t, cls, body) => yes ? `<button type="button" class="${cls}" data-a="go" data-v="${v}" title="${t}">${body}</button>` : `<div class="${cls}">${body}</div>`;
  return `<div class="pline">${box(stats, 'stats', 'Открыть статистику', 'pl-r', `<span class="ring big${p >= 100 ? ' full' : ''}" data-g="day" style="--p:${p}"><b data-g="dayn" data-n="${p}" data-u="${q.total ? '%' : ''}">${q.total ? p + '%' : '—'}</b></span><span class="sr"> сделано сегодня</span>`)}
    <div class="grow"><div class="pl-s f${FLAME(st)}">${ic('flame')}<span>${st ? `<b data-g="streak" data-n="${st}">${st}</b> ${plural(st, 'день', 'дня', 'дней')} подряд` : sk.lost ? 'Серия: 0. Начнётся сегодня' : 'Серия начнётся сегодня'}</span></div>
    <div class="mu sm">${q.off ? offName(key(today())) : q.total ? `сегодня ${q.done} из ${q.total}` : 'сегодня отмечать нечего'}</div>${sk.status === 'risk' ? '<div class="warn-t xs">серия под угрозой</div>' : ''}
    ${seasonOver() ? '<div class="mu sm">сезон завершён</div>' : box(season, 'season', 'Открыть «Сезон»', 'pl-d', `<span>день сезона <b>${si.pass}</b> из ${si.total}</span>${season ? ic('right') : ''}`)}</div></div>`;
}
on({ 'backup-later': () => { later('b'); if (UI.render) UI.render(); } });
export function viewHome() {
  const c = S.cfg, k = UI.day, T = key(today()), q = dayProgress(T), si = seasonInfo(), sk = streakInfo(), st = sk.n;
  const name = c.profile.name ? ', ' + esc(c.profile.name) : '';
  let h = head(`${greet()}${name}`, esc(fmt(today(), { weekday: 'long', day: 'numeric', month: 'long' })), needsStart() || tourStep() ? '' : `<button class="ib" data-a="search" aria-label="Поиск">${ic('search')}</button>`) + (needsStart() || tourStep() ? '' : progressLine(q, st, si, sk));
  if (!S.storageOk) h += `<div class="banner bad">${ic('shield')}<div class="grow"><b>Данные не сохраняются.</b> Браузер запретил хранение (приватный режим или встроенный просмотрщик). Откройте приложение в обычном браузере.</div></div>`;
  if (legacyData() && !UI.legacyHidden && !hasPersonalData()) h += `<div class="banner">${ic('undo')}<div class="grow">На этом устройстве есть данные прошлой версии трекера. Их можно перенести.</div><button class="btn sm" data-a="legacy-import">Перенести</button><button class="btn sm ghost" data-a="legacy-hide">Скрыть</button></div>`;
  // Пока идёт старт — только он: пустые блоки ничего не говорят новичку.
  if (needsStart()) return h + startCard();
  if (tourStep()) return h + tourCard();
  const hint = hintCard(), rest = [dirsHint(), hint];
  if (askBackup()) rest.push(`<div class="banner">${ic('download')}<div class="grow">${c.meta.lastBackup ? 'Последняя резервная копия: ' + esc(fmt(new Date(c.meta.lastBackup), { day: 'numeric', month: 'long' })) + '.' : 'Резервной копии ещё нет.'} Сохраните файл — с ним всё восстановится даже после очистки браузера.</div><button class="btn sm" data-a="backup-one">Скачать копию</button><button class="btn sm ghost" data-a="backup-later">Позже</button></div>`);
  h += quickRow() + (hint ? '' : nudgeCard()); // подсказка — на виду, но не две сразу
  if (!hasPersonalData()) {
    h += `<div class="card hero"><div class="row wrap" style="gap:18px"><div class="grow" style="min-width:240px"><h2 style="font-size:22px">Система готова к работе</h2><p class="mu" style="margin:8px 0 0">${isOn('import') ? 'Здесь пока нет ваших данных. Загрузите файлы с расписанием, целями, привычками и пожеланиями к оформлению — WINTER ARC разберёт их, покажет, что нашёл, и подстроится под вас после вашего подтверждения.' : 'Начните с одного дела: напишите его в строке ниже, например «завтра 19:00 тренировка».'}</p></div>
      <div class="row wrap">${isOn('import') ? `<button class="btn p" data-a="go" data-v="data">${ic('upload')} Загрузить свои файлы</button>` : ''}<button class="btn" data-a="restore">${ic('upload')} Восстановить из копии</button>${['schedule', 'tasks', 'habits', 'goals'].filter(t => isOn(t)).slice(0, 1).map(t => `<button class="btn ghost" data-a="go" data-v="${t}">Заполнить вручную</button>`).join('')}</div></div></div>`;
  }
  h += finaleCard() + comebackCard() + streakCard() + firstWinCard() + (streakAlert() ? '' : praiseCard()) + (pinned('easy') && !easyDay(T) ? '' : moodCard()) + quickBar() + nowNextCard();
  const side = [changeCard()];
  if (c.priorities.length && isOn('h-prio')) side.push(`<div class="card"><div class="card-h"><h2>Приоритеты</h2>${rmX('h-prio')}</div><ol style="margin:0;padding-left:20px" class="stack">${c.priorities.map(p => `<li>${esc(p)}</li>`).join('')}</ol></div>`);
  const G = isOn('h-goals') ? c.goals.filter(g => goalProgress(g) < 100).sort((a, b) => a.priority - b.priority).slice(0, 4) : [];
  if (G.length) side.push(`<div class="card"><div class="card-h"><h2>Цели</h2><div class="row"><button class="btn sm ghost" data-a="go" data-v="goals">Все</button>${rmX('h-goals')}</div></div>${G.map(g => `<div style="margin:10px 0"><div class="row between sm"><span>${esc(g.title)}</span><b>${goalProgress(g)}%</b></div><div class="bar" style="margin-top:6px"><i style="width:${goalProgress(g)}%"></i></div></div>`).join('')}</div>`);
  if (c.rules.length && isOn('h-rules')) side.push(`<div class="card"><div class="card-h"><h2>Правила дня</h2>${rmX('h-rules')}</div><ul style="margin:0;padding-left:18px" class="stack sm">${c.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`);
  const fr = freeSlots(k).filter(([a, b]) => b - a >= 30);
  if (isOn('h-journal')) side.push(journalHomeCard());
  if (isOn('h-free')) side.push(`<div class="card"><div class="card-h"><h2>Свободное время</h2><div class="row"><span class="mu sm">${esc(fmt(parseKey(k), { day: 'numeric', month: 'short' }))}</span>${rmX('h-free')}</div></div>${fr.length ? `<div class="chips">${fr.map(([a, b]) => `<span class="chip">${hhmm(a)}–${hhmm(b)}</span>`).join('')}</div>${isOn('autoplan') ? `<div class="mu xs" style="margin-top:8px">Свободное время не обязано быть занято: планировщик ставит задачи не больше чем на ${c.settings.maxTaskHours} ч в день.</div>` : ''}` : '<div class="mu sm">Свободных окон нет.</div>'}</div>`);
  h += `<div class="grid dash" style="margin-top:14px"><div>${urgentCard()}${weekHintCard()}${changeAsk()}${dayPlan(k)}${habitsCard(k, true)}${looseCard()}${rest.join('')}${letterCard()}${monthCard()}${reviewCard()}${checkCard()}${carryCard()}</div><div>${side.join('')}</div></div>`;
  return h;
}

/* ---------- расписание: неделя ---------- */
function layDay(L) {
  const T = L.filter(it => it.start).map(it => ({ it, s: mins(it.start), f: it.end ? mins(it.end) : -1 })).sort((a, b) => a.s - b.s);
  T.forEach((x, i) => { if (x.f >= 0 && x.f < x.s) { x.f = 1440; return; } // через полночь — до конца суток
    if (x.f <= x.s) { const n = T.slice(i + 1).find(y => y.s > x.s); x.f = x.s + Math.min(30, n ? n.s - x.s : 30); } });
  return T;
}
// Сколько дней видно в расписании: на узком экране по умолчанию 3 дня с листанием, на широком — неделя.
// Выбор запоминается отдельно для узкого и широкого экрана (это настройка вида, не данные).
export const isNarrow = () => window.matchMedia('(max-width:560px)').matches;
// Низкий экран (телефон горизонтально): неделя в своей области прокрутки, открывается с начала дня.
export const isLow = () => window.matchMedia('(max-height:500px) and (orientation:landscape) and (max-width:1100px)').matches;
const N_KEY = () => 'wa3:sched-n:' + (isNarrow() ? 'narrow' : 'wide');
export function schedN() { let v = 0; try { v = +localStorage.getItem(N_KEY()); } catch (e) {} return [1, 3, 7].includes(v) ? v : isNarrow() ? 3 : 7; }
// После отрисовки: листание к сегодняшнему (или запомненному) дню и к началу дня по вертикали.
export function afterSchedule(keep = false) {
  const sc = document.getElementById('wscroll'); if (!sc) return;
  const wk = sc.querySelector('.week'), col = sc.querySelector('.wh');
  const cw = col ? col.getBoundingClientRect().width + 4 : 0;
  if (!(keep && UI.wIdx !== undefined)) { const T = key(today()), i = [...sc.querySelectorAll('.wh')].findIndex(e => e.dataset.d === T); UI.wIdx = i < 0 ? 0 : Math.max(0, Math.min(i, 7 - schedN())); }
  const same = UI.wLeft && UI.wLeft.i === UI.wIdx && Math.abs(UI.wLeft.w - sc.scrollWidth) < 3; // тот же масштаб и место
  UI.wIdx = Math.max(0, Math.min(UI.wIdx, Math.ceil(7 - schedN() / zoomOf(schedN()))));
  sc.scrollLeft = keep && same ? UI.wLeft.x : UI.wIdx * cw;
  if (keep && UI.wTop !== undefined) sc.scrollTop = UI.wTop * (UI.wHH ? sc.querySelector('.hrs').offsetHeight / UI.wHH : 1);
  else { const h0 = +wk.dataset.h0, hh = +wk.dataset.hh, st = Math.floor(mins(S.cfg.settings.dayStart) / 60), n = new Date();
    // Открывается на текущем часе (с запасом в час сверху), другие недели — с начала дня.
    const cur = [...sc.querySelectorAll('.wh')].some(e => e.dataset.d === key(today())) ? Math.max(st, n.getHours() - 1) : st; sc.scrollTop = Math.max(0, (cur - h0) * hh); }
  if (!sc.dataset.on) { sc.dataset.on = '1'; sc.addEventListener('scroll', () => keepPos(sc), { passive: true }); bindZoom(sc); }
}
// Цвет букв на плашке — какой читается лучше: белый на тёмной, тёмный на светлой.
export function ink(c) {
  const m = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c || ''); if (!m) return '#111';
  const [r, g, b] = m.slice(1).map(x => { const v = parseInt(x, 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), L = .2126 * r + .7152 * g + .0722 * b;
  return 1.05 / (L + .05) > (L + .05) / .055 ? '#fff' : '#111';
}
on({ 'wk-view': () => { UI.wview = !UI.wview; UI.render(); } });
export function viewSchedule() {
  const c = S.cfg, w0 = UI.weekOf, T = key(today()), days = [];
  let lo = mins(c.settings.dayStart), hi = mins(c.settings.dayEnd), need = 44;
  for (let i = 0; i < 7; i++) { const d = addDays(w0, i), k = key(d), L = dayItems(k), B = layDay(L); days.push({ d, k, L, B }); B.forEach(x => { lo = Math.min(lo, x.s); hi = Math.max(hi, x.f); need = Math.max(need, 24 * 60 / Math.max(10, x.f - x.s)); }); }
  const N = schedN(), narrow = isNarrow(), box = N < 7 || isLow() || narrow, z = box ? zoomOf(N) : 1;
  const HH = Math.round(Math.min(110, need)) * vScale(z), h0 = Math.floor(lo / 60), h1 = Math.ceil(hi / 60), H = (h1 - h0) * HH;
  let h = head('Расписание', `${esc(fmt(w0, { day: 'numeric', month: 'long' }))} — ${esc(fmt(addDays(w0, 6), { day: 'numeric', month: 'long' }))}`,
    `<button class="ib" data-a="wk-prev" aria-label="Прошлая неделя">${ic('left')}</button><button class="btn sm ghost" data-a="wk-now">Эта неделя</button><button class="ib" data-a="wk-next" aria-label="Следующая неделя">${ic('right')}</button><button class="btn p" data-a="new-event">${ic('plus')} Добавить</button>${rmBtn('schedule')}`);
  if (!c.schedule.length && !c.events.length && !noTimeCard() && !days.some(x => x.L.length)) h += `<div class="card hero">${emptyBox('week', isOn('import') ? 'Расписание пока пустое. Нажмите «Добавить» или загрузите файл в разделе «Данные».' : 'Расписание пока пустое. Нажмите «Добавить».', `${isOn('import') ? `<button class="btn" data-a="go" data-v="data">${ic('upload')} Загрузить файл</button>` : ''}`)}</div>`;
  h += noTimeCard();
  // Ширина дня на экране — чтобы понять, хватит ли делу места на время и перенос строк.
  const colW = (Math.min(globalThis.innerWidth || 430, 1100) - 80) / N * z;
  h += `<div class="card" style="padding:12px 10px"><div class="row between whead"><div class="chips" role="group" aria-label="Сколько дней показывать">${[[1, '1 день'], [3, '3 дня'], [7, 'Неделя']].map(([v, n]) => `<button class="chip ${N === v ? 'on' : ''}" data-a="wk-n" data-v="${v}" aria-pressed="${N === v}">${n}</button>`).join('')}</div><button class="btn sm ghost" data-a="wk-view" aria-expanded="${!!UI.wview}">${ic('gear')} Вид</button></div><div class="wview"${UI.wview ? '' : ' hidden'}><label class="row sm mu">Свободные окна <label class="switch"><input type="checkbox" data-c="show-free" ${UI.showFree ? 'checked' : ''}><span></span></label></label>${box ? `<div class="row wzoom" role="group" aria-label="Масштаб расписания"><button class="ib" data-a="wk-zoom" data-v="-1" aria-label="Мельче"${z <= 1 ? ' disabled' : ''}>−</button><button class="btn sm ghost" data-a="wk-zoom" data-v="0" aria-label="Обычный масштаб">${Math.round(z * 100)}%</button><button class="ib" data-a="wk-zoom" data-v="1" aria-label="Крупнее">+</button><span class="mu xs">или двумя пальцами по сетке</span></div>` : ''}<div class="legend"><span><i style="background:var(--surface2)"></i>отмечать</span><span><i style="border:1px dashed var(--muted)"></i>просто занято</span><span><i style="outline:2px dashed var(--muted);outline-offset:-2px"></i>задача</span><span><i style="border:1px dashed var(--ok)"></i>свободно</span>${N === 7 && narrow ? '<span><b style="color:var(--bad)">!</b> перегруз</span>' : ''}</div></div>
  ${box ? `<div class="wscroll ${z > 1 ? 'zoomed' : ''}" id="wscroll" data-n="${N}" style="--n:${N}">` : ''}<div class="week ${box ? 'part' : ''} ${box && N === 7 ? 'w7' : ''}" style="--hh:${HH}px;--z:${z}" data-h0="${h0}" data-hh="${HH}"><div class="wc"></div>`;
  days.forEach(x => { const ld = dayLoad(x.k), ad = x.L.filter(it => !it.start).length; h += `<div class="wh ${x.k === T ? 'td' : ''}" data-a="open-day" data-d="${x.k}"><span class="whi">${WD_SHORT[x.d.getDay()]}<b>${x.d.getDate()}</b>${ld.over ? '<span class="tag bad" title="День перегружен"><span class="lg">перегруз</span><span class="sh">!</span></span>' : ld.hours ? `<span class="tag">${Math.round(ld.hours)} ч</span>` : ''}${ad ? `<span class="tag">+${ad}</span>` : ''}</span></div>`; });
  h += `<div class="hrs" style="height:calc(${H}px*var(--vz,1))">`; for (let i = h0 + 1; i < h1; i++) h += `<span style="top:calc(${(i - h0) * HH}px*var(--vz,1))">${i}:00</span>`; h += '</div>';
  days.forEach(x => {
    const P = x.B.map(b => ({ b, top: (b.s - h0 * 60) / 60 * HH, ht: Math.max(18, (b.f - b.s) / 60 * HH - 2) }));
    P.forEach((p, i) => { for (let j = 0; j < i; j++) { const q = P[j]; if (q.b.f <= p.b.s) p.top = Math.max(p.top, q.top + q.ht + 2); } });
    let grp = [], ends = [], gEnd = -1; const flush = () => { grp.forEach(p => p.n = ends.length); grp = []; ends = []; };
    P.forEach(p => { if (p.top >= gEnd) flush(); let ln = ends.findIndex(e => e <= p.top + .5); if (ln < 0) { ln = ends.length; ends.push(0); } ends[ln] = p.top + p.ht + 2; p.ln = ln; grp.push(p); gEnd = Math.max(gEnd, p.top + p.ht + 2); }); flush();
    h += `<div class="col" style="height:calc(${H}px*var(--vz,1))">`;
    if (UI.showFree) freeSlots(x.k).forEach(([a, b]) => { h += `<div class="free" style="top:calc(${((a - h0 * 60) / 60 * HH).toFixed(1)}px*var(--vz,1));height:calc(${((b - a) / 60 * HH).toFixed(1)}px*var(--vz,1))"></div>`; });
    P.forEach(p => { const it = p.b.it, w = 100 / p.n, roomy = p.n < 3 || (box && colW / p.n >= 60), sm = p.ht < 30 || !roomy; h += `<div class="blk ${it.type} ${it.kind === 'task' ? 'task' : ''} ${sm ? 'sm' : ''}" data-a="edit-item" data-k="${it.kind}" data-v="${esc(it.id)}" title="${esc((it.start || '') + (it.end ? '–' + it.end : '') + ' ' + it.title)}" style="top:calc(${p.top.toFixed(1)}px*var(--vz,1));height:calc(${p.ht.toFixed(1)}px*var(--vz,1));left:calc(${(p.ln * w).toFixed(2)}% + ${p.ln ? 1 : 0}px);width:calc(${w.toFixed(2)}% - ${p.ln ? 1 : 0}px);background:${esc(cat(it.cat).color)};color:${ink(cat(it.cat).color)}">${p.ht >= 40 && roomy ? `<i>${esc(it.start)}</i>` : ''}${esc(it.title)}</div>`; });
    if (x.k === T) { const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); if (m >= h0 * 60 && m <= h1 * 60) h += `<div class="nowl" style="top:calc(${((m - h0 * 60) / 60 * HH).toFixed(1)}px*var(--vz,1))"></div>`; }
    h += '</div>';
  });
  h += `</div>${box ? '</div>' : ''}</div>`;
  if (isOn('place')) h += `<div style="margin:12px 0">${placeBtn('btn')}</div>`;
  h += templatesCard();
  const reg = c.schedule.filter(x => !x.trip); // дела на время отпуска правятся в самом отпуске
  if (reg.length) {
    const sorted = [...reg].sort((a, b) => (mins(a.start) - mins(b.start)));
    h += `<div class="card"><div class="card-h"><h2>Каждую неделю</h2><span class="mu sm">${reg.length}</span></div><div class="items">${sorted.map(x => `<div class="item ${x.type}"><div class="tm">${x.start ? `<b>${esc(x.start)}</b>${esc(x.end)}` : '<b>—</b>весь день'}</div><span class="bd" style="background:${esc(cat(x.cat).color)}"></span><div class="grow"><div class="tt">${esc(x.title)}</div><div class="meta"><span>${esc(daysText(x.days))}</span><span>${esc(cat(x.cat).name)}</span><span class="tag ${x.type === 'busy' ? 'busy' : ''}">${TYPES[x.type]}</span>${x.until ? `<span>до ${esc(fmt(parseKey(x.until), { day: 'numeric', month: 'short' }))}</span>` : ''}</div></div><button class="ib" data-a="edit-item" data-k="sched" data-v="${esc(x.id)}" aria-label="Изменить">${ic('edit')}</button></div>`).join('')}</div></div>`;
  }
  const ev = c.events.filter(e => e.date >= key(today())).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (ev.length) h += `<div class="card"><div class="card-h"><h2>Разовые дела</h2><span class="mu sm">${ev.length}</span></div><div class="items">${ev.slice(0, 30).map(e => `<div class="item ${e.type}"><div class="tm"><b>${esc(fmt(parseKey(e.date), { day: 'numeric', month: 'short' }))}</b>${esc(e.start)}</div><span class="bd" style="background:${esc(cat(e.cat).color)}"></span><div class="grow"><div class="tt">${esc(e.title)}</div><div class="meta"><span>${esc(cat(e.cat).name)}</span></div></div><button class="ib" data-a="edit-item" data-k="event" data-v="${esc(e.id)}" aria-label="Изменить">${ic('edit')}</button></div>`).join('')}</div></div>`;
  return h;
}

/* ---------- календарь ---------- */
export function viewCalendar() {
  const m0 = UI.month, T = key(today());
  let h = head('Календарь', esc(fmt(m0, { month: 'long', year: 'numeric' })), `<button class="ib" data-a="m-prev" aria-label="Прошлый месяц">${ic('left')}</button><button class="btn sm ghost" data-a="m-now">Сегодня</button><button class="ib" data-a="m-next" aria-label="Следующий месяц">${ic('right')}</button>${rmBtn('calendar')}`);
  h += `<div class="card"><div class="legend" style="margin-bottom:12px"><span><i style="background:color-mix(in srgb,var(--ok) 45%,var(--surface2))"></i>75% и выше</span><span><i style="background:color-mix(in srgb,var(--warn) 40%,var(--surface2))"></i>40–74%</span><span><i style="background:color-mix(in srgb,var(--bad) 35%,var(--surface2))"></i>ниже 40%</span><span><i style="background:var(--surface2)"></i>нет отметок</span><span><i class="lg-off"></i>отдых, болезнь, отпуск</span><span><i class="lg-nd"></i>нет данных</span><span><i style="background:var(--accent2);border-radius:50%"></i>разовое дело</span></div><div class="month">`;
  WD_ORDER.forEach(d => { h += `<div class="wd">${WD_SHORT[d]}</div>`; });
  const first = weekStart(m0);
  for (let i = 0; i < 42; i++) {
    const d = addDays(first, i), k = key(d); if (i >= 35 && d.getMonth() !== m0.getMonth()) break;
    const q = dayProgress(k), nd = q.nodata && noData(k), lvl = q.off ? 'off' : nd ? 'nd' : k <= T && q.hasMarks && q.total ? (q.p >= .75 ? 'l3' : q.p >= .4 ? 'l2' : 'l1') : partTrip(k) ? 'off' : '';
    const evn = (isOn('schedule') ? S.cfg.events.filter(e => e.date === k).length : 0) + (isOn('tasks') ? S.cfg.tasks.filter(t => t.plan && t.plan.date === k && !t.done).length : 0);
    h += `<div class="md ${lvl} ${k === T ? 'td' : ''} ${d.getMonth() !== m0.getMonth() ? 'out' : ''}" data-a="open-day" data-d="${k}" title="${q.off ? offName(k) : lvl === 'off' ? 'Отпуск' : nd ? 'Нет данных' : q.total ? pct(q.done, q.total) + '%' : ''}"><span>${d.getDate()}</span><span class="ev">${'<i></i>'.repeat(Math.min(3, evn))}</span></div>`;
  }
  h += '</div><div class="mu sm" style="margin-top:12px">Нажмите на день, чтобы открыть его план, отметки и заметку.</div></div>' + tripCard();
  return h;
}

/* ---------- цели ---------- */
export { goalProgress };
export function viewGoals() {
  const c = S.cfg, f = UI.goalFilter || 'all';
  let h = head('Цели', isOn('goalauto') ? 'Прогресс считается сам — по шагам и по выполненным задачам цели. Ручной процент — только для целей без шагов и задач.' : 'Крупные цели разбивайте на шаги — прогресс посчитается сам.', `<button class="btn p" data-a="new-goal">${ic('plus')} Цель</button>${rmBtn('goals')}`);
  h += `<div class="chips" style="margin-bottom:14px">${[['all', 'Все'], ...Object.entries(HORIZONS)].map(([v, n]) => `<button class="chip ${f === v ? 'on' : ''}" data-a="goal-filter" data-v="${v}">${n}</button>`).join('')}</div>`;
  const G = c.goals.filter(g => f === 'all' || g.horizon === f).sort((a, b) => (goalProgress(a) === 100) - (goalProgress(b) === 100) || a.priority - b.priority);
  if (!G.length) return h + `<div class="card">${emptyBox('goal', c.goals.length ? 'В этой группе целей нет.' : 'Целей пока нет. Добавьте первую или загрузите их из файла.', `<button class="btn p" data-a="new-goal">${ic('plus')} Добавить цель</button>`)}</div>`;
  h += `<div class="grid g2">${G.map(g => { const p = goalProgress(g), tasks = isOn('tasks') ? c.tasks.filter(t => t.goalId === g.id) : []; return `<div class="card" style="margin:0">
    <div class="row between" style="align-items:flex-start"><div class="grow"><h3 style="font-size:16px">${esc(g.title)}</h3><div class="row wrap" style="margin-top:6px;gap:6px"><span class="tag">${HORIZONS[g.horizon]}</span>${dirTag(g)}${prioTag(g.priority)}${g.due ? `<span class="tag">до ${esc(fmt(parseKey(g.due), { day: 'numeric', month: 'short' }))}</span>` : ''}${p === 100 ? '<span class="tag ok">достигнута</span>' : ''}</div></div><div class="ring" style="--p:${p}"><b>${p}%</b></div></div>
    ${g.steps.length || goalUnits(g).length ? `<div style="margin-top:12px">${g.steps.map(s => `<div class="habit"><button class="ck ${s.d ? 's1' : ''}" style="width:24px;height:24px;font-size:12px" data-a="tog-step" data-g="${esc(g.id)}" data-v="${esc(s.id)}" aria-label="Шаг выполнен">${s.d ? TICK : ''}</button><span class="grow sm" style="${s.d ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(s.t)}</span></div>`).join('')}</div>` : `<div class="row" style="margin-top:12px"><input type="range" min="0" max="100" step="5" value="${g.progress}" data-c="goal-progress" data-v="${esc(g.id)}" class="grow" aria-label="Прогресс цели"></div>`}
    ${isOn('goalauto') ? goalUnitsLine(g) : tasks.length ? `<div class="mu sm" style="margin-top:8px">Задач по цели: ${tasks.filter(t => t.done).length} из ${tasks.length} выполнено</div>` : ''}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-a="edit-goal" data-v="${esc(g.id)}">${ic('edit')} Изменить</button>${isOn('tasks') ? `<button class="btn sm ghost" data-a="new-task" data-g="${esc(g.id)}">${ic('plus')} Задача</button>` : ''}</div></div>`; }).join('')}</div>`;
  return h;
}

/* ---------- привычки ---------- */
// Прошлые дни — по снимку дня: изменение дней привычки не переписывает её историю.
function habitStats(hb, n = 30) {
  let done = 0, due = 0, run = 0, best = 0, cur = 0; const t = today();
  for (let i = n - 1; i >= 0; i--) { const d = addDays(t, -i), k = key(d); if (noData(k)) run = 0; if (!habitDue(hb, k)) continue; due++; if (dayLog(k).h[hb.id]) { done++; run++; best = Math.max(best, run); } else if (i > 0) run = 0; }
  for (let i = 0; i < 365; i++) { const d = addDays(t, -i), k = key(d); if (noData(k)) break; if (!habitDue(hb, k)) continue; if (dayLog(k).h[hb.id]) cur++; else if (i > 0) break; }
  return { done, due, rate: pct(done, due), best, cur };
}
export function viewHabits() {
  const c = S.cfg, T = key(today()), w = today().getDay();
  let h = head('Привычки', 'Отмечайте каждый день — серия и процент выполнения считаются автоматически.', `<button class="btn p" data-a="new-habit">${ic('plus')} Привычка</button>${rmBtn('habits')}`);
  if (!c.habits.length) return h + `<div class="card">${emptyBox('habit', 'Привычек пока нет.', `<button class="btn p" data-a="new-habit">${ic('plus')} Добавить привычку</button>`)}</div>`;
  h += `<div class="card">${c.habits.map(hb => { const s = habitStats(hb), on = dayLog(T).h[hb.id], cut = tripCut(hb.id, T), due = (hb.week || hb.days.includes(w)) && !(cut && !on), ps = pauseNow(hb); const dots = Array.from({ length: 14 }, (_, i) => { const d = addDays(today(), i - 13); return `<i class="${dayLog(key(d)).h[hb.id] ? 'on' : habitDue(hb, key(d)) ? '' : 'off'}" title="${esc(fmt(d, { day: 'numeric', month: 'short' }))}"></i>`; }).join('');
    return `<div class="habit" style="padding:12px 0">${catDot(hb.cat)}<div class="grow"><div style="font-weight:600">${esc(hb.title)}</div>${dirTag(hb) || minOf(hb) || hb.week || ps ? `<div class="meta">${ps ? `<span class="tag">${esc(pauseText(ps))}</span>` : weekTag(hb, T)}${dirTag(hb)}${minOf(hb) ? `<span class="tag">минимум: ${esc(hb.min)}</span>` : ''}</div>` : ''}<div class="mu xs">${hb.remindAt && isOn('notify') ? `<span class="tag bell" title="Напоминание">${ic('bell')}${esc(hb.remindAt)}</span> ` : ''}${hb.week ? timesText(hb.week) : esc(daysText(hb.days))} · за 30 дней ${s.rate}% · серия ${s.cur} · лучшая ${s.best}</div><div class="hdots" style="margin-top:6px">${dots}</div>${weeksRow(hb)}</div>
      <button class="ib" data-a="edit-habit" data-v="${esc(hb.id)}" aria-label="Изменить">${ic('edit')}</button>${ps ? `<button class="btn sm" data-a="hp-end" data-v="${esc(hb.id)}">Вернуть</button>` : due ? `<button class="ck ${on ? 's1' : ''}" data-a="tog-habit" data-v="${esc(hb.id)}" data-d="${T}" aria-label="Отметить за сегодня">${on ? TICK : ''}</button>` : `<span class="tag">${cut ? 'не в отпуске' : 'не сегодня'}</span>`}</div>`; }).join('')}</div>`;
  return h;
}

/* ---------- задачи ---------- */
// Сначала срочные (просроченные и со сроком в ближайшие 3 дня) по сроку, затем остальные по приоритету и сроку.
function byUrgency(a, b) {
  const lim = key(addDays(today(), 3)), ua = a.due && a.due <= lim, ub = b.due && b.due <= lim;
  if (ua !== ub && (ua || ub)) return ua ? -1 : 1;
  const d = (a.due || '9').localeCompare(b.due || '9');
  return ua && ub ? d || a.priority - b.priority : a.priority - b.priority || d;
}
// Одна строка: название, срок, день. Кнопки — под «⋯»; жесты: вправо — сделано, влево — на завтра.
function taskRow(t) {
  const g = t.goalId && isOn('goals') && S.cfg.goals.find(x => x.id === t.goalId), over = t.due && !t.done && t.due < key(today()), T = key(today()), open = UI.taskOpen === t.id && !t.done, mv = canMove('task', t, t.done), D = { k: 'task', v: t.id };
  return `<div class="item trow s${t.done ? 1 : 0} swipe" data-r="${t.done ? 'Вернуть' : 'Сделано'}" data-l="Завтра">${hid('swr', 'tog-task', D)}${mv ? hid('swl', 'move-tomorrow', D) : ''}<span class="bd" style="background:${esc(cat(t.cat).color)}"></span><div class="grow"><div class="tl" data-a="edit-task" data-v="${esc(t.id)}"><div class="tt">${esc(t.title)}</div><div class="meta">${t.priority === 1 ? '<span class="tag bad" title="Высокий приоритет">Высокий</span>' : ''}${t.due ? `<span class="${over ? 'tag bad' : !t.done && t.due <= key(addDays(today(), 1)) ? 'tag warn' : ''}">${esc(t.done ? 'срок ' + dueDate(t.due) : dueText(t.due))}</span>` : ''}${t.plan && (t.plan.date !== T || t.plan.start) ? `<span>${t.plan.date === T ? '' : esc(fmt(parseKey(t.plan.date), { day: 'numeric', month: 'short' }))}${t.plan.start ? (t.plan.date === T ? '' : ', ') + esc(t.plan.start) : ''}</span>` : ''}${actTag(t, open)}${repTag(t)}${subTag(t)}${open ? `${spentTag(t)}<span>${dur(t.duration)}</span>${g ? `<span>цель: ${esc(g.title)}</span>` : ''}` : ''}</div></div>
    ${open ? `<div class="row wrap tacts">${focusBtn(t)}${!t.plan || t.plan.date !== T ? `<button class="btn sm ghost" data-a="plan-today" data-v="${esc(t.id)}">${ic('cal')} На сегодня</button>` : ''}${mv ? moveBtn('task', t.id) : ''}${t.plan ? `<button class="btn sm ghost" data-a="unplan" data-v="${esc(t.id)}">Снять с плана</button>` : ''}${actBtn(t)}<button class="btn sm ghost" data-a="edit-task" data-v="${esc(t.id)}">${ic('edit')} Изменить</button></div>` : ''}${subOn(t) && open ? `<div class="subs">${t.sub.map(x => `<label class="sub"><button type="button" class="ck ${x.d ? 's1' : ''}" data-a="tog-sub" data-t="${esc(t.id)}" data-v="${esc(x.id)}" aria-label="Пункт выполнен">${x.d ? TICK : ''}</button><span style="${x.d ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(x.t)}</span></label>`).join('')}<div class="bar" style="margin-top:4px"><i style="width:${pct(t.sub.filter(x => x.d).length, t.sub.length)}%"></i></div></div>` : ''}</div>
  ${t.done ? '' : `<button class="ib tm-b" data-a="task-more" data-v="${esc(t.id)}" aria-expanded="${open}" aria-label="Ещё: ${esc(t.title)}">${ic('more')}</button>`}<button class="ck ${t.done ? 's1' : ''}" data-a="tog-task" data-v="${esc(t.id)}" aria-label="Выполнено">${t.done ? TICK : ''}</button></div>`;
}
export function viewTasks() {
  const c = S.cfg, T = key(today());
  let h = head('Задачи', isOn('autoplan') ? 'Планировщик ставит задачи только в свободные окна и не перегружает день.' : 'Задачи со сроками и приоритетами.', `${isOn('autoplan') ? `<button class="btn" data-a="autoplan">${ic('bolt')} Распланировать</button>` : ''}<button class="btn p" data-a="new-task">${ic('plus')} Задача</button>${rmBtn('tasks')}`);
  h += quickBar();
  if (!c.tasks.length) return h + `<div class="card">${emptyBox('task', 'Задач пока нет.', `<button class="btn p" data-a="new-task">${ic('plus')} Добавить задачу</button>`)}</div>`;
  h += splitCard(true);
  const open = c.tasks.filter(t => !t.done), groups = [
    ['Сегодня', open.filter(t => t.plan && t.plan.date === T)],
    ['Запланированы', open.filter(t => t.plan && t.plan.date > T).sort((a, b) => (a.plan.date + a.plan.start).localeCompare(b.plan.date + b.plan.start))],
    ['Пропущенный план', open.filter(t => t.plan && t.plan.date < T)],
    ['Без плана', open.filter(t => !t.plan).sort(byUrgency)]
  ];
  const miss = n => n === 'Пропущенный план' && isOn('carry') ? `<button class="btn sm" data-a="carry" data-v="tomorrow" data-o="old">${ic('right')} На завтра</button>${isOn('autoplan') ? `<button class="btn sm ghost" data-a="carry" data-v="slots" data-o="old">${ic('bolt')} В свободные окна</button>` : ''}` : '';
  groups.forEach(([n, L]) => { if (L.length) h += `<div class="card"><div class="card-h"><h2>${n}</h2><div class="row wrap"><span class="mu sm">${L.length}</span>${miss(n)}</div></div><div class="items">${L.map(taskRow).join('')}</div></div>`; });
  h += splitCard(false);
  const done = c.tasks.filter(t => t.done).sort((a, b) => b.doneAt - a.doneAt);
  if (done.length) h += `<div class="card"><div class="card-h"><h2>Выполнены</h2><div class="row"><span class="mu sm">${done.length}</span><button class="btn sm ghost" data-a="clear-done">Убрать выполненные</button></div></div><div class="items">${done.slice(0, UI.showDone ? 500 : 5).map(taskRow).join('')}</div>${done.length > 5 && !UI.showDone ? '<button class="btn sm ghost" style="margin-top:10px" data-a="show-done">Показать все</button>' : ''}</div>`;
  return h;
}

/* ---------- статистика ---------- */
export function viewStats() {
  const c = S.cfg, n = UI.statN || 30, t = today(), list = [];
  for (let i = n - 1; i >= 0; i--) { const d = addDays(t, -i); list.push({ d, k: key(d), q: dayProgress(key(d)) }); }
  const act = list.filter(x => x.q.total);
  const avg = avgOf(act.map(x => x.q)).p;
  // Прошлый такой же период — для сравнения; показывается, если отметки были хотя бы в половине его дней.
  const was = []; for (let i = 2 * n - 1; i >= n; i--) { const q = dayProgress(key(addDays(t, -i))); if (q.total) was.push(q); }
  const wasP = was.length * 2 >= n ? avgOf(was).p : null;
  const diff = wasP === null || avg === null ? null : avg - wasP;
  const best = Math.max(0, ...act.map(x => Math.round(x.q.p * 100)));
  const good = act.filter(x => x.q.p >= .6).length;
  const tdone = c.tasks.filter(x => x.done && x.doneAt >= +addDays(t, -n + 1)).length;
  const gavg = c.goals.length ? Math.round(c.goals.reduce((s, g) => s + goalProgress(g), 0) / c.goals.length) : 0;
  let h = head('Статистика', 'Считается по вашим отметкам. Прошлые дни — по тому, что стояло в расписании и привычках в тот день.', `${reviewBtn()}<div class="chips">${[[7, '7 дней'], [30, '30 дней'], [90, '90 дней']].map(([v, l]) => `<button class="chip ${n === v ? 'on' : ''}" data-a="stat-n" data-v="${v}">${l}</button>`).join('')}</div>${rmBtn('stats')}`);
  if (!hasPersonalData()) return h + `<div class="card">${emptyBox('stats', 'Статистика появится, когда вы начнёте отмечать выполнение.', '')}</div>`;
  h += `<div class="grid g4"><div class="stat"><b>${avg === null ? '—' : avg + '%'}</b><span>${AVG_NAME}${diff === null ? '' : ` · было ${wasP}%${diff ? ` <em class="dlt ${diff > 0 ? 'up' : ''}">${diff > 0 ? '+' : '−'}${Math.abs(diff)}</em>` : ''}`}</span></div><div class="stat"><b>${streak()}</b><span>Текущая серия · дней от 60%: ${good}</span></div>${isOn('tasks') ? `<div class="stat"><b>${tdone}</b><span>Задач выполнено</span></div>` : ''}${isOn('goals') ? `<div class="stat"><b>${gavg}%</b><span>Средний прогресс целей</span></div>` : ''}</div>`;
  h += `<div class="mu xs" style="margin-top:8px">${AVG_NOTE}</div>`;
  h += `<div class="card" style="margin-top:14px"><div class="card-h"><h2>По дням</h2><span class="mu sm">лучший день ${best}%</span></div><div class="bars" style="gap:${n > 30 ? 1 : n > 7 ? 3 : 4}px">${list.map(x => x.q.total ? `<i style="height:${Math.max(2, Math.round(x.q.p * 100))}%" title="${esc(fmt(x.d, { day: 'numeric', month: 'short' }))}: ${Math.round(x.q.p * 100)}%"></i>` : `<i class="nd" title="${esc(fmt(x.d, { day: 'numeric', month: 'short' }))}: ${x.q.nodata ? (noData(x.k) ? 'нет данных — записи не велись' : 'нет данных — до начала пользования') : x.q.off ? offName(x.k).toLowerCase() : 'нечего отмечать'}"></i>`).join('')}</div>${list.some(x => x.q.nodata) ? '<div class="mu xs" style="margin-top:6px">Пунктир — нет данных: дни до начала пользования и дни, когда записи не велись, в проценты не входят.</div>' : ''}</div>`;
  h += monthStats() + auditCard();
  const wd = {}; act.forEach(x => { const w = x.d.getDay(); (wd[w] = wd[w] || []).push(x.q); });
  h += `<div class="grid g2" style="margin-top:14px"><div class="card" style="margin:0"><div class="card-h"><h2>По дням недели</h2></div>${WD_ORDER.map(w => { const v = wd[w] ? avgOf(wd[w]).p : 0; return `<div class="hbar"><span>${WD_LONG[w]}</span><div class="bar"><i style="width:${v}%"></i></div><b>${wd[w] ? v + '%' : '—'}</b></div>`; }).join('')}</div>`;
  // по категориям: выполнение занятий и плановые часы в неделю
  const cs = {}; list.filter(x => !x.q.nodata && !x.q.off).forEach(x => dayItems(x.k).filter(counts).forEach(it => { const s = itemState(x.k, it); cs[it.cat] = cs[it.cat] || [0, 0]; if (x.k <= key(t)) { cs[it.cat][1]++; if (s === 1) cs[it.cat][0]++; } }));
  const hrs = {}; for (let i = 0; i < 7; i++) dayItems(key(addDays(weekStart(t), i))).forEach(it => { if (it.start && it.end) { const [a, b] = itemRange(it); hrs[it.cat] = (hrs[it.cat] || 0) + (b - a) / 60; } });
  h += `<div class="card" style="margin:0"><div class="card-h"><h2>По категориям</h2><span class="mu sm">выполнение · часов в неделю</span></div>${Object.keys({ ...cs, ...hrs }).map(k => `<div class="hbar cats"><span class="row" style="gap:6px">${catDot(k)}${esc(cat(k).name)}</span><div class="bar"><i style="width:${cs[k] ? pct(cs[k][0], cs[k][1]) : 0}%"></i></div><b>${cs[k] && cs[k][1] ? pct(cs[k][0], cs[k][1]) + '%' : '—'}</b></div><div class="mu xs hbar-n">${hrs[k] ? Math.round(hrs[k] * 10) / 10 + ' ч в расписании на этой неделе' : ''}</div>`).join('') || '<div class="mu sm">Нет данных.</div>'}</div></div>`;
  if (c.habits.length && isOn('habits')) h += `<div class="card" style="margin-top:14px"><div class="card-h"><h2>Привычки</h2></div>${c.habits.map(hb => { const s = habitStats(hb, n); return `<div class="hbar"><span>${esc(hb.title)}</span><div class="bar"><i style="width:${s.rate}%"></i></div><b>${s.rate}%</b></div>${hb.week ? `<div style="margin:0 0 12px">${weeksRow(hb)}</div>` : ''}`; }).join('')}</div>`;
  h += focusStatsCard(key(addDays(t, -n + 1)), key(t));
  return h;
}

/* ---------- окно дня (из календаря и недели) ---------- */
export function dayModal(k) {
  const d = parseKey(k), q = dayProgress(k), lg = dayLog(k);
  return `<div class="card-h"><div><h2>${esc(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()))}</h2><div class="mu sm">${q.off ? offName(k) + ' · не входит в проценты' : q.nodata ? 'нет данных · не входит в проценты' : q.total ? `выполнено ${q.done} из ${q.total} · ${pct(q.done, q.total)}%` : 'нет пунктов для отметки'}</div></div><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
  ${offBar(k)}${movedLine(k)}<div class="items">${dayItems(k).map(it => itemRow(k, it)).join('') || '<div class="mu">Ничего не запланировано.</div>'}</div>
  ${habitsCard(k).replace('class="card"', 'class="card" style="margin-top:14px;box-shadow:none"')}
  ${isOn('journal') ? `<div class="prev-sec"><b>Дневник</b><div style="margin-top:8px">${journalForm(k)}</div></div>` : ''}
  <label class="fl" for="day-note">Заметка дня</label><textarea class="in" id="day-note" data-c="day-note" data-d="${k}" placeholder="Что получилось, что мешало…">${esc(lg.note || '')}</textarea>
  <div class="acts">${isOn('schedule') ? `<button class="btn" data-a="new-event" data-d="${k}">${ic('plus')} Дело на этот день</button>` : ''}<button class="btn ghost" data-a="day-open-home" data-d="${k}">Открыть на главной</button></div>`;
}
export { dur, taskHours };
