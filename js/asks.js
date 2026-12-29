// Просьбы, без которых напоминания и данные не надёжны: разрешить уведомления и поставить приложение на экран «Домой».
// Показываются, когда это стало нужно, по одной; «Не сейчас» убирает на две недели.
import { key, today, toast } from './util.js';
import { pushConnect, pushLost, knownServer } from './push.js';
import { S, hasPersonalData } from './store.js';
import { isOn } from './features.js';
import { hasMark } from './schedule.js';
import { needsStart } from './start.js';
import { tourStep } from './tour.js';
import { notifyState } from './alarm.js';
import { ios, standalone } from './notifysettings.js';
import { ACTIONS, UI, on, openModal } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:asks', PAUSE = 14 * 864e5;
const load = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } };
export const later = id => { try { localStorage.setItem(LS, JSON.stringify({ ...load(), [id]: Date.now() })); } catch (e) { /* нет хранилища */ } };
export const quiet = id => Date.now() - (+load()[id] || 0) < PAUSE;

let promptEv = null; // Android и компьютер: браузер сам умеет ставить приложение
try { window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEv = e; }); } catch (e) { /* нет окна */ }

// Есть ли впереди хоть одно напоминание.
export function hasReminders() {
  if (!isOn('notify')) return false;
  const c = S.cfg, T = key(today()), r = x => !!(x.remind && x.remind.length);
  return (isOn('tasks') && c.tasks.some(t => !t.done && r(t) && t.plan && t.plan.date >= T)) || (isOn('schedule') && (c.events.some(e => r(e) && e.date >= T) || c.schedule.some(r))) || (isOn('habits') && c.habits.some(h => h.remindAt));
}
// Push отключили сами — на этом устройстве больше не предлагать, пока не подключат снова.
const OFF = 'wa3:push-no';
export const offForever = () => { try { localStorage.setItem(OFF, '1'); } catch (e) { /* нет хранилища */ } };
const refused = () => { try { return localStorage.getItem(OFF) === '1'; } catch (e) { return false; } };
const mobile = () => ios() || /Android/i.test(navigator.userAgent || '');
const needInstall = () => mobile() && !standalone() && (hasReminders() || Object.keys(S.cfg.log).some(k => hasMark(k)));

export function askBar() {
  if (needsStart() || tourStep()) return '';
  const ns = notifyState();
  // На iPhone до установки на экран «Домой» уведомлений нет — сначала просим поставить.
  if (!(ios() && !standalone()) && (ns === 'default' || ns === 'denied') && !quiet('n') && hasReminders()) return `<div class="banner wide" id="ask-notify">${ic('bell')}<div class="grow">${ns === 'default'
    ? '<b>Включить уведомления, чтобы напоминание сработало?</b><div class="mu xs" style="margin-top:3px">Пока приложение открыто, оно прозвенит само. Чтобы напоминало и закрытое, один раз настройте это в «Уведомлениях».</div>'
    : '<b>Уведомления запрещены.</b><div class="mu xs" style="margin-top:3px">Напоминание прозвенит, только пока приложение открыто. Разрешить: Настройки телефона → Уведомления → WINTER ARC, в браузере — значок слева от адреса.</div>'}</div>
    <div class="row wrap">${ns === 'default' ? '<button class="btn sm p" data-a="ask-yes">Включить</button>' : ''}<button class="btn sm" data-a="go" data-v="notify">Настроить</button><button class="btn sm ghost" data-a="ask-no">${ns === 'default' ? 'Не сейчас' : 'Понятно'}</button></div></div>`;
  const lost = notifyState() === 'denied' || (ios() && !standalone()) || refused() || quiet('p') || !hasReminders() ? '' : pushLost();
  if (lost) return `<div class="banner wide" id="ask-push">${ic('bell')}<div class="grow"><b>${lost === 'lost' ? 'Уведомления при закрытом приложении отключились.' : 'Это устройство не подключено к вашему серверу.'}</b><div class="mu xs" style="margin-top:3px">Пока приложение закрыто, напоминания сюда не придут. Адрес сервера сохранён, вводить его не нужно.</div></div>
    <div class="row wrap"><button class="btn sm p" data-a="ask-push-on">Подключить</button><button class="btn sm ghost" data-a="ask-push-no">Не здесь</button></div></div>`;
  if (needInstall() && !quiet('i')) return `<div class="banner wide" id="ask-install">${ic('addbox')}<div class="grow"><b>Поставьте WINTER ARC на экран «Домой»</b><div class="mu xs" style="margin-top:3px">${ios() ? 'Без этого на iPhone нет уведомлений, а Safari может стереть данные сайта, который долго не открывали.' : 'Откроется как обычное приложение и не потеряется среди вкладок.'}</div></div>
    <div class="row wrap"><button class="btn sm p" data-a="ins-how">${promptEv ? 'Установить' : 'Показать как'}</button><button class="btn sm ghost" data-a="ins-no">Не сейчас</button></div></div>`;
  return '';
}
// На первом экране iPhone: лучше поставить до того, как появились записи, — тогда переносить нечего.
export const introInstall = () => ios() && !standalone() ? `<button class="btn sm ghost" data-a="ins-how">${ic('addbox')} Сначала поставить на экран «Домой»</button>` : '';

const step = (i, icon, t) => `<div class="howto"><span class="hi">${ic(icon)}</span><div><b>${i}.</b> ${t}</div></div>`;
export function installHtml() {
  const steps = ios()
    ? step(1, 'share', 'Нажмите «Поделиться» (Share) — квадрат со стрелкой вверх в панели браузера. Если его не видно, сначала нажмите «•••».') + step(2, 'addbox', 'Прокрутите список и выберите «На экран „Домой“» (Add to Home Screen).') + step(3, 'check', 'Нажмите «Добавить» (Add) и дальше открывайте WINTER ARC с этого значка.')
    : step(1, 'more', 'Откройте меню браузера — три точки.') + step(2, 'addbox', 'Выберите «Установить приложение» или «Добавить на главный экран».') + step(3, 'check', 'Подтвердите и дальше открывайте WINTER ARC с этого значка.');
  const move = ios() && hasPersonalData() ? `<div class="banner wide" style="margin:14px 0 0">${ic('shield')}<div class="grow">У приложения на экране «Домой» своя память — записи из браузера сами туда не попадут. Скачайте копию, а в новом приложении на первом экране нажмите «Восстановить из копии».</div><button class="btn sm" data-a="backup-one">${ic('download')} Скачать копию</button></div>` : '';
  return `<div class="card-h"><h2>На экран «Домой»</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>${steps}${move}`;
}
on({
  'ask-yes': () => ACTIONS['al-perm'](),
  'ask-no': () => { later('n'); UI.render(); },
  'ask-push-on': async el => { el.disabled = true; el.textContent = 'Подключаю…'; try { await pushConnect(knownServer()); toast('Подключено. Напоминания придут и при закрытом приложении.', 'ok'); } catch (e) { toast(e.message || String(e), 'bad'); } UI.render(); },
  'ask-push-no': () => { offForever(); UI.render(); toast('Хорошо. Подключить можно в «Уведомлениях».'); },
  'ins-no': () => { later('i'); UI.render(); },
  'ins-how': async () => { if (!promptEv) { openModal(installHtml()); return; } const e = promptEv; promptEv = null; e.prompt(); const r = await e.userChoice; if (r && r.outcome !== 'accepted') later('i'); UI.render(); }
});
