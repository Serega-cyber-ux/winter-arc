// Push-уведомления через собственный сервер (папка server/): напоминания приходят и при закрытом браузере.
// Приложение подписывается на push в браузере и отправляет на сервер список ближайших напоминаний
// (на 14 дней вперёд) — после каждого изменения данных, при открытии и раз в несколько часов.
// На сервер уходят только названия и время напоминаний, без остальных данных конфигурации.
import { S, onChange, save } from './store.js';
import { remindersBetween, reminderHead, reminderBody, pushTitle, pushText } from './remind.js';
import { streak, dayProgress } from './schedule.js';
import { key } from './util.js';
import { b64uToBytes, randomHex } from './util.js';
import { isOn } from './features.js';

const LS = 'wa3:push', TEST = 'wa3:push-test';
const HORIZON = 14 * 864e5, MAX = 600;
export const pushCfg = () => { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } };
const setCfg = v => { try { v ? localStorage.setItem(LS, JSON.stringify(v)) : localStorage.removeItem(LS); } catch (e) {} };

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (location.protocol !== 'https:') return 'https';
  return 'ok';
}

// Текст уведомления — тот же, что в окне приложения (remind.js), «через сколько» — на момент отправки.
export const pushBody = r => reminderBody(r, r.at);
// Что отправить на сервер: напоминания с now по now+14 дней, отложенные в приложении и тестовое.
// rep — повторять уведомление, пока его не откроют или не выключат (кроме сводок и проверки).
export function pushPayload(now, snoozed = [], testAt = 0, notify = (S.cfg && S.cfg.settings.notify) || {}) {
  // Убрали «Push» или «Напоминания» — на сервер уходит пустой список, и он перестаёт присылать уведомления.
  if (!isOn('push')) return [];
  const out = [], seen = new Set(), times = notify.repeatTimes || 0;
  // Серия и прогресс дня — на момент отправки списка (список уходит заново после каждой правки).
  let P = null; try { const d = new Date(now); d.setHours(0, 0, 0, 0); const q = dayProgress(key(d)); P = { streak: streak(), done: q.done, total: q.total, k: key(d) }; } catch (e) {}
  const add = (r, at) => {
    if (seen.has(r.id) || at <= now) return; seen.add(r.id);
    const e = { id: r.id, at, title: r.kind ? pushTitle(r, at) : reminderHead(r, at), body: r.kind ? pushText(r, at, P) : reminderBody(r, at, true) };
    if (times && !['morning', 'evening', 'review', 'rescue', 'risk'].includes(r.kind)) e.rep = { every: notify.repeatEvery || 5, times };
    out.push(e);
  };
  if (testAt > now) { seen.add('test:push'); out.push({ id: 'test:push', at: testAt, title: 'Проверка push WINTER ARC', body: 'Push работает: напоминания будут приходить и при закрытом приложении.' + (times ? ` Уведомление повторится ${times} раз, пока вы его не откроете.` : ''), ...(times ? { rep: { every: Math.min(notify.repeatEvery || 5, 2), times: 1 } } : {}) }); }
  snoozed.forEach(s => add(s, s.at));
  remindersBetween(now, now + HORIZON).forEach(r => add(r, r.at));
  return out.sort((a, b) => a.at - b.at).slice(0, MAX);
}
const snoozedLocal = () => { try { const o = JSON.parse(localStorage.getItem('wa3:alarms:' + S.cfg.meta.id)); return o && Array.isArray(o.snooze) ? o.snooze : []; } catch (e) { return []; } };

const testAt = () => { try { return +localStorage.getItem(TEST) || 0; } catch (e) { return 0; } };
async function api(base, method, path, body, keepalive = false) {
  let r;
  const data = body ? JSON.stringify(body) : undefined;
  // keepalive — запрос дойдёт, даже если приложение сворачивают или закрывают (лимит браузера ~64 КБ).
  try { r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: data, keepalive: keepalive && (!data || data.length < 60000) }); }
  catch (e) { throw new Error('Сервер недоступен. Проверьте адрес и интернет.'); }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error('Сервер ответил ошибкой ' + r.status + (j && j.error ? ' (' + j.error + ')' : '') + '.');
  return j;
}
const sameKey = (a, b) => { if (!a || !b) return false; const x = new Uint8Array(a), y = new Uint8Array(b); return x.length === y.length && x.every((v, i) => v === y[i]); };

export async function pushConnect(url) {
  url = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^\s"'<>]+$/i.test(url)) throw new Error('Адрес сервера должен начинаться с https://');
  const sup = pushSupport();
  if (sup === 'unsupported') throw new Error('Этот браузер не поддерживает push-уведомления.');
  if (sup === 'https') throw new Error('Push-уведомления работают только когда приложение открыто по https.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Без разрешения на уведомления push не работает. Разрешите уведомления для этого сайта.');
  const { key } = await api(url, 'GET', '/vapid');
  if (!key) throw new Error('Сервер не настроен: нет ключа VAPID. См. server/README.md.');
  const appKey = b64uToBytes(key), reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options && sub.options.applicationServerKey, appKey)) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  const old = pushCfg(); keepServer(url); try { localStorage.removeItem('wa3:push-no'); } catch (e) { /* нет хранилища */ }
  setCfg({ url, device: (old && old.device) || randomHex(16), akey: (old && old.akey) || randomHex(16), last: 0, error: '' });
  return pushSync(true);
}

// Есть изменения, которые ещё не ушли на сервер.
let dirty = false, lastSub = null;
// Отправить актуальный список. Из фона — без исключений (ошибка запоминается и показывается в настройках).
export async function pushSync(loud = false, keepalive = false) {
  const c = pushCfg(); if (!c || pushSupport() !== 'ok' || !S.cfg) return 0;
  try {
    // Подписка берётся из памяти, чтобы при закрытии приложения запрос ушёл без ожиданий.
    let sub = keepalive && lastSub;
    if (!sub) { const reg = await navigator.serviceWorker.ready, s = await reg.pushManager.getSubscription(); sub = s && s.toJSON(); }
    if (!sub) throw new Error('Подписка браузера на push потеряна — подключите сервер заново.');
    lastSub = sub; dirty = false;
    const list = pushPayload(Date.now(), snoozedLocal(), testAt());
    // Ключ личной ссылки для будильников iPhone (GET /alarms) — создаётся один раз; пояс — для времени будильников.
    if (!c.akey) { c.akey = randomHex(16); setCfg({ ...pushCfg(), akey: c.akey }); }
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    await api(c.url, 'PUT', '/sync', { device: c.device, server: c.url, sub, reminders: list, akey: c.akey, tz, alarmSum: S.cfg.settings.notify.alarmSum !== false }, keepalive);
    setCfg({ ...pushCfg(), last: Date.now(), error: '' });
    return list.length;
  } catch (e) {
    dirty = true;
    setCfg({ ...pushCfg(), error: e.message || String(e) });
    if (loud) throw e;
    return 0;
  }
}

// Новый ключ личной ссылки (GET /alarms): сервер принимает его вместе со списком, и старая ссылка перестаёт работать.
// Сервер недоступен — остаётся прежний ключ: ссылка в команде не ломается.
export async function pushNewKey() {
  const c = pushCfg();
  if (!c || pushSupport() !== 'ok') throw new Error('Push на этом устройстве не подключён.');
  setCfg({ ...c, akey: randomHex(16) });
  try { await pushSync(true); } catch (e) { setCfg({ ...pushCfg(), akey: c.akey }); throw e; }
}

export async function pushDisconnect() {
  const c = pushCfg();
  if (c) try { await api(c.url, 'DELETE', '/device', { device: c.device }); } catch (e) {}
  try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
  setCfg(null);
}
// Напоминание выключили в приложении — пусть сервер не присылает его ещё раз.
export function pushDone(id) { const c = pushCfg(); if (c) api(c.url, 'POST', '/done', { device: c.device, id }).catch(() => {}); }

// Состояние на сервере: сколько напоминаний ждёт, чем закончилась последняя отправка.
export async function pushStatus() { const c = pushCfg(); if (!c) return null; return api(c.url, 'GET', '/status?device=' + c.device); }
// Понятное объяснение результата последней отправки.
export function explainStatus(st) {
  if (!st) return '';
  const t = ms => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const out = [];
  if (!st.known) return 'Сервер не знает это устройство — нажмите «Синхронизировать сейчас» или подключите заново.';
  out.push(st.pending ? `На сервере ждут отправки: ${st.pending}, ближайшее — ${t(st.next)}.` : 'На сервере нет ожидающих напоминаний.');
  const l = st.last;
  if (!l) out.push('Отправок ещё не было.');
  else if (l.status >= 200 && l.status < 300) out.push(`Последнее уведомление (${t(l.at)}) принято сервисом push. Если оно не появилось на экране — проверьте, что уведомления для WINTER ARC разрешены в настройках телефона и не включён режим «Фокус» / «Не беспокоить».`);
  else if (l.status === 403 || l.status === 401) out.push(`Сервис push отклонил подпись сервера (${l.status}${l.info ? ': ' + l.info : ''}). Откройте адрес сервера с /health — там будет написано, что исправить в ключах.`);
  else if (l.status === 404 || l.status === 410) out.push('Подписка этого устройства устарела — нажмите «Отключить», затем подключите заново.');
  else if (l.status === 0) out.push(`Ошибка на сервере при отправке (${t(l.at)}): ${l.info || 'без подробностей'}. Откройте адрес сервера с /health.`);
  else out.push(`Сервис push ответил ${l.status}${l.info ? ': ' + l.info : ''} (${t(l.at)}).`);
  return out.join(' ');
}

// Тестовое push-уведомление через минуту: закройте приложение и дождитесь его.
export async function pushTest() { try { localStorage.setItem(TEST, String(Date.now() + 60e3)); } catch (e) {} return pushSync(true); }

// Синхронизация почти сразу после изменения (раньше ждали 3 секунды — если сразу закрыть
// приложение, изменения не успевали дойти до сервера). При сворачивании или закрытии приложения
// несохранённые изменения отправляются немедленно запросом keepalive.
let timer = null;
export function scheduleSync() { if (!pushCfg()) return; dirty = true; clearTimeout(timer); timer = setTimeout(() => pushSync(), 400); }
function flush() { if (dirty && pushCfg()) { clearTimeout(timer); pushSync(false, true); } }
// Адрес сервера лежит и в данных профиля: есть в резервной копии и синхронизации, поэтому не теряется вместе с подключением.
function keepServer(url) { if (S.cfg && url && S.cfg.srv !== url) { S.cfg.srv = url; save(); } }
export function knownServer() { const c = pushCfg(); if (c && c.url) return c.url; if (S.cfg && S.cfg.srv) return S.cfg.srv; try { return (JSON.parse(localStorage.getItem('wa3:sync')) || {}).server || ''; } catch (e) { return ''; } }
// Сервер известен, а это устройство к нему не подключено: 'off' — подключения нет, 'lost' — браузер забыл подписку.
export function pushLost() {
  if (!isOn('push') || pushSupport() !== 'ok' || !knownServer()) return '';
  const c = pushCfg(); return !c ? 'off' : /Подписка браузера/.test(c.error || '') ? 'lost' : '';
}
export function initPush() {
  { const c = pushCfg(); if (c) keepServer(c.url); }
  onChange(() => scheduleSync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return flush();
    const c = pushCfg(); if (c && Date.now() - (c.last || 0) > 3600e3) scheduleSync();
  });
  window.addEventListener('pagehide', flush);
  setInterval(() => { if (pushCfg()) pushSync(); }, 6 * 3600e3);
  scheduleSync();
}
