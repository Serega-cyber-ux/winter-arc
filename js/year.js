// «Мой год»: я через год, письмо себе, экран «Год назад / сейчас» и карта года.
// cfg.future: { a: { вопрос: ответ }, made, hab: [id привычек] }. cfg.letters: { id, made (день запечатывания, '' — черновик), open, text, say, read, s: как было }.
// Личное: в «Друзья» и на картинку не попадает, уходит только в вашу зашифрованную синхронизацию и резервную копию.
import { $, $$, esc, uid, key, parseKey, today, fmt, plural, timesText, toast } from './util.js';
import { S, save } from './store.js';
import { dayMet, dayOff, inTrip, dayProgress, avgOf, bestRun } from './schedule.js';
import { doneByDay, totals, nextYear, daysTo, before } from './totals.js';
import { active } from './dirs.js';
import { shift, monthOf } from './month.js';
import { isOn } from './features.js';
import { rmBtn, rmX } from './featureui.js';
import { UI, on, head, openModal, closeModal, toastUndo } from './ui.js';
import { ic } from './icons.js';

const T = () => key(today());
const date = k => fmt(parseKey(k), { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`, acts = n => `${n} ${plural(n, 'действие', 'действия', 'действий')}`, live = n => `${n} ${plural(n, 'активный день', 'активных дня', 'активных дней')}`;
const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
const pair = (label, text) => text ? `<div class="mu xs" style="margin-top:8px">${label}</div><div class="sm yr-t">${esc(text)}</div>` : '';
const close_ = `<button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button>`;

/* ---------- я через год ---------- */
const WHO = [['look', 'Внешность', 'Как вы выглядите и чувствуете себя'], ['know', 'Знания', 'Что знаете и умеете'], ['money', 'Финансы', 'Сколько зарабатываете, есть ли запас'], ['proj', 'Проекты', 'Что уже сделано и работает']];
const HOW = [['do', 'Что этот человек делает регулярно', 'Например: тренировка, чтение 20 минут, учёт расходов'], ['time', 'Как распоряжается временем', 'Например: до обеда главное, вечером без телефона'], ['hard', 'Как реагирует на трудности', 'Например: делает маленький шаг и продолжает']];
const fut = () => S.cfg.future || { a: {}, made: '', hab: [] };
const hasFut = f => Object.keys(f.a).length > 0;
const futHabits = () => fut().hab.map(id => S.cfg.habits.find(h => h.id === id)).filter(Boolean);
const MAXH = 3;
const DAYS = [['all', 'Каждый день', [0, 1, 2, 3, 4, 5, 6]], ['work', 'По будням', [1, 2, 3, 4, 5]], ...[1, 2, 3, 4, 5].map(n => ['w' + n, timesText(n), [0, 1, 2, 3, 4, 5, 6]])];
const NUM = ['один', 'два', 'три', 'четыре', 'пять'];
const guessDays = t => { const m = /(?:([1-5])|(один|два|три|четыре|пять))?\s*раза?\s+в\s+неделю/i.exec(t); return m ? 'w' + (m[1] || (m[2] ? NUM.indexOf(m[2].toLowerCase()) + 1 : 1)) : /через день/i.test(t) ? 'w3' : /будн/i.test(t) ? 'work' : /еженедельн/i.test(t) ? 'w1' : 'all'; };
const stems = t => String(t || '').toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter(w => w.length > 3).map(w => w.slice(0, 4));
// Ответы → до трёх привычек: сначала «что делает регулярно», потом «как распоряжается временем». Направление — по общим словам.
export function habitIdeas(a, n = MAXH) {
  const D = active(), cut = t => String(t || '').split(/[\n;]+|,\s+|\.(?=\s|$)/).map(x => x.trim().replace(/^[-–—•*]\s*/, '')).filter(x => x.length > 2), L = [];
  [...cut(a.do), ...cut(a.time)].forEach(x => { const t = x.slice(0, 1).toUpperCase() + x.slice(1, 120); if (!L.some(y => y.toLowerCase() === t.toLowerCase())) L.push(t); });
  return L.slice(0, Math.max(0, n)).map(t => { const W = stems(t), d = D.find(x => stems([x.title, x.goal, x.measure].join(' ')).some(w => W.includes(w))) || D[0]; return { t, dir: d ? d.id : '', days: guessDays(t) }; });
}
function futureCard() {
  if (!isOn('future')) return ''; const f = fut(), H = futHabits(), M = S.cfg.log, from = before(T(), 29);
  if (!hasFut(f)) return `<div class="card" id="future-card"><div class="card-h"><h2>Я через год</h2>${rmX('future')}</div><div class="mu sm">Опишите себя через 12 месяцев и то, что этот человек делает каждую неделю. Из ответов получится от одной до трёх привычек.</div><div class="acts2"><button class="btn p" data-a="yr-fut">${ic('edit')} Описать</button></div></div>`;
  const n = h => Object.keys(M).filter(k => k >= from && k <= T() && M[k].h && M[k].h[h.id]).length;
  return `<div class="card" id="future-card"><div class="card-h"><div><h2>Я через год</h2>${f.made ? `<div class="mu xs">Написано ${esc(date(f.made))}</div>` : ''}</div>${rmX('future')}</div>${f.made && T() >= nextYear(f.made) ? '<div class="banner" style="margin:0 0 6px"><div class="grow sm">Прошёл год. Сверьтесь с описанием и обновите его.</div></div>' : ''}
    ${WHO.map(([q, t]) => pair(t, f.a[q])).join('')}${pair('Делает регулярно', f.a.do)}${pair('Распоряжается временем', f.a.time)}${pair('Когда трудно', f.a.hard)}
    ${H.length ? `<div class="prev-sec">${H.map(h => `<div class="row between sm rv-r"><b class="grow yr-t">${esc(h.title)}</b><span class="mu">${n(h)} ${plural(n(h), 'раз', 'раза', 'раз')} за 30 дней</span></div>`).join('')}</div>` : ''}
    <div class="acts2">${isOn('habits') && H.length < MAXH ? `<button class="btn sm${H.length ? '' : ' p'}" data-a="yr-hab">${ic('habit')} ${H.length ? 'Добавить привычку' : 'Превратить в привычки'}</button>` : ''}<button class="btn sm ghost" data-a="yr-fut">${ic('edit')} Изменить</button></div></div>`;
}
const area = ([q, t, ph], v, rows = 2, max = 600) => `<label class="fl" for="y-${q}">${t}</label><textarea class="in" id="y-${q}" data-yq="${q}" rows="${rows}" maxlength="${max}" placeholder="${ph}">${esc(v || '')}</textarea>`;
const errBox = '<div class="banner bad" id="y-err" hidden style="margin-top:12px"></div>';
const err = (t, id) => { const e = $('#y-err'), f = $('#' + id); e.textContent = t; e.hidden = false; if (f) { f.after(e); f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); } };
let now = null; // что открыто: 'fut' или id письма
function futForm() {
  const a = fut().a; now = 'fut';
  openModal(`<div data-auto></div><div class="card-h"><h2>Я через год</h2>${close_}</div><div class="mu sm">Представьте обычный день через 12 месяцев. Пишите коротко, можно заполнить не всё. Текст сохраняется сам, видите его только вы.</div>
    <div class="prev-sec"><b>Какой это человек</b>${WHO.map(x => area(x, a[x[0]])).join('')}</div><div class="prev-sec"><b>Как он живёт</b>${HOW.map(x => area(x, a[x[0]])).join('')}</div>
    ${errBox}<div class="acts"><button class="btn p" data-a="yr-fut-ok">${ic('check')} Готово</button><button class="btn ghost" data-a="yr-close">Дописать позже</button></div>`, true);
}
/* привычки из ответов */
const rowH = (x, i) => { const D = active(); return `<div class="prev-sec yr-h"><div class="row"><input class="in grow" data-y="t" maxlength="120" value="${esc(x.t)}" placeholder="Например, 20 минут чтения" aria-label="Привычка ${i + 1}"><button type="button" class="ib" data-a="yr-h-rm" aria-label="Убрать">${ic('x')}</button></div>
  <div class="yr-2"><select class="in" data-y="dir" aria-label="Направление">${D.map(d => `<option value="${esc(d.id)}"${d.id === x.dir ? ' selected' : ''}>${esc(d.title)}</option>`).join('')}</select><select class="in" data-y="days" aria-label="Как часто">${DAYS.map(([v, t]) => `<option value="${v}"${v === x.days ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
  ${isOn('minimum') ? `<input class="in" data-y="min" maxlength="120" value="${esc(x.min || '')}" placeholder="Минимум, например 5 минут" aria-label="Минимум на тяжёлый день">` : ''}</div>`; };
const readRows = () => $$('#y-rows .yr-h').map(r => { const v = q => { const e = r.querySelector(`[data-y="${q}"]`); return e ? e.value.trim() : ''; }; return { t: v('t'), dir: v('dir'), days: v('days'), min: v('min') }; });
const room = () => MAXH - futHabits().length;
function rows(L) { $('#y-rows').innerHTML = L.map(rowH).join(''); $('#y-more').hidden = L.length >= room(); }
function habForm() {
  now = null; const f = fut(), D = isOn('dirs') ? active() : [], have = new Set(futHabits().map(h => h.title.toLowerCase()));
  if (!isOn('habits') || room() < 1) return;
  if (!D.length) return openModal(`<div class="card-h"><h2>Привычки из ответов</h2>${close_}</div><div class="mu sm">Ответы сохранены. Привычка должна вести к одному из ваших направлений, а их пока нет. Выберите хотя бы одно и вернитесь сюда.</div><div class="acts"><button class="btn p" data-a="yr-dirs">Выбрать направление</button><button class="btn ghost" data-a="close">Позже</button></div>`);
  const L = habitIdeas(f.a, 9).filter(x => !have.has(x.t.toLowerCase())).slice(0, room());
  openModal(`<div class="card-h"><h2>Привычки из ответов</h2>${close_}</div><div class="mu sm">От одной до трёх. Начните с той, которую сможете делать и в плохой день.</div>${f.a.hard ? `<div class="mo-f" style="margin:10px 0 0"><div>Когда трудно: ${esc(f.a.hard)}</div></div>` : ''}
    <div id="y-rows"></div><button type="button" class="btn sm ghost" id="y-more" data-a="yr-h-add" style="margin-top:10px">${ic('plus')} Ещё одна</button>${errBox}<div class="acts"><button class="btn p" data-a="yr-h-ok">${ic('check')} Добавить</button><button class="btn ghost" data-a="close">Позже</button></div>`);
  rows(L.length ? L : [{ t: '', dir: D[0].id, days: 'all' }]);
}

/* ---------- письмо себе ---------- */
const letters = () => S.cfg.letters || (S.cfg.letters = []);
const find = id => letters().find(x => x.id === id);
const ready = l => !!l.made && (!!l.read || T() >= l.open);
export const letterDue = () => letters().filter(l => l.made && !l.read && T() >= l.open).sort((a, b) => a.open.localeCompare(b.open))[0] || null;
// Карточка на главной: письмо можно открыть.
export function letterCard() {
  if (!isOn('letter')) return ''; const l = letterDue(); if (!l) return '';
  return `<div class="card hero" id="letter-due"><h2>Вам письмо</h2><div class="mu sm" style="margin-top:4px">Вы написали его себе ${esc(date(l.made))}. Рядом — что вы обещали и что сделано с тех пор.</div><div class="acts2"><button class="btn p" data-a="yr-read" data-v="${esc(l.id)}">${ic('book')} Открыть письмо</button></div></div>`;
}
function lettersCard() {
  if (!isOn('letter')) return ''; const L = [...letters()].sort((a, b) => b.made.localeCompare(a.made)), draft = L.find(l => !l.made), wait = L.filter(l => l.made && !ready(l)), old = L.filter(ready), M = wait.length ? doneByDay() : null;
  const row = l => { const t = totals(l.made, T(), M), left = daysTo(l.open); return `<div class="prev-sec"><div class="row between"><div class="grow"><b class="sm">Откроется ${esc(date(l.open))}</b><div class="mu xs">Запечатано ${esc(date(l.made))} · осталось ${days(left)}</div></div><button class="ib" data-a="yr-let-del" data-v="${esc(l.id)}" aria-label="Удалить письмо">${ic('trash')}</button></div>
    ${t.n ? `<div class="mu sm" style="margin-top:6px">С того дня: ${live(t.days)}, ${acts(t.n)}.</div>` : ''}${l.made === T() ? `<div class="acts2"><button class="btn sm ghost" data-a="yr-let" data-v="${esc(l.id)}">${ic('edit')} Исправить</button></div><div class="mu xs" style="margin-top:6px">Исправить можно только сегодня.</div>` : ''}</div>`; };
  return `<div class="card" id="letter-card"><div class="card-h"><h2>Письмо себе</h2>${rmX('letter')}</div>${L.length ? '' : '<div class="mu sm">Напишите себе сегодня. Письмо откроется ровно через год, и рядом будет видно: что обещали, что сделано, что изменилось.</div>'}
    ${wait.map(row).join('')}${old.map(l => `<div class="row between rv-r"><div class="grow"><b class="sm">Письмо от ${esc(date(l.made))}</b><div class="mu xs">${l.read ? 'прочитано' : 'можно открыть'}</div></div><button class="btn sm${l.read ? ' ghost' : ' p'}" data-a="yr-read" data-v="${esc(l.id)}">Открыть</button></div>`).join('')}
    ${wait.length && !draft ? '' : `<div class="acts2"><button class="btn${L.length && !draft ? ' sm' : ' p'}" data-a="yr-let" data-v="${draft ? esc(draft.id) : ''}">${ic('edit')} ${draft ? 'Продолжить письмо' : L.length ? 'Написать новое' : 'Написать письмо'}</button></div>`}</div>`;
}
function letForm(l) {
  now = l ? l.id : 'new'; const x = l || {};
  openModal(`<div data-auto></div><div class="card-h"><h2>Письмо себе</h2>${close_}</div><div class="mu sm">Откроется ${esc(date(x.open || nextYear(T())))}. ${x.made ? 'Исправить можно только сегодня.' : 'Пока письмо не запечатано, черновик сохраняется сам.'}</div>
    ${area(['text', 'Письмо', 'Что сейчас происходит, что вас беспокоит, чего вы хотите'], x.text, 8, 5000)}
    ${area(['say', 'Что я себе обещаю', 'Каждое обещание с новой строки'], x.say, 3, 1000)}<div class="mu xs" style="margin-top:6px">Одно-три, которые можно проверить: «пробежать 5 км», «отложить на три месяца жизни».</div>
    ${errBox}<div class="acts"><button class="btn p" data-a="yr-let-ok">${ic('check')} ${x.made ? 'Сохранить' : 'Запечатать на год'}</button><button class="btn ghost" data-a="yr-close">${x.made ? 'Закрыть' : 'Дописать позже'}</button></div>`, true);
}
// Среднее по дням за 30 дней до дня k.
const avg30 = k => { const L = []; for (let i = 1; i <= 30; i++) L.push(dayProgress(before(k, i))); const a = avgOf(L); return a.days >= 5 ? a.p : null; };
const snap = () => { const f = fut(), a = {}; WHO.forEach(([q]) => { if (f.a[q]) a[q] = f.a[q]; }); return { p: avg30(T()), a, dirs: isOn('dirs') ? active().map(d => ({ t: d.title, goal: d.goal })) : [] }; };
// «Год назад / сейчас»: обещания, сделанное, изменения. Только факты из отметок и ваши же слова.
export function thenNow(l) {
  const end = T() < nextYear(l.open) ? T() : nextYear(l.open), t = totals(l.made, end), s = l.s || { p: null, a: {}, dirs: [] };
  const months = S.cfg.months.filter(m => m.done && m.id >= monthOf(l.made) && m.id <= monthOf(end)).sort((a, b) => a.id.localeCompare(b.id));
  return { ...t, end, best: bestRun(l.made, end), met: [...doneByDay().keys()].filter(k => k >= l.made && k <= end && dayMet(k)).length, say: lines(l.say), then: s, p: avg30(end), real: months.filter(m => m.a.real).map(m => ({ id: m.id, t: m.a.real })), change: months.filter(m => m.change).map(m => ({ id: m.id, t: m.change })) };
}
const mName = id => fmt(parseKey(id + '-01'), { month: 'long', year: 'numeric' }).replace(' г.', '').replace(/^./, c => c.toUpperCase());
function read(l) {
  now = null; const x = thenNow(l), D = S.cfg.dirs.filter(d => x.dirs[d.id]), s = x.then, li = L => L.map(t => `<div>${t}</div>`).join('');
  const none = t => `<div class="mu">${t}</div>`;
  openModal(`<div class="card-h"><div><h2>Год назад / сейчас</h2><div class="mu xs">${esc(date(l.made))} — ${esc(date(x.end))}</div></div>${close_}</div>
    <div class="yr-l">${esc(l.text)}</div>
    <div class="prev-sec" id="y-say"><h3>Что вы обещали</h3><div class="mo-f">${x.say.length ? li(x.say.map(esc)) : none('Обещаний в письме не было.')}</div>${s.dirs.length ? `<div class="mu xs">Направления тогда</div><div class="mo-f">${li(s.dirs.map(d => `${esc(d.t)}${d.goal ? ': ' + esc(d.goal) : ''}`))}</div>` : ''}${WHO.some(([q]) => s.a[q]) ? `<div class="mu xs">Как вы видели себя через год</div><div class="mo-f">${li(WHO.filter(([q]) => s.a[q]).map(([q, t]) => `${t}: ${esc(s.a[q])}`))}</div>` : ''}</div>
    <div class="prev-sec" id="y-did"><h3>Что сделано</h3><div class="mo-f">${x.n ? li([`${live(x.days)}, из них засчитано ${x.met}`, `Всего ${acts(x.n)}`, x.best ? `Самая длинная серия — ${days(x.best)}` : '', ...D.map(d => `${esc(d.title)}: ${acts(x.dirs[d.id].n)} за ${days(x.dirs[d.id].days)}`)].filter(Boolean)) : none('Отметок за это время нет. Письмо всё равно ваше, продолжить можно сегодня.')}</div></div>
    <div class="prev-sec" id="y-chg"><h3>Что изменилось</h3><div class="mo-f">${li([s.p !== null && x.p !== null ? `Среднее по дням: было ${s.p}%, сейчас ${x.p}%` : '', ...x.real.map(m => `${mName(m.id)}: ${esc(m.t)}`), ...x.change.map(m => `Решили после «${mName(m.id).toLowerCase()}»: ${esc(m.t)}`)].filter(Boolean)) || none('В итогах месяца за это время ничего не записано.')}</div></div>
    <div class="acts"><button class="btn p" data-a="yr-let" data-v="">${ic('edit')} Написать на следующий год</button><button class="btn ghost" data-a="close">Закрыть</button></div>`, true);
}

/* ---------- карта года ---------- */
// 12 месяцев, последний — id. Уровень дня: 0 — пусто, 1 — было действие, 2 — день засчитан; 'o' — отдых или болезнь, 'x' — ещё не наступил.
export function yearMap(id = monthOf(T()), M = doneByDay()) {
  const t = T(), out = [];
  for (let i = 11; i >= 0; i--) {
    const m = shift(id, -i), n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), c = [];
    for (let d = 1; d <= n; d++) { const k = `${m}-${String(d).padStart(2, '0')}`; c.push(k > t ? 'x' : dayMet(k) && M.has(k) ? 2 : M.has(k) ? 1 : dayOff(k) || inTrip(k) ? 'o' : 0); }
    out.push({ id: m, c, n: c.filter(x => x === 1 || x === 2).length });
  }
  return out;
}
function mapCard() {
  const cur = monthOf(T()), id = UI.yrTo && UI.yrTo < cur ? UI.yrTo : cur, M = doneByDay(), Y = yearMap(id, M), from = Y[0].id + '-01', t = totals(from, id + '-31', M), all = totals('', '', M), first = [...M.keys()].sort()[0] || T(), low = monthOf(first) < Y[0].id;
  const met = Y.reduce((s, m) => s + m.c.filter(x => x === 2).length, 0), short = m => fmt(parseKey(m + '-01'), { month: 'short' }).replace('.', '').slice(0, 3);
  const D = isOn('dirs') ? S.cfg.dirs.filter(d => d.state === 'active' || all.dirs[d.id]) : [], top = Math.max(1, ...D.map(d => (all.dirs[d.id] || { n: 0 }).n));
  return `<div class="card" id="year-map"><div class="card-h"><div><h2>Карта года</h2><div class="mu xs">${esc(mName(Y[0].id))} — ${esc(mName(id).toLowerCase())}</div></div><div class="row mo-n" style="margin:0"><button class="ib" data-a="yr-go" data-v="${shift(id, -12)}" aria-label="Предыдущие 12 месяцев"${low ? '' : ' disabled'}>${ic('left')}</button><button class="ib" data-a="yr-go" data-v="${shift(id, 12)}" aria-label="Следующие 12 месяцев"${id < cur ? '' : ' disabled'}>${ic('right')}</button></div></div>
    <div class="ymap">${Y.map(m => `<span class="mu" aria-hidden="true">${esc(short(m.id))}</span><div role="img" aria-label="${esc(mName(m.id))}: ${live(m.n)}">${m.c.map(x => `<i class="y${x}"></i>`).join('')}</div>`).join('')}</div>
    <div class="ykey mu xs"><span><i class="y2"></i>день засчитан</span><span><i class="y1"></i>что-то сделано</span><span><i class="yo"></i>отдых, болезнь</span></div>
    <div class="sm" style="margin-top:10px">${t.n ? `${live(t.days)}, из них засчитано ${met}. Всего ${acts(t.n)}.` : 'Пока пусто. Первая отметка закрасит первый день.'}</div>${t.n ? `<div class="acts2"><button class="btn sm" data-a="share-year" data-v="${id}">${ic('share')} Поделиться картинкой</button></div><div class="mu xs" style="margin-top:6px">На картинке только цвета и числа, без названий дел.</div>` : ''}</div>
  ${D.length ? `<div class="card" id="year-dirs"><div class="card-h"><div><h2>По направлениям</h2><div class="mu xs">За всё время</div></div></div>${D.map(d => { const x = all.dirs[d.id] || { n: 0, days: 0 }; return `<div class="yr-d"><div class="row between sm"><b class="grow yr-t">${esc(d.title)}</b><span class="mu">${acts(x.n)} · ${days(x.days)}</span></div><div class="bar"><i style="width:${Math.round(x.n / top * 100)}%"></i></div></div>`; }).join('')}<div class="mu xs" style="margin-top:10px">Считаются привычки, дела и задачи, связанные с направлением.</div></div>`
    : isOn('dirs') ? `<div class="card" id="year-dirs"><h2>По направлениям</h2><div class="mu sm" style="margin-top:6px">Выберите направления, и здесь будет видно, сколько сделано по каждому.</div><div class="acts2"><button class="btn sm" data-a="go" data-v="dirs">Выбрать</button></div></div>` : ''}`;
}
export const viewYear = () => head('Мой год', 'Начать можно в любой день. Ответы и письма видите только вы.', rmBtn('year')) + letterCard() + futureCard() + lettersCard() + mapCard();

/* ---------- сохранение набранного ---------- */
function keep() {
  const F = $$('#modal [data-yq]'); if (!F.length || !now) return null;
  const a = {}; F.forEach(e => { const v = e.value.trim(); if (v) a[e.dataset.yq] = v; }); const any = Object.keys(a).length;
  if (now === 'fut') {
    const f = S.cfg.future; if (!f && !any) return null;
    const r = f || (S.cfg.future = { a: {}, made: '', hab: [] }); if (JSON.stringify(r.a) !== JSON.stringify(a)) { r.a = a; if (any && !r.made) r.made = T(); save(); } return r;
  }
  let l = find(now); if (!l && !any) return null;
  if (!l) { l = { id: uid('l'), made: '', open: '', text: '', say: '', read: '' }; letters().push(l); now = l.id; }
  if (l.made && !a.text) return l; // запечатанное письмо пустым не станет
  if (!l.made && !any) { S.cfg.letters = letters().filter(x => x !== l); now = 'new'; save(); return null; }
  if (l.text !== (a.text || '') || l.say !== (a.say || '')) { l.text = a.text || ''; l.say = a.say || ''; save(); }
  return l;
}
let timer = 0;
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', e => { if (e.target && e.target.dataset && e.target.dataset.yq) { clearTimeout(timer); timer = setTimeout(keep, 700); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
}
on({
  'yr-fut': futForm,
  'yr-close': () => { keep(); closeModal(); UI.render(); },
  'yr-fut-ok': () => {
    const f = keep(); if (!f || !WHO.some(([q]) => f.a[q])) return err('Ответьте хотя бы на один вопрос о том, какой это человек.', 'y-look');
    if (!f.a.do) return err('Напишите, что этот человек делает регулярно: из этого получатся привычки.', 'y-do');
    closeModal(); UI.render(); if (isOn('habits') && room() > 0) habForm(); else toast('Сохранено', 'ok');
  },
  'yr-hab': habForm,
  'yr-dirs': () => { closeModal(); UI.tab = 'dirs'; UI.render(); },
  'yr-h-add': () => { const L = readRows(); if (L.length < room()) rows([...L, { t: '', dir: active()[0].id, days: 'all' }]); },
  'yr-h-rm': el => { const all = $$('#y-rows .yr-h'), i = all.indexOf(el.closest('.yr-h')), L = readRows().filter((_, j) => j !== i); rows(L.length ? L : [{ t: '', dir: active()[0].id, days: 'all' }]); },
  'yr-h-ok': () => {
    const L = readRows().filter(x => x.t).slice(0, room()); if (!L.length) return err('Напишите хотя бы одну привычку.', 'y-rows');
    const f = fut(), was = f.hab, made = [], linked = [], ids = [];
    L.forEach(x => {
      // Такая привычка уже есть — вторую не заводим, только связываем с направлением.
      const old = S.cfg.habits.find(h => h.title.trim().toLowerCase() === x.t.toLowerCase());
      if (old) { if (!old.dir) { old.dir = x.dir; linked.push(old); } ids.push(old.id); return; }
      const h = { id: uid('h'), title: x.t.slice(0, 120), cat: 'other', days: [...DAYS.find(d => d[0] === x.days)[2]], ...(/^w\d$/.test(x.days) ? { week: +x.days[1], since: T() } : {}), remindAt: '', important: false, dir: x.dir, ...(x.min ? { min: x.min.slice(0, 120) } : {}) };
      S.cfg.habits.push(h); made.push(h.id); ids.push(h.id);
    });
    S.cfg.future = { ...f, hab: [...new Set([...futHabits().map(h => h.id), ...ids])].slice(0, MAXH) }; save(); closeModal(); UI.render();
    toastUndo(made.length ? `Добавлено: ${made.length} ${plural(made.length, 'привычка', 'привычки', 'привычек')}.` : 'Привычка связана с направлением.', () => { S.cfg.habits = S.cfg.habits.filter(h => !made.includes(h.id)); linked.forEach(h => { delete h.dir; }); S.cfg.future.hab = was; save(); }, 'ok');
  },
  'yr-let': el => { const l = el.dataset.v && find(el.dataset.v); if (l && l.made && l.made !== T()) { toast('Письмо запечатано.'); UI.render(); return; } letForm(l || letters().find(x => !x.made)); },
  'yr-let-ok': () => {
    const l = keep(); if (!l || !l.text || !$('#y-text').value.trim()) return err('Напишите хотя бы пару строк.', 'y-text');
    const again = !!l.made; if (!again) { l.made = T(); l.open = nextYear(l.made); l.s = snap(); } save(); closeModal(); UI.render();
    toast(again ? 'Сохранено' : `Запечатано до ${date(l.open)}.`, 'ok');
  },
  'yr-let-del': el => { const l = find(el.dataset.v); if (!l || !window.confirm('Удалить письмо? Прочитать его уже не получится.')) return; S.cfg.letters = letters().filter(x => x !== l); save(); UI.render(); toastUndo('Письмо удалено.', () => { if (!find(l.id)) letters().push(l); save(); }); },
  'yr-read': el => { const l = find(el.dataset.v); if (!l || !ready(l)) return; if (!l.read) { l.read = T(); save(); UI.render(); } read(l); },
  'yr-go': el => { UI.yrTo = el.dataset.v; UI.render(); }
});
