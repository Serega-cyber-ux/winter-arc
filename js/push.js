// Push-уведомления через собственный сервер (папка server/): напоминания приходят и при закрытом браузере.
// Приложение подписывается на push в браузере и отправляет на сервер список ближайших напоминаний
// (на 14 дней вперёд) — после каждого изменения данных, при открытии и раз в несколько часов.
// На сервер уходят только названия и время напоминаний, без остальных данных конфигурации.
import { S, onChange } from './store.js';
import { remindersBetween } from './remind.js';
import { b64uToBytes, randomHex } from './util.js';

const LS = 'wa3:push';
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
// Что отправить на сервер: напоминания с now по now+14 дней и отложенные в приложении.
export function pushPayload(now, snoozed = []) {
  const out = [], seen = new Set();
  const add = (r, at) => { if (seen.has(r.id) || at <= now) return; seen.add(r.id); out.push({ id: r.id, at, title: 'Напоминание: ' + r.title, body: pushBody(r) }); };
  snoozed.forEach(s => add(s, s.at));
  remindersBetween(now, now + HORIZON).forEach(r => add(r, r.at));
  return out.sort((a, b) => a.at - b.at).slice(0, MAX);
}
const snoozedLocal = () => { try { const o = JSON.parse(localStorage.getItem('wa3:alarms:' + S.cfg.meta.id)); return o && Array.isArray(o.snooze) ? o.snooze : []; } catch (e) { return []; } };

async function api(base, method, path, body) {
  let r;
  try { r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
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

// Отправить актуальный список. Из фона — без исключений (ошибка запоминается и показывается в настройках).
export async function pushSync(loud = false) {
  const c = pushCfg(); if (!c || pushSupport() !== 'ok' || !S.cfg) return 0;
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (!sub) throw new Error('Подписка браузера на push потеряна — подключите сервер заново.');
    const list = pushPayload(Date.now(), snoozedLocal());
    await api(c.url, 'PUT', '/sync', { device: c.device, server: c.url, sub: sub.toJSON(), reminders: list });
    setCfg({ ...c, last: Date.now(), error: '' });
    return list.length;
  } catch (e) {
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

let timer = null;
export function scheduleSync() { if (!pushCfg()) return; clearTimeout(timer); timer = setTimeout(() => pushSync(), 3000); }
export function initPush() {
  onChange(() => scheduleSync());
  document.addEventListener('visibilitychange', () => { const c = pushCfg(); if (document.visibilityState === 'visible' && c && Date.now() - (c.last || 0) > 3600e3) scheduleSync(); });
  setInterval(() => { if (pushCfg()) pushSync(); }, 6 * 3600e3);
  scheduleSync();
}
