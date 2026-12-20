// «Сведения об экране» в Персонализации: по одному скриншоту видно версию, режим запуска и где стоит нижняя панель.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
await import('./dom.js');
const { screenInfo, screenCard, APP_VERSION } = await import('../js/screeninfo.js');
const { viewLook } = await import('../js/sections.js');
const { fresh } = await import('./helpers.js');

test('версия приложения та же, что у кэша офлайн-режима', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, new RegExp(`const C = 'wa-pro-${APP_VERSION}'`));
});
test('сведения считаются и без браузерных размеров (ничего не падает)', () => {
  const rows = screenInfo();
  for (const k of ['Версия', 'Запуск', 'Экран', 'Окно', 'Отступы iPhone', 'Нижняя панель']) assert.ok(rows.some(r => r[0] === k), k);
  assert.match(rows.find(r => r[0] === 'Запуск')[1], /в браузере|с экрана «Домой»/);
});
test('блок есть в Персонализации, свёрнут и обновляется кнопкой', () => {
  fresh();
  const h = viewLook();
  assert.match(h, /<details[^>]*>\s*<summary>Сведения об экране/);
  assert.match(screenCard(), /data-a="scr-refresh"/);
});
