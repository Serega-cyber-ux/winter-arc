// Число на иконке: сколько дел, задач и привычек ещё осталось на сегодня. Пока приложение закрыто, число ставит
// service worker, когда приходит уведомление (sw.js): для этого ему оставляем счёт на две недели вперёд — только числа.
import { key, addDays, today } from './util.js';
import { S, onChange, dayLog } from './store.js';
import { dayItems, itemState, counts, dayHabits, dayOff, beforeStart } from './schedule.js';
import { isOn } from './features.js';

const BOX = 'wa-badge', DAYS = 14; // имя хранилища — как в sw.js
export const badgeOn = () => isOn('notify') && S.cfg.settings.notify.badge !== false;
export const badgeCan = () => typeof navigator !== 'undefined' && 'setAppBadge' in navigator;
// Сделанное, пропущенное и дни отдыха, болезни и отпуска не считаются.
export function leftOn(k) {
  if (dayOff(k) || beforeStart(k)) return 0;
  return dayItems(k).filter(it => counts(it) && itemState(k, it) === 0).length + dayHabits(k).filter(h => !dayLog(k).h[h.id]).length;
}
export function badgeTable() {
  const n = {}; if (badgeOn()) for (let i = 0; i < DAYS; i++) { const k = key(addDays(today(), i)); n[k] = leftOn(k); }
  return { n, done: [] };
}
let timer = null;
export function updateBadge() {
  clearTimeout(timer); timer = null; if (!badgeCan() || !S.cfg) return;
  try {
    const t = badgeTable(), v = t.n[key(today())] || 0;
    // Ставим каждый раз: пока приложение было закрыто, число мог поменять service worker.
    (v ? navigator.setAppBadge(v) : navigator.clearAppBadge()).catch(() => {}); // нет разрешения на уведомления
    if (typeof caches !== 'undefined') caches.open(BOX).then(c => c.put('./badge.json', new Response(JSON.stringify(t)))).catch(() => {});
  } catch (e) { /* число на иконке — не главное: приложение работает и без него */ }
}
export function initBadge() {
  if (!badgeCan()) return;
  onChange(() => { clearTimeout(timer); timer = setTimeout(updateBadge, 250); });
  document.addEventListener('visibilitychange', updateBadge); window.addEventListener('pagehide', () => { if (timer) updateBadge(); });
  let day = key(today()); setInterval(() => { const k = key(today()); if (k !== day) { day = k; updateBadge(); } }, 30e3);
  updateBadge();
}
