// Push-уведомления через собственный сервер (папка server/): напоминания приходят и при закрытом браузере.
// Приложение подписывается на push в браузере и отправляет на сервер список ближайших напоминаний
// (на 14 дней вперёд) — после каждого изменения данных, при открытии и раз в несколько часов.
// На сервер уходят только названия и время напоминаний, без остальных данных конфигурации.
import { S, onChange } from './store.js';
import { remindersBetween } from './remind.js';
import { b64uToBytes, randomHex } from './util.js';

const LS = 'wa3:push', TEST = 'wa3:push-test';
const HORIZON = 14 * 864e5, MAX = 600;
export const pushCfg = () => { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } };
const setCfg = v => { try { v ? localStorage.setItem(LS, JSON.stringify(v)) : localStorage.removeItem(LS); } catch (e) {} };

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (location.protocol !== 'https:') return 'https';
  return 'ok';
}

// Текст уведомления: время дела и сколько до начала (на момент отправки).
export function pushBody(r) {
  const t = r.start + (r.end ? '–' + r.end : ''), m = r.remind;
  const left = !m ? 'начинается сейчас' : m >= 1440 ? 'завтра' : m >= 60 ? `начнётся через ${m / 60} ч` : `начнётся через ${m} мин`;
  return t + ' · ' + left;
}
// Что отправить на сервер: напоминания с now по now+14 дней, отложенные в приложении и тестовое.
export function pushPayload(now, snoozed = [], testAt = 0) {
  const out = [], seen = new Set();
  const add = (r, at) => { if (seen.has(r.id) || at <= now) return; seen.add(r.id); out.push({ id: r.id, at, title: 'Напоминание: ' + r.title, body: pushBody(r) }); };
  if (testAt > now) { seen.add('test:push'); out.push({ id: 'test:push', at: testAt, title: 'Проверка push WINTER ARC', body: 'Push работает: напоминания будут приходить и при закрытом приложении.' }); }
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
  const old = pushCfg();
  setCfg({ url, device: (old && old.device) || randomHex(16), last: 0, error: '' });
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
    await api(c.url, 'PUT', '/sync', { device: c.device, server: c.url, sub, reminders: list }, keepalive);
    setCfg({ ...pushCfg(), last: Date.now(), error: '' });
    return list.length;
  } catch (e) {
    dirty = true;
    setCfg({ ...pushCfg(), error: e.message || String(e) });
    if (loud) throw e;
    return 0;
  }
}

export async function pushDisconnect() {
  const c = pushCfg();
  if (c) try { await api(c.url, 'DELETE', '/device', { device: c.device }); } catch (e) {}
  try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
  setCfg(null);
}
// Напоминание выключили в приложении — пусть сервер не присылает его ещё раз.
export function pushDone(id) { const c = pushCfg(); if (c) api(c.url, 'POST', '/done', { device: c.device, id }).catch(() => {}); }

// Тестовое push-уведомление через минуту: закройте приложение и дождитесь его.
export async function pushTest() { try { localStorage.setItem(TEST, String(Date.now() + 60e3)); } catch (e) {} return pushSync(true); }

// Синхронизация почти сразу после изменения (раньше ждали 3 секунды — если сразу закрыть
// приложение, изменения не успевали дойти до сервера). При сворачивании или закрытии приложения
// несохранённые изменения отправляются немедленно запросом keepalive.
let timer = null;
export function scheduleSync() { if (!pushCfg()) return; dirty = true; clearTimeout(timer); timer = setTimeout(() => pushSync(), 400); }
function flush() { if (dirty && pushCfg()) { clearTimeout(timer); pushSync(false, true); } }
export function initPush() {
  onChange(() => scheduleSync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return flush();
    const c = pushCfg(); if (c && Date.now() - (c.last || 0) > 3600e3) scheduleSync();
  });
  window.addEventListener('pagehide', flush);
  setInterval(() => { if (pushCfg()) pushSync(); }, 6 * 3600e3);
  scheduleSync();
}
