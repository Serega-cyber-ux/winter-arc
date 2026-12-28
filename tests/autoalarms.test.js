// Будильники iPhone ставятся сами: (А) автоматизация «Команд» в 6, 12 и 18 часов забирает список с сервера,
// (Б) после сохранения приложение само запускает команду, если будильники на ближайшие сутки изменились.
// Команда сначала удаляет все будильники с меткой ❄, затем ставит актуальные — сделанные дела исчезают.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, sched } = await import('./helpers.js');
const { S, save } = await import('../js/store.js');
const { alarmEntries, alarmsChanged, alarmsText, alarmsUrl, initAutoAlarms, AUTO_KEY } = await import('../js/notifysettings.js');

const at = (h, m = 0, d = 13) => new Date(2027, 0, d, h, m).getTime(); // среда, 13 января 2027
const task = (id, title, date, start, extra = {}) => ({ id, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: { date, start }, done: false, doneAt: 0, remind: [10], important: false, sub: [], spent: 0, ...extra });

test('список на ближайшие 24 часа: метка ❄, «через сколько», завтрашние — с датой; дальше суток — нет', () => {
  const c = fresh(); c.hist.start = '2027-01-01';
  c.schedule.push(sched('Тренировка', '19:00', '20:00', { remind: [10, 0] }));
  c.tasks.push(task('t1', 'Отчёт', '2027-01-15', '09:00')); // через 2 дня — не попадает
  const L = alarmEntries(at(12));
  assert.deepEqual(L.map(e => e.line), [
    '18:50|❄ Через 10 минут: Тренировка', '19:00|❄ Сейчас: Тренировка']);
  // вечером: сегодняшние прошли, завтрашние до 20:00 — с датой (будильник без даты прозвенит именно завтра)
  c.schedule.push(sched('Зарядка', '07:00', '', { remind: [0] }));
  assert.deepEqual(alarmEntries(at(20)).map(e => e.line), ['07:00|❄ Сейчас: Зарядка · 14 янв.', '18:50|❄ Через 10 минут: Тренировка · 14 янв.', '19:00|❄ Сейчас: Тренировка · 14 янв.']);
  assert.deepEqual(alarmEntries(at(19, 30)).map(e => e.line).slice(-1), ['19:00|❄ Сейчас: Тренировка · 14 янв.'], 'завтрашнее 19:00 — ещё в пределах суток');
  assert.ok(alarmEntries(at(20)).every(e => e.at > at(20) && e.at <= at(20) + 864e5));
});

test('сделанная задача — её будильника больше нет в списке; пустой список — «-»', () => {
  const c = fresh(); c.hist.start = '2027-01-01';
  c.tasks.push(task('t1', 'Отчёт', '2027-01-13', '15:00'));
  assert.equal(alarmsText(alarmEntries(at(12))), '14:50|❄ Через 10 минут: Отчёт');
  c.tasks[0].done = true;
  assert.equal(alarmsText(alarmEntries(at(12))), '-');
});

test('изменилось ли: само течение времени — нет; добавили, перенесли, сделали — да', () => {
  const e = (h, t) => ({ at: at(h), line: `${String(h).padStart(2, '0')}:00|❄ ${t}` });
  const sent = { end: at(12) + 864e5, list: [e(15, 'A'), e(19, 'B')].map(x => x.at + '|' + x.line) };
  // прошло время: A уже прозвенел, в окно вошёл новый завтрашний — это не правка
  assert.equal(alarmsChanged(sent, [e(19, 'B'), { at: at(12, 30, 14), line: '12:30|❄ C · 14 янв.' }], at(16)), false);
  assert.equal(alarmsChanged(sent, [e(19, 'B'), e(21, 'Новое')], at(16)), true, 'добавили');
  assert.equal(alarmsChanged(sent, [e(20, 'B')], at(16)), true, 'перенесли');
  assert.equal(alarmsChanged(sent, [], at(16)), true, 'сделали — будильник надо убрать');
  assert.equal(alarmsChanged(null, [], at(16)), false, 'первый раз и пусто — запускать нечего');
  assert.equal(alarmsChanged(null, [e(19, 'B')], at(16)), true);
});

test('ссылка для автоматизации: только при подключённом push, с ключом устройства', () => {
  localStorage.removeItem('wa3:push');
  assert.equal(alarmsUrl(), '');
  localStorage.setItem('wa3:push', JSON.stringify({ url: 'https://push.example.dev', device: 'a'.repeat(32), akey: 'b'.repeat(32) }));
  assert.equal(alarmsUrl(), `https://push.example.dev/alarms?d=${'a'.repeat(32)}&k=${'b'.repeat(32)}`);
  localStorage.setItem('wa3:push', JSON.stringify({ url: 'https://push.example.dev', device: 'a'.repeat(32) }));
  assert.equal(alarmsUrl(), '', 'ключа ещё нет (появится при следующей отправке списка)');
  localStorage.removeItem('wa3:push');
});

test('сразу при сохранении: команда запускается сама, только если включено и будильники изменились', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: at(12) });
  const c = fresh(); c.hist.start = '2027-01-01';
  globalThis.location.href = '';
  localStorage.removeItem('wa3:alarm-sent');
  initAutoAlarms();
  c.tasks.push(task('t1', 'Отчёт', '2027-01-13', '15:00')); save(); t.mock.timers.tick(3000);
  assert.equal(globalThis.location.href, '', 'выключено — ничего не запускается');
  localStorage.setItem(AUTO_KEY, '1');
  save(); t.mock.timers.tick(3000);
  assert.match(globalThis.location.href, /^shortcuts:\/\/run-shortcut\?name=WinterArc&input=text&text=/);
  assert.equal(decodeURIComponent(globalThis.location.href.split('&text=')[1]), '14:50|❄ Через 10 минут: Отчёт');
  globalThis.location.href = '';
  c.meta.name = 'Другое имя'; save(); t.mock.timers.tick(3000);
  assert.equal(globalThis.location.href, '', 'правка без влияния на будильники — команду не дёргаем');
  c.tasks[0].done = true; save(); t.mock.timers.tick(3000);
  assert.equal(decodeURIComponent(globalThis.location.href.split('&text=')[1]), '-', 'сделано — будильник удаляется');
  localStorage.removeItem(AUTO_KEY);
});

test('список на сервер уходит с ключом ссылки и часовым поясом; ключ создаётся один раз и не меняется', async () => {
  const { pushSync, pushCfg } = await import('../js/push.js');
  fresh();
  const bodies = [];
  globalThis.PushManager = function () {};
  navigator.serviceWorker = { ready: Promise.resolve({ pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } }) }) } }) };
  globalThis.fetch = async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response('{"ok":true}', { status: 200 }); };
  localStorage.setItem('wa3:push', JSON.stringify({ url: 'https://push.example.dev', device: 'a'.repeat(32), last: 0, error: '' }));
  await pushSync(true); await pushSync(true);
  assert.match(bodies[0].akey, /^[a-f0-9]{32}$/);
  assert.equal(bodies[1].akey, bodies[0].akey, 'ссылка в автоматизации не ломается');
  assert.equal(bodies[0].tz, Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(pushCfg().akey, bodies[0].akey);
  assert.equal(alarmsUrl(), `https://push.example.dev/alarms?d=${'a'.repeat(32)}&k=${bodies[0].akey}`);
  localStorage.removeItem('wa3:push'); delete navigator.serviceWorker; delete globalThis.PushManager;
});

/* ---------- «Сменить ссылку» ---------- */
const PUSH = { url: 'https://push.example.dev', device: 'a'.repeat(32), akey: 'b'.repeat(32), last: 1, error: '' };
const withPush = async (fetchFn, fn) => {
  fresh(); localStorage.setItem('wa3:push', JSON.stringify(PUSH));
  globalThis.PushManager = function () {};
  navigator.serviceWorker = { ready: Promise.resolve({ pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } }) }) } }) };
  globalThis.fetch = fetchFn;
  try { await fn(await import('../js/push.js')); } finally { localStorage.removeItem('wa3:push'); delete navigator.serviceWorker; delete globalThis.PushManager; }
};

test('сменить ссылку: на сервер уходит новый ключ, ссылка другая, устройство то же', async () => {
  const bodies = [];
  await withPush(async (u, i) => { bodies.push(JSON.parse(i.body)); return new Response('{"ok":true}', { status: 200 }); }, async ({ pushNewKey, pushCfg }) => {
    await pushNewKey();
    assert.match(pushCfg().akey, /^[a-f0-9]{32}$/); assert.notEqual(pushCfg().akey, PUSH.akey);
    assert.equal(bodies.at(-1).akey, pushCfg().akey); assert.equal(pushCfg().device, PUSH.device);
  });
});

test('сменить ссылку без интернета или без push: ошибка, прежняя ссылка остаётся рабочей', async () => {
  await withPush(async () => { throw new Error('offline'); }, async ({ pushNewKey, pushCfg }) => {
    await assert.rejects(pushNewKey()); assert.equal(pushCfg().akey, PUSH.akey);
    delete globalThis.PushManager; // push недоступен: список не отправляется, ключ менять нельзя
    await assert.rejects(pushNewKey()); assert.equal(pushCfg().akey, PUSH.akey);
  });
});

test('на экране ключ и устройство скрыты — скриншот настроек не выдаёт ссылку', async () => {
  const { notifyIphone } = await import('../js/notifysettings.js');
  fresh(); localStorage.setItem('wa3:push', JSON.stringify(PUSH));
  const h = notifyIphone(); localStorage.removeItem('wa3:push');
  assert.ok(!h.includes(PUSH.akey) && !h.includes(PUSH.device), 'ключа нет в разметке');
  assert.match(h, /data-a="n-alarm-url"/); assert.match(h, /data-a="n-alarm-newurl"/);
});

test('сводки: по умолчанию звонят будильником, как раньше; выключили — будильника нет, а напоминание остаётся', async () => {
  const { normalize, emptyConfig } = await import('../js/store.js'), { remindersBetween } = await import('../js/remind.js');
  const { notifyIphone } = await import('../js/notifysettings.js');
  const c = fresh(); c.hist.start = '2027-01-01'; Object.assign(c.settings.notify, { morning: '09:00', evening: '21:30' });
  assert.equal(alarmEntries(at(8)).length, 1, 'ежедневное уведомление одно');
  c.settings.notify.alarmSum = false;
  assert.equal(alarmEntries(at(8)).length, 0); assert.equal(remindersBetween(at(8), at(23)).length, 1);
  assert.match(notifyIphone(), /data-f="alarmSum"/);
  const old = emptyConfig(); delete old.settings.notify.alarmSum;
  assert.equal(normalize(old).settings.notify.alarmSum, true); assert.equal(normalize(c).settings.notify.alarmSum, false);
});
