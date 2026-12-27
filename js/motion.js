// Живые отметки: полоса и кольцо растут от прежнего значения, число бежит, галочка рисуется. Разделы перерисовываются целиком,
// поэтому прежние значения помним здесь (data-g — имя). Плюс жесты: смахнуть строку и подержать кружок.
import { S } from './store.js';

const was = new Map(); let tab = '', marked = null;
const still = () => { try { return document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion:reduce)').matches; } catch (e) { return true; } };
export const noteMark = el => { marked = el && el.dataset && /^(tog-|chk|first-win)/.test(el.dataset.a || '') ? { v: el.dataset.v, d: el.dataset.d, on: !(el.classList.contains('s1') || el.querySelector('.ck.s1')) } : null; };
export function animate(root, id) {
  const cfg = S.cfg.meta.id + id, same = tab === cfg, off = still(); tab = cfg;
  root.querySelectorAll('[data-g]').forEach(e => {
    const n = e.dataset.g, num = e.dataset.n !== undefined, ring = e.classList.contains('ring'), now = num ? +e.dataset.n : ring ? parseFloat(e.style.getPropertyValue('--p')) || 0 : parseFloat(e.style.width) || 0, k = cfg + ':' + n, old = was.get(k); was.set(k, now);
    if (off || !same || old === undefined || old === now) return;
    if (num) { const t0 = performance.now(), suf = e.dataset.u || '', step = t => { const p = Math.min(1, (t - t0) / 600); e.textContent = Math.round(old + (now - old) * (1 - (1 - p) ** 3)) + suf; if (p < 1 && e.isConnected) requestAnimationFrame(step); }; requestAnimationFrame(step); return; }
    const set = x => ring ? e.style.setProperty('--p', x) : e.style.width = x + '%';
    set(old); requestAnimationFrame(() => requestAnimationFrame(() => set(now)));
  });
  if (marked && marked.on && !off) root.querySelectorAll('.ck.s1').forEach(e => { if (e.dataset.v === marked.v && (e.dataset.d || '') === (marked.d || '')) e.classList.add('draw'); });
  marked = null;
}

/* ---------- жесты ---------- */
// Строка с .swr (вправо — сделано) и .swl (влево — на завтра или «пропущено»): это спрятанные кнопки с обычными действиями,
// жест просто нажимает нужную. То же самое доступно и без жестов: кружок, «⋯», окно дела.
let g = null, hold = 0, skip = false;
const drop = () => { clearTimeout(hold); if (g && g.el) { g.el.style.transform = ''; g.el.classList.remove('sw-r', 'sw-l'); } g = null; };
if (typeof window !== 'undefined' && window.addEventListener && typeof document !== 'undefined') {
  document.addEventListener('touchstart', e => {
    drop(); skip = false; const t = e.touches[0], ck = e.target.closest && e.target.closest('.ck[data-hold]'), el = e.target.closest && e.target.closest('.swipe');
    if (e.touches.length !== 1) return;
    if (ck) hold = setTimeout(() => { const b = ck.parentElement.querySelector('.hld'); if (b) { skip = true; b.click(); skip = true; drop(); } }, 500);
    if (el) g = { el, x: t.clientX, y: t.clientY, dx: 0, on: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!g) { clearTimeout(hold); return; } const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(hold);
    if (!g.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drop(); return; } if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.5) return; g.on = true; }
    const can = g.el.querySelector(dx > 0 ? '.swr' : '.swl'); g.dx = can ? Math.max(-110, Math.min(110, dx)) : 0;
    e.preventDefault(); g.el.style.transform = g.dx ? `translateX(${g.dx}px)` : ''; g.el.classList.toggle('sw-r', g.dx > 0); g.el.classList.toggle('sw-l', g.dx < 0);
  }, { passive: false });
  document.addEventListener('touchend', () => { const s = g; drop(); if (!s || !s.on) return; skip = true; setTimeout(() => { skip = false; }, 350); if (Math.abs(s.dx) >= 70) { const b = s.el.querySelector(s.dx > 0 ? '.swr' : '.swl'); if (b) { skip = false; b.click(); skip = true; } } });
  document.addEventListener('touchcancel', drop);
  // Нажатие, которым закончился жест, строку не открывает и отметку не меняет. Наш собственный click() приходит с isTrusted = false.
  document.addEventListener('click', e => { if (skip && e.isTrusted) { skip = false; e.preventDefault(); e.stopPropagation(); } }, true);
}
