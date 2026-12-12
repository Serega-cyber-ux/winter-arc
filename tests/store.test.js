import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, normalize, emptyConfig, restore, restoreClashes, FORMAT } from '../js/store.js';
import { sanitizeOverrides, tokens } from '../js/themes.js';
import { fresh } from './helpers.js';

const raw = extra => ({ ...emptyConfig(), ...extra, format: FORMAT });

test('normalize: лимит задач 0 и запас 0 сохраняются', () => {
  const c = normalize(raw({ settings: { maxTaskHours: 0, bufferMin: 0, overloadHours: 10 } }));
  assert.equal(c.settings.maxTaskHours, 0);
  assert.equal(c.settings.bufferMin, 0);
});

test('normalize: пустые и мусорные значения заменяются значениями по умолчанию, большие обрезаются', () => {
  const d = emptyConfig().settings;
  const c = normalize(raw({ settings: { maxTaskHours: '', bufferMin: 'abc', overloadHours: 100 } }));
  assert.equal(c.settings.maxTaskHours, d.maxTaskHours);
  assert.equal(c.settings.bufferMin, d.bufferMin);
  assert.equal(c.settings.overloadHours, 24);
});

test('normalize: из темы выбрасываются url() и неизвестные ключи', () => {
  const c = normalize(raw({ theme: { preset: 'luxury', overrides: {
    bg2: 'url(https://evil.example/pixel.png)', bg: 'url(x)', shadow: 'image-set("a.png" 1x)',
    accent: '#D4AF37', radius: 12, font: 'serif', motion: 0, evil: 'x', headCase: 'uppercase'
  } } }));
  assert.deepEqual(c.theme.overrides, { accent: '#D4AF37', radius: 12, font: 'serif', motion: 0, headCase: 'uppercase' });
});

test('sanitizeOverrides: допустимые CSS-значения проходят', () => {
  const o = sanitizeOverrides({ shadow: '0 24px 60px -20px rgba(0,0,0,.9)', bg2: 'radial-gradient(900px 500px at 50% -20%,#2a2213 0%,transparent 60%)', surface: 'rgba(255,255,255,.07)', headSpacing: '.04em' });
  assert.equal(Object.keys(o).length, 4);
});

test('sanitizeOverrides: опасное и неверного типа отбрасывается', () => {
  assert.deepEqual(sanitizeOverrides({ bg2: 'linear-gradient(red,blue);background:url(x)', radius: '12', glow: 5, font: 'comic', shadow: 'var(--x)' }), {});
  assert.deepEqual(sanitizeOverrides(null), {});
  assert.deepEqual(sanitizeOverrides(['#fff']), {});
});

test('tokens не пропускает опасные значения даже из несохранённой темы', () => {
  const t = tokens({ preset: 'minimal', overrides: { bg2: 'url(https://evil.example/x)' } });
  assert.equal(t.bg2, 'none');
});

test('restore add: совпадающий id не перезаписывает существующую конфигурацию', () => {
  fresh(); const mine = S.cfg; mine.meta.name = 'Моя'; S.root.list = [{ id: mine.meta.id, name: 'Моя', updated: 1 }];
  const other = normalize(JSON.parse(JSON.stringify(mine))); other.meta.name = 'Чужая'; other.goals.push({ id: 'g', title: 'x', cat: 'other', horizon: 'month', due: '', priority: 2, steps: [], progress: 0, note: '' });
  const res = { list: [other], active: other.meta.id };
  assert.equal(restoreClashes(res), 1);
  const r = restore(res, 'add');
  assert.deepEqual(r, { n: 1, copies: 1 });
  assert.equal(S.root.list.length, 2);
  assert.notEqual(S.cfg.meta.id, mine.meta.id);
  assert.match(S.cfg.meta.name, /из копии/);
});

test('restore add: новые id добавляются без пометок', () => {
  fresh(); S.root.list = [{ id: S.cfg.meta.id, name: 'Моя', updated: 1 }];
  const other = emptyConfig('Новая');
  const r = restore({ list: [other], active: other.meta.id }, 'add');
  assert.deepEqual(r, { n: 1, copies: 0 });
  assert.equal(S.cfg.meta.name, 'Новая');
});
