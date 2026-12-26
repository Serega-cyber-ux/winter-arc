// Масштаб сетки расписания: щипок двумя пальцами и кнопки «−/+». Меняется только сетка, страница остаётся как есть.
// Во время щипка меняются лишь переменные --z (ширина дней) и --vz (высота часа) — элементы не пересоздаются, иначе iPhone
// теряет касание. Когда пальцы убраны, раздел рисуется заново: в широких делах появляются время и полное название.
import { UI, on } from './ui.js';

// Больше всего — один день во весь экран (для «1 день» — вдвое).
export const clampZoom = (z, n) => Math.max(1, Math.min(Math.max(2, n), z));
// Высота растёт медленнее ширины: буквам не хватает именно ширины.
export const vScale = z => 1 + Math.min(z - 1, 3) * .4;
export const zoomOf = n => clampZoom((UI.wz && UI.wz[n]) || 1, n);
// Прокрутка, при которой точка содержимого под пальцем остаётся на месте. fixed — закреплённые часы или шапка дней.
export const anchor = (p, size) => Math.max(0, (p.pos + p.scroll - p.fixed) / p.size * size + p.fixed - p.pos);

const grid = sc => { const w = sc.querySelector('.week'), hr = sc.querySelector('.hrs'); return { w, fx: hr.offsetWidth, fy: hr.offsetTop, W: w.offsetWidth - hr.offsetWidth, H: hr.offsetHeight }; };
function start(sc, x, y) {
  const r = sc.getBoundingClientRect(), g = grid(sc), z = zoomOf(+sc.dataset.n);
  return { z, g, r, x: { pos: x - r.left, scroll: sc.scrollLeft, fixed: g.fx, size: g.W }, y: { pos: y - r.top, scroll: sc.scrollTop, fixed: g.fy, size: g.H } };
}
function apply(sc, s, z, x, y) {
  const n = +sc.dataset.n; z = clampZoom(z, n);
  s.g.w.style.setProperty('--z', z); s.g.w.style.setProperty('--vz', vScale(z) / vScale(s.z));
  const g = grid(sc);
  // Пальцы могут сдвинуться вместе — сетка идёт за ними.
  sc.scrollLeft = anchor(s.x, g.W) + s.x.pos - (x - s.r.left);
  sc.scrollTop = anchor(s.y, g.H) + s.y.pos - (y - s.r.top);
  (UI.wz = UI.wz || {})[n] = z;
}
// Запомнить место и нарисовать начисто.
const commit = sc => { keepPos(sc); UI.render(); };
export function keepPos(sc) { const w = (sc.querySelector('.wh') || {}).offsetWidth; if (w) UI.wIdx = Math.round(sc.scrollLeft / (w + 4)); UI.wTop = sc.scrollTop; UI.wHH = sc.querySelector('.hrs').offsetHeight; UI.wLeft = { x: sc.scrollLeft, i: UI.wIdx, w: sc.scrollWidth }; }

export function bindZoom(sc) {
  let s = null, d0 = 1;
  const two = e => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; };
  sc.addEventListener('touchstart', e => {
    if (e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const t = two(e); s = start(sc, t.x, t.y); d0 = t.d; sc.classList.add('zooming');
  }, { passive: false });
  sc.addEventListener('touchmove', e => {
    if (!s || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const t = two(e); apply(sc, s, s.z * t.d / d0, t.x, t.y);
  }, { passive: false });
  // Класс zooming не снимается: без него сетка до перерисовки «прилипла» бы к началу дня.
  const end = e => { if (s && !e.touches.length) { s = null; commit(sc); } };
  sc.addEventListener('touchend', end); sc.addEventListener('touchcancel', end);
  // Safari: своё событие щипка — без этого вместе с сеткой увеличится вся страница.
  ['gesturestart', 'gesturechange'].forEach(n => sc.addEventListener(n, e => e.preventDefault(), { passive: false }));
}
on({
  'wk-zoom': el => {
    const sc = document.getElementById('wscroll'); if (!sc) return;
    const r = sc.getBoundingClientRect(), x = r.left + sc.clientWidth / 2, y = r.top + sc.clientHeight / 2, s = start(sc, x, y), v = +el.dataset.v;
    sc.classList.add('zooming');
    apply(sc, s, v ? s.z * (v > 0 ? 1.5 : 1 / 1.5) : 1, x, y); commit(sc);
  }
});
