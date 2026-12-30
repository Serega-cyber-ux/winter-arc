import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S } = await import('../js/store.js'), T = await import('../js/tour.js'), { ACTIONS, UI } = await import('../js/ui.js'), { viewHome } = await import('../js/views.js');
const P = await import('../js/place.js'), { understand } = await import('../js/placetalk.js'), { fresh, sched, dayKey } = await import('./helpers.js');
const act = a => ACTIONS[a]({ dataset: {} });
const ready = () => { const c = fresh(); c.profile.tips.push('start'); UI.render = () => {}; UI.day = dayKey(0); T.endTour(); return c; };

test('пример на третьем экране — то, что ответит настоящий помощник', () => {
  const c = fresh({ dayStart: '07:00', dayEnd: '23:00', bufferMin: 10, overloadHours: 11 }); c.schedule = [sched('Работа', ...T.EX.work, { type: 'busy', days: [1, 2, 3, 4, 5] })];
  const q = understand(T.EX.ask), o = P.findPlaces(q).options[0]; assert.equal(q.title, T.EX.title); assert.deepEqual([o.days, o.start, o.end], [T.EX.days, T.EX.start, T.EX.end]); assert.ok(q.why.includes(T.EX.why));
});
test('три экрана по порядку; записи не меняются', () => {
  const c = ready(), was = JSON.stringify(c); assert.doesNotMatch(viewHome(), /id="tour"/, 'само тем, кто уже пользуется, не показывается'); T.startTour();
  for (let i = 1; i <= 3; i++) { assert.match(viewHome(), new RegExp(`Знакомство: ${i} из 3`)); assert.doesNotMatch(T.tourCard(), /tour-next|tour-place/); act('tour-do'); if (i < 3) act('tour-next'); }
  assert.match(T.tourCard(), /data-a="tour-place"/); act('tour-end'); assert.equal(T.tourStep(), 0); assert.equal(JSON.stringify(c), was);
});
test('помощник убран — кнопки к нему нет; в другом профиле знакомство не всплывает', () => {
  const c = ready(); T.startTour(); act('tour-next'); act('tour-next'); act('tour-do'); c.features.place = false; assert.doesNotMatch(T.tourCard(), /tour-place/); assert.match(T.tourCard(), /На главную/);
  fresh(); S.cfg.meta.id = 'other'; assert.equal(T.tourStep(), 0);
});
