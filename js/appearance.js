// Оформление: шаблоны, свои цвета, узоры фона, шрифты, форма и плотность, свои темы и код темы.
// Все изменения — это «ручные изменения» поверх шаблона (theme.overrides); они проверяются в themes.js.
import { $, esc, uid, toast } from './util.js';
import { S, save } from './store.js';
import { FIRST_THEME, PRESETS, PALETTES, FONT_NAMES, FONTS, BG_FX, analyzeStyle, tokens, applyTheme, rgb, toHex, contrast, derivePalette, themeCode, readThemeCode, sanitizeOverrides } from './themes.js';
import { UI, on, sw, openModal } from './ui.js';
import { ic } from './icons.js';

const TABS = [['presets', 'Шаблоны'], ['colors', 'Цвета'], ['bg', 'Фон'], ['text', 'Текст'], ['shape', 'Форма и плотность'], ['mine', 'Мои темы']];
const COLOR_FIELDS = [['bg', 'Фон'], ['surface', 'Карточки'], ['surface2', 'Элементы'], ['border', 'Обводка'], ['text', 'Текст'], ['muted', 'Второстепенный текст'], ['accent', 'Акцент'], ['accent2', 'Второй акцент'], ['ok', 'Успех'], ['warn', 'Предупреждение'], ['bad', 'Ошибка']];
const STATUS = { dark: { ok: '#3DBE7A', warn: '#E8B04A', bad: '#E25563' }, light: { ok: '#1F9D5A', warn: '#B7801A', bad: '#C8323F' } };
const BG_KEYS = ['bgFx', 'bgC1', 'bgC2', 'bgAngle', 'bgAmt'];
const alphaOf = c => { const m = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/i.exec(c || ''); return m ? +m[1] : 1; };
const rgbaStr = (c, a) => { const v = rgb(c) || [0, 0, 0]; return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
const SHADOWS = t => [
  ['none', 'Без теней', 'none'],
  ['soft', 'Мягкие', '0 1px 2px rgba(0,0,0,.06),0 8px 24px -12px rgba(0,0,0,.2)'],
  ['medium', 'Средние', '0 12px 32px -16px rgba(0,0,0,.65)'],
  ['deep', 'Глубокие', '0 24px 60px -20px rgba(0,0,0,.9)'],
  ['color', 'Цветные', `0 14px 36px -14px ${rgbaStr(t.accent, .55)}`]
];

/* ---------- история изменений и свои темы ---------- */
const undo = [];
export function setTheme(th) {
  undo.push(JSON.stringify(S.cfg.theme)); if (undo.length > 30) undo.shift();
  S.cfg.theme = th; applyTheme(th); save();
}
const setOv = patch => {
  const o = { ...S.cfg.theme.overrides, ...patch };
  Object.keys(o).forEach(k => { if (o[k] === undefined) delete o[k]; });
  setTheme({ ...S.cfg.theme, overrides: sanitizeOverrides(o) }); UI.render();
};
const MY = 'wa3:mythemes';
function myThemes() {
  try {
    const a = JSON.parse(localStorage.getItem(MY) || '[]');
    return Array.isArray(a) ? a.filter(x => x && x.preset in PRESETS).slice(0, 40).map(x => ({ id: String(x.id || uid('th')).slice(0, 40), name: String(x.name || 'Тема').slice(0, 40), preset: x.preset, overrides: sanitizeOverrides(x.overrides) })) : [];
  } catch (e) { return []; }
}
const setMy = a => { try { localStorage.setItem(MY, JSON.stringify(a)); return true; } catch (e) { return false; } };

// Цвет карточки, каким его видит глаз: полупрозрачная карточка смешивается с фоном.
function seen(c, bg, extra = 1) {
  const a = alphaOf(c) * extra, x = rgb(c), b = rgb(bg) || [0, 0, 0];
  if (!x) return toHex(bg);
  return toHex(`rgb(${x.map((v, i) => Math.round(v * a + b[i] * (1 - a))).join(',')})`);
}
function contrastNote(t) {
  const surf = seen(t.surface, t.bg, t.surfAlpha), w = [];
  const ct = contrast(toHex(t.text), surf), cm = contrast(toHex(t.muted), surf), ca = contrast(toHex(t.accent), toHex(t.bg));
  if (ct < 4.5) w.push(`текст плохо читается на карточках (контраст ${ct.toFixed(1)}, нужно от 4.5)`);
  if (cm < 3) w.push(`второстепенный текст бледный (${cm.toFixed(1)}, нужно от 3)`);
  if (ca < 2) w.push('акцент почти не виден на фоне');
  return w.length ? `<div class="xs" style="margin-top:10px;color:var(--warn)">⚠ ${w.join('; ')}.</div>` : '';
}

/* ---------- элементы ---------- */
const chip = (act, v, label, on_, extra = '') => `<button type="button" class="chip ${on_ ? 'on' : ''}" data-a="${act}" data-v="${esc(String(v))}" ${extra}>${label}</button>`;
const range = (f, label, v, min, max, step, unit = '', div = 1) => `<label class="fl">${label}: <b>${v}${unit}</b></label><input type="range" class="rng" data-c="th-num" data-f="${f}" data-div="${div}" data-u="${unit}" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${label}">`;
const cfield = (f, label, v, own) => `<div class="cfield"><input type="color" data-c="th-color" data-f="${f}" value="${v}" aria-label="${label}"><span>${label}<small>${v}${own ? ' · своё' : ''}</small></span>${own ? `<button type="button" class="x" data-a="th-clear" data-v="${f}" title="Вернуть как в шаблоне" aria-label="Вернуть как в шаблоне">↺</button>` : ''}</div>`;
const segs = (f, list, cur, num) => `<div class="segs">${list.map(([v, n]) => chip('th-seg', v, n, String(cur) === String(v), `data-f="${f}"${num ? ' data-num="1"' : ''}`)).join('')}</div>`;
const fontSel = (f, cur) => `<select class="in" data-c="th-sel" data-f="${f}">${Object.entries(FONT_NAMES).map(([v, n]) => `<option value="${v}"${cur === v ? ' selected' : ''} style="font-family:${esc(FONTS[v])}">${n}</option>`).join('')}</select>`;
const bgCss = p => (p.t.bg2 && p.t.bg2 !== 'none' ? p.t.bg2 + ',' : '') + p.t.bg;

const preview = t => `<div class="tprev"><div class="card"><div class="row between"><h3>Пример оформления</h3><span class="tag ok">готово</span></div>
  <div style="margin:6px 0 10px">Обычный текст <span class="mu">и второстепенный</span></div><div class="bar"><i style="width:64%"></i></div>
  <div class="row wrap" style="margin-top:12px;gap:8px"><span class="btn sm p">Главная кнопка</span><span class="btn sm">Обычная</span><span class="chip on">выбрано</span><span class="tag warn">внимание</span><span class="tag bad">ошибка</span></div></div>${contrastNote(t)}</div>`;

/* ---------- быстрая смена темы: первый экран и «Что умеет приложение» ---------- */
const FIRST = { name: 'Серебряная ночь', get t() { return tokens(FIRST_THEME); }, dark: true }, QUICK = ['first', 'cinematic', 'light', 'aurora', 'sakura', 'forest'];
const themeOf = id => (id === 'first' ? { preset: FIRST_THEME.preset, overrides: { ...FIRST_THEME.overrides } } : { preset: id, overrides: {} });
const isFirst = th => themeCode(th) === themeCode(FIRST_THEME);
const curTheme = () => { const th = S.cfg.theme; return isFirst(th) ? 'first' : Object.keys(th.overrides).length ? '' : th.preset; };
const tcard = id => { const p = id === 'first' ? FIRST : PRESETS[id], t = p.t, v = curTheme() === id; return `<button type="button" class="tcard${v ? ' on' : ''}" data-a="theme-pick" data-v="${id}" aria-pressed="${v}" style="background:${id === 'first' ? `linear-gradient(165deg,#4A4947 0%,${t.bg} 75%)` : esc(bgCss({ t }))};color:${esc(t.text)};border-radius:${Math.min(t.radius, 18)}px"><div class="sw"><i style="background:${esc(t.surface2)}"></i><i style="background:${esc(t.accent)}"></i><i style="background:${esc(t.accent2)}"></i></div><b style="font-family:${esc(FONTS[t.headFont] || FONTS.sans)}">${esc(p.name)}</b></button>`; };
export function themeStrip() {
  const cur = curTheme(), L = !cur || QUICK.includes(cur) ? QUICK : [cur, ...QUICK];
  return `<div id="themes"><div class="row between"><div class="grow"><b>${ic('palette')} Тему можно поменять</b><div class="mu sm">Нажмите — изменится сразу.</div></div><button class="btn sm" data-a="theme-all">Все темы</button></div><div class="th-row">${L.map(tcard).join('')}</div></div>`;
}
const themeSheet = () => openModal(`<div class="card-h"><h2>Тема</h2><button class="ib" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><div class="mu sm" style="margin-bottom:12px">Нажмите — изменится сразу. Записи не затрагиваются.</div><div class="theme-grid" id="th-all">${['first', ...Object.keys(PRESETS)].map(tcard).join('')}</div><div class="acts"><button class="btn p" data-a="close">${ic('check')} Готово</button></div>`);
on({
  'theme-all': themeSheet,
  'theme-pick': el => {
    const id = el.dataset.v; if (id !== 'first' && !(id in PRESETS)) return;
    const row = $('.th-row'), x = row ? row.scrollLeft : 0;
    setTheme({ ...themeOf(id), description: S.cfg.theme.description }); UI.styleFound = ''; UI.render();
    document.querySelectorAll('#th-all .tcard').forEach(b => { const v = b.dataset.v === id; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); });
    const now = $('.th-row'); if (now) now.scrollLeft = x;
  }
});

/* ---------- вкладки ---------- */
function presetsTab(th) {
  const f = UI.themeFilter || 'all', list = Object.entries(PRESETS).filter(([, p]) => f === 'all' || (f === 'dark') === p.dark);
  return `<div class="segs" style="margin-bottom:10px">${[['all', 'Все'], ['dark', 'Тёмные'], ['light', 'Светлые']].map(([v, n]) => chip('th-filter', v, n, f === v)).join('')}<span class="mu xs" style="align-self:center">${list.length + (f === 'light' ? 0 : 1)} шаблонов</span></div>
  <div class="theme-grid">${f === 'light' ? '' : tcard('first')}${list.map(([id, p]) => `<button class="tcard ${th.preset === id && !isFirst(th) ? 'on' : ''}" data-a="s-preset" data-v="${id}" style="background:${esc(bgCss(p))};color:${esc(p.t.text)};border-radius:${Math.min(p.t.radius, 18)}px"><span class="dk">${p.dark ? '🌙' : '☀️'}</span><div class="sw"><i style="background:${esc(p.t.surface2)}"></i><i style="background:${esc(p.t.accent)}"></i><i style="background:${esc(p.t.accent2)}"></i></div><b style="font-family:${esc(FONTS[p.t.headFont] || FONTS.sans)}">${esc(p.name)}</b></button>`).join('')}</div>
  <div class="prev-sec"><label class="fl" for="s-desc" style="margin-top:0">Или опишите стиль словами</label><textarea class="in" id="s-desc" rows="3" placeholder="Например: светлый, спокойный, мятные акценты, округлый шрифт, без анимации">${esc(th.description)}</textarea>
  <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-a="s-desc">${ic('spark')} Подобрать по описанию</button><span class="mu xs">${UI.styleFound ? esc(UI.styleFound) : ''}</span></div></div>`;
}
function colorsTab(th, t) {
  const o = th.overrides, st = STATUS[t.dark ? 'dark' : 'light'];
  const acc = toHex(t.accent), acc2 = toHex(t.accent2);
  return `<b class="sm">Быстрые пары акцентов</b><div class="pals" style="margin:8px 0 14px">${PALETTES.map(([a, b], i) => `<button class="pal ${acc === a && acc2 === b ? 'on' : ''}" data-a="th-pal" data-v="${i}" aria-label="Пара цветов ${i + 1}"><i style="background:${a}"></i><i style="background:${b}"></i></button>`).join('')}</div>
  <b class="sm">Все цвета</b><div class="mu xs" style="margin:4px 0 8px">Нажмите на квадрат, чтобы выбрать любой цвет. ↺ — вернуть цвет шаблона.</div>
  <div class="cgrid">${COLOR_FIELDS.map(([k, n]) => cfield(k, n, toHex(t[k] || st[k]), k in o)).join('')}</div>
  <div class="prev-sec"><b class="sm">Палитра из акцента</b><div class="mu xs" style="margin:4px 0 8px">Подберёт фон, карточки, обводку и текст в тон текущему акценту.</div>
  <div class="row wrap" style="gap:8px"><button class="btn sm" data-a="th-derive" data-v="dark">🌙 Тёмная</button><button class="btn sm" data-a="th-derive" data-v="light">☀️ Светлая</button></div></div>`;
}
function bgTab(th, t) {
  const o = th.overrides, fx = o.bgFx || 'preset';
  const c1 = toHex(o.bgC1 || t.accent), c2 = toHex(o.bgC2 || t.accent2 || t.accent);
  const more = fx === 'preset' ? '<div class="mu xs">Используется фон выбранного шаблона.</div>'
    : fx === 'solid' ? '<div class="mu xs">Только цвет фона — его можно изменить во вкладке «Цвета».</div>'
    : `<div class="cgrid">${cfield('bgC1', 'Цвет 1', c1, 'bgC1' in o)}${cfield('bgC2', 'Цвет 2', c2, 'bgC2' in o)}</div>
      <div class="grid g2" style="margin-top:4px"><div>${range('bgAmt', 'Яркость узора', Math.round((o.bgAmt ?? .35) * 100), 5, 100, 5, '%', 100)}</div>${['gradient', 'lines'].includes(fx) ? `<div>${range('bgAngle', 'Угол', o.bgAngle ?? 135, 0, 360, 15, '°')}</div>` : ''}</div>`;
  return `<b class="sm">Узор фона</b><div class="segs" style="margin:8px 0 12px">${Object.entries(BG_FX).map(([v, n]) => chip('th-bgfx', v, n, fx === v)).join('')}</div>${more}
  <div class="mu xs" style="margin-top:10px">Цвет самого фона — во вкладке «Цвета». Эффект стекла — во вкладке «Форма и плотность».</div>`;
}
function textTab(th, t) {
  return `<div class="grid g2"><div><label class="fl">Шрифт текста</label>${fontSel('font', t.font)}</div><div><label class="fl">Шрифт заголовков</label>${fontSel('headFont', t.headFont)}</div></div>
  <div class="grid g2"><div>${range('headWeight', 'Жирность заголовков', t.headWeight, 300, 900, 100)}</div><div>${range('scale', 'Размер текста и элементов', Math.round(t.scale * 100), 80, 130, 5, '%', 100)}</div></div>
  <label class="fl">Расстояние между буквами в заголовках</label>${segs('headSpacing', [['-.02em', 'Плотно'], ['0', 'Обычно'], ['.04em', 'Шире'], ['.1em', 'Широко']], t.headSpacing)}
  <div class="grid g2"><div>${range('stroke', 'Толщина иконок', +(+t.stroke).toFixed(1), 1, 3, .2)}</div><div class="row" style="margin-top:30px"><label class="row sm">${sw('th-case', t.headCase === 'uppercase', 'th-case')} Заголовки заглавными</label></div></div>`;
}
function shapeTab(th, t) {
  const sh = SHADOWS(t), cur = (sh.find(x => x[2] === t.shadow) || [''])[0];
  return `<label class="fl" style="margin-top:0">Плотность</label>${segs('density', [[.8, 'Компактно'], [1, 'Обычно'], [1.25, 'Просторно']], t.density, true)}
  <div class="grid g2"><div>${range('radius', 'Скругление углов', t.radius, 0, 32, 1, 'px')}</div><div>${range('borderW', 'Толщина рамок', t.borderW, 0, 3, .5, 'px')}</div></div>
  <label class="fl">Тени</label><div class="segs">${sh.map(([id, n, v]) => chip('th-shadow', id, n, cur === id)).join('')}</div>
  <div class="grid g2"><div>${range('surfAlpha', 'Непрозрачность карточек', Math.round(t.surfAlpha * 100), 30, 100, 5, '%', 100)}</div><div>${range('blur', 'Размытие под карточками (стекло)', t.blur, 0, 30, 2, 'px')}</div></div>
  <div class="mu xs" style="margin-top:4px">Стекло заметно, когда карточки полупрозрачные, а у фона есть узор.</div>
  <label class="fl">Анимация</label>${segs('motion', [[0, 'Выключена'], [.6, 'Спокойная'], [1, 'Обычная'], [1.3, 'Живая']], [0, .6, 1, 1.3].find(v => Math.abs(t.motion - v) < .05) ?? '', true)}
  <div class="row wrap" style="margin-top:14px;gap:18px"><label class="row sm">${sw('th-glow', !!t.glow, 'th-glow')} Свечение акцентов</label></div>`;
}
function mineTab() {
  const list = myThemes();
  return `<div class="row wrap" style="gap:8px"><button class="btn sm p" data-a="th-save">${ic('check')} Сохранить текущую</button><button class="btn sm" data-a="th-copy">Скопировать код темы</button><button class="btn sm" data-a="th-paste">Вставить код темы</button></div>
  ${list.length ? `<div style="margin-top:10px">${list.map(x => { const tt = tokens(x); return `<div class="mytheme"><div class="sw"><i style="background:${esc(tt.bg)}"></i><i style="background:${esc(tt.surface)}"></i><i style="background:${esc(tt.accent)}"></i><i style="background:${esc(tt.accent2)}"></i></div><div class="grow"><b class="sm">${esc(x.name)}</b><div class="mu xs">на основе «${esc(PRESETS[x.preset].name)}»</div></div><button class="btn sm" data-a="th-my-apply" data-v="${esc(x.id)}">Применить</button><button class="ib" data-a="th-my-del" data-v="${esc(x.id)}" aria-label="Удалить">${ic('trash')}</button></div>`; }).join('')}</div>`
    : '<div class="mu sm" style="margin-top:10px">Своих тем пока нет. Настройте оформление и нажмите «Сохранить текущую».</div>'}
  <div class="mu xs" style="margin-top:8px">Свои темы хранятся на этом устройстве. Чтобы перенести тему на другое устройство или поделиться ей — скопируйте код темы и вставьте его там.</div>`;
}

export function appearanceCard() {
  const th = S.cfg.theme, t = tokens(th), tab = UI.themeTab || 'presets';
  const body = { presets: presetsTab, colors: colorsTab, bg: bgTab, text: textTab, shape: shapeTab, mine: mineTab }[tab] || presetsTab;
  return `<div class="ttabs">${TABS.map(([id, n]) => chip('th-tab', id, n, tab === id)).join('')}</div>${preview(t)}${body(th, t)}
  <div class="row wrap" style="margin-top:14px;gap:8px">${undo.length ? `<button class="btn sm" data-a="th-undo">${ic('undo')} Отменить</button>` : ''}<button class="btn sm" data-a="th-random">🎲 Случайная тема</button>${Object.keys(th.overrides).length ? `<button class="btn sm ghost" data-a="th-reset">Сбросить к шаблону</button>` : ''}</div>`;
}

/* ---------- действия ---------- */
const pick = a => a[Math.floor(Math.random() * a.length)];
on({
  'th-tab': el => { UI.themeTab = el.dataset.v; UI.render(); },
  'th-filter': el => { UI.themeFilter = el.dataset.v; UI.render(); },
  's-preset': el => { setTheme({ preset: el.dataset.v, overrides: {}, description: S.cfg.theme.description }); UI.styleFound = ''; UI.render(); },
  's-desc': () => {
    const text = $('#s-desc').value.trim(); if (!text) { toast('Опишите стиль словами.'); return; }
    const r = analyzeStyle(text);
    if (!r.preset && !Object.keys(r.overrides).length) { UI.styleFound = 'Не нашёл понятных признаков стиля. Попробуйте назвать цвет, настроение (тёмный, светлый, неон, роскошь, стекло), шрифт или анимацию.'; S.cfg.theme.description = text; save(); UI.render(); return; }
    setTheme({ preset: r.preset || S.cfg.theme.preset, overrides: r.overrides, description: text });
    UI.styleFound = 'Учтено: ' + [r.preset ? 'основа «' + PRESETS[r.preset].name + '»' : '', ...r.found.filter(f => !/^Основа/.test(f))].filter(Boolean).join(', ') + '.';
    UI.render();
  },
  'th-pal': el => { const p = PALETTES[+el.dataset.v]; if (p) setOv({ accent: p[0], accent2: p[1] }); },
  'th-clear': el => setOv({ [el.dataset.v]: undefined }),
  'th-derive': el => { const dark = el.dataset.v === 'dark', t = tokens(S.cfg.theme); setOv({ ...derivePalette(toHex(t.accent), dark), shadow: SHADOWS(t)[dark ? 2 : 1][2] }); toast(dark ? 'Тёмная палитра из акцента' : 'Светлая палитра из акцента', 'ok'); },
  'th-bgfx': el => { const v = el.dataset.v; if (v === 'preset') setOv(Object.fromEntries(BG_KEYS.map(k => [k, undefined]))); else setOv({ bgFx: v }); },
  'th-seg': el => setOv({ [el.dataset.f]: el.dataset.num ? +el.dataset.v : el.dataset.v }),
  'th-shadow': el => { const s = SHADOWS(tokens(S.cfg.theme)).find(x => x[0] === el.dataset.v); if (s) setOv({ shadow: s[2] }); },
  'th-reset': () => { setTheme({ ...S.cfg.theme, overrides: {} }); UI.render(); },
  'th-undo': () => { const prev = undo.pop(); if (!prev) return; S.cfg.theme = JSON.parse(prev); applyTheme(S.cfg.theme); save(); UI.render(); },
  'th-random': () => {
    const id = pick(Object.keys(PRESETS)), p = PRESETS[id], ov = {};
    if (Math.random() < .6) { const ok = PALETTES.filter(([a]) => contrast(a, p.t.bg) >= 3); if (ok.length) { const [a, b] = pick(ok); ov.accent = a; ov.accent2 = b; } }
    if (Math.random() < .5) { ov.bgFx = pick(['glow', 'aurora', 'grid', 'dots', 'gradient']); ov.bgAmt = .25; }
    setTheme({ preset: id, overrides: ov, description: S.cfg.theme.description }); toast(`Шаблон «${p.name}»${ov.accent ? ' с другими акцентами' : ''}`); UI.render();
  },
  'th-save': () => {
    const n = window.prompt('Название темы', 'Моя тема'); if (n === null) return;
    const list = myThemes(); if (list.length >= 40) { toast('Можно сохранить до 40 тем. Удалите лишние.', 'bad'); return; }
    list.unshift({ id: uid('th'), name: n.trim().slice(0, 40) || 'Моя тема', preset: S.cfg.theme.preset, overrides: sanitizeOverrides(S.cfg.theme.overrides) });
    if (!setMy(list)) { toast('Браузер не разрешил сохранить тему.', 'bad'); return; }
    toast('Тема сохранена', 'ok'); UI.render();
  },
  'th-my-apply': el => { const x = myThemes().find(t => t.id === el.dataset.v); if (!x) return; setTheme({ preset: x.preset, overrides: x.overrides, description: S.cfg.theme.description }); toast(`Тема «${x.name}»`, 'ok'); UI.render(); },
  'th-my-del': el => { const list = myThemes(), x = list.find(t => t.id === el.dataset.v); if (!x || !window.confirm(`Удалить тему «${x.name}»?`)) return; setMy(list.filter(t => t !== x)); UI.render(); },
  'th-copy': async () => {
    const code = themeCode(S.cfg.theme);
    try { await navigator.clipboard.writeText(code); toast('Код темы скопирован', 'ok'); } catch (e) { window.prompt('Скопируйте код темы:', code); }
  },
  'th-paste': () => {
    const s = window.prompt('Вставьте код темы:'); if (!s) return;
    const th = readThemeCode(s); if (!th) { toast('Не похоже на код темы.', 'bad'); return; }
    setTheme({ ...th, description: S.cfg.theme.description }); toast('Тема применена', 'ok'); UI.render();
  }
});

export const THCHANGES = {
  'th-color': el => setOv({ [el.dataset.f]: el.value.toUpperCase() }),
  'th-num': el => setOv({ [el.dataset.f]: +el.value / (+el.dataset.div || 1) }),
  'th-sel': el => setOv({ [el.dataset.f]: el.value }),
  'th-glow': el => setOv({ glow: el.checked ? 1 : 0 }),
  'th-case': el => setOv({ headCase: el.checked ? 'uppercase' : 'none' })
};

// Значение ползунка обновляется, пока его двигают.
if (typeof document !== 'undefined') document.addEventListener('input', e => {
  const r = e.target; if (!r.classList || !r.classList.contains('rng')) return;
  const b = r.previousElementSibling && r.previousElementSibling.querySelector('b'); if (b) b.textContent = r.value + (r.dataset.u || '');
});
