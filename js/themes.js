// Динамические темы: единый набор дизайн-токенов (CSS-переменные). Тема = набор значений токенов,
// никакой отдельной копии CSS. Описание стиля текстом разбирается по ключевым словам (прозрачно показываем,
// что именно найдено); для более глубокого разбора есть модуль ИИ.

const FONTS = {
  sans: '"Inter","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif',
  rounded: '"Nunito","Segoe UI Rounded","SF Pro Rounded",system-ui,sans-serif',
  serif: '"Playfair Display","Georgia","Times New Roman",serif',
  mono: '"JetBrains Mono","Cascadia Code","Consolas",monospace'
};
export const FONT_NAMES = { sans: 'Гротеск', rounded: 'Округлый', serif: 'С засечками', mono: 'Моноширинный' };

// Пресеты. Все значения — только токены.
export const PRESETS = {
  cinematic: { name: 'Кинематографичный тёмный', dark: true, t: { bg: '#07080B', bg2: 'radial-gradient(1200px 600px at 80% -10%,#1d1220 0%,transparent 60%),radial-gradient(900px 500px at -10% 110%,#0e1a24 0%,transparent 55%)', surface: '#111319', surface2: '#181B23', border: '#242833', text: '#F2F2F4', muted: '#8B90A0', accent: '#E0414F', accent2: '#F29E4C', radius: 18, shadow: '0 18px 40px -18px rgba(0,0,0,.8)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 800, headSpacing: '.02em', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 } },
  luxury: { name: 'Тёмная роскошь', dark: true, t: { bg: '#0B0A08', bg2: 'radial-gradient(900px 500px at 50% -20%,#2a2213 0%,transparent 60%)', surface: '#14120E', surface2: '#1C1913', border: '#3A3122', text: '#F5EFE3', muted: '#A39A86', accent: '#D4AF37', accent2: '#B8860B', radius: 14, shadow: '0 20px 50px -20px rgba(0,0,0,.9),inset 0 1px 0 rgba(212,175,55,.08)', blur: 0, font: 'sans', headFont: 'serif', headWeight: 600, headSpacing: '.04em', headCase: 'none', motion: 1, glow: 0, stroke: 1.4 } },
  minimal: { name: 'Минимализм', dark: true, t: { bg: '#0E0E0E', bg2: 'none', surface: '#151515', surface2: '#1B1B1B', border: '#262626', text: '#EDEDED', muted: '#8A8A8A', accent: '#EDEDED', accent2: '#8A8A8A', radius: 10, shadow: 'none', blur: 0, font: 'sans', headFont: 'sans', headWeight: 600, headSpacing: '0', headCase: 'none', motion: .6, glow: 0, stroke: 1.5 } },
  cyber: { name: 'Киберпанк', dark: true, t: { bg: '#05030C', bg2: 'linear-gradient(transparent 0 calc(100% - 1px),rgba(0,240,255,.06) 0) 0 0/100% 28px,radial-gradient(800px 400px at 90% 0%,#2a0a3d 0%,transparent 60%)', surface: '#0D0A1A', surface2: '#140F26', border: '#2C2150', text: '#E9F7FF', muted: '#8C86B5', accent: '#00F0FF', accent2: '#FF2BD6', radius: 4, shadow: '0 0 0 1px rgba(0,240,255,.08),0 0 24px -8px rgba(255,43,214,.35)', blur: 0, font: 'mono', headFont: 'mono', headWeight: 700, headSpacing: '.12em', headCase: 'uppercase', motion: 1.3, glow: 1, stroke: 2 } },
  glass: { name: 'Стекло', dark: true, t: { bg: '#0A1022', bg2: 'radial-gradient(700px 500px at 10% 10%,#3b2a8a 0%,transparent 60%),radial-gradient(700px 500px at 90% 30%,#0f6b8f 0%,transparent 60%),radial-gradient(600px 400px at 50% 110%,#7a2a6b 0%,transparent 60%)', surface: 'rgba(255,255,255,.07)', surface2: 'rgba(255,255,255,.11)', border: 'rgba(255,255,255,.16)', text: '#F4F6FF', muted: '#B4BAD6', accent: '#8EC5FF', accent2: '#C79BFF', radius: 22, shadow: '0 8px 32px rgba(0,0,0,.25)', blur: 18, font: 'rounded', headFont: 'rounded', headWeight: 700, headSpacing: '0', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 } },
  light: { name: 'Светлый минимализм', dark: false, t: { bg: '#F6F6F4', bg2: 'none', surface: '#FFFFFF', surface2: '#F0F0EC', border: '#E3E3DE', text: '#1A1A1A', muted: '#6E6E68', accent: '#1A1A1A', accent2: '#8A8A80', radius: 14, shadow: '0 1px 2px rgba(0,0,0,.05),0 8px 24px -12px rgba(0,0,0,.12)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '-.01em', headCase: 'none', motion: .8, glow: 0, stroke: 1.6 } },
  dashboard: { name: 'Современная панель', dark: true, t: { bg: '#0F1420', bg2: 'none', surface: '#161D2C', surface2: '#1D2638', border: '#273249', text: '#E8EDF7', muted: '#8A96AE', accent: '#4F8CFF', accent2: '#22C3A6', radius: 12, shadow: '0 6px 20px -10px rgba(0,0,0,.6)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '0', headCase: 'none', motion: .9, glow: 0, stroke: 1.8 } }
};

// Цвета, которые можно назвать словами.
const COLORS = [
  [/золот|gold|янтар/, '#D4AF37'], [/бордов|винн|марсал/, '#8E1B2E'], [/красн|алый|red|багров/, '#E0414F'], [/оранж|orange|мандарин/, '#F28C38'],
  [/жёлт|желт|yellow|лимон/, '#F2C94C'], [/изумруд|emerald/, '#1FAF7A'], [/зелён|зелен|green|мят|салат/, '#3DDC84'], [/бирюз|teal|аквамарин/, '#22C3B6'],
  [/голуб|cyan|небесн/, '#4FC3F7'], [/син|blue|сапфир|индиго/, '#4F7CFF'], [/фиолет|purple|violet|аметист/, '#9B5CFF'], [/лилов|лаванд|сирен/, '#B79CF5'],
  [/пурпур|маджент|magenta|фукси/, '#FF2BD6'], [/розов|pink|пудр/, '#F48FB1'], [/серебр|silver|стал|графит/, '#C0C6D0'], [/белый|white|снеж/, '#F5F5F5'], [/чёрн|черн|black|монохром/, '#EDEDED']
];

// Разбор текстового описания стиля → { preset, overrides, found[] }.
export function analyzeStyle(text) {
  const s = String(text || '').toLowerCase().replace(/ё/g, 'е');
  const found = [];
  if (!s.trim()) return { preset: '', overrides: {}, found };
  const rules = [
    ['luxury', /роскош|люкс|luxury|премиум|премиал|элегант|дорог/], ['cyber', /кибер|cyber|неон|neon|хакер|футурист|sci-?fi/],
    ['glass', /стекл|glass|прозрач|матов.*стекл|размыт|blur/], ['light', /светл|light|бел(ый|ая|ом) фон|днев/],
    ['dashboard', /дашборд|dashboard|панел|делов|корпоратив|аналитик/], ['cinematic', /кино|cinema|кинематограф|драматич|атмосфер/],
    ['minimal', /минимал|minimal|прост|чист|лаконич|строг/]
  ];
  let preset = '';
  for (const [p, re] of rules) if (re.test(s)) { preset = p; break; }
  if (preset === 'minimal' && /светл|light|бел/.test(s)) preset = 'light';
  if (preset) found.push('Основа: ' + PRESETS[preset].name);
  const o = {};
  const colorHits = COLORS.filter(([re]) => re.test(s.replace(/белый фон|черный фон|темный фон|светлый фон/g, '')));
  if (colorHits.length) { o.accent = colorHits[0][1]; found.push('Акцентный цвет: ' + colorHits[0][1]); if (colorHits[1]) { o.accent2 = colorHits[1][1]; found.push('Второй цвет: ' + colorHits[1][1]); } }
  if (/скругл|мягк|плавн|округл|rounded/.test(s)) { o.radius = 24; found.push('Скругления: крупные'); }
  else if (/остр|квадрат|углов|строгие углы|sharp/.test(s)) { o.radius = 4; found.push('Скругления: минимальные'); }
  if (/засечк|serif|классич|книжн|журнал/.test(s)) { o.headFont = 'serif'; found.push('Заголовки: шрифт с засечками'); }
  else if (/моно|mono|код|терминал|технич/.test(s)) { o.font = 'mono'; o.headFont = 'mono'; found.push('Шрифт: моноширинный'); }
  else if (/округл.*шрифт|дружелюб|мягкий шрифт/.test(s)) { o.font = 'rounded'; o.headFont = 'rounded'; found.push('Шрифт: округлый'); }
  if (/без анимац|спокойн|статичн|не отвлека/.test(s)) { o.motion = 0; found.push('Анимации: выключены'); }
  else if (/динамич|живой|энергич|много анимац/.test(s)) { o.motion = 1.4; found.push('Анимации: выразительные'); }
  if (/свечен|glow|светящ/.test(s)) { o.glow = 1; found.push('Свечение акцентов'); }
  if (/глубок.*тен|объем|объём|тени/.test(s)) { o.shadow = '0 24px 60px -20px rgba(0,0,0,.9)'; found.push('Глубокие тени'); }
  if (/без тен|плоск|flat/.test(s)) { o.shadow = 'none'; found.push('Без теней'); }
  if (/заглавн|капс|uppercase/.test(s)) { o.headCase = 'uppercase'; found.push('Заголовки заглавными'); }
  if (/тонк.*иконк|тонкие линии/.test(s)) { o.stroke = 1.2; found.push('Тонкие иконки'); }
  else if (/жирн.*иконк|толст/.test(s)) { o.stroke = 2.4; found.push('Плотные иконки'); }
  return { preset, overrides: o, found };
}

// Проверка ручных изменений темы. Тема может прийти из чужой резервной копии, поэтому пропускаем
// только известные токены с допустимыми значениями. В CSS-строки не допускаются url(), image-set(),
// @import, кавычки и прочее, через что браузер мог бы обратиться к внешнему адресу.
const COLOR_RE = /^(?:#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(?:,\s*[\d.]+%?\s*)?\)|transparent)$/i;
const SAFE_CSS = v => typeof v === 'string' && v.length <= 600 && /^[\w\s#.,%()\/+-]*$/.test(v) && !/url|image|var\s*\(|expression|attr\s*\(|src\s*\(/i.test(v);
const numIn = (a, b) => v => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const OV_RULES = {
  bg: v => COLOR_RE.test(v), surface: v => COLOR_RE.test(v), surface2: v => COLOR_RE.test(v), border: v => COLOR_RE.test(v),
  text: v => COLOR_RE.test(v), muted: v => COLOR_RE.test(v), accent: v => COLOR_RE.test(v), accent2: v => COLOR_RE.test(v),
  bg2: SAFE_CSS, shadow: SAFE_CSS,
  radius: numIn(0, 40), blur: numIn(0, 40), headWeight: numIn(100, 900), motion: numIn(0, 2), glow: numIn(0, 1), stroke: numIn(.5, 4),
  font: v => v in FONTS, headFont: v => v in FONTS,
  headSpacing: v => typeof v === 'string' && /^-?(?:\d*\.)?\d+(?:em|px)?$/.test(v),
  headCase: v => v === 'none' || v === 'uppercase'
};
export function sanitizeOverrides(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  Object.keys(OV_RULES).forEach(k => { if (Object.prototype.hasOwnProperty.call(o, k) && OV_RULES[k](o[k])) out[k] = o[k]; });
  return out;
}

// Итоговые токены темы: пресет + ручные изменения пользователя (только допустимые).
export function tokens(theme) {
  const p = PRESETS[theme && theme.preset] || PRESETS.cinematic;
  return { ...p.t, ...sanitizeOverrides(theme && theme.overrides), dark: p.dark };
}

function hexA(hex, a) { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function onColor(hex) { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff'; const n = parseInt(m[1], 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#111' : '#fff'; }

export function applyTheme(theme) {
  const t = tokens(theme), r = document.documentElement.style;
  const set = (k, v) => r.setProperty('--' + k, v);
  set('bg', t.bg); set('bg2', t.bg2 || 'none'); set('surface', t.surface); set('surface2', t.surface2); set('border', t.border);
  set('text', t.text); set('muted', t.muted); set('accent', t.accent); set('accent2', t.accent2 || t.accent);
  set('accent-soft', hexA(t.accent, t.dark ? .16 : .1)); set('on-accent', onColor(t.accent));
  set('radius', t.radius + 'px'); set('radius-sm', Math.max(3, Math.round(t.radius * .6)) + 'px');
  set('shadow', t.shadow); set('blur', t.blur ? `blur(${t.blur}px) saturate(1.3)` : 'none');
  set('font', FONTS[t.font] || FONTS.sans); set('font-head', FONTS[t.headFont] || FONTS.sans);
  set('head-weight', t.headWeight); set('head-spacing', t.headSpacing); set('head-case', t.headCase);
  set('motion', t.motion); set('dur', Math.round(260 * (t.motion || 0)) + 'ms');
  set('glow', t.glow ? `0 0 18px ${hexA(t.accent, .55)}` : 'none'); set('stroke', t.stroke);
  document.documentElement.dataset.mode = t.dark ? 'dark' : 'light';
  document.documentElement.dataset.motion = t.motion ? 'on' : 'off';
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = /^#/.test(t.bg) ? t.bg : '#000000';
}
