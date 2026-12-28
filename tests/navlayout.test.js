// Нижняя панель вкладок и боковое меню на телефоне стоят на месте.
// На iPhone прокрутка всей страницы двигает fixed-элементы («отскок», панель Safari, клавиатура),
// поэтому на телефоне прокручивается только область содержимого (#main), а навигация стоит отдельно.
// Положение в браузере при прокрутке и повороте проверяет tests/e2e/nav.cjs (npm run e2e).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// Блок @media с вложенными скобками.
function media(cond) {
  const out = []; let i = 0;
  while ((i = css.indexOf('@media ' + cond, i)) >= 0) {
    let j = css.indexOf('{', i) + 1, d = 1; const s = j;
    while (d && j < css.length) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++; }
    out.push(css.slice(s, j - 1)); i = j;
  }
  return out.join('\n');
}
const rule = (src, sel) => { const m = [...src.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(x => x[1].split(',').map(s => s.trim()).includes(sel)); return m.map(x => x[2]).join(';'); };
const MOBILE = media('(max-width:900px),(max-height:500px) and (orientation:landscape) and (max-width:1100px)');

test('на телефоне прокручивается только область содержимого', () => {
  assert.ok(MOBILE, 'есть общий блок для телефона (вертикально и горизонтально)');
  assert.match(rule(MOBILE, 'html'), /overflow:hidden/, 'страница целиком не прокручивается');
  assert.match(rule(MOBILE, 'body'), /overflow:hidden/);
  assert.match(rule(MOBILE, 'main'), /overflow-y:auto/, 'прокручивается #main');
  assert.match(rule(MOBILE, 'main'), /overscroll-behavior-y:contain/, '«отскок» не уводит страницу');
});
test('нижняя панель — отдельная строка под содержимым, а не fixed поверх прокручиваемой страницы', () => {
  const tb = rule(media('(max-width:900px)'), '.tabbar');
  assert.match(tb, /position:relative|position:static/);
  assert.doesNotMatch(tb, /position:fixed/);
  assert.match(tb, /env\(safe-area-inset-bottom/, 'не заходит под полоску «домой»');
});
test('у предков навигации нет свойств, которые привязывают fixed к родителю', () => {
  const BAD = /(?:^|;)\s*(transform|filter|backdrop-filter|perspective|contain|will-change)\s*:/;
  for (const sel of ['html', 'body', '.app', ':root']) for (const r of [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]) {
    if (!r[1].split(',').map(s => s.trim()).includes(sel)) continue;
    assert.doesNotMatch(r[2], BAD, `${sel}: ${r[2]}`);
  }
});
test('после закрытия окна и клавиатуры страница возвращается на место', async () => {
  const src = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
  assert.match(src, /export const scroller/, 'общая функция: что прокручивается — #main или страница');
  assert.match(src, /scrollTo\(0, 0\)/, 'сброс сдвига страницы после клавиатуры');
});

// iPhone, приложение с экрана «Домой»: после клавиатуры или системного окна (window.prompt — «Название темы»,
// «Вставьте код темы») iOS может оставить видимую область короче экрана — страница высотой 100% от неё
// укорачивается, и под нижней панелью остаётся пустая полоса. Высота страницы — весь экран (lvh), а не 100%.
test('приложение с экрана «Домой»: высота страницы — весь экран, полоса под панелью не появляется', async () => {
  const pwa = rule(MOBILE, 'html.pwa body');
  assert.match(pwa, /height:var\(--pageh,100lvh\)/, 'страница — сколько видно на самом деле, а до замера — весь экран');
  assert.match(pwa, /bottom:auto/, 'нижний край не привязан к видимой области');
  const ui = readFileSync(new URL('../js/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /navigator\.standalone/, 'iPhone: приложение с экрана «Домой» распознаётся');
  assert.match(ui, /display-mode: ?standalone/);
  assert.match(ui, /classList\.(add|toggle)\('pwa'/);
});
