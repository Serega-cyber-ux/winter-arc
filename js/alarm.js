// Будильник: проверяет напоминания, звенит и показывает окно, которое не закрывается, пока его не выключить,
// не отложить или не отметить выполненным. Параллельно — системное уведомление. Работает, пока приложение открыто
// (в том числе в фоне); при закрытом приложении уведомления присылает push-сервер (push.js, sw.js).
import { S, save, onChange, dayLog, TONES } from './store.js';
import { dueReminders, reminderTitle, reminderBody, canDone, parseRid, remindersBetween } from './remind.js';
import { $, esc, toast, key } from './util.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';
import { reminderHead, pushTitle, pushText } from './remind.js';
import { streak, dayProgress, creditPast } from './schedule.js';
const progressNow = () => { try { const d = new Date(); d.setHours(0, 0, 0, 0); const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), q = dayProgress(k); return { streak: streak(d), done: q.done, total: q.total, k }; } catch (e) { return null; } };
import { pushDone, scheduleSync } from './push.js';
import { isOn } from './features.js';
import { setTaskDone } from './recur.js';

/* ---------- состояние: что уже выключено и что отложено (на устройстве, отдельно для каждой конфигурации) ---------- */
const LS = () => 'wa3:alarms:' + S.cfg.meta.id;
function load() {
  try { const o = JSON.parse(localStorage.getItem(LS())); if (o && typeof o === 'object') return { fired: o.fired && typeof o.fired === 'object' ? o.fired : {}, snooze: Array.isArray(o.snooze) ? o.snooze : [] }; } catch (e) {}
  return { fired: {}, snooze: [] };
}
function store(st) {
  const old = Date.now() - 3 * 864e5;
  Object.keys(st.fired).forEach(k => { if (st.fired[k] < old) delete st.fired[k]; });
  try { localStorage.setItem(LS(), JSON.stringify(st)); } catch (e) {}
}

/* ---------- журнал уведомлений ---------- */
export const LOG_EV = { remote: 'снято или отложено на другом устройстве', ring: 'прозвенело', push: 'пришло уведомление', open: 'открыто из уведомления', off: 'выключено', snooze: 'отложено', done: 'выполнено' };
const LG = () => 'wa3:alog:' + S.cfg.meta.id;
export function alarmLog() { try { const a = JSON.parse(localStorage.getItem(LG())); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
export function logEvent(id, title, ev, at = Date.now()) {
  const a = alarmLog(); a.unshift({ at, id: String(id).slice(0, 200), title: String(title || '').slice(0, 160), ev });
  a.sort((x, y) => y.at - x.at);
  try { localStorage.setItem(LG(), JSON.stringify(a.slice(0, 80))); } catch (e) {}
}
export function clearAlarmLog() { try { localStorage.removeItem(LG()); } catch (e) {} }

const A = []; // звенящие сейчас

/* ---------- звук: мелодии синтезируются Web Audio, файлы не нужны ---------- */
// Сигналы расписываются на ~70 секунд вперёд по часам аудио: даже если браузер замедлит таймеры
// фоновой вкладки, звук не прервётся.
let ctx = null, master = null, until = 0, pump = null;
export function unlockAudio() {
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C(); }
    if (ctx.state === 'suspended') ctx.resume().then(() => { if (A.length) renderAlarms(); }).catch(() => {});
  } catch (e) {}
}
function note(out, t, f, len, type = 'sine', peak = .5) {
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.value = f;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + len + .02);
}
// Мелодия: один такт, начиная с t. Возвращает длину такта (с паузой).
const MELODY = {
  classic: (o, t) => { [[988, 0], [784, .22], [988, .44]].forEach(([f, d]) => note(o, t + d, f, .2, 'triangle')); return 1.6; },
  chime: (o, t) => { [1047, 1319, 1568, 2093].forEach((f, i) => note(o, t + i * .18, f, .7, 'sine', .4)); return 2.2; },
  digital: (o, t) => { [0, .14, .28, .42].forEach(d => note(o, t + d, 2000, .08, 'square', .18)); return 1.2; },
  soft: (o, t) => { note(o, t, 523, 1, 'sine', .45); note(o, t + .5, 659, 1.1, 'sine', .4); return 2.6; },
  rise: (o, t) => { [440, 554, 659, 880].forEach((f, i) => note(o, t + i * .18, f, .17, 'sine', .3 + i * .1)); return 1.8; },
  bell: (o, t) => { [[660, .5], [1320, .2], [1980, .1]].forEach(([f, p]) => note(o, t, f, 1.9, 'sine', p)); return 2.4; },
  retro: (o, t) => { [659, 784, 1047, 784].forEach((f, i) => note(o, t + i * .11, f, .1, 'square', .15)); return 1.4; },
  marimba: (o, t) => { [[523, 0], [659, .16], [784, .32]].forEach(([f, d]) => { note(o, t + d, f, .3, 'sine', .5); note(o, t + d, f * 4, .08, 'sine', .12); }); return 1.6; }
};
const tone = () => MELODY[S.cfg.settings.notify.tone] || MELODY.classic;
function fill() {
  if (!ctx || !master) return;
  const now = ctx.currentTime, play = tone(); if (until < now) until = now + .05;
  while (until < now + 70) until += play(master, until);
  if (navigator.vibrate && document.visibilityState === 'visible') try { navigator.vibrate([400, 200, 400, 200, 800]); } catch (e) {}
}
function soundOn() {
  if (master || !S.cfg.settings.alarmSound) return;
  unlockAudio(); if (!ctx) return;
  master = ctx.createGain(); master.gain.value = S.cfg.settings.notify.volume; master.connect(ctx.destination);
  until = 0; fill(); pump = setInterval(fill, 5000);
}
function soundOff() {
  clearInterval(pump); pump = null;
  if (master) { try { master.disconnect(); } catch (e) {} master = null; }
  try { navigator.vibrate && navigator.vibrate(0); } catch (e) {}
}
const soundBlocked = () => S.cfg.settings.alarmSound && (!ctx || ctx.state !== 'running');
// Прослушать мелодию: два такта с текущей громкостью.
export function previewTone(name = S.cfg.settings.notify.tone) {
  unlockAudio(); if (!ctx) { toast('Этот браузер не умеет воспроизводить звук.', 'bad'); return; }
  const g = ctx.createGain(); g.gain.value = S.cfg.settings.notify.volume; g.connect(ctx.destination);
  const play = MELODY[name] || MELODY.classic, t = ctx.currentTime + .05, len = play(g, t); play(g, t + len);
  setTimeout(() => { try { g.disconnect(); } catch (e) {} }, (len * 2 + 2.5) * 1000);
}
export const toneNames = TONES;

/* ---------- мигающий заголовок вкладки ---------- */
let flashT = null, title0 = '';
function flashOn() { if (flashT) return; title0 = document.title; let f = false; flashT = setInterval(() => { f = !f; document.title = f && A[0] ? '🔔 ' + A[0].title : title0; }, 1000); }
function flashOff() { if (!flashT) return; clearInterval(flashT); flashT = null; document.title = title0; }

/* ---------- системные уведомления ---------- */
export const notifyState = () => !('Notification' in window) ? 'unsupported' : Notification.permission;
export async function askPermission() {
  if (!('Notification' in window)) return 'unsupported';
  try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
}
// Кнопки в уведомлении (Android, компьютер; на iPhone Apple их не показывает).
export const noteActions = r => canDone(r) ? [{ action: 'done', title: '✓ Выполнено' }, { action: 'snooze', title: 'Отложить 10 мин' }] : [{ action: 'off', title: 'Понятно' }];
const sysNotes = {};
async function sysNotify(r) {
  if (notifyState() !== 'granted') return;
  const t = Date.now(), head = pushTitle(r, t);
  const opts = { body: pushText(r, t, progressNow()), tag: r.id, requireInteraction: true, renotify: true, silent: false, vibrate: [400, 200, 400, 200, 800], icon: 'icon-192.png', badge: 'icon-192.png', data: { id: r.id, title: reminderTitle(r) } };
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) { await reg.showNotification(head, { ...opts, actions: noteActions(r) }); return; }
  } catch (e) {}
  try { const n = new Notification(head, opts); n.onclick = () => { window.focus(); n.close(); }; sysNotes[r.id] = n; } catch (e) {}
}
async function sysClose(id) {
  if (sysNotes[id]) { try { sysNotes[id].close(); } catch (e) {} delete sysNotes[id]; }
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) (await reg.getNotifications({ tag: id })).forEach(n => n.close()); } catch (e) {}
}

/* ---------- окно будильника ---------- */
const KIND = { task: 'Задача', event: 'Разовое дело', sched: 'Расписание', habit: 'Привычка', due: 'Срок задачи', morning: 'Утренняя сводка', evening: 'Вечерний итог', review: 'Обзор недели', risk: 'Серия под угрозой', rescue: 'Осталась одна отметка', test: 'Проверка' };
export const whenText = (r, now) => reminderBody(r, now);
const summary = r => r.kind === 'morning' || r.kind === 'evening' || r.kind === 'review' || r.kind === 'rescue' || r.kind === 'risk';
export function renderAlarms() {
  const box = $('#alarms'); if (!box) return;
  if (!A.length) { box.innerHTML = ''; return; }
  const now = Date.now();
  const btns = r => canDone(r)
    ? `<button class="btn p" data-a="al-done" data-v="${esc(r.id)}">${ic('check')} Выполнено</button><button class="btn" data-a="al-off" data-v="${esc(r.id)}">Выключить</button>`
    : summary(r) ? `<button class="btn p" data-a="al-day" data-v="${esc(r.id)}">Открыть день</button><button class="btn" data-a="al-off" data-v="${esc(r.id)}">Понятно</button>`
    : `<button class="btn p" data-a="al-off" data-v="${esc(r.id)}">${ic('check')} Выключить</button>`;
  box.innerHTML = `<div class="alarm-ov"><div class="alarm-box" role="alertdialog" aria-modal="true" aria-labelledby="al-h">
    <div class="alarm-bell">${ic('bell')}</div><h2 id="al-h">${A.length > 1 ? 'Напоминания · ' + A.length : 'Напоминание'}</h2>
    ${A.map(r => `<div class="alarm-item"><div class="mu xs">${KIND[r.kind] || ''}${r.important ? ' · важное' : ''}</div><div class="tt">${esc(r.title)}</div><div class="mu sm">${esc(reminderBody(r, now))}</div>
      <div class="row wrap" style="margin-top:10px;gap:8px">${btns(r)}<button class="btn" data-a="al-snooze" data-v="${esc(r.id)}" data-m="5">Отложить 5 мин</button><button class="btn" data-a="al-snooze" data-v="${esc(r.id)}" data-m="10">10 мин</button></div></div>`).join('')}
    ${A.length > 1 ? `<button class="btn ghost" style="margin-top:12px" data-a="al-off-all">Выключить все</button>` : ''}
    ${soundBlocked() ? `<button class="btn p" style="margin-top:14px;width:100%" data-a="al-sound">🔊 Включить звук</button><div class="mu xs" style="margin-top:6px">Браузер включает звук только после нажатия на экран.</div>` : ''}
  </div></div>`;
}

/* ---------- срабатывание, выключение, откладывание, выполнено ---------- */
function ring(list) {
  let added = false;
  list.forEach(r => { if (!A.some(a => a.id === r.id)) { A.push(r); added = true; sysNotify(r); if (r.kind !== 'test') logEvent(r.id, reminderTitle(r), 'ring'); } });
  if (added) { soundOn(); flashOn(); }
  renderAlarms();
}
// Что сделали в уведомлениях, пока приложение было закрыто (sw.js пишет это в IndexedDB «wa_sw»):
// handled — выключенные напоминания, actions — «Выполнено», log — пришедшие и открытые уведомления.
const SW_STORES = ['handled', 'actions', 'log'];
function swData() {
  return new Promise(res => {
    const out = { handled: {}, actions: {}, log: [] };
    try {
      const rq = indexedDB.open('wa_sw', 2);
      rq.onupgradeneeded = () => SW_STORES.forEach(n => { if (!rq.result.objectStoreNames.contains(n)) rq.result.createObjectStore(n); });
      rq.onerror = () => res(out);
      rq.onsuccess = () => {
        const db = rq.result;
        try {
          const tx = db.transaction(SW_STORES, 'readwrite');
          SW_STORES.forEach(n => {
            const os = tx.objectStore(n), cur = os.openCursor();
            cur.onsuccess = () => { const c = cur.result; if (c) { if (n === 'log') out.log.push(c.value); else out[n][c.key] = c.value; c.continue(); } else os.clear(); };
          });
          tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = () => { db.close(); res(out); };
        } catch (e) { db.close(); res(out); }
      };
    } catch (e) { res(out); }
  });
}
// Отметить пункт выполненным по id напоминания.
// at — когда нажали «Выполнено», если приложение было закрыто: вовремя нажатое засчитывается в тот день.
export function applyDone(id, at = 0) {
  const p = parseRid(id); if (!p) return false;
  const c = S.cfg;
  if (p.kind === 'task' || p.kind === 'due') { const t = c.tasks.find(x => x.id === p.itemId); if (!t) return false; if (!t.done) { if (at) t.doneAt = at; setTaskDone(t, true); if (at) creditPast(key(new Date(at))); } return true; }
  else if (p.kind === 'habit') { if (!c.habits.some(h => h.id === p.itemId)) return false; dayLog(p.k, true).h[p.itemId] = 1; }
  else { if (![...c.schedule, ...c.events].some(x => x.id === p.itemId)) return false; dayLog(p.k, true).s[p.itemId] = 1; }
  if (at && key(new Date(at)) === p.k) creditPast(p.k);
  return true;
}
export async function tick() {
  if (!S.cfg) return;
  const sw = typeof indexedDB !== 'undefined' ? await swData() : { handled: {}, actions: {}, log: [] };
  sw.log.forEach(e => e && e.id && logEvent(e.id, e.title, e.ev, e.at));
  const doneIds = Object.keys(sw.actions).filter(id => sw.actions[id] === 'done');
  let changed = false;
  doneIds.forEach(id => { const e = sw.log.filter(x => x && x.id === id && x.ev === 'done').pop(); if (applyDone(id, e ? +e.at || 0 : 0)) changed = true; });
  const h = { ...sw.handled }; doneIds.forEach(id => { h[id] = Date.now(); });
  if (Object.keys(h).length) { const st = load(); Object.assign(st.fired, h); st.snooze = st.snooze.filter(s => !h[s.id]); store(st); }
  if (changed) { save(); UI.render(); toast('Отмечено выполненным из уведомления', 'ok'); }
  if (!isOn('notify')) { if (A.length) { A.length = 0; after(); } return; }
  const due = dueReminders(Date.now(), load());
  if (due.length || A.length) ring(due);
}
function after() { if (!A.length) { soundOff(); flashOff(); } renderAlarms(); }
function off(id, ev = 'off') {
  const i = A.findIndex(a => a.id === id), r = i >= 0 ? A.splice(i, 1)[0] : null;
  if (!id.startsWith('test:')) {
    const st = load(); st.fired[id] = Date.now(); st.snooze = st.snooze.filter(s => s.id !== id); store(st); pushDone(id); if (r || ev === 'done') logEvent(id, r ? reminderTitle(r) : '', ev);
    if (S.syncRemind && ev !== 'remote') S.syncRemind(id, 'd', 0, r ? reminderTitle(r) : ''); // и на других устройствах больше не звонит
  }
  sysClose(id); after();
}
function done(id) {
  if (applyDone(id)) { save(); UI.render(); toast('Отмечено выполненным', 'ok'); }
  off(id, 'done');
}
function snooze(id, m) {
  const i = A.findIndex(a => a.id === id); if (i < 0) return;
  const r = A.splice(i, 1)[0];
  if (r.kind === 'test') { setTimeout(() => ring([{ ...r }]), m * 60e3); }
  else {
    const at = Date.now() + m * 60e3, st = load(); st.snooze = st.snooze.filter(s => s.id !== id); st.snooze.push({ ...r, at }); store(st); scheduleSync(); logEvent(id, reminderTitle(r), 'snooze');
    if (S.syncRemind) S.syncRemind(id, 's', at, reminderTitle(r), reminderBody(r, at)); // на других устройствах — в новое время
  }
  sysClose(id); after();
}
// «Сделано» и «Отложить», нажатые на другом устройстве (из синхронизации): здесь это напоминание не звонит
// в старое время. Если устройство было без интернета и не узнало — оно позвонит, как обычно.
export function applyRemoteActs(items) {
  if (!S.cfg || !items || !items.length) return;
  items.forEach(a => { if (a.act === 'd' && A.some(x => x.id === a.rid)) off(a.rid, 'remote'); });
  const st = load(), now = Date.now(); let ch = false, L = null;
  items.forEach(a => {
    const id = a.rid; if (!id) return;
    if (a.act === 'd') {
      if (!st.fired[id]) { st.fired[id] = a.upd || now; ch = true; }
      if (st.snooze.some(x => x.id === id)) { st.snooze = st.snooze.filter(x => x.id !== id); ch = true; }
    } else if (a.act === 's' && !st.snooze.some(x => x.id === id && x.at === a.at)) {
      L = L || remindersBetween(now - 2 * 864e5, now + 2 * 864e5);
      const r = A.find(x => x.id === id) || L.find(x => x.id === id); if (!r) return;
      st.snooze = st.snooze.filter(x => x.id !== id); st.snooze.push({ ...r, at: a.at }); ch = true;
      const i = A.findIndex(x => x.id === id); if (i >= 0) { A.splice(i, 1); sysClose(id); after(); logEvent(id, reminderTitle(r), 'remote'); }
    }
  });
  if (ch) store(st);
}
S.applyRemoteActs = items => applyRemoteActs(items);
export function testAlarm() {
  const now = Date.now(), d = new Date();
  ring([{ id: 'test:' + now, kind: 'test', title: 'Проверка напоминания', k: '', start: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), end: '', startTs: now, at: now }]);
}

on({
  'al-off': el => off(el.dataset.v),
  'al-done': el => done(el.dataset.v),
  'al-day': el => { off(el.dataset.v); UI.tab = 'home'; UI.render(); },
  'al-off-all': () => [...A].forEach(r => off(r.id)),
  'al-snooze': el => snooze(el.dataset.v, +el.dataset.m || 5),
  'al-perm': async () => {
    const r = await askPermission();
    if (r === 'granted') toast('Уведомления разрешены', 'ok');
    else if (r === 'denied') toast('Уведомления запрещены в настройках браузера. Разрешите их для этого сайта вручную.', 'bad');
    else if (r === 'unsupported') toast('Этот браузер не поддерживает системные уведомления. Напоминания будут приходить окном со звуком.', 'bad');
    UI.render();
  },
  'al-test': () => { unlockAudio(); testAlarm(); },
  'al-sound': () => { unlockAudio(); soundOff(); soundOn(); renderAlarms(); },
  'al-preview': () => previewTone()
});
export function setAlarmSound(v) { S.cfg.settings.alarmSound = !!v; save(); if (!v) soundOff(); else if (A.length) soundOn(); renderAlarms(); }
// Новая мелодия или громкость — сразу и для звенящего сейчас сигнала.
export function restartSound() { if (master) { soundOff(); soundOn(); } }

/* ---------- запуск ---------- */
export function initAlarms() {
  // Браузеры разрешают звук только после действия пользователя — «размораживаем» аудио при любом нажатии.
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));
  // Кнопки в системном уведомлении (обрабатывает sw.js и присылает сюда).
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data; if (!m || m.type !== 'alarm' || !m.id) return;
    if (m.action === 'done') done(m.id);
    else if (m.action === 'off') off(m.id);
    else if (m.action === 'snooze') snooze(m.id, 10);
    else if (m.action === 'open') { logEvent(m.id, m.title || '', 'open'); if (/^(morning|evening|review)@/.test(m.id)) { UI.tab = 'home'; UI.render(); } }
  });
  onChange(kind => { if (kind === 'switch') { A.length = 0; soundOff(); flashOff(); renderAlarms(); } tick(); });
  document.addEventListener('visibilitychange', tick);
  setInterval(tick, 15000);
  tick();
  // Открыли приложение нажатием на утреннюю или вечернюю сводку — сразу показать день.
  if (/[?&]go=home/.test(location.search)) { UI.tab = 'home'; history.replaceState(null, '', location.pathname); }
}
