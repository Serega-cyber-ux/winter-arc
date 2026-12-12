// Будильник: проверяет напоминания, звенит и показывает окно, которое не закрывается, пока его не выключить
// или не отложить. Параллельно — системное уведомление (не исчезает само, если система это поддерживает).
// Работает, пока приложение открыто — в том числе в фоне. Сервера нет, поэтому при полностью закрытом браузере
// разбудить приложение некому: это честно написано в настройках.
import { S, save, onChange } from './store.js';
import { dueReminders } from './remind.js';
import { $, esc, key, today, fmt, parseKey, toast } from './util.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';
import { pushDone, scheduleSync } from './push.js';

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

const A = []; // звенящие сейчас

/* ---------- звук: сигнал синтезируется Web Audio, файлы не нужны ---------- */
// Сигналы расписываются на ~70 секунд вперёд по часам аудио: даже если браузер замедлит таймеры
// фоновой вкладки, звук не прервётся.
let ctx = null, master = null, until = 0, pump = null;
export function unlockAudio() {
  try {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ctx = new C(); }
    if (ctx.state === 'suspended') ctx.resume().then(() => { if (A.length) renderAlarms(); }).catch(() => {});
  } catch (e) {}
}
function beepAt(t) {
  [[988, 0], [784, .22], [988, .44]].forEach(([f, o]) => {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle'; osc.frequency.value = f;
    g.gain.setValueAtTime(.0001, t + o); g.gain.exponentialRampToValueAtTime(.5, t + o + .02); g.gain.exponentialRampToValueAtTime(.0001, t + o + .2);
    osc.connect(g); g.connect(master); osc.start(t + o); osc.stop(t + o + .22);
  });
}
function fill() {
  if (!ctx || !master) return;
  const now = ctx.currentTime; if (until < now) until = now + .05;
  while (until < now + 70) { beepAt(until); until += 1.6; }
  if (navigator.vibrate && document.visibilityState === 'visible') try { navigator.vibrate([400, 200, 400, 200, 800]); } catch (e) {}
}
function soundOn() {
  if (master || !S.cfg.settings.alarmSound) return;
  unlockAudio(); if (!ctx) return;
  master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
  until = 0; fill(); pump = setInterval(fill, 5000);
}
function soundOff() {
  clearInterval(pump); pump = null;
  if (master) { try { master.disconnect(); } catch (e) {} master = null; }
  try { navigator.vibrate && navigator.vibrate(0); } catch (e) {}
}
const soundBlocked = () => S.cfg.settings.alarmSound && (!ctx || ctx.state !== 'running');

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
const sysNotes = {};
async function sysNotify(r) {
  if (notifyState() !== 'granted') return;
  const opts = { body: whenText(r, Date.now()), tag: r.id, requireInteraction: true, renotify: true, silent: false, vibrate: [400, 200, 400, 200, 800], icon: 'icon-192.png', badge: 'icon-192.png', data: { id: r.id } };
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) { await reg.showNotification('Напоминание: ' + r.title, { ...opts, actions: [{ action: 'snooze', title: 'Отложить 10 мин' }, { action: 'off', title: 'Выключить' }] }); return; }
  } catch (e) {}
  try { const n = new Notification('Напоминание: ' + r.title, opts); n.onclick = () => { window.focus(); n.close(); }; sysNotes[r.id] = n; } catch (e) {}
}
async function sysClose(id) {
  if (sysNotes[id]) { try { sysNotes[id].close(); } catch (e) {} delete sysNotes[id]; }
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) (await reg.getNotifications({ tag: id })).forEach(n => n.close()); } catch (e) {}
}

/* ---------- окно будильника ---------- */
const dur = m => m >= 60 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + (m % 60) + ' мин' : '') : m + ' мин';
const KIND = { task: 'Задача', event: 'Разовое дело', sched: 'Расписание', test: 'Проверка' };
export function whenText(r, now) {
  if (r.kind === 'test') return 'Так будет выглядеть и звучать напоминание.';
  const t = r.start + (r.end ? '–' + r.end : ''), day = r.k === key(today()) ? '' : fmt(parseKey(r.k), { weekday: 'short', day: 'numeric', month: 'short' }) + ', ';
  const d = Math.round((r.startTs - now) / 60e3);
  return day + t + ' · ' + (d > 0 ? `начнётся через ${dur(d)}` : d === 0 ? 'начинается сейчас' : `началось ${dur(-d)} назад`);
}
export function renderAlarms() {
  const box = $('#alarms'); if (!box) return;
  if (!A.length) { box.innerHTML = ''; return; }
  const now = Date.now();
  box.innerHTML = `<div class="alarm-ov"><div class="alarm-box" role="alertdialog" aria-modal="true" aria-labelledby="al-h">
    <div class="alarm-bell">${ic('bell')}</div><h2 id="al-h">${A.length > 1 ? 'Напоминания · ' + A.length : 'Напоминание'}</h2>
    ${A.map(r => `<div class="alarm-item"><div class="mu xs">${KIND[r.kind] || ''}</div><div class="tt">${esc(r.title)}</div><div class="mu sm">${esc(whenText(r, now))}</div>
      <div class="row wrap" style="margin-top:10px;gap:8px"><button class="btn p" data-a="al-off" data-v="${esc(r.id)}">${ic('check')} Выключить</button><button class="btn" data-a="al-snooze" data-v="${esc(r.id)}" data-m="5">Отложить 5 мин</button><button class="btn" data-a="al-snooze" data-v="${esc(r.id)}" data-m="10">10 мин</button></div></div>`).join('')}
    ${A.length > 1 ? `<button class="btn ghost" style="margin-top:12px" data-a="al-off-all">Выключить все</button>` : ''}
    ${soundBlocked() ? `<button class="btn p" style="margin-top:14px;width:100%" data-a="al-sound">🔊 Включить звук</button><div class="mu xs" style="margin-top:6px">Браузер включает звук только после нажатия на экран.</div>` : ''}
  </div></div>`;
}

/* ---------- срабатывание, выключение, откладывание ---------- */
function ring(list) {
  let added = false;
  list.forEach(r => { if (!A.some(a => a.id === r.id)) { A.push(r); added = true; sysNotify(r); } });
  if (added) { soundOn(); flashOn(); }
  renderAlarms();
}
// Напоминания, которые выключили или отложили прямо в системном уведомлении, пока приложение было закрыто
// (sw.js записывает их в IndexedDB «wa_sw»): переносим в «выключенные», чтобы не звенеть второй раз.
function takeHandled() {
  return new Promise(res => {
    try {
      const rq = indexedDB.open('wa_sw', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('handled');
      rq.onerror = () => res({});
      rq.onsuccess = () => {
        const db = rq.result, out = {};
        try {
          const tx = db.transaction('handled', 'readwrite'), os = tx.objectStore('handled'), cur = os.openCursor();
          cur.onsuccess = () => { const c = cur.result; if (c) { out[c.key] = c.value; c.continue(); } else os.clear(); };
          tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = () => { db.close(); res(out); };
        } catch (e) { db.close(); res(out); }
      };
    } catch (e) { res({}); }
  });
}
export async function tick() {
  if (!S.cfg) return;
  const h = typeof indexedDB !== 'undefined' ? await takeHandled() : {};
  if (Object.keys(h).length) { const st = load(); Object.assign(st.fired, h); st.snooze = st.snooze.filter(s => !h[s.id]); store(st); }
  const due = dueReminders(Date.now(), load());
  if (due.length || A.length) ring(due);
}
function after() { if (!A.length) { soundOff(); flashOff(); } renderAlarms(); }
function off(id) {
  const i = A.findIndex(a => a.id === id); if (i >= 0) A.splice(i, 1);
  if (!id.startsWith('test:')) { const st = load(); st.fired[id] = Date.now(); st.snooze = st.snooze.filter(s => s.id !== id); store(st); pushDone(id); }
  sysClose(id); after();
}
function snooze(id, m) {
  const i = A.findIndex(a => a.id === id); if (i < 0) return;
  const r = A.splice(i, 1)[0];
  if (r.kind === 'test') { setTimeout(() => ring([{ ...r }]), m * 60e3); }
  else { const st = load(); st.snooze = st.snooze.filter(s => s.id !== id); st.snooze.push({ ...r, at: Date.now() + m * 60e3 }); store(st); scheduleSync(); }
  sysClose(id); after();
}
export function testAlarm() {
  const now = Date.now(), d = new Date();
  ring([{ id: 'test:' + now, kind: 'test', title: 'Проверка напоминания', k: key(today()), start: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), end: '', startTs: now, at: now }]);
}

on({
  'al-off': el => off(el.dataset.v),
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
  'al-sound': () => { unlockAudio(); soundOff(); soundOn(); renderAlarms(); }
});
export function setAlarmSound(v) { S.cfg.settings.alarmSound = !!v; save(); if (!v) soundOff(); else if (A.length) soundOn(); renderAlarms(); }

/* ---------- запуск ---------- */
export function initAlarms() {
  // Браузеры разрешают звук только после действия пользователя — «размораживаем» аудио при любом нажатии.
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));
  // Кнопки в системном уведомлении (обрабатывает sw.js и присылает сюда).
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data; if (!m || m.type !== 'alarm' || !m.id) return;
    if (m.action === 'off') off(m.id); else if (m.action === 'snooze') snooze(m.id, 10);
  });
  onChange(kind => { if (kind === 'switch') { A.length = 0; soundOff(); flashOff(); renderAlarms(); } tick(); });
  document.addEventListener('visibilitychange', tick);
  setInterval(tick, 15000);
  tick();
}
