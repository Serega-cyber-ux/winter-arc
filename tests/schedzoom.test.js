// Расписание: щипок двумя пальцами увеличивает только сетку (не страницу), точка под пальцами остаётся на месте.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, sched } = await import('./helpers.js');
const { UI } = await import('../js/ui.js');
const Z = await import('../js/weekzoom.js');
const V = await import('../js/views.js');

test('масштаб: от 1 до одного дня во весь экран; высота растёт медленнее ширины', () => {
  assert.equal(Z.clampZoom(.4, 7), 1); assert.equal(Z.clampZoom(99, 7), 7); assert.equal(Z.clampZoom(99, 3), 3); assert.equal(Z.clampZoom(99, 1), 2);
  assert.equal(Z.vScale(1), 1); assert.ok(Z.vScale(3) > 1.4 && Z.vScale(3) < 3);
});

test('точка под пальцами остаётся на месте', () => {
  // закреплённая часть (часы) 30, содержимое 400 → 800; палец в 230 от края, прокрутки не было
  const s = Z.anchor({ pos: 230, scroll: 0, fixed: 30, size: 400 }, 800);
  assert.equal(s, 200); assert.equal((230 + s - 30) / 800, (230 - 30) / 400);
  assert.equal(Z.anchor({ pos: 100, scroll: 0, fixed: 30, size: 400 }, 400), 0);
});

test('неделя на телефоне: сетка — в своём окне; при приближении у трёх дел рядом видны время и название', () => {
  globalThis.innerWidth = 430; globalThis.matchMedia = q => ({ matches: /max-width/.test(q) });
  const c = fresh(); ['Гуляние', 'Конспект', 'Уроки'].forEach(t => c.schedule.push(sched(t, '09:00', '11:00')));
  localStorage.setItem('wa3:sched-n:narrow', '7'); UI.wz = {};
  const h = V.viewSchedule(); assert.match(h, /id="wscroll"/); assert.match(h, /data-a="wk-zoom"/);
  assert.doesNotMatch(h, /<i>09:00<\/i>/, 'в узкой колонке — только название');
  UI.wz = { 7: 5 }; assert.match(V.viewSchedule(), /<i>09:00<\/i>Конспект/); UI.wz = {};
});
