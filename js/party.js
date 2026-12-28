// Праздник: день закрыт на 100% или получен новый значок. Показывается сразу после отметки, один раз на событие.
import { esc, key, today, plural, toast } from './util.js';
import { S } from './store.js';
import { dayProgress, goodDay, streak } from './schedule.js';
import { badges, season } from './progress.js';
import { isOn } from './features.js';
import { on } from './ui.js';
import { ic } from './icons.js';

// Действия, которыми отмечают сделанное. Удаление дел и выключение функций праздника не вызывают.
const MARKS = new Set(['tog-item', 'tog-habit', 'first-win', 'tog-task', 'urgent-done', 'chk', 'chk-all', 'al-done', 'do-min']);
const LS = 'wa3:party';
const load = () => { try { const x = JSON.parse(localStorage.getItem(LS)) || {}; return { d: x.d || '', b: Array.isArray(x.b) ? x.b : [] }; } catch (e) { return { d: '', b: [] }; } };
const full = () => { const q = dayProgress(key(today())); return q.total > 0 && q.p >= 1; };
const state = () => { const si = isOn('challenge') ? season() : null; return { full: full(), good: goodDay(key(today())), start: si && si.start, got: si && !si.over ? badges(si).filter(b => b.got) : [] }; };

// Что нового между двумя состояниями и ещё не праздновалось на этом устройстве. null — праздновать нечего.
export function fresh(a, b) {
  const st = load(), day = S.cfg.meta.id + ':' + key(today()), had = new Set(a.got.map(x => x.id)), id = x => S.cfg.meta.id + ':' + b.start + ':' + x.id;
  const perfect = !a.full && b.full && st.d !== day, news = b.got.filter(x => !had.has(x.id) && !st.b.includes(id(x)));
  if (!perfect && !news.length) return null;
  try { localStorage.setItem(LS, JSON.stringify({ d: perfect ? day : st.d, b: [...st.b, ...news.map(id)].slice(-80) })); } catch (e) { /* нет хранилища */ }
  return { perfect, badges: news.map(x => x.name), streak: perfect ? streak() : 0 };
}
export function partyHtml(r) {
  const bits = Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg;--r:${110 + (i % 3) * 45}px;--t:${(i % 4) * 60}ms"></i>`).join('');
  return `<div class="party-c"><div class="bits" aria-hidden="true">${bits}</div>${ic(r.perfect ? 'flame' : 'trophy', 'party-i')}
    <div class="party-t">${r.perfect ? 'Вы молодец! Идеальный день' : 'Молодец! Новый значок'}</div>${r.perfect ? `<div class="party-s">${r.streak > 1 ? `${r.streak} ${plural(r.streak, 'день', 'дня', 'дней')} подряд` : 'Всё, что было на сегодня, сделано'}</div>` : ''}
    ${r.badges.length ? `<div class="party-b">${r.badges.map(n => `<span class="tag ok">${ic('trophy')} ${esc(n)}</span>`).join('')}</div>` : ''}</div>`;
}
let timer = 0;
const hide = () => { clearTimeout(timer); const e = document.getElementById('party'); if (e) e.remove(); };
function show(r) {
  hide();
  const e = document.createElement('div'); e.id = 'party'; e.dataset.a = 'party-off'; e.setAttribute('role', 'status'); e.innerHTML = partyHtml(r);
  document.body.appendChild(e); timer = setTimeout(hide, 5000);
  try { if (navigator.vibrate) navigator.vibrate(r.perfect ? [40, 60, 40, 60, 120] : [40, 60, 80]); } catch (x) { /* iPhone вибрацию сайтам не даёт */ }
}
// День засчитан (schedule.js judge) — короткая похвала, один раз в день.
const PT = 'wa3:good-day';
function praiseToast() {
  const T = key(today()); if (!goodDay(T)) return; const id = S.cfg.meta.id + ':' + T;
  try { if (localStorage.getItem(PT) === id) return; localStorage.setItem(PT, id); } catch (e) { return; }
  const s = streak(); toast(s > 1 ? `Молодец! День засчитан — ${s} ${plural(s, 'день', 'дня', 'дней')} подряд` : 'Молодец! День засчитан', 'ok');
}
// Выполнить действие и, если оно закрыло день или принесло значок, показать праздник.
export function withParty(name, fn) {
  if (!MARKS.has(name)) return fn();
  const a = state(), r = fn();
  try { const n = fresh(a, state()); if (n) show(n); else if (name !== 'do-min' && !a.good && a.good !== undefined) praiseToast(); } catch (e) { console.error(e); }
  return r;
}
on({ 'party-off': hide });
