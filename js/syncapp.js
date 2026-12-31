// Синхронизация в приложении: связь ядра (sync.js) с хранилищем, расписание синхронизации и раздел
// «Данные» → «Синхронизация». По умолчанию выключена: пока её не включили, ни одного запроса не делается.
import { $, esc, toast, fmt } from './util.js';
import { S, onChange, allConfigs, syncApply, saveSyncBackup, syncBackups, readSyncBackup, readBackup, restore, emptyConfig, normalize } from './store.js';
import { createSync } from './sync.js';
import { formatCode, parseCode } from './synccrypto.js';
import { pushCfg } from './push.js';
import { syncList, syncTake } from './friends.js';
import { UI, on, openModal, closeModal } from './ui.js';
import { ic } from './icons.js';

const LS = 'wa3:sync';
const guessName = () => {
  const u = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if (/iPhone/.test(u)) return 'iPhone'; if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(u)) return 'Android'; if (/Mac/.test(u)) return 'Компьютер (Mac)'; if (/Windows/.test(u)) return 'Компьютер (Windows)';
  return 'Компьютер';
};
const adapter = {
  getState: () => { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } },
  setState: s => { try { s ? localStorage.setItem(LS, JSON.stringify(s)) : localStorage.removeItem(LS); } catch (e) {} },
  configs: () => allConfigs(), base: () => emptyConfig(), normalize,
  apply: (write, remove) => syncApply(write, remove),
  backup: reason => saveSyncBackup(reason),
  extra: () => syncList(), applyExtra: (...a) => syncTake(...a),
  device: () => { const s = adapter.getState(), p = pushCfg(); return { name: (s && s.name) || guessName(), push: (p && p.device) || '' }; },
  onActs: items => { if (S.applyRemoteActs) S.applyRemoteActs(items); }
};
export const sync = createSync({ adapter });

/* ---------- когда синхронизировать ---------- */
let timer = 0, busy = false;
async function run(quiet = true) {
  if (!sync.on() || busy) return;
  busy = true;
  try { const r = await sync.syncNow(); if (!quiet) toast('Синхронизировано', 'ok'); if (r && r.changed && !quiet) UI.render(); }
  catch (e) { if (!quiet || e.code !== 'offline') toast(e.message, e.code === 'offline' ? '' : 'bad'); }
  finally { busy = false; if (UI.tab === 'data' && !$('#modal').innerHTML) UI.render(); }
}
export const scheduleSync = (ms = 2500) => { if (!sync.on()) return; clearTimeout(timer); timer = setTimeout(() => run(), ms); };
let inited = false;
export function initSync() {
  if (inited) return; inited = true;
  // Реакции на напоминания — на другие устройства (если синхронизация включена).
  S.syncRemind = (rid, act, at, title, body) => sync.remind(rid, act, at, title, body).catch(() => {});
  onChange(kind => { if (kind === 'save') { try { sync.mark(); } catch (e) {} scheduleSync(); } if (kind === 'sync') { if ($('#modal').innerHTML) UI.stale = true; else UI.render(); } });
  setInterval(() => { if (sync.on() && document.visibilityState === 'visible') run(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(300); });
  window.addEventListener('online', () => scheduleSync(300));
  scheduleSync(800);
}

/* ---------- раздел «Синхронизация» ---------- */
const ago = t => { if (!t) return 'ещё не было'; const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : fmt(new Date(t), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
export function syncCard() {
  const s = sync.state(), p = pushCfg(), srv = (s && s.server) || (p && p.url) || S.cfg.srv || '';
  const head = `<div class="card" id="sync"><div class="card-h"><div><h2>Синхронизация</h2><div class="mu xs" style="margin-top:3px">Телефон и компьютер с одними и теми же данными через ваш сервер. Всё шифруется на устройстве кодом синхронизации: сервер не может прочитать ни названий, ни дат, ни отметок.</div></div>${s && s.on ? '<span class="tag ok">включена</span>' : '<span class="tag">выключена</span>'}</div>`;
  if (!s || !s.on) return head + `
    <label class="fl" for="sy-srv">Адрес сервера</label><input class="in" id="sy-srv" value="${esc(srv)}" placeholder="https://…workers.dev" inputmode="url" autocomplete="off">
    <div class="mu xs" style="margin-top:4px">Тот же сервер, что для push-уведомлений.</div>
    <div class="grid g2" style="margin-top:10px">
      <div class="prev-sec" style="margin-top:0"><b>Первое устройство</b><div class="mu sm" style="margin:6px 0 10px">Создать код и отправить на сервер данные этого устройства. Перед этим сохранится копия.</div><button class="btn p" data-a="sy-enable">${ic('sync')} Включить на этом устройстве</button></div>
      <div class="prev-sec" style="margin-top:0"><b>Следующее устройство</b><div class="mu sm" style="margin:6px 0 8px">Введите код с первого устройства («Показать код»).</div><input class="in" id="sy-code" placeholder="WA-XXXX-XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" style="margin-top:8px" data-a="sy-join">${ic('download')} Подключить по коду</button></div>
    </div></div>`;
  const devs = sync.devices(), pend = Object.keys(s.pend || {}).length;
  return head + `
    <div class="stack sm">
      <div>Последняя синхронизация: <b>${esc(ago(s.last))}</b>${pend ? ` · ждут отправки: ${pend}` : ''}</div>
      ${s.err ? `<div class="banner" style="margin:0">${ic('shield')}<div class="grow">${esc(s.err)}${s.errCode === 'offline' ? ' Изменения сохранены на устройстве и уйдут, когда появится связь.' : ''}</div></div>` : ''}
      <div>Устройства: ${devs.map(d => `<span class="tag${d.me ? ' ok' : ''}">${esc(d.name || 'устройство')}${d.me ? ' · это' : ''}</span>`).join(' ')}</div>
      <div class="mu xs">Синхронизируются все профили, группы друзей и общие настройки уведомлений. Свои на каждом устройстве: какой профиль открыт, оформление, звук и громкость, включены ли напоминания и push, ключ ИИ.</div>
      <div id="sy-codebox">${UI.syShow ? codeBox(s.code) : ''}</div>
    </div>
    <div class="acts" style="margin-top:12px"><button class="btn p" data-a="sy-now">${ic('sync')} Синхронизировать</button><button class="btn" data-a="sy-show">${UI.syShow ? 'Скрыть код' : 'Показать код'}</button><button class="btn" data-a="sy-hist">${ic('undo')} История изменений</button><button class="btn ghost" data-a="sy-baks">Копии перед синхронизацией</button></div>
    <div class="row wrap" style="gap:8px;margin-top:8px"><button class="btn sm ghost" data-a="sy-change">Сменить код</button><button class="btn sm ghost" data-a="sy-off">Отключить на этом устройстве</button></div></div>`;
}
const codeBox = code => `<div class="prev-sec" style="margin-top:6px"><div class="mu xs">Код синхронизации — введите его на другом устройстве. Храните как пароль: с ним можно прочитать ваши данные. Если потеряете код, его можно посмотреть здесь на любом подключённом устройстве; если код мог попасть к посторонним — «Сменить код».</div><div style="font:700 18px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.04em;margin-top:8px;user-select:all;word-break:break-all">${esc(code)}</div><button class="btn sm" style="margin-top:8px" data-a="sy-copy">Скопировать</button></div>`;

function chooseModal(r) {
  const col = (t, L) => `<div class="prev-sec" style="margin-top:0"><b>${esc(t)}</b>${L.map(x => `<div style="margin-top:8px"><div>«${esc(x.name)}»</div><div class="mu xs">${esc([...x.counts, x.days ? x.days + ' дней с отметками' : ''].filter(Boolean).join(', ') || 'пусто')}</div></div>`).join('')}</div>`;
  openModal(`<div class="card-h"><h2>Данные на обоих устройствах</h2><button class="ib" data-a="sy-cancel" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">Ничего не перезаписано. Копия данных этого устройства уже сохранена; перед любым изменением своих данных другое устройство тоже сохранит копию.</div>
    <div class="grid g2" style="margin-top:12px">${col('На этом устройстве', r.local)}${col('На сервере (' + r.remoteName + ')', r.remote)}</div>
    <div class="stack" style="margin-top:14px">
      <button class="btn p" data-a="sy-choose" data-v="merge">Объединить</button><div class="mu xs" style="margin-top:-4px">Всё с обоих устройств. Если одна и та же запись менялась на обоих — остаётся более поздняя, другая попадёт в историю.</div>
      <button class="btn" data-a="sy-choose" data-v="remote">Взять с «${esc(r.remoteName)}»</button><div class="mu xs" style="margin-top:-4px">Данные этого устройства заменятся данными сервера (копия сохранена).</div>
      <button class="btn" data-a="sy-choose" data-v="local">Взять с этого устройства</button><div class="mu xs" style="margin-top:-4px">Данные на сервере и на «${esc(r.remoteName)}» заменятся данными этого устройства (там тоже сохранится копия).</div>
    </div>`);
}
async function histModal() {
  let L; try { L = await sync.history(); } catch (e) { toast(e.message, 'bad'); return; }
  UI.syHist = L;
  const name = d => (sync.devices().find(x => x.id === d) || {}).name || 'другое устройство';
  openModal(`<div class="card-h"><h2>История изменений</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">Версии, которые проиграли при одновременных изменениях на разных устройствах, — 30 дней. История тоже зашифрована.</div>
    <div class="items" style="margin-top:10px">${L.length ? L.map((h, i) => `<div class="item"><div class="grow"><div class="tt">${esc(h.what)}</div><div class="meta"><span>${esc(fmt(new Date(h.at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span><span>с «${esc(name(h.d))}»</span>${h.v === null ? '<span class="tag">удаление</span>' : ''}</div></div><button class="btn sm" data-a="sy-restore" data-v="${i}">Вернуть</button></div>`).join('') : '<div class="mu">Пока пусто.</div>'}</div>`);
}
function baksModal() {
  const L = syncBackups();
  openModal(`<div class="card-h"><h2>Копии перед синхронизацией</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="mu sm">Сохраняются на этом устройстве автоматически перед включением, подключением и заменой данных — последние 5.</div>
    <div class="items" style="margin-top:10px">${L.length ? L.map(b => `<div class="item"><div class="grow"><div class="tt">${esc(b.reason)}</div><div class="meta"><span>${esc(fmt(new Date(b.at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span><span>профилей: ${b.n}</span></div></div><button class="btn sm" data-a="sy-bak-get" data-v="${esc(b.key)}">Скачать</button><button class="btn sm ghost" data-a="sy-bak-add" data-v="${esc(b.key)}">Добавить как профили</button></div>`).join('') : '<div class="mu">Копий пока нет.</div>'}</div>`);
}
const srvVal = () => { const v = ($('#sy-srv') || {}).value || ''; return v.trim().replace(/\/+$/, ''); };
const okSrv = v => /^https:\/\/[^\s/]+/.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(v);
let joiningReady = false;
on({
  'sy-enable': async () => {
    const v = srvVal(); if (!okSrv(v)) { toast('Укажите адрес сервера, начиная с https://'); return; }
    try { await sync.enable(v, guessName()); UI.syShow = true; toast('Синхронизация включена. Введите код на другом устройстве.', 'ok'); } catch (e) { toast(e.message, 'bad'); }
    UI.render();
  },
  'sy-join': async () => {
    const v = srvVal(), code = ($('#sy-code') || {}).value || '';
    if (!okSrv(v)) { toast('Укажите адрес сервера, начиная с https://'); return; }
    if (!parseCode(code)) { toast('Код введён неверно: 20 знаков после «WA-».'); return; }
    try {
      const r = await sync.join(v, formatCode(parseCode(code)), guessName());
      if (r.choose) { joiningReady = true; chooseModal(r); return; }
      toast(r.auto === 'remote' ? 'Подключено: данные пришли с другого устройства.' : 'Подключено: данные этого устройства отправлены.', 'ok'); UI.render();
    } catch (e) { toast(e.message, 'bad'); }
  },
  'sy-choose': async el => {
    if (!joiningReady) return;
    const m = el.dataset.v;
    if (m !== 'merge' && !window.confirm(m === 'remote' ? 'Заменить данные этого устройства данными сервера? Копия уже сохранена.' : 'Заменить данные на сервере и других устройствах данными этого устройства? На них перед заменой сохранится копия.')) return;
    joiningReady = false; closeModal();
    try { await sync.choose(m); toast('Синхронизация включена', 'ok'); } catch (e) { toast(e.message, 'bad'); }
    UI.render();
  },
  'sy-cancel': () => { sync.cancelJoin(); joiningReady = false; closeModal(); toast('Подключение отменено, данные не изменились.'); },
  'sy-now': () => run(false),
  'sy-show': () => { UI.syShow = !UI.syShow; UI.render(); },
  'sy-copy': () => { const s = sync.state(); try { navigator.clipboard.writeText(s.code); toast('Код скопирован', 'ok'); } catch (e) { toast('Скопируйте код вручную.'); } },
  'sy-hist': () => histModal(),
  'sy-restore': async el => { const h = (UI.syHist || [])[+el.dataset.v]; if (!h) return; try { await sync.restore(h); closeModal(); toast('Версия возвращена', 'ok'); UI.render(); } catch (e) { toast(e.message, 'bad'); } },
  'sy-baks': () => baksModal(),
  'sy-bak-get': async el => { const d = await readSyncBackup(el.dataset.v); if (!d) { toast('Копия не найдена.'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d], { type: 'application/json' })); a.download = 'winter-arc-before-sync-' + el.dataset.v.slice(4) + '.json'; a.click(); },
  'sy-bak-add': async el => { const d = await readSyncBackup(el.dataset.v); if (!d) { toast('Копия не найдена.'); return; } const r = restore(readBackup(d), 'add'); closeModal(); toast(`Добавлено профилей: ${r.n}`, 'ok'); UI.render(); },
  'sy-change': async () => {
    if (!window.confirm('Сменить код? Данные переедут в новое хранилище, старое удалится. На других устройствах нужно будет ввести новый код.')) return;
    try { await sync.changeCode(); UI.syShow = true; toast('Код сменён. Введите новый код на других устройствах.', 'ok'); } catch (e) { toast(e.message, 'bad'); }
    UI.render();
  },
  'sy-off': async () => {
    if (!window.confirm('Отключить синхронизацию на этом устройстве? Данные останутся здесь, другие устройства продолжат синхронизироваться между собой.')) return;
    await sync.disable(); UI.syShow = false; toast('Синхронизация на этом устройстве отключена'); UI.render();
  }
});
