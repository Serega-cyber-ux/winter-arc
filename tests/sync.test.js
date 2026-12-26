// Синхронизация: два «устройства» против настоящего кода сервера (server/src, база — SQLite в памяти).
// Одновременные изменения, удаление, работа без интернета, неправильные часы, первое подключение,
// своё на каждом устройстве, «Сделано»/«Отложить» между устройствами, выключено по умолчанию.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { emptyConfig, normalize } = await import('../js/store.js');
const { createSync } = await import('../js/sync.js');
const { parseCode, newCode } = await import('../js/synccrypto.js');
const { default: worker } = await import('../server/src/index.js');
const { makeD1 } = await import('../server/test/d1mock.js');

const SERVER = 'https://sync.test';
const clone = o => JSON.parse(JSON.stringify(o));
const K = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const task = (id, title) => ({ id, title, cat: 'other', priority: 2, duration: 30, due: '', goalId: '', plan: null, done: false, doneAt: 0, remind: null, important: false, sub: [], spent: 0, next: '' });

function world() { return { env: { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' } }; }
// Устройство: свои конфигурации, своё состояние синхронизации, свои часы, может быть без интернета.
function device(W, name, configs = [], { skew = 0, push = '', lag = 0 } = {}) {
  const d = { name, configs: configs.map(c => normalize(clone(c))), state: null, backups: [], acts: [], offline: false, skew, calls: 0 };
  d.adapter = {
    getState: () => d.state, setState: s => { d.state = s ? JSON.parse(JSON.stringify(s)) : null; },
    configs: () => d.configs, base: () => emptyConfig(), normalize,
    apply: (write, remove) => { const m = new Map(d.configs.map(c => [c.meta.id, c])); write.forEach(c => m.set(c.meta.id, c)); remove.forEach(id => m.delete(id)); d.configs = [...m.values()]; },
    backup: reason => d.backups.push({ reason, data: clone(d.configs) }),
    device: () => ({ name, push }), onActs: items => { d.acts = items; }
  };
  d.lag = lag; // задержка сети до сервера, мс (сервер ставит своё время позже)
  d.fetch = async (url, init) => { d.calls++; if (d.offline) throw new TypeError('Failed to fetch'); if (d.lag) await new Promise(r => setTimeout(r, d.lag)); return worker.fetch(new Request(url, init), W.env); };
  d.now = () => Date.now() + d.skew;
  d.start = () => { d.sync = createSync({ adapter: d.adapter, fetchFn: d.fetch, now: d.now }); return d; }; // «перезапуск приложения»
  d.cfg = (i = 0) => d.configs[i];
  d.task = id => d.configs.flatMap(c => c.tasks).find(t => t.id === id);
  return d.start();
}
const withData = (name, extra = c => c) => { const c = emptyConfig(name); c.tasks.push(task('t_' + name, 'Задача ' + name)); return extra(c); };
// Включить на A, подключить B (у B пусто — берёт данные A).
async function pair(aCfgs, bCfgs = [emptyConfig('Пустая')], opts = {}) {
  const W = world(), A = device(W, 'Компьютер', aCfgs, opts.a), B = device(W, 'Телефон', bCfgs, opts.b);
  const code = await A.sync.enable(SERVER, 'Компьютер');
  const r = await B.sync.join(SERVER, code, 'Телефон');
  return { W, A, B, code, r };
}
const both = async (...D) => { for (const d of D) await d.sync.syncNow(); for (const d of D) await d.sync.syncNow(); };

test('по умолчанию синхронизация выключена: ни одного запроса, приложение работает как раньше', async () => {
  const W = world(), A = device(W, 'A', [emptyConfig()]);
  assert.equal(A.sync.on(), false);
  assert.equal(await A.sync.syncNow(), null);
  assert.equal(A.calls, 0);
});

test('код: 100 бит, читается в любом виде; сервер не видит ни названий, ни дат', async () => {
  const c = newCode(); assert.match(c, /^WA(-[0-9A-HJKMNP-TV-Z]{4}){5}$/);
  assert.equal(parseCode(c.toLowerCase().replace(/-/g, ' ')), c.replace(/^WA-|-/g, ''));
  const { W, A } = await pair([withData('Секретная', c => { c.habits.push({ id: 'h1', title: 'Медитация', days: [1], cat: 'other' }); c.log[K(0)] = { s: {}, h: { h1: 1 }, note: 'личная заметка' }; return c; })]);
  const dump = JSON.stringify(W.env.DB.raw.prepare('SELECT * FROM sync_records').all()) + JSON.stringify(W.env.DB.raw.prepare('SELECT * FROM sync_spaces').all());
  for (const s of ['Секретная', 'Медитация', 'личная', K(0), A.state.code.replace(/-/g, '')]) assert.equal(dump.includes(s), false, 'на сервере нет: ' + s);
  assert.ok(A.state.recs && Object.keys(A.state.recs).length > 5);
});

test('первое подключение к пустому устройству: данные приходят без вопросов, пустая конфигурация не добавляется', async () => {
  const { A, B, r } = await pair([withData('Основная'), withData('Работа')]);
  assert.equal(r.auto, 'remote');
  assert.deepEqual(B.configs.map(c => c.meta.name).sort(), ['Основная', 'Работа']);
  assert.ok(B.task('t_Работа'));
  assert.equal(B.backups.length, 1, 'перед подключением — копия на телефоне');
  assert.equal(A.backups.length, 1, 'перед включением — копия на компьютере');
});

test('одновременные изменения разных записей: на телефоне отметил привычку, на компьютере добавил задачу — сохраняется и то и другое', async () => {
  const { A, B } = await pair([withData('Основная', c => { c.habits.push({ id: 'h1', title: 'Зарядка', days: [0, 1, 2, 3, 4, 5, 6], cat: 'other' }); return c; })]);
  A.cfg().tasks.push(task('t_new', 'Купить молоко'));
  B.cfg().log[K(0)] = { s: {}, h: { h1: 1 } };
  await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow();
  for (const d of [A, B]) { assert.ok(d.task('t_new'), d.name + ': задача есть'); assert.equal(d.cfg().log[K(0)].h.h1, 1, d.name + ': отметка есть'); }
});

test('одно и то же поле на двух устройствах: побеждает более позднее, проигравшее — в истории, его можно вернуть', async () => {
  const { A, B } = await pair([withData('Основная')]);
  A.task('t_Основная').title = 'Вариант компьютера'; A.sync.mark(); // сохранение — как в приложении
  await new Promise(r => setTimeout(r, 5));
  B.task('t_Основная').title = 'Вариант телефона'; B.sync.mark();
  await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(A.task('t_Основная').title, 'Вариант телефона'); assert.equal(B.task('t_Основная').title, 'Вариант телефона');
  const H = await A.sync.history();
  const lost = H.find(h => h.v && h.v.title === 'Вариант компьютера');
  assert.ok(lost, 'версия компьютера в истории'); assert.match(lost.what, /Задача «Вариант компьютера»/);
  await A.sync.restore(lost); await B.sync.syncNow();
  assert.equal(B.task('t_Основная').title, 'Вариант компьютера', 'возвращённая версия пришла на телефон');
});

test('точные часы: задержка сети не сдвигает время устройства и не меняет, чья правка позже', async () => {
  const { A, B } = await pair([withData('Основная')]);
  A.lag = 60; await A.sync.syncNow(); A.lag = 0; // медленный запрос: оценка поправки «прыгает» на половину задержки
  assert.ok(Math.abs(A.state.off) <= 5, 'поправка часов не уехала: ' + A.state.off);
  A.task('t_Основная').title = 'Раньше'; await A.sync.syncNow();
  await new Promise(r => setTimeout(r, 5));
  B.task('t_Основная').title = 'Позже'; await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(A.task('t_Основная').title, 'Позже'); assert.equal(B.task('t_Основная').title, 'Позже');
});

test('время правки — момент сохранения, а не отправки: старая правка без интернета не перебивает более позднюю', async () => {
  const { A, B } = await pair([withData('Основная')]);
  B.offline = true;
  B.task('t_Основная').title = 'Телефон, утром без сети'; B.sync.mark(); // сохранено на телефоне раньше
  await new Promise(r => setTimeout(r, 20));
  A.task('t_Основная').title = 'Компьютер, позже'; A.sync.mark(); await A.sync.syncNow();
  await new Promise(r => setTimeout(r, 20));
  B.offline = false; await B.sync.syncNow(); await A.sync.syncNow(); // телефон появился в сети последним
  assert.equal(A.task('t_Основная').title, 'Компьютер, позже'); assert.equal(B.task('t_Основная').title, 'Компьютер, позже');
  assert.ok((await A.sync.history()).some(h => h.v && h.v.title === 'Телефон, утром без сети'), 'правка телефона — в истории');
});

test('время правки не «переписывается» последующими сохранениями других записей', async () => {
  const { A, B } = await pair([withData('Основная', c => { c.tasks.push(task('t_2', 'Вторая')); return c; })]);
  B.offline = true;
  B.task('t_Основная').title = 'Телефон, раньше'; B.sync.mark();
  await new Promise(r => setTimeout(r, 20));
  A.task('t_Основная').title = 'Компьютер, позже'; A.sync.mark(); await A.sync.syncNow();
  await new Promise(r => setTimeout(r, 20));
  B.task('t_2').title = 'Другая правка на телефоне'; B.sync.mark(); // правка другой записи не делает первую «новее»
  B.offline = false; await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(B.task('t_Основная').title, 'Компьютер, позже');
  assert.equal(A.task('t_2').title, 'Другая правка на телефоне');
});

test('одновременные сохранения в одну миллисекунду: результат одинаковый на обоих устройствах и не случайный', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); // часы стоят: всё «в одну миллисекунду»
  const { A, B } = await pair([withData('Основная')]);
  A.task('t_Основная').title = 'Вариант компьютера'; A.sync.mark();
  B.task('t_Основная').title = 'Вариант телефона'; B.sync.mark();
  await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(A.task('t_Основная').title, B.task('t_Основная').title, 'устройства пришли к одному');
});

test('неправильные часы: после подключения по медленной сети поправка уточняется по быстрым запросам', async () => {
  const skew = 365 * 864e5;
  const { B } = await pair([withData('Основная')], undefined, { b: { skew, lag: 80 } }); // подключение по медленной сети: оценка ошибается на ~40 мс
  B.lag = 0; await B.sync.syncNow(); await B.sync.syncNow();
  assert.ok(Math.abs(B.state.off + skew) <= 5, 'поправка точная: ошибка ' + (B.state.off + skew) + ' мс');
});

test('удалённое на одном устройстве не возвращается со второго, даже если второе долго было без интернета', async () => {
  const { A, B } = await pair([withData('Основная')]);
  B.offline = true;
  A.cfg().tasks = []; await A.sync.syncNow();
  B.task('t_Основная').title = 'Правка без интернета'; await assert.rejects(B.sync.syncNow());
  B.task('t_Основная').duration = 90; await assert.rejects(B.sync.syncNow());
  B.start(); // перезапуск приложения без интернета — несохранённое не теряется
  B.offline = false; await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(B.task('t_Основная'), undefined, 'на телефоне задача удалена'); assert.equal(A.task('t_Основная'), undefined, 'на компьютере не вернулась');
  assert.ok((await A.sync.history()).some(h => h.v && h.v.title === 'Правка без интернета'), 'правка телефона — в истории');
});

test('восстановление удалённого из истории работает и после удаления', async () => {
  const { A, B } = await pair([withData('Основная')]);
  A.cfg().tasks = []; await A.sync.syncNow(); await B.sync.syncNow();
  assert.equal(B.task('t_Основная'), undefined);
  // Удаление не попадает в историю само; возвращаем через историю правку, сделанную без интернета.
  B.cfg().tasks.push(task('t_x', 'Временная')); await B.sync.syncNow(); await A.sync.syncNow();
  A.cfg().tasks = A.cfg().tasks.filter(t => t.id !== 't_x'); B.offline = true; B.task('t_x').title = 'Нужная'; await assert.rejects(B.sync.syncNow());
  await A.sync.syncNow(); B.offline = false; await B.sync.syncNow();
  const h = (await B.sync.history()).find(x => x.v && x.v.title === 'Нужная');
  await B.sync.restore(h); await A.sync.syncNow();
  assert.equal(A.task('t_x').title, 'Нужная');
});

test('без интернета: изменения копятся, переживают перезапуск и уходят, когда связь появится', async () => {
  const { A, B } = await pair([withData('Основная')]);
  B.offline = true;
  B.cfg().tasks.push(task('t_off1', 'В метро')); await assert.rejects(B.sync.syncNow());
  B.cfg().log[K(0)] = { s: {}, h: {}, note: 'заметка без сети' }; await assert.rejects(B.sync.syncNow());
  assert.ok(Object.keys(B.state.pend).length >= 2, 'ожидают отправки');
  assert.match(B.state.err, /Нет связи/);
  B.start(); B.offline = false; await B.sync.syncNow(); await A.sync.syncNow();
  assert.ok(A.task('t_off1')); assert.equal(A.cfg().log[K(0)].note, 'заметка без сети');
  assert.equal(Object.keys(B.state.pend).length, 0); assert.equal(B.state.err, '');
});

test('неправильные часы на устройстве (на год вперёд или назад) не приводят к потере данных и не дают «вечной победы»', async () => {
  for (const skew of [365 * 864e5, -365 * 864e5]) {
    const { A, B } = await pair([withData('Основная')], undefined, { b: { skew } });
    await B.sync.syncNow(); // поправка часов по серверу
    B.task('t_Основная').title = 'Раньше (телефон)'; B.sync.mark(); // сохранено — как в приложении
    await new Promise(r => setTimeout(r, 20));
    A.task('t_Основная').title = 'Позже (компьютер)'; A.sync.mark();
    await B.sync.syncNow(); await A.sync.syncNow(); await B.sync.syncNow();
    assert.equal(A.task('t_Основная').title, 'Позже (компьютер)', 'победило действительно более позднее изменение');
    assert.equal(B.task('t_Основная').title, 'Позже (компьютер)');
    assert.ok((await A.sync.history()).some(h => h.v && h.v.title === 'Раньше (телефон)'), 'проигравшее — в истории');
    // Дальнейшие правки с телефона по-прежнему проходят.
    B.task('t_Основная').title = 'Ещё правка'; await B.sync.syncNow(); await A.sync.syncNow();
    assert.equal(A.task('t_Основная').title, 'Ещё правка');
  }
});

test('синхронизируются все конфигурации; открытая, оформление, звук, громкость, включены ли напоминания — свои', async () => {
  const a1 = withData('Основная', c => { c.theme.preset = 'nord'; c.settings.notify.tone = 'soft'; c.settings.notify.volume = .3; c.settings.notify.morning = '08:00'; c.features.notify = false; return c; });
  const { A, B } = await pair([a1, withData('Работа')]);
  const b = B.configs.find(c => c.meta.name === 'Основная');
  assert.equal(b.settings.notify.morning, '08:00', 'настройки уведомлений общие');
  assert.notEqual(b.theme.preset, 'nord', 'оформление своё'); assert.notEqual(b.settings.notify.volume, .3, 'громкость своя');
  assert.notEqual(b.settings.notify.tone, 'soft', 'звук свой'); assert.equal(b.features.notify, undefined, 'напоминания на телефоне не выключены');
  b.theme.preset = 'paper'; b.settings.notify.volume = 1; b.features.push = false; b.settings.notify.evening = '21:30';
  await B.sync.syncNow(); await A.sync.syncNow();
  const a = A.configs.find(c => c.meta.name === 'Основная');
  assert.equal(a.theme.preset, 'nord'); assert.equal(a.settings.notify.volume, .3); assert.equal(a.features.push, undefined);
  assert.equal(a.settings.notify.evening, '21:30', 'общая настройка уведомлений пришла');
  assert.equal(a.features.notify, false, 'выключенные на компьютере напоминания остались выключенными');
});

test('новая конфигурация и удаление конфигурации доходят до другого устройства', async () => {
  const { A, B } = await pair([withData('Основная')]);
  A.configs.push(normalize(withData('Учёба'))); await A.sync.syncNow(); await B.sync.syncNow();
  assert.ok(B.configs.some(c => c.meta.name === 'Учёба'));
  B.configs = B.configs.filter(c => c.meta.name !== 'Учёба'); await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(A.configs.some(c => c.meta.name === 'Учёба'), false);
});

test('первое подключение, данные на обоих: ничего не перезаписывается молча — выбор и копии на каждом устройстве', async () => {
  for (const mode of ['merge', 'remote', 'local']) {
    const W = world(), A = device(W, 'Компьютер', [withData('Комп')]), B = device(W, 'Телефон', [withData('Тел')]);
    const code = await A.sync.enable(SERVER, 'Компьютер');
    const r = await B.sync.join(SERVER, code, 'Телефон');
    assert.equal(r.choose, true, mode + ': спрашивает');
    assert.deepEqual(r.local.map(x => x.name), ['Тел']); assert.deepEqual(r.remote.map(x => x.name), ['Комп']);
    assert.match(r.remote[0].counts.join(), /1 задач/); assert.equal(r.remoteName, 'Компьютер');
    assert.deepEqual(B.configs.map(c => c.meta.name), ['Тел'], 'до выбора на телефоне ничего не изменилось');
    assert.equal(B.backups.length, 1, 'копия на телефоне до выбора');
    await B.sync.choose(mode); await A.sync.syncNow(); await B.sync.syncNow();
    const names = d => d.configs.map(c => c.meta.name).sort().join();
    const want = { merge: 'Комп,Тел', remote: 'Комп', local: 'Тел' }[mode];
    assert.equal(names(A), want, mode + ': компьютер'); assert.equal(names(B), want, mode + ': телефон');
    if (mode !== 'remote') assert.ok(A.backups.some(b => /Перед (объединением|заменой)/.test(b.reason)), mode + ': копия на компьютере перед изменением его данных');
    if (mode === 'local') assert.ok(A.backups.at(-1).data.some(c => c.meta.name === 'Комп'), 'в копии компьютера — его прежние данные');
  }
});

test('«Сделано» и «Отложить» на одном устройстве: на другом напоминание не звонит в старое время', async () => {
  const PA = 'a'.repeat(32), PB = 'b'.repeat(32);
  const { W, A, B } = await pair([withData('Основная')], undefined, { a: { push: PA }, b: { push: PB } });
  const now = Date.now(), rid1 = 'habit:h1@' + K(0) + 'T23:59', rid2 = 'event:e1@' + K(0) + 'T23:58-0';
  const sub = { endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } };
  for (const p of [PA, PB]) await worker.fetch(new Request(SERVER + '/sync', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: p, sub, reminders: [{ id: rid1, at: now + 6e5, title: 'Зарядка', body: '' }, { id: rid2, at: now + 7e5, title: 'Звонок', body: '' }] }) }), W.env);
  await A.sync.syncNow(); await B.sync.syncNow(); // устройства связаны с хранилищем
  await A.sync.remind(rid1, 'd', 0, 'Зарядка');
  await A.sync.remind(rid2, 's', now + 30 * 6e4, 'Звонок');
  const onB = () => W.env.DB.raw.prepare('SELECT rid, at FROM reminders WHERE device = ?').all(PB).map(r => ({ ...r }));
  assert.deepEqual(onB().map(r => r.rid), [rid2], 'на телефоне «Зарядка» снята');
  assert.equal(onB()[0].at, now + 30 * 6e4, '«Звонок» перенесён');
  await B.sync.syncNow();
  assert.deepEqual(B.acts.map(a => [a.rid, a.act]).sort(), [[rid2, 's'], [rid1, 'd']].sort(), 'открытое приложение на телефоне тоже узнаёт');
  // «Сделано» без интернета — уйдёт при следующей синхронизации.
  A.offline = true; await A.sync.remind('task:t1@x', 'd', 0); assert.equal(A.state.ract.length, 1);
  A.offline = false; await A.sync.syncNow(); assert.equal(A.state.ract.length, 0);
});

test('запись в «сыром» виде (как после формы) не вызывает лишних версий и записей в истории', async () => {
  const { A, B } = await pair([withData('Основная')]);
  // Задача, как её создаёт форма: поля в другом порядке, без части полей.
  A.cfg().tasks.push({ title: 'Из формы', id: 't_form', duration: 45, cat: 'other', priority: 2, done: false, doneAt: 0, next: '' });
  await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow(); await B.sync.syncNow();
  B.task('t_form').title = 'Правка телефона'; A.cfg().tasks.find(t => t.id === 't_form').duration = 60;
  await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow();
  const H = await A.sync.history();
  assert.equal(H.filter(h => h.v && h.v.title === 'Из формы' && h.v.duration === 45).length, 0, 'нет «пустых» конфликтов из-за разного вида записи');
  assert.equal(Object.keys(A.state.pend).length + Object.keys(B.state.pend).length, 0, 'после синхронизации ничего не ждёт отправки');
  const r1 = A.state.rev; await A.sync.syncNow(); await B.sync.syncNow(); await A.sync.syncNow();
  assert.equal(A.state.rev, r1, 'повторная синхронизация без правок ничего не отправляет');
});

test('«нет данных», отдых, перенос с дня, значки и выбор при возвращении не теряются на двух устройствах', async () => {
  const { A, B } = await pair([withData('Основная')]);
  A.offline = B.offline = true;
  const a = A.cfg().log, b = B.cfg().log;
  a[K(-3)] = { s: {}, h: {}, off: 'none' }; a[K(-2)] = { s: {}, h: {}, off: 'none' }; a[K(0)] = { s: {}, h: {}, bg: { tasks10: 1 } };
  A.cfg().profile.back = { from: K(-3), to: K(-2), choice: 'none', open: false, at: K(0), prev: '', skip: ['e1'] };
  b[K(-5)] = { s: {}, h: {}, off: 'rest' }; b[K(0)] = { s: {}, h: {}, bg: { streak3: 1 }, mv: { t_x: { k: 'task', t: 'Перенесённая', c: 'other' } } }; b[K(-3)] = { s: {}, h: { h1: 1 } };
  A.sync.mark(); B.sync.mark(); A.offline = B.offline = false; await both(A, B);
  for (const D of [A, B]) {
    const l = D.cfg().log;
    assert.equal(l[K(-2)].off, 'none'); assert.equal(l[K(-5)].off, 'rest'); assert.equal(l[K(0)].mv.t_x.t, 'Перенесённая');
    assert.deepEqual(l[K(0)].bg, { tasks10: 1, streak3: 1 }); assert.deepEqual(l[K(-3)].h, { h1: 1 }, 'отметка второго устройства не пропала');
    assert.equal(D.cfg().profile.back.choice, 'none');
  }
});
