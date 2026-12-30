// Динамические темы: единый набор дизайн-токенов (CSS-переменные). Тема = набор значений токенов,
// никакой отдельной копии CSS. Описание стиля текстом разбирается по ключевым словам (прозрачно показываем,
// что именно найдено); для более глубокого разбора есть модуль ИИ.

export const FONTS = {
  sans: '"Inter","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif',
  system: 'system-ui,-apple-system,"SF Pro Text","Segoe UI",Roboto,sans-serif',
  rounded: '"Nunito","Segoe UI Rounded","SF Pro Rounded",system-ui,sans-serif',
  condensed: '"Roboto Condensed","Avenir Next Condensed","Arial Narrow",sans-serif-condensed,sans-serif',
  serif: '"Playfair Display","Georgia","Times New Roman",serif',
  elegant: '"Didot","Bodoni 72","Bodoni MT","Playfair Display",Georgia,serif',
  slab: '"Roboto Slab","Rockwell","Courier New",Georgia,serif',
  mono: '"JetBrains Mono","Cascadia Code","Consolas","Menlo",monospace',
  hand: '"Segoe Print","Bradley Hand","Marker Felt","Comic Sans MS",cursive'
};
export const FONT_NAMES = { sans: 'Гротеск', system: 'Системный', rounded: 'Округлый', condensed: 'Узкий', serif: 'С засечками', elegant: 'Изящный', slab: 'Брусковый', mono: 'Моноширинный', hand: 'Рукописный' };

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

// Короткая запись шаблона: цвета [фон, карточка, элемент, обводка, текст, второстепенный, акцент, второй акцент].
const BASE = { bg2: 'none', radius: 14, shadow: '0 10px 30px -16px rgba(0,0,0,.7)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '0', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 };
const LIGHT_SHADOW = '0 1px 2px rgba(0,0,0,.05),0 8px 24px -12px rgba(0,0,0,.14)';
const mk = (name, dark, [bg, surface, surface2, border, text, muted, accent, accent2], extra = {}) =>
  ({ name, dark, t: { ...BASE, ...(dark ? {} : { shadow: LIGHT_SHADOW }), bg, surface, surface2, border, text, muted, accent, accent2, ...extra } });
const glowBg = (a, b, x = 85) => `radial-gradient(900px 560px at ${x}% -10%,${a} 0%,transparent 60%),radial-gradient(800px 500px at -10% 110%,${b} 0%,transparent 55%)`;
Object.assign(PRESETS, {
  midnight: mk('Полночный синий', true, ['#0A0F1F', '#111830', '#18213F', '#26315A', '#E8ECFF', '#8D97C2', '#6C8CFF', '#B07CFF'], { bg2: glowBg('#1c2a66', '#2a1a55'), radius: 16 }),
  aurora: mk('Северное сияние', true, ['#060B14', '#0E1622', '#142030', '#1F2F45', '#E6F6F4', '#86A3A8', '#38E1B0', '#7B8CFF'], { bg2: 'radial-gradient(700px 420px at 20% -5%,rgba(56,225,176,.28) 0%,transparent 60%),radial-gradient(700px 420px at 75% 0%,rgba(123,140,255,.26) 0%,transparent 60%),radial-gradient(600px 400px at 50% 110%,rgba(56,225,176,.12) 0%,transparent 60%)', radius: 20, font: 'rounded', headFont: 'rounded' }),
  ocean: mk('Океан', true, ['#04141C', '#0A202B', '#0F2B38', '#1A3D4D', '#E3F4F8', '#7FA6B3', '#2BB3D9', '#4FD1C5'], { bg2: glowBg('#0b3b52', '#08343a', 20), radius: 18 }),
  forest: mk('Лес', true, ['#0B120E', '#121C16', '#18251D', '#24362A', '#E8F0E9', '#8FA596', '#6FCF7F', '#D9B45A'], { font: 'rounded', headFont: 'serif', headWeight: 600, radius: 16 }),
  sunset: mk('Закат', true, ['#140A10', '#1E1018', '#281621', '#3A2030', '#FFEDE6', '#B8939E', '#FF7A59', '#FF4F8B'], { bg2: glowBg('#5a1f2a', '#3d1240', 50), radius: 20 }),
  violet: mk('Ночная фиалка', true, ['#13111C', '#1C1928', '#242034', '#332D49', '#F1EEFF', '#9C95B8', '#B78CFF', '#FF79C6'], { radius: 12 }),
  terminal: mk('Терминал', true, ['#030803', '#081108', '#0C180C', '#173017', '#C8F7C5', '#5F9A5C', '#39FF6A', '#B6FF3B'], { radius: 2, font: 'mono', headFont: 'mono', headCase: 'uppercase', headSpacing: '.1em', glow: 1, shadow: 'none', stroke: 1.6 }),
  coffee: mk('Кофейня', true, ['#15100C', '#1E1712', '#271E17', '#3A2D22', '#F3E7DA', '#A89382', '#D9965B', '#C26D4A'], { headFont: 'serif', headWeight: 600, radius: 12 }),
  graphite: mk('Графит', true, ['#121315', '#1A1C1F', '#212428', '#2E3237', '#E6E8EB', '#8C9198', '#A3B1C6', '#6C7A8F'], { radius: 8, shadow: 'none', font: 'system', headFont: 'system' }),
  contrast: mk('Высокий контраст', true, ['#000000', '#0A0A0A', '#151515', '#FFFFFF', '#FFFFFF', '#D6D6D6', '#FFD400', '#00E5FF'], { radius: 8, headWeight: 900, stroke: 2.2, shadow: 'none' }),
  rosegold: mk('Розовое золото', true, ['#141012', '#1D1719', '#251D20', '#3A2C30', '#F8ECEC', '#B39C9F', '#E8A49C', '#D4AF8F'], { headFont: 'elegant', headWeight: 600, headSpacing: '.03em', radius: 16 }),
  retro: mk('Ретро-волна', true, ['#120624', '#1C0B33', '#250F44', '#3D1A66', '#FCE8FF', '#A98BC4', '#FF3EA5', '#00D1FF'], { bg2: 'linear-gradient(rgba(255,62,165,.10) 1px,transparent 1px) 0 0/100% 32px,radial-gradient(800px 400px at 50% -10%,#4a1470 0%,transparent 60%)', radius: 6, headCase: 'uppercase', headSpacing: '.08em', glow: 1, font: 'condensed', headFont: 'condensed' }),
  paper: mk('Бумага', false, ['#F4EFE6', '#FBF8F2', '#EFE8DB', '#DDD3C2', '#2B2620', '#7A7062', '#B5562B', '#2F6B5E'], { headFont: 'serif', headWeight: 600, radius: 10 }),
  sakura: mk('Сакура', false, ['#FFF5F7', '#FFFFFF', '#FFE8EE', '#F5CFD9', '#3A2430', '#8E6B78', '#E35D8A', '#9B7BEA'], { font: 'rounded', headFont: 'rounded', radius: 20 }),
  mint: mk('Мятный', false, ['#F1FAF6', '#FFFFFF', '#E4F5EE', '#CBE8DC', '#16302A', '#5F7F75', '#14A37F', '#3B82F6'], { font: 'rounded', headFont: 'rounded', radius: 18 }),
  sky: mk('Небо', false, ['#F2F7FF', '#FFFFFF', '#E6EFFC', '#D3E0F5', '#14223A', '#62708A', '#2F6BFF', '#00B3C7'], { radius: 14 }),
  sand: mk('Песок', false, ['#F7F1E8', '#FFFCF7', '#F0E7D9', '#E2D5C1', '#2E2618', '#7D705B', '#C98A2B', '#7A9A4A'], { headFont: 'slab', radius: 12 }),
  pastel: mk('Пастель', false, ['#F7F4FF', '#FFFFFF', '#EFEAFF', '#DED6F7', '#2B2540', '#776F94', '#8B6CFF', '#FF8FB1'], { font: 'rounded', headFont: 'rounded', radius: 24 }),
  nordic: mk('Северный светлый', false, ['#ECEFF4', '#F8F9FB', '#E5E9F0', '#D8DEE9', '#2E3440', '#6B7385', '#5E81AC', '#88C0D0'], { radius: 10, font: 'system', headFont: 'system' }),
  lightcontrast: mk('Контрастный светлый', false, ['#FFFFFF', '#FFFFFF', '#F2F2F2', '#000000', '#000000', '#3A3A3A', '#0047FF', '#D00060'], { radius: 8, headWeight: 900, stroke: 2.2, shadow: 'none' })
});

// Тема первого запуска: её видит новый пользователь. На сохранённые профили и копии не влияет.
export const FIRST_THEME = { preset: 'luxury', overrides: { accent: '#EDEDED', accent2: '#8A8A8A', bgFx: 'aurora', scale: 1, borderW: 0, shadow: '0 24px 60px -20px rgba(0,0,0,.9)', radius: 26, blur: 18, headWeight: 800, motion: 1.3, glow: 1, stroke: 1.8, font: 'rounded', headFont: 'mono' } };

// Готовые пары акцентов для быстрой смены.
export const PALETTES = [
  ['#E0414F', '#F29E4C'], ['#4F8CFF', '#22C3A6'], ['#9B5CFF', '#FF2BD6'], ['#1FAF7A', '#F2C94C'], ['#FF7A59', '#FF4F8B'], ['#00F0FF', '#FF2BD6'],
  ['#D4AF37', '#B8860B'], ['#2BB3D9', '#4FD1C5'], ['#E35D8A', '#9B7BEA'], ['#6FCF7F', '#D9B45A'], ['#5E81AC', '#88C0D0'], ['#FFD400', '#00E5FF'],
  ['#C98A2B', '#7A9A4A'], ['#38E1B0', '#7B8CFF'], ['#F48FB1', '#B79CF5'], ['#EDEDED', '#8A8A8A']
];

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
  ok: v => COLOR_RE.test(v), warn: v => COLOR_RE.test(v), bad: v => COLOR_RE.test(v),
  bgFx: v => v in BG_FX, bgC1: v => COLOR_RE.test(v), bgC2: v => COLOR_RE.test(v), bgAngle: numIn(0, 360), bgAmt: numIn(0, 1),
  density: numIn(.7, 1.4), scale: numIn(.8, 1.3), borderW: numIn(0, 3), surfAlpha: numIn(.3, 1),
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

// Узоры фона. Строятся из проверенных цветов, поэтому безопасны.
export const BG_FX = { preset: 'Как в шаблоне', solid: 'Однотонный', gradient: 'Градиент', glow: 'Свечение', aurora: 'Сияние', grid: 'Сетка', dots: 'Точки', lines: 'Линии' };
export function rgb(c) {
  let m = /^#([0-9a-f]{3})$/i.exec(c || '');
  if (m) return m[1].split('').map(x => parseInt(x + x, 16));
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(c || '');
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c || '');
  return m ? [+m[1], +m[2], +m[3]].map(x => Math.max(0, Math.min(255, Math.round(x)))) : null;
}
export const toHex = (c, fb = '#000000') => { const v = rgb(c); return v ? '#' + v.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase() : fb; };
const rgba = (c, a) => { const v = rgb(c); return v ? `rgba(${v[0]},${v[1]},${v[2]},${+a.toFixed(3)})` : c; };
export function luminance(c) { const v = rgb(c); if (!v) return 0; const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(v[0]) + .7152 * f(v[1]) + .0722 * f(v[2]); }
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

export function buildBg(fx, c1, c2, angle = 135, amt = .35) {
  const a = rgba(c1, amt), b = rgba(c2, amt), soft = rgba(c1, Math.min(1, amt * .5));
  switch (fx) {
    case 'solid': return 'none';
    case 'gradient': return `linear-gradient(${angle}deg,${a} 0%,${b} 100%)`;
    case 'glow': return `radial-gradient(900px 560px at 85% -10%,${a} 0%,transparent 60%),radial-gradient(800px 500px at -10% 110%,${b} 0%,transparent 55%)`;
    case 'aurora': return `radial-gradient(700px 420px at 20% -5%,${a} 0%,transparent 60%),radial-gradient(700px 420px at 78% 0%,${b} 0%,transparent 60%),radial-gradient(600px 400px at 50% 110%,${soft} 0%,transparent 60%)`;
    case 'grid': return `linear-gradient(${soft} 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,${soft} 1px,transparent 1px) 0 0/28px 28px`;
    case 'dots': return `radial-gradient(${a} 1.3px,transparent 1.8px) 0 0/18px 18px`;
    case 'lines': return `repeating-linear-gradient(${angle}deg,${soft} 0 1px,transparent 1px 14px)`;
    default: return null;
  }
}

// Итоговые токены темы: шаблон + ручные изменения пользователя (только допустимые).
// Тёмная или светлая схема определяется по яркости фона, если фон изменён вручную.
export function tokens(theme) {
  const p = PRESETS[theme && theme.preset] || PRESETS.cinematic, o = sanitizeOverrides(theme && theme.overrides);
  const t = { density: 1, scale: 1, borderW: 1, surfAlpha: 1, ...p.t, ...o };
  t.dark = o.bg && rgb(o.bg) ? luminance(o.bg) < .4 : p.dark;
  if (o.bgFx && o.bgFx !== 'preset') t.bg2 = buildBg(o.bgFx, o.bgC1 || t.accent, o.bgC2 || t.accent2 || t.accent, o.bgAngle ?? 135, o.bgAmt ?? .35);
  return t;
}

// Палитра из одного акцента: фон, карточки, обводка и текст в тон акценту.
function hsl(c) { const v = rgb(c) || [128, 128, 128]; const [r, g, b] = v.map(x => x / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l]; const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; }
function fromHsl(h, s, l) { h = ((h % 360) + 360) % 360; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return toHex(`rgb(${Math.round(f(0) * 255)},${Math.round(f(8) * 255)},${Math.round(f(4) * 255)})`); }
export function derivePalette(accent, dark) {
  const [h] = hsl(accent);
  const c = dark
    ? { bg: fromHsl(h, .28, .05), surface: fromHsl(h, .22, .09), surface2: fromHsl(h, .2, .13), border: fromHsl(h, .18, .21), text: fromHsl(h, .25, .95), muted: fromHsl(h, .12, .63) }
    : { bg: fromHsl(h, .35, .97), surface: '#FFFFFF', surface2: fromHsl(h, .35, .94), border: fromHsl(h, .22, .86), text: fromHsl(h, .3, .12), muted: fromHsl(h, .1, .42) };
  return { ...c, accent: toHex(accent), accent2: fromHsl(h + 40, Math.max(.45, hsl(accent)[1]), dark ? .62 : .48) };
}

// Код темы — чтобы поделиться оформлением или перенести его. При чтении всё проверяется заново.
export const themeCode = th => JSON.stringify({ wa: 'theme', preset: th.preset, overrides: sanitizeOverrides(th.overrides) });
export function readThemeCode(text) {
  const s = String(text || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  let o; try { o = JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || !(o.preset in PRESETS)) return null;
  return { preset: o.preset, overrides: sanitizeOverrides(o.overrides) };
}

const onColor = c => luminance(c) > .4 ? '#111' : '#fff';

export function applyTheme(theme) {
  const t = tokens(theme), r = document.documentElement.style;
  const set = (k, v) => r.setProperty('--' + k, v);
  const surf = c => t.surfAlpha < 1 && rgb(c) ? rgba(c, t.surfAlpha) : c;
  set('bg', t.bg); set('bg2', t.bg2 || 'none'); set('surface', surf(t.surface)); set('surface2', surf(t.surface2)); set('border', t.border);
  set('text', t.text); set('muted', t.muted); set('accent', t.accent); set('accent2', t.accent2 || t.accent);
  ['ok', 'warn', 'bad'].forEach(k => { if (t[k]) set(k, t[k]); else r.removeProperty('--' + k); });
  set('accent-soft', rgba(t.accent, t.dark ? .16 : .1)); set('on-accent', onColor(t.accent));
  set('radius', t.radius + 'px'); set('radius-sm', Math.max(3, Math.round(t.radius * .6)) + 'px');
  set('shadow', t.shadow); set('blur', t.blur ? `blur(${t.blur}px) saturate(1.3)` : 'none');
  set('font', FONTS[t.font] || FONTS.sans); set('font-head', FONTS[t.headFont] || FONTS.sans);
  set('head-weight', t.headWeight); set('head-spacing', t.headSpacing); set('head-case', t.headCase);
  set('motion', t.motion); set('dur', Math.round(260 * (t.motion || 0)) + 'ms');
  set('glow', t.glow ? `0 0 18px ${rgba(t.accent, .55)}` : 'none'); set('stroke', t.stroke);
  set('dens', t.density); set('scale', t.scale); set('bw', t.borderW + 'px');
  document.documentElement.dataset.mode = t.dark ? 'dark' : 'light';
  document.documentElement.dataset.motion = t.motion ? 'on' : 'off';
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = rgb(t.bg) ? toHex(t.bg) : '#000000';
}
