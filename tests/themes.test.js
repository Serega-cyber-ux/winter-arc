import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, PALETTES, FONT_NAMES, FONTS, sanitizeOverrides, tokens, buildBg, BG_FX, toHex, rgb, contrast, derivePalette, themeCode, readThemeCode } from '../js/themes.js';

test('все шаблоны целиком проходят проверку и имеют шрифты из списка', () => {
  const ids = Object.keys(PRESETS);
  assert.ok(ids.length >= 25, 'шаблонов: ' + ids.length);
  assert.ok(ids.some(id => !PRESETS[id].dark) && ids.some(id => PRESETS[id].dark));
  for (const id of ids) {
    const t = PRESETS[id].t;
    assert.deepEqual(Object.keys(sanitizeOverrides(t)).sort(), Object.keys(t).sort(), id);
    assert.ok(t.font in FONTS && t.headFont in FONTS, id);
  }
  assert.deepEqual(Object.keys(FONT_NAMES).sort(), Object.keys(FONTS).sort());
});

test('светлые шаблоны и пары акцентов читаемы', () => {
  for (const [id, p] of Object.entries(PRESETS)) {
    if (/rgba/.test(p.t.surface)) continue; // стекло: карточка смешивается с фоном
    assert.ok(contrast(p.t.text, p.t.surface) >= 7, id + ' текст');
    assert.ok(contrast(p.t.muted, p.t.surface) >= 3, id + ' второстепенный');
  }
  PALETTES.forEach(([a, b]) => { assert.match(a, /^#[0-9A-F]{6}$/); assert.match(b, /^#[0-9A-F]{6}$/); });
});

test('новые ручные настройки: допустимые проходят, остальное отбрасывается', () => {
  const ok = { ok: '#00FF00', warn: '#FFAA00', bad: '#FF0000', bgFx: 'grid', bgC1: '#123456', bgC2: 'rgba(1,2,3,.5)', bgAngle: 90, bgAmt: .4, density: 1.25, scale: 1.1, borderW: 0, surfAlpha: .6, font: 'hand', headFont: 'elegant' };
  assert.deepEqual(sanitizeOverrides(ok), ok);
  assert.deepEqual(sanitizeOverrides({ bgFx: 'url', bgAmt: 2, density: 3, scale: '1', borderW: -1, surfAlpha: .1, bgC1: 'red;x', font: 'papyrus' }), {});
});

test('узор фона строится из цветов и не содержит ничего опасного', () => {
  for (const fx of Object.keys(BG_FX)) {
    const v = buildBg(fx, '#FF0000', '#0000FF', 45, .5);
    if (fx === 'preset') { assert.equal(v, null); continue; }
    assert.ok(Object.keys(sanitizeOverrides({ bg2: v })).length === 1, fx + ': ' + v);
  }
  const t = tokens({ preset: 'minimal', overrides: { bgFx: 'gradient', bgAngle: 90 } });
  assert.match(t.bg2, /^linear-gradient\(90deg,rgba\(237,237,237,0\.35\)/);
  assert.equal(tokens({ preset: 'cyber', overrides: { bgFx: 'preset' } }).bg2, PRESETS.cyber.t.bg2);
});

test('схема (тёмная/светлая) следует за цветом фона', () => {
  assert.equal(tokens({ preset: 'cinematic', overrides: {} }).dark, true);
  assert.equal(tokens({ preset: 'cinematic', overrides: { bg: '#FAFAFA' } }).dark, false);
  assert.equal(tokens({ preset: 'light', overrides: { bg: '#101010' } }).dark, true);
});

test('цвета: разбор, перевод в hex и контраст', () => {
  assert.deepEqual(rgb('#abc'), [170, 187, 204]);
  assert.deepEqual(rgb('rgba(255,255,255,.07)'), [255, 255, 255]);
  assert.equal(toHex('rgb(1,2,3)'), '#010203');
  assert.equal(toHex('мусор', '#123456'), '#123456');
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
});

test('палитра из акцента: читаемый текст в тёмном и светлом варианте', () => {
  for (const acc of ['#E0414F', '#4F8CFF', '#1FAF7A', '#F2C94C']) {
    for (const dark of [true, false]) {
      const p = derivePalette(acc, dark);
      Object.values(p).forEach(c => assert.match(c, /^#[0-9A-F]{6}$/));
      assert.ok(contrast(p.text, p.surface) >= 7, acc + (dark ? ' тёмная' : ' светлая'));
      assert.ok(contrast(p.muted, p.surface) >= 3);
      assert.equal(tokens({ preset: 'cinematic', overrides: p }).dark, dark);
    }
  }
});

test('код темы: туда и обратно; чужое и опасное не проходит', () => {
  const th = { preset: 'sakura', overrides: { accent: '#112233', density: .8, bgFx: 'dots' } };
  assert.deepEqual(readThemeCode('Вот моя тема: ' + themeCode(th) + ' 🙂'), th);
  assert.deepEqual(readThemeCode(JSON.stringify({ preset: 'luxury', overrides: { bg2: 'url(https://evil.example/x)', radius: 6 } })), { preset: 'luxury', overrides: { radius: 6 } });
  assert.equal(readThemeCode('{"preset":"nope"}'), null);
  assert.equal(readThemeCode('не код'), null);
  assert.equal(readThemeCode('{oops}'), null);
});
