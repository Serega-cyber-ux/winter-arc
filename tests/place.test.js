import test from 'node:test';
import assert from 'node:assert/strict';
import './dom.js';
const { S } = await import('../js/store.js');
const P = await import('../js/place.js'), { setTrip } = await import('../js/trip.js'), { setDayOff } = await import('../js/schedule.js');
const { mins, parseKey, key, addDays, today } = await import('../js/util.js');
const { fresh, sched, dayKey, ALL } = await import('./helpers.js');
const base = { dayStart: '07:00', dayEnd: '23:00', bufferMin: 10, overloadHours: 11 };
const ask = o => ({ title: 'Английский', min: 45, times: 3, part: '', level: 'mid', until: '', ...o });
const free = (r, c) => r.options.forEach(o => { // ни один вариант не пересекается с делами
  for (let i = 1; i <= 28; i++) { const d = addDays(today(), i); if (!o.days.includes(d.getDay())) continue;
    c.schedule.filter(x => x.days.includes(d.getDay())).concat(c.events.filter(e => e.date === key(d))).forEach(x => assert.ok(mins(o.end) <= mins(x.start) || mins(o.start) >= mins(x.end) || mins(x.end) < mins(x.start), `${o.start} и ${x.title}`)); } });

test('пустая неделя: три разных варианта, день отдыха между занятиями, последний час дня свободен', () => {
  fresh(base); const r = P.findPlaces(ask()); assert.equal(r.options.length, 3); assert.equal(new Set(r.options.map(o => o.start)).size, 3);
  r.options.forEach(o => { assert.equal(o.days.length, 3); assert.ok(mins(o.end) <= mins('22:00') && mins(o.start) >= mins('07:00')); });
  const d = r.options[0].days; assert.ok(!d.some(x => d.includes((x + 1) % 7)), 'дни не подряд');
});
test('не ставит поверх дел; после долгой работы оставляет час', () => {
  const c = fresh(base); c.schedule = [sched('Работа', '09:00', '18:00', { type: 'busy', days: [1, 2, 3, 4, 5] })]; c.events = [{ ...sched('Врач', '19:00', '20:00'), date: dayKey(9), days: undefined }];
  const r = P.findPlaces(ask({ part: 'eve', times: 5 })); assert.ok(r.options.length); free(r, c);
  r.options.forEach(o => { if (o.days.some(d => d > 0 && d < 6)) assert.ok(mins(o.start) >= mins('19:00') || mins(o.end) <= mins('09:00'), o.start); });
  assert.ok(mins(r.options[0].start) >= mins('17:00'), 'просили вечером');
});
test('сон через полночь занимает утро', () => {
  const c = fresh({ ...base, dayStart: '00:00' }); c.schedule = [sched('Сон', '23:00', '08:00', { type: 'rest' })];
  P.findPlaces(ask({ part: 'am' })).options.forEach(o => assert.ok(mins(o.start) >= mins('08:00'), o.start));
});
test('мало места: честно предлагает короче или реже, а не молчит', () => {
  const c = fresh(base); c.schedule = [sched('Смена', '07:00', '20:20', { type: 'busy', days: ALL })]; c.settings.overloadHours = 24;
  const r = P.findPlaces(ask({ min: 60 })); assert.equal(r.options.length, 0); assert.ok(r.less && r.less.min < 60); assert.ok(P.findPlaces(r.less).options.length);
  c.schedule[0].end = '22:50'; const none = P.findPlaces(ask()); assert.equal(none.options.length, 0); assert.equal(none.less, null);
  c.schedule = [sched('Смена', '07:00', '22:50', { type: 'busy', days: [1, 2, 3, 4, 5] })]; const rare = P.findPlaces(ask({ times: 5 })); assert.equal(rare.less.times, 2); assert.equal(rare.less.min, 45);
});
test('перегруженные дни обходит', () => {
  const c = fresh(base); c.schedule = [sched('Смена', '08:00', '19:00', { type: 'busy', days: [1, 2, 3] })];
  P.findPlaces(ask({ times: 3 })).options.forEach(o => assert.ok(!o.days.some(d => [1, 2, 3].includes(d)), String(o.days)));
});
test('отпуск с полным отдыхом не мешает подбору, срок ограничивает дни', () => {
  const c = fresh(base); setTrip(null, dayKey(1), dayKey(7)); assert.ok(P.findPlaces(ask()).options.length);
  for (let i = 1; i <= 28; i++) setDayOff(dayKey(i), 'rest'); const r = P.findPlaces(ask()); assert.equal(r.options.length, 0); assert.equal(r.why, 'off');
  fresh(base); const two = P.findPlaces(ask({ until: dayKey(2), times: 2 })); assert.ok(two.options.length); two.options.forEach(o => o.days.forEach(d => assert.ok([1, 2].some(n => parseKey(dayKey(n)).getDay() === d))));
  assert.equal(c.schedule.length, 0, 'подбор ничего не меняет');
});
test('«Посоветуй»: чем длиннее занятие и плотнее неделя, тем реже', () => {
  const c = fresh(base), n = min => P.findPlaces(ask({ min, times: 0 })).options[0].days.length;
  assert.ok(n(15) > n(45) && n(45) > n(90)); const was = n(45); c.schedule = [sched('Работа', '09:00', '18:00', { type: 'busy', days: [1, 2, 3, 4, 5] })]; assert.ok(n(45) < was);
});
test('объяснение: числа из расписания, названия дел', () => {
  const c = fresh(base); c.schedule = [sched('Работа', '09:00', '18:00', { type: 'busy', days: ALL })]; const o = P.findPlaces(ask({ part: 'eve' })).options[0], t = P.reasons(o, ask()).join(' ');
  assert.match(t, /Свободно/); assert.match(t, /«Работа»/); assert.match(t, /2 ч 15 мин в неделю/);
});
test('поставить: дело с напоминанием, датами и категорией; отмена убирает только его', () => {
  const c = fresh(base); c.schedule = [sched('Работа', '09:00', '18:00')]; const a = ask({ until: dayKey(60) }), o = P.findPlaces(a).options[0], x = P.addPlace(a, o);
  assert.equal(c.schedule.length, 2); assert.equal(x.remind, 10); assert.equal(x.from, dayKey(1)); assert.equal(x.until, dayKey(60)); assert.equal(x.cat, 'study'); P.removePlace(x.id); assert.deepEqual(c.schedule.map(s => s.title), ['Работа']);
});
const U = (await import('../js/placetalk.js')).understand, pick = (o, ...f) => f.map(x => o[x]);
test('своими словами: что сказано, берётся как есть', () => {
  assert.deepEqual(pick(U('Хочу учить английский 3 раза в неделю по 45 минут вечером'), 'title', 'times', 'min', 'part'), ['Учить английский', 3, 45, 'eve']);
  assert.deepEqual(pick(U('бег по утрам полчаса два раза в неделю'), 'title', 'times', 'min', 'part'), ['Бег', 2, 30, 'am']);
  assert.deepEqual(pick(U('Гитара каждый день по 20 минут'), 'title', 'times', 'min'), ['Гитара', 7, 20]);
  assert.deepEqual(pick(U('программирование полтора часа по выходным'), 'title', 'min', 'times', 'only'), ['Программирование', 90, 2, [6, 0]]);
  assert.deepEqual(pick(U('йога вторник и четверг 1 ч 15 мин'), 'title', 'min', 'only'), ['Йога', 75, [2, 4]]);
  assert.equal(U('йога кроме пятницы').only.length, 6); assert.equal(U('шахматы раз в неделю на час').min, 60); assert.equal(U('шахматы раз в неделю на час').times, 1);
});
test('своими словами: усталость, срок, «не утром»', () => {
  const a = U('Хочу подтянуть английский до лета, после работы устаю'); assert.equal(a.title, 'Подтянуть английский'); assert.match(a.until, /-06-01$/); assert.notEqual(a.part, 'eve'); assert.ok(a.min <= 30); assert.match(a.why, /тяжело/); assert.ok(a.tips.length);
  assert.equal(U('медитация, только не утром').part, 'eve'); assert.equal(U('медитация не вечером').part, 'am'); assert.equal(U('курс маркетинга за 3 месяца').until, key(addDays(today(), 90)));
  assert.equal(U('В январе начать учить немецкий').title, 'Учить немецкий'); assert.equal(U('надо монтировать видео, вечером не могу').level, 'hard');
  assert.equal(U('читать книги до 2020-01-01').until, ''); assert.equal(U('').title, ''); assert.equal(U('хочу добавить 3 раза в неделю').title, '');
});
test('просьба голосом с лишними словами: занятие понято, расписание подбирается', () => {
  const c = fresh(base); c.schedule = [sched('Работа', '09:00', '18:00', { type: 'busy', days: [1, 2, 3, 4, 5] })];
  const q = U('Ну вот я хочу добавить какое-нибудь самообучение, куда мне лучше всунуть'); assert.equal(q.title, 'Самообучение'); assert.ok(P.findPlaces(q).options.length);
  const w = P.findPlaces(U('программирование по выходным')); assert.ok(w.options.length); w.options.forEach(o => assert.ok(o.days.every(d => d === 0 || d === 6)));
});
test('живая речь: не по шаблону', () => {
  const g = U('слушай, думаю на гитаре поиграть, полчасика, но только не с утра'); assert.deepEqual(pick(g, 'title', 'min', 'part'), ['На гитаре поиграть', 30, 'eve']); assert.ok(g.no.includes('am'));
  const v = U('к марту надо подтянуть питон, вечером голова уже не варит'); assert.equal(v.part, 'am'); assert.doesNotMatch(v.why, /подольше/); assert.ok(v.no.includes('eve')); assert.match(v.until, /-03-01$/);
  assert.deepEqual(pick(U('хочу читать перед сном минут 20'), 'title', 'min', 'part'), ['Читать', 20, 'eve']);
  assert.deepEqual(pick(U('рисовать по выходным часа два'), 'title', 'min', 'only'), ['Рисовать', 120, [6, 0]]);
  assert.equal(U('йога кроме среды, минут сорок').min, 40); assert.equal(U('йога сорок пять минут').min, 45); assert.equal(U('бег раза четыре в неделю').times, 4);
  assert.deepEqual(pick(U('йога 1 час 30 минут 2 раза в неделю'), 'min', 'times'), [90, 2]); assert.deepEqual(pick(U('по часу 3 раза в неделю шахматы'), 'min', 'times'), [60, 3]);
  const e = U('сдаю экзамен 20 февраля, надо готовиться'); assert.match(e.until, /-02-20$/); assert.equal(e.title, 'Сдаю экзамен');
  const n = U('китайский, но времени вообще нет'); assert.equal(n.min, 15); assert.match(n.why, /времени/); assert.equal(U('мне бы спину размять, сижу целый день').min, 15);
});
test('вечером тяжело — вечер не предлагается, пока есть другое место', () => {
  const c = fresh(base); c.schedule = [sched('Работа', '09:00', '18:00', { type: 'busy', days: [1, 2, 3, 4, 5] })];
  const q = U('Хочу подтянуть английский, после работы устаю'), r = P.findPlaces(q); assert.ok(r.options.length); r.options.forEach(o => assert.ok(mins(o.start) < mins('17:00'), o.start));
  c.schedule = [sched('Смена', '07:00', '18:00', { type: 'busy', days: ALL })]; c.settings.overloadHours = 24; assert.ok(P.findPlaces(q).options.length, 'другого места нет — показать вечер');
});
test('помощник встроенный: ни сети, ни ключей', async () => {
  const { readFileSync } = await import('node:fs'); ['place', 'placetalk'].forEach(f => { const s = readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'); assert.ok(!/fetch\(|https?:|ai\.js|aiKey/.test(s), f); });
});
