// Похвала и достижения на главной. Хвалит всегда: ярко — за хороший день, спокойнее — за слабый, и тогда же
// предлагает поднажать и даёт один конкретный совет по вашим данным. Только расчёты и карточка, всё на устройстве.
import { esc, key, parseKey, today, addDays, pct, plural, WD_LONG } from './util.js';
import { S, dayLog } from './store.js';
import { dayProgress, dayOff, habitDue, streakInfo, avgOf, judge, tripOn, inTrip } from './schedule.js';
import { badges, recent } from './progress.js';
import { isOn } from './features.js';
import { rmX } from './featureui.js';
import { isShown } from './comeback.js';
import { seasonOver } from './finale.js';
import { ic } from './icons.js';

const back = (n, from = 1) => Array.from({ length: n }, (_, i) => key(addDays(today(), -i - from)));
const days = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
const things = n => `${n} ${plural(n, 'дело', 'дела', 'дел')}`;

/* ---------- советы: сначала то, что мешает сильнее ---------- */
export function advice(now = new Date()) {
  const c = S.cfg, L = [], D = back(14), T = key(now);
  const Q = D.map(k => ({ k, q: dayProgress(k) })).filter(x => x.q.total);
  if (isOn('habits')) {
    const weak = c.habits.map(h => { const due = D.filter(k => habitDue(h, k)); return { h, n: due.length, d: due.filter(k => dayLog(k).h[h.id]).length }; }).filter(x => x.n >= 4 && x.d / x.n < .5).sort((a, b) => a.d / a.n - b.d / b.n || b.n - a.n)[0];
    if (weak) L.push({ text: `«${weak.h.title}» — ${weak.d} из ${weak.n}. Сделайте её проще: пять минут вместо получаса или меньше дней в неделю. Маленькое, но каждый раз — лучше большого «потом».`, act: 'edit-habit', v: weak.h.id, btn: 'Упростить' });
  }
  const avg = avgOf(Q.map(x => x.q)).p, per = Q.length ? Q.reduce((s, x) => s + x.q.total, 0) / Q.length : 0;
  if (Q.length >= 4 && avg < 60 && per >= 7) L.push({ text: `В плане около ${things(Math.round(per))} в день — это много. Оставьте 3–5 главных: лучше закрыть их все, чем половину длинного списка.`, act: 'go', v: isOn('schedule') ? 'schedule' : 'tasks', btn: 'Разгрузить план' });
  const late = isOn('tasks') ? c.tasks.filter(t => !t.done && ((t.due && t.due < T) || (t.plan && t.plan.date < T))).length : 0;
  if (late) L.push({ text: `${late} ${plural(late, 'задача ждёт', 'задачи ждут', 'задач ждут')} с прошлых дней. Поставьте одну на сегодня, а ненужные снимите — станет легче.`, act: 'go', v: 'tasks', btn: 'Разобрать' });
  const W = {}; back(28).forEach(k => { const q = dayProgress(k); if (q.total) (W[parseKey(k).getDay()] = W[parseKey(k).getDay()] || []).push(q); });
  const wd = Object.keys(W).filter(d => W[d].length >= 2).map(d => ({ d: +d, p: avgOf(W[d]).p })).sort((a, b) => a.p - b.p)[0];
  if (wd && avg !== null && avg - wd.p >= 20) L.push({ text: `Слабее всего идёт ${WD_LONG[wd.d].toLowerCase()}: в среднем ${wd.p}%. Запланируйте на этот день меньше — и он перестанет проваливаться.`, act: 'go', v: isOn('schedule') ? 'schedule' : 'habits', btn: 'Открыть' });
  if (isOn('notify') && isOn('habits')) { const h = c.habits.find(x => !x.remindAt && habitDue(x, T) && !dayLog(T).h[x.id]); if (h) L.push({ text: `Поставьте напоминание на «${h.title}» — тогда её не придётся держать в голове.`, act: 'edit-habit', v: h.id, btn: 'Поставить' }); }
  L.push({ text: 'Начните с самого короткого дела — на пару минут. После первой отметки вторая даётся легче.', act: '', v: '', btn: '' });
  return L;
}

/* ---------- что получилось ---------- */
// Коротко и только правда: серия, идеальные дни, рост недели, задачи, привычка без пропусков, последний значок.
export function wins(now = new Date()) {
  const L = [], st = streakInfo().n, T = key(now), D = back(6), W = dayProgress(T).p >= 1 ? [T, ...D] : back(7);
  if (st >= 2) L.push({ i: 'flame', t: `${days(st)} подряд` });
  const B = isOn('challenge') ? badges().filter(b => b.got) : [], last = B.filter(b => /^streak/.test(b.id)).pop() || B.pop();
  if (last) L.push({ i: 'trophy', t: last.name });
  const pf = W.filter(k => { const q = dayProgress(k); return q.total && q.p >= 1; }).length;
  if (pf) L.push({ i: 'spark', t: `${pf} ${plural(pf, 'идеальный день', 'идеальных дня', 'идеальных дней')} за неделю` });
  const a = avgOf(back(7).map(k => dayProgress(k))), b = avgOf(back(7, 8).map(k => dayProgress(k)));
  if (a.days >= 4 && b.days >= 4 && a.p - b.p >= 5) L.push({ i: 'stats', t: `Неделя лучше прошлой на ${a.p - b.p} ${plural(a.p - b.p, 'пункт', 'пункта', 'пунктов')}` });
  const from = +addDays(today(), -6), n = isOn('tasks') ? S.cfg.tasks.filter(t => t.done && t.doneAt >= from).length : 0;
  if (n >= 3) L.push({ i: 'task', t: `${n} ${plural(n, 'задача', 'задачи', 'задач')} за неделю` });
  const h = isOn('habits') && S.cfg.habits.find(x => { const due = back(7).filter(k => habitDue(x, k)); return due.length >= 4 && due.every(k => dayLog(k).h[x.id]); });
  if (h) L.push({ i: 'habit', t: `«${h.title}» — ни одного пропуска` });
  return L;
}
// Ближайший значок, до которого осталось меньше всего.
export function nextBadge() {
  if (!isOn('challenge') || seasonOver()) return null;
  return badges().filter(b => !b.got && b.id !== 'start1').sort((x, y) => y.have / y.need - x.have / x.need || x.need - y.need)[0] || null;
}

/* ---------- слова дня ---------- */
// great — всё сделано, good — день засчитан, low — вечер, а день не засчитан, go — день ещё идёт, off — отдых.
export function praise(now = new Date()) {
  const T = key(now), q = dayProgress(T), h = now.getHours(), si = streakInfo(), st = si.n, tip = () => advice(now)[0];
  if (tripOn(T)) return { level: 'off', title: 'Хорошего отпуска', text: si.met ? 'Вы даже успели кое-что сделать — день засчитан.' : st ? `Серия ${days(st)} вас подождёт.` : 'Отдыхайте. Начнём, когда вернётесь.', tip: null };
  if (q.off) return { level: 'off', title: q.off === 'sick' ? 'Выздоравливайте' : 'Отдых — часть пути', text: si.met ? 'Минимум сделан, день засчитан.' : st ? 'Для серии хватит одного минимума.' : 'Завтра продолжим.', tip: null };
  // В отпуске не подгоняем: вечером без отметок серия просто ждёт.
  if (inTrip(T) && (!q.total || (!si.met && h >= 19))) return { level: 'off', title: 'Хорошего отпуска', text: st ? `Серия ${days(st)} не сгорит, даже если сегодня без отметок.` : 'Отдыхайте. Что сделаете — засчитается.', tip: null };
  if (!q.total) return { level: 'go', title: 'Сегодня свободно', text: 'Добавьте одно дело — и день уже не пройдёт мимо.', tip: null };
  const need = judge(T).left, rest = q.total - q.done;
  if (q.p >= 1) return { level: 'great', title: 'Вы молодец! Всё сделано', text: st > 1 ? `${days(st)} подряд. Так и строится результат.` : 'Идеальный день. Запомните это чувство и повторите завтра.', tip: null };
  if (si.met && si.back) return { level: 'good', title: 'Вы вернулись. Серия продолжается', text: `${days(st)}. ${inTrip(key(addDays(today(), -1))) ? 'П' : 'Вчерашний п'}ропуск позади.`, tip: null };
  if (si.met) return { level: 'good', title: 'Молодец, день засчитан', text: `Сделано ${q.done} из ${q.total}. До идеального дня — ${things(rest)}.`, tip: null };
  if (h >= 19) return { level: 'low', title: q.done ? 'Молодец, что не бросаете' : 'Молодец, что заглянули', text: q.done ? `Сделано ${q.done} из ${q.total}. Можно поднажать: ещё ${things(need)} — и день засчитан.` : `День ещё не закончился. Можно поднажать: ${things(need)} — и он засчитан.`, tip: tip() };
  const r = recent(now), y = dayProgress(key(addDays(today(), -1))), weak = r.week !== null && r.week < 60 && back(7).filter(k => dayProgress(k).total).length >= 3;
  if (q.done) return { level: 'go', title: 'Хорошее начало', text: `Сделано ${q.done} из ${q.total}. Ещё ${things(need)} — и день засчитан.`, tip: weak ? tip() : null };
  return { level: 'go', title: y.total && y.p >= 1 ? 'Вчера был идеальный день — молодец' : r.week !== null && r.week >= 80 ? 'Отличная неделя, вы молодец' : 'Новый день — новый шанс', text: judge(T).linked ? 'Одного действия по направлению хватит, чтобы день засчитался.' : `Чтобы день засчитался, сделайте ${need} из ${q.total}.`, tip: weak ? tip() : null };
}
const ICON = { great: 'trophy', good: 'flame', low: 'bolt', go: 'spark', off: 'moon' };
export function praiseCard(now = new Date()) {
  if (!isOn('h-praise') || isShown()) return '';
  const T = key(now), W = wins(now); if (!W.length && !dayProgress(T).total && !dayOff(T)) return '';
  const p = praise(now), nb = nextBadge(), to = isOn('challenge');
  const chip = x => `<span class="win">${ic(x.i)}${esc(x.t)}</span>`;
  return `<div class="card pr-${p.level}" id="praise"><div class="row pr-h">${ic(ICON[p.level], 'pr-i')}<div class="grow"><b>${esc(p.title)}</b><div class="mu sm">${esc(p.text)}</div></div>${rmX('h-praise')}</div>
    ${W.length ? `<div class="wins"${to ? ' data-a="go" data-v="season" role="button" tabindex="0" title="Все достижения — в разделе «Сезон»"' : ''}>${W.map(chip).join('')}</div>` : ''}
    ${p.tip ? `<div class="pr-tip"><div class="sm">${ic('magic')}<span>${esc(p.tip.text)}</span></div>${p.tip.act ? `<button class="btn sm" data-a="${p.tip.act}" data-v="${esc(p.tip.v)}">${esc(p.tip.btn)}</button>` : ''}</div>` : ''}
    ${nb && p.level !== 'low' ? `<div class="pr-n"><span class="mu xs">До значка «${esc(nb.name)}»: ${nb.have} из ${nb.need}</span><div class="bar"><i data-g="nb" style="width:${pct(nb.have, nb.need)}%"></i></div></div>` : ''}
    ${p.level === 'great' ? `<button class="btn sm ghost" data-a="share-pic">${ic('share')} Поделиться картинкой</button>` : ''}</div>`;
}
