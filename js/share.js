// Картинка для сторис: день сезона, среднее и серия — в цветах вашей темы. Рисуется на устройстве, никуда не отправляется:
// дальше решает человек в системном окне «Поделиться». Названий дел и привычек на картинке нет.
import { plural, toast, key, today } from './util.js';
import { season } from './progress.js';
import { seasonInfo, streak } from './schedule.js';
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
on({
  'share-pic': async () => {
    const f = new File([await draw(shareData())], `winter-arc-${key(today())}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const u = URL.createObjectURL(f), l = document.createElement('a'); l.href = u; l.download = f.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast('Картинка сохранена', 'ok');
  }
});
