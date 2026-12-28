// Общие помощники: DOM, экранирование, даты, идентификаторы, уведомления.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function b64uToBytes(s) { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); }
export const randomHex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const pct = (n, m) => (m ? Math.round((n / m) * 100) : 0);
export const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- даты: ключ дня всегда YYYY-MM-DD в местном времени ---------- */
export const pad = n => String(n).padStart(2, '0');
export const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export function parseKey(k) { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); }
export const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const weekStart = d => addDays(d, -((d.getDay() + 6) % 7));
export const isKey = k => /^\d{4}-\d{2}-\d{2}$/.test(k || '');
export const isTime = t => /^\d{1,2}:\d{2}$/.test(t || '');
export function mins(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : -1; }
// Напоминание: за сколько минут до начала (0–1440, целое) или null — без напоминания.
// Напоминания дела: список «за сколько минут до начала» (0 — в момент начала), до 5 штук, без повторов,
// от раннего к позднему. Старый формат (одно число) тоже принимается. Пусто — null.
const oneRemind = v => { if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null; const n = +v; return Number.isInteger(n) && n >= 0 && n <= 1440 ? n : null; };
export function normRemind(v) {
  const a = [...new Set((Array.isArray(v) ? v : [v]).map(oneRemind).filter(n => n !== null))].sort((x, y) => y - x).slice(0, 5);
  return a.length ? a : null;
}
// Правило повтора задачи (подробно — в recur.js). Неверное правило — null.
export function normRepeat(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.k === 'day') return { k: 'day' };
  if (r.k === 'week') { const days = [...new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter(d => d >= 0 && d <= 6))]; return days.length ? { k: 'week', days } : null; }
  if (r.k === 'every') { const n = Math.round(+r.n); return n >= 1 && n <= 365 ? (n === 1 ? { k: 'day' } : { k: 'every', n }) : null; }
  if (r.k === 'month') { const d = Math.round(+r.d); return d >= 1 && d <= 31 ? { k: 'month', d } : null; }
  return null;
}

export const hhmm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
export const fmt = (d, o) => d.toLocaleDateString('ru-RU', o);
export const WD_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const WD_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
export const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const timesText = n => `${n} ${plural(n, 'раз', 'раза', 'раз')} в неделю`;
export function daysText(days) {
  if (!days || !days.length) return 'дни не выбраны';
  const s = [...days].sort((a, b) => WD_ORDER.indexOf(a) - WD_ORDER.indexOf(b));
  if (s.length === 7) return 'каждый день';
  if (s.join() === '1,2,3,4,5') return 'по будням';
  if (s.join() === '6,0') return 'по выходным';
  return s.map(d => WD_SHORT[d].toLowerCase()).join(', ');
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many;
}

/* ---------- уведомления ---------- */
export function toast(text, kind = '') {
  const box = $('#toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.setAttribute('role', 'status'); el.textContent = text;
  box.appendChild(el); setTimeout(() => el.remove(), 3200);
}

/* ---------- имя файла латиницей ---------- */
// С кириллицей в имени некоторые браузеры сохраняют файл как «download» без расширения.
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export const latinName = s => String(s || '').toLowerCase().normalize('NFC').replace(/[а-яёіїєґ]/g, c => LAT[c] === undefined ? '' : LAT[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');

/* ---------- скачивание файла (в просмотрщике Claude — через его разрешение, иначе обычной ссылкой) ---------- */
export async function downloadFile(name, text, type = 'application/json') {
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      const dl = await window.claude.use('downloads');
      if (dl) { await dl.save({ filename: name, data: text }); return true; }
    }
  } catch (e) { return false; }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

export function readFileText(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(file); });
}
export function readFileBuffer(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file); });
}
export const safeUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '');
