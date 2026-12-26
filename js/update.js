// Обновление приложения. С экрана «Домой» оно обычно не запускается заново, а разворачивается, и старая версия
// может оставаться открытой много дней. Поэтому при возвращении на экран сверяем версию и предлагаем обновиться.
import { esc, toast } from './util.js';
import { APP_VERSION } from './screeninfo.js';
import { UI, on } from './ui.js';
import { ic } from './icons.js';

const num = v => +String(v).replace(/\D/g, '') || 0;
let found = '', busy = false, last = 0;
// Номер свежей версии с сайта — из sw.js; «?check» — мимо сохранённой копии.
async function latest() {
  const r = await fetch('sw.js?check=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('нет ответа');
  const m = /wa-pro-(v\d+)/.exec(await r.text()); if (!m) throw new Error('нет версии'); return m[1];
}
export async function checkUpdate(manual = false) {
  if (!manual && Date.now() - last < 5000) return; if (!manual) last = Date.now();
  try {
    const v = await latest();
    if (num(v) <= num(APP_VERSION)) { if (manual) toast(`У вас последняя версия: ${APP_VERSION}`, 'ok'); return; }
    const isNew = found !== v; found = v;
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}); // скачиваем заранее
    // Не перерисовываем под руками: если открыто окно или человек печатает, плашка появится при следующем показе.
    if ((isNew || manual) && !document.querySelector('#modal').innerHTML && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) UI.render();
  } catch (e) { if (manual) toast('Не удалось проверить: нет связи. Попробуйте, когда появится интернет.', 'bad'); }
}
export const updateBar = () => found ? `<div class="banner" id="update">${ic('sync')}<div class="grow"><b>Вышла новая версия ${esc(found)}</b><div class="mu xs">У вас ${APP_VERSION}. Данные останутся на месте.</div></div><button class="btn sm p" data-a="upd-now"${busy ? ' disabled' : ''}>${busy ? 'Обновляем…' : 'Обновить сейчас'}</button></div>` : '';
export const versionCard = () => `<div class="card" id="version"><div class="row between wrap" style="gap:10px"><div><b>Версия ${APP_VERSION}</b><div class="mu xs">Приложение само предложит обновиться, когда выйдет новая.</div></div><button class="btn sm" data-a="upd-check">${ic('sync')} Проверить обновления</button></div></div>`;

// Дождаться, пока новая офлайн-копия скачается целиком и включится (не дольше 20 секунд), и открыть приложение заново.
async function install() {
  const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (!reg) return;
  const stop = new Promise(r => setTimeout(r, 20000));
  await Promise.race([stop, reg.update().catch(() => {})]);
  const w = reg.installing || reg.waiting; if (!w) return;
  await Promise.race([stop, new Promise(r => { const f = () => { if (w.state === 'activated' || w.state === 'redundant') r(); }; w.addEventListener('statechange', f); f(); })]);
}
on({
  'upd-check': () => checkUpdate(true),
  'upd-now': async () => { if (busy) return; busy = true; UI.render(); try { await install(); } catch (e) { /* откроем заново в любом случае */ } location.reload(); }
});
export function initUpdate() {
  try { const was = localStorage.getItem('wa3:ver'); if (was && was !== APP_VERSION) toast(`Обновлено до ${APP_VERSION}`, 'ok'); localStorage.setItem('wa3:ver', APP_VERSION); } catch (e) { /* нет хранилища */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  window.addEventListener('online', () => checkUpdate()); setInterval(() => { if (document.visibilityState === 'visible') checkUpdate(); }, 30 * 60e3);
  setTimeout(() => checkUpdate(), 4000);
}
