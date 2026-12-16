// Быстрый ввод: обычные фразы не должны портиться (сокращения дней недели внутри слов, «до 19:30» и т. п.).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick } from '../js/quick.js';
import { parseRepeat } from '../js/recur.js';

const now = new Date(2026, 11, 16, 10, 0); // среда, 16 декабря 2026, 10:00
const Q = s => parseQuick(s, now);

test('«встреча 14.30» → «Встреча», 14:30 сегодня (время ещё не прошло)', () => {
  const q = Q('встреча 14.30');
  assert.equal(q.title, 'Встреча'); assert.equal(q.start, '14:30'); assert.equal(q.date, '2026-12-16'); assert.equal(q.kind, 'event');
});
test('«чтение 20 минут» → «Чтение», 20 мин, без дня недели', () => {
  const q = Q('чтение 20 минут');
  assert.equal(q.title, 'Чтение'); assert.equal(q.duration, 20); assert.equal(q.date, ''); assert.equal(q.due, '');
});
test('«встать в 6:00» → «Встать», 06:00 (сегодня 6:00 прошло — завтра)', () => {
  const q = Q('встать в 6:00');
  assert.equal(q.title, 'Встать'); assert.equal(q.start, '06:00'); assert.equal(q.date, '2026-12-17');
});
test('«сбор вещей 18:00» → «Сбор вещей», 18:00 сегодня', () => {
  const q = Q('сбор вещей 18:00');
  assert.equal(q.title, 'Сбор вещей'); assert.equal(q.start, '18:00'); assert.equal(q.date, '2026-12-16');
});
test('«среда обитания фильм» — слова названия не теряются', () => {
  const q = Q('среда обитания фильм');
  assert.equal(q.title, 'Среда обитания фильм'); assert.equal(q.date, '');
});
test('«тренировка с 18:00 до 19:30 завтра» → дело завтра 18:00–19:30, а не задача со сроком', () => {
  const q = Q('тренировка с 18:00 до 19:30 завтра');
  assert.equal(q.kind, 'event'); assert.equal(q.title, 'Тренировка'); assert.equal(q.date, '2026-12-17'); assert.equal(q.start, '18:00'); assert.equal(q.end, '19:30'); assert.equal(q.due, '');
});
test('«химия завтра в 18:00 на час» → «Химия», завтра 18:00–19:00', () => {
  const q = Q('химия завтра в 18:00 на час');
  assert.equal(q.title, 'Химия'); assert.equal(q.date, '2026-12-17'); assert.equal(q.start, '18:00'); assert.equal(q.end, '19:00'); assert.equal(q.kind, 'event');
});
test('«каждый понедельник в 18:00 английский» → «Английский», пн, 18:00', () => {
  const q = Q('каждый понедельник в 18:00 английский');
  assert.equal(q.title, 'Английский'); assert.equal(q.kind, 'sched'); assert.deepEqual(q.days, [1]); assert.equal(q.start, '18:00');
});
test('«до встречи 18:00» — «до» перед словом не делает срок', () => {
  const q = Q('до встречи 18:00');
  assert.equal(q.title, 'До встречи'); assert.equal(q.kind, 'event'); assert.equal(q.due, ''); assert.equal(q.start, '18:00');
});
test('слова со «вс», «чт», «сб», «ср», «пт» в начале — не дни недели', () => {
  for (const [s, t] of [['вскрытие почты', 'Вскрытие почты'], ['чтобы не забыть', 'Чтобы не забыть'], ['средство для посуды купить', 'Средство для посуды купить'], ['птица кормить', 'Птица кормить'], ['всё убрать', 'Всё убрать']]) {
    const q = Q(s); assert.equal(q.title, t, s); assert.equal(q.date, '', s);
  }
});
test('parseRepeat: «по сбору», «по средствам» — не повтор; «по средам», «по вторникам и четвергам» — повтор', () => {
  assert.equal(parseRepeat('платить по средствам'), null);
  assert.equal(parseRepeat('идти по сбору грибов'), null);
  assert.deepEqual(parseRepeat('бассейн по средам').rep, { k: 'week', days: [3] });
  assert.deepEqual(parseRepeat('по вторникам и четвергам').rep.days, [2, 4]);
  assert.deepEqual(parseRepeat('каждый пн и чт').rep.days, [1, 4]);
});

// Как раньше
test('как раньше: «пн 19:00 тренировка», «в пятницу», «сдать отчёт до пятницы»', () => {
  let q = Q('пн 19:00 тренировка'); assert.equal(q.title, 'Тренировка'); assert.equal(q.date, '2026-12-21'); assert.equal(q.start, '19:00');
  q = Q('в пятницу обед с мамой'); assert.equal(q.date, '2026-12-18'); assert.equal(q.title, 'Обед с мамой');
  q = Q('сдать отчёт до пятницы'); assert.equal(q.kind, 'task'); assert.equal(q.due, '2026-12-18'); assert.equal(q.title, 'Сдать отчёт');
  q = Q('среда 19:00 бассейн'); assert.equal(q.date, '2026-12-16'); assert.equal(q.title, 'Бассейн');
});
test('как раньше: «31.12 22:00 Новый год», «завтра 19:00 тренировка, напомни за 10 мин»', () => {
  let q = Q('31.12 22:00 Новый год'); assert.equal(q.date, '2026-12-31'); assert.equal(q.start, '22:00'); assert.equal(q.title, 'Новый год');
  q = Q('завтра 19:00 тренировка, напомни за 10 мин'); assert.equal(q.date, '2026-12-17'); assert.equal(q.start, '19:00'); assert.deepEqual(q.remind, [10]); assert.equal(q.title, 'Тренировка');
});
test('как раньше: «каждые 3 дня полить цветы», «1-го числа оплатить счёт»', () => {
  let q = Q('каждые 3 дня полить цветы'); assert.deepEqual(q.repeat, { k: 'every', n: 3 }); assert.equal(q.title, 'Полить цветы');
  q = Q('1-го числа оплатить счёт'); assert.deepEqual(q.repeat, { k: 'month', d: 1 }); assert.equal(q.title, 'Оплатить счёт');
});
