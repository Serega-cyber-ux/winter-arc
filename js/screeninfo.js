// Сведения об экране — для проверки вида на телефоне: версия, как запущено приложение, размеры экрана и окна,
// отступы iPhone (вырез сверху, полоска «домой» снизу) и где стоит нижняя панель. Ничего не отправляется.
import { ACTIONS, UI } from './ui.js';
import { esc } from './util.js';

export const APP_VERSION = 'v23'; // как в sw.js (const C = 'wa-pro-v23')

// Размер, который даёт CSS (env(), 100lvh): временный невидимый элемент.
function probe(css, prop) {
  try {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;' + css;
    document.body.appendChild(d); const v = Math.round(prop === 'h' ? d.getBoundingClientRect().height : parseFloat(getComputedStyle(d)[prop]) || 0); d.remove(); return v;
  } catch (e) { return '—'; }
}
const R = n => (typeof n === 'number' && isFinite(n) ? Math.round(n) : '—');

export function screenInfo() {
  const w = typeof window !== 'undefined' ? window : {}, sc = w.screen || {}, vv = w.visualViewport;
  const pwa = !!(document.documentElement.classList && document.documentElement.classList.contains('pwa'));
  let bar = '—', body = '—';
  try { const t = document.querySelector('.tabbar'); if (t && getComputedStyle(t).display !== 'none') { const r = t.getBoundingClientRect(); bar = `${R(r.top)}–${R(r.bottom)} (высота ${R(r.height)})`; } else bar = 'не показана'; } catch (e) {}
  try { body = R(document.body.getBoundingClientRect().height); } catch (e) {}
  return [
    ['Версия', APP_VERSION],
    ['Запуск', pwa ? 'с экрана «Домой»' : 'в браузере'],
    ['Экран', `${R(sc.width)}×${R(sc.height)}`],
    ['Окно', `${R(w.innerWidth)}×${R(w.innerHeight)}${vv ? ` · видимая часть ${R(vv.height)}` : ''} · страница ${body} · 100lvh ${probe('height:100lvh', 'h')}`],
    ['Отступы iPhone', `сверху ${probe('padding-top:env(safe-area-inset-top,0px)', 'paddingTop')} · снизу ${probe('padding-bottom:env(safe-area-inset-bottom,0px)', 'paddingBottom')}`],
    ['Нижняя панель', bar]
  ];
}

export const screenCard = () => `<details class="feat-g" style="margin-top:14px"><summary>Сведения об экране</summary>
  <div class="mu xs" style="margin:4px 0 8px">Для проверки вида на телефоне: пришлите скриншот этого блока, если что-то стоит не на месте.</div>
  ${screenInfo().map(([k, v]) => `<div class="row between sm" style="gap:10px;padding:3px 0"><span class="mu">${esc(k)}</span><span style="text-align:right">${esc(String(v))}</span></div>`).join('')}
  <button class="btn sm" data-a="scr-refresh" style="margin-top:8px">Обновить</button></details>`;

Object.assign(ACTIONS, { 'scr-refresh': () => UI.render() });
