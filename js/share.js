// Картинка для сторис: день сезона, среднее и серия — в цветах вашей темы. Рисуется на устройстве, никуда не отправляется:
// дальше решает человек в системном окне «Поделиться». Названий дел и привычек на картинке нет.
import { plural, toast, key, today, fmt, parseKey } from './util.js';
import { season } from './progress.js';
import { seasonInfo, streak } from './schedule.js';
import { yearMap } from './year.js';
import { on } from './ui.js';

export function shareData() { const si = seasonInfo(); return { day: si.pass, total: si.total, p: season().p || 0, streak: streak() }; }
function draw(d) {
  const c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1920, x = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  const v = (n, or) => css.getPropertyValue('--' + n).trim() || or, bg = v('bg', '#07080B'), text = v('text', '#fff'), mu = v('muted', '#8B90A0'), a = v('accent', '#E0414F'), b = v('accent2', a), s2 = v('surface2', '#181B23'), font = v('font', 'system-ui,sans-serif');
  const put = (t, y, size, color, w = 800) => { x.fillStyle = color; x.font = `${w} ${size}px ${font}`; while (x.measureText(t).width > W - 120 && size > 30) x.font = `${w} ${size -= 6}px ${font}`; x.fillText(t, W / 2, y); };
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W / 2, 820, 80, W / 2, 820, 900); g.addColorStop(0, a); g.addColorStop(1, bg); x.globalAlpha = .22; x.fillStyle = g; x.fillRect(0, 0, W, H); x.globalAlpha = 1;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  put('WINTER ARC', 250, 54, a); put(`День ${d.day}`, 420, 150, text); put(`из ${d.total}`, 530, 50, mu, 600);
  // Кольцо: сколько в среднем сделано за сезон.
  x.lineWidth = 46; x.lineCap = 'round'; x.strokeStyle = s2; x.beginPath(); x.arc(W / 2, 940, 290, 0, 7); x.stroke();
  if (d.p) { const l = x.createLinearGradient(250, 650, 830, 1230); l.addColorStop(0, a); l.addColorStop(1, b); x.strokeStyle = l; x.beginPath(); x.arc(W / 2, 940, 290, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, d.p / 100)); x.stroke(); }
  put(d.p + '%', 930, 170, text); put('в среднем за день', 1050, 42, mu, 600);
  put(`${d.streak}`, 1440, 170, text); put(`${plural(d.streak, 'день', 'дня', 'дней')} подряд`, 1570, 56, mu, 600);
  return new Promise((res, rej) => c.toBlob(f => (f ? res(f) : rej(new Error('Не удалось нарисовать картинку.'))), 'image/png'));
}
// Год одной картинкой: 12 месяцев-календарей и сколько дней сделано. Только цвета и числа — без названий, целей и ответов.
export function yearData(id) {
  const Y = yearMap(id), n = f => Y.reduce((s, m) => s + m.c.filter(f).length, 0);
  return { Y, live: n(x => x === 1 || x === 2), met: n(x => x === 2) };
}
function drawYear(d) {
  const c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1920, x = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  const v = (n, or) => css.getPropertyValue('--' + n).trim() || or, bg = v('bg', '#07080B'), text = v('text', '#fff'), mu = v('muted', '#8B90A0'), a = v('accent', '#E0414F'), s2 = v('border', '#242833'), font = v('font', 'system-ui,sans-serif');
  const put = (t, X, y, size, color, w = 800, al = 'center') => { x.textAlign = al; x.fillStyle = color; x.font = `${w} ${size}px ${font}`; while (x.measureText(t).width > W - 120 && size > 24) x.font = `${w} ${size -= 4}px ${font}`; x.fillText(t, X, y); };
  const mon = (id, o) => fmt(parseKey(id + '-01'), o).replace(' г.', ''), cap = t => t.replace(/^./, q => q.toUpperCase());
  const cell = (X, y, S) => { x.beginPath(); if (x.roundRect) x.roundRect(X, y, S, S, 7); else x.rect(X, y, S, S); };
  x.fillStyle = bg; x.fillRect(0, 0, W, H); x.textBaseline = 'middle';
  put('WINTER ARC', W / 2, 150, 44, a); put('Мой год', W / 2, 250, 110, text); put(`${cap(mon(d.Y[0].id, { month: 'long', year: 'numeric' }))} — ${mon(d.Y[11].id, { month: 'long', year: 'numeric' })}`, W / 2, 345, 38, mu, 600);
  const S = 34, G = 7, BW = 7 * S + 6 * G, GX = (W - 120 - 3 * BW) / 2, X0 = 60, Y0 = 430, BH = 312;
  d.Y.forEach((m, i) => {
    const bx = X0 + (i % 3) * (BW + GX), by = Y0 + Math.floor(i / 3) * BH, sh = (parseKey(m.id + '-01').getDay() + 6) % 7;
    put(cap(mon(m.id, { month: 'long' })), bx, by, 30, text, 700, 'left');
    m.c.forEach((q, j) => {
      const p = sh + j, X = bx + (p % 7) * (S + G), y = by + 28 + Math.floor(p / 7) * (S + G);
      if (q === 'o') { x.strokeStyle = mu; x.lineWidth = 2; cell(X + 1, y + 1, S - 2); x.stroke(); return; }
      cell(X, y, S); x.fillStyle = s2; x.globalAlpha = q === 'x' ? .35 : 1; x.fill(); x.globalAlpha = 1;
      if (q === 1 || q === 2) { x.fillStyle = a; x.globalAlpha = q === 2 ? 1 : .45; x.fill(); x.globalAlpha = 1; }
    });
  });
  const L = `${d.live} ${plural(d.live, 'день', 'дня', 'дней')} с отметками`;
  put(d.met ? `${d.met} ${plural(d.met, 'день засчитан', 'дня засчитано', 'дней засчитано')}` : L, W / 2, 1740, 64, text); put(d.met ? `${L} за 12 месяцев` : 'за 12 месяцев', W / 2, 1815, 36, mu, 600);
  return new Promise((res, rej) => c.toBlob(f => (f ? res(f) : rej(new Error('Не удалось нарисовать картинку.'))), 'image/png'));
}
async function give(blob, name) {
  const f = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const u = URL.createObjectURL(f), l = document.createElement('a'); l.href = u; l.download = f.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  toast('Картинка сохранена', 'ok');
}
on({
  'share-pic': async () => give(await draw(shareData()), `winter-arc-${key(today())}.png`),
  'share-year': async el => { const id = el.dataset.v; await give(await drawYear(yearData(id)), `winter-arc-year-${id}.png`); }
});
