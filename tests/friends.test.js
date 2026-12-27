// Челлендж с друзьями: приложение против настоящего кода сервера. Два «устройства» — два набора wa3:friends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, dayKey, sched, since } = await import('./helpers.js');
const { dayLog, S } = await import('../js/store.js');
const Fr = await import('../js/friends.js');
const { UI } = await import('../js/ui.js');
const { FEATURES } = await import('../js/features.js');
const { default: worker } = await import('../server/src/index.js');
const { makeD1 } = await import('../server/test/d1mock.js');
UI.render = () => {}; globalThis.location.origin = 'https://app.test';
const SRV = 'https://srv.test', T = dayKey(0), LS = 'wa3:friends';
let sent, offline;
const world = () => { const env = { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' }; sent = []; offline = false; localStorage.removeItem(LS);
  globalThis.fetch = async (u, i) => { if (offline) throw new TypeError('x'); sent.push(i.body); return worker.fetch(new Request(u, i), env); }; return env; };
const data = () => { const c = since(fresh(), -5); S.root = S.root || { list: [] }; c.schedule.push(sched('Секретное дело', '', '', { id: 's1' }), sched('Второе', '', '', { id: 's2' })); dayLog(T, true).s.s1 = 1; dayLog(T).note = 'Личная заметка'; return c; };
const swap = o => { const cur = localStorage.getItem(LS); o ? localStorage.setItem(LS, o) : localStorage.removeItem(LS); return cur; };
async function pair() { const env = world(); data(); await Fr.createGroup(SRV, 'Аня'); const link = Fr.linkOf(Fr.group()), A = swap(null); await Fr.joinGroup(link, 'Боря'); const B = swap(A); return { env, link, A, B }; }

test('без группы — ни одного запроса; карточка объясняет, что увидят друзья', async () => {
  world(); data(); await Fr.refresh(); assert.equal(sent.length, 0); assert.match(Fr.friendsCard(), /каждый выбирает сам/);
});
test('друзья видят только имя, процент, серию и дату; сервер не видит и этого', async () => {
  const { env } = await pair(); assert.deepEqual(Object.keys(Fr.myData('Аня')).sort(), ['d', 'n', 'p', 's']); assert.equal(Fr.myData('Аня').p, 50);
  const dump = sent.join() + JSON.stringify(env.DB.raw.prepare('SELECT * FROM grp_members').all()) + JSON.stringify(env.DB.raw.prepare('SELECT * FROM grp').all());
  for (const s of ['Аня', 'Боря', 'Секретное', 'Личная', Fr.group().g]) assert.ok(!dump.includes(s), s);
});
test('заявка → подтверждение → оба видят цифры; изменение дня доходит', async () => {
  const p = await pair(); swap(p.B); assert.equal(Fr.group().wait, true); assert.match(Fr.friendsCard(), /Заявка отправлена/); swap(p.A);
  await Fr.refresh(); assert.match(Fr.friendsCard(), /Боря<\/b> просит войти/); await Fr.decide(Fr.group().list.find(m => !m.ok).id, true);
  dayLog(T).s.s2 = 1; await Fr.refresh(); const A = swap(p.B); await Fr.refresh(); const h = Fr.friendsCard(); assert.match(h, /Аня/); assert.match(h, /100%/); assert.ok(!h.includes('fr-kick'), 'исключать может только ведущий'); assert.ok(A);
  const n = sent.length; await Fr.refresh(); assert.equal(sent.length, n + 1, 'цифры не изменились — только чтение списка');
});
test('день отдыха виден как «—», без причины', () => { data(); dayLog(T).off = 'sick'; assert.equal(Fr.myData('А').p, null); assert.ok(!JSON.stringify(Fr.myData('А')).includes('sick')); });
test('выход стирает запись на сервере; без интернета группа не забывается', async () => {
  const p = await pair(); swap(p.B); offline = true; await assert.rejects(Fr.leaveGroup()); assert.ok(Fr.group()); offline = false; await Fr.leaveGroup(); assert.equal(Fr.group(), null);
  assert.equal(p.env.DB.raw.prepare('SELECT count(*) AS n FROM grp_members').get().n, 1);
});
test('исключённый видит понятное сообщение; старая ссылка не работает', async () => {
  const p = await pair(); await Fr.refresh(); const b = Fr.group().list.find(m => !m.me).id; await Fr.decide(b, true); await Fr.decide(b, false); swap(p.B); await Fr.refresh(); assert.match(Fr.friendsCard(), /Вас нет в этой группе/);
  swap(null); await assert.rejects(Fr.joinGroup(p.link, 'Боря'), /больше не действует/); swap(p.A); await Fr.newInvite(); const l = Fr.linkOf(Fr.group()); assert.notEqual(l, p.link); swap(null); await Fr.joinGroup(l, 'Вера'); assert.equal(Fr.group().wait, true);
});
test('ссылка: чужой мусор не принимается, секрет — после #; старый сервер — понятная ошибка', async () => {
  for (const x of ['', 'https://app.test/', '#join=1.2.3', `#join=${'a'.repeat(32)}.${'b'.repeat(64)}.${btoa('javascript:alert(1)')}`, `#join=${'a'.repeat(32)}.${'b'.repeat(64)}.${btoa('http://evil.test')}`]) assert.equal(Fr.parseLink(x), null, x);
  const { link } = await pair(); assert.match(link, /^https:\/\/app\.test\/#join=/); assert.equal(Fr.parseLink('Привет! ' + link).server, SRV);
  localStorage.removeItem(LS); globalThis.fetch = async () => new Response('{"error":"device"}', { status: 400 }); await assert.rejects(Fr.createGroup(SRV, 'Аня'), /Сервер ещё не обновлён/); assert.equal(Fr.group(), null);
});
test('имя с разметкой экранируется; выключенная функция ничего не отправляет', async () => {
  world(); const c = data(); await Fr.createGroup(SRV, '<img src=x>'); assert.ok(!Fr.friendsCard().includes('<img')); const n = sent.length;
  c.features.friends = false; dayLog(T).s.s2 = 1; await Fr.refresh(); assert.equal(sent.length, n); assert.equal(Fr.friendsCard(), ''); assert.ok(FEATURES.some(f => f.id === 'friends'));
});
test('вошёл по ссылке во время старта — после старта в «Просто» друзья остаются', async () => {
  const { applyMode, isOn } = await import('../js/features.js'); world(); fresh(); applyMode('simple'); assert.equal(isOn('friends'), false); await Fr.createGroup(SRV, 'Аня'); applyMode('simple'); assert.equal(isOn('friends'), true);
});

test('что показывать: вошедшие раньше — только процент; «Цифры» — без названий; «План» — с названиями, но без заметок и дневника', async () => {
  data(); const c = S.cfg; c.habits.push({ id: 'h1', title: 'Тайная привычка', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6] }); dayLog(T).h.h1 = 1; dayLog(T).j = { mood: 2 };
  assert.deepEqual(Object.keys(Fr.myData('А', undefined)).sort(), ['d', 'n', 'p', 's']);
  const n = Fr.myData('А', 'nums'); assert.deepEqual([n.dn, n.tt, n.hd, n.ht, n.w.length, n.w[6]], [2, 3, 1, 1, 7, 67]); assert.ok(!/Секретное|Тайная|Личная|mood/.test(JSON.stringify(n)));
  const p = Fr.myData('А', 'plan'); assert.deepEqual(p.i.map(x => x[0] + ':' + x[1]).sort(), ['Второе:0', 'Секретное дело:1', 'Тайная привычка:1']); assert.ok(!/Личная|mood/.test(JSON.stringify(p)));
});
test('длинный план помещается в запись сервера; остаток показан числом', async () => {
  world(); const c = data(); for (let i = 0; i < 40; i++) c.schedule.push(sched('Очень длинное название дела номер ' + i, '', '', { id: 'x' + i }));
  await Fr.createGroup(SRV, 'Аня', 'plan'); const m = Fr.group().list[0]; assert.ok(m.i.length > 5 && m.m + m.i.length === 42); assert.equal(Fr.group().err, '');
});
test('друг видит подробности; уменьшил показ — подробности пропали; сортировка по неделе', async () => {
  const p = await pair(); await Fr.refresh(); await Fr.decide(Fr.group().list.find(m => !m.me).id, true); await Fr.setLevel('plan'); const A = swap(p.B); await Fr.refresh(); UI.frOpen = Fr.group().list.map(m => m.id); UI.frSort = 'wa';
  let h = Fr.friendsCard(); assert.match(h, /План на сегодня/); assert.match(h, /Секретное дело/); assert.match(h, /1 из 2/); assert.match(h, /Показывает только процент|Вы показываете только процент/); assert.doesNotMatch(h, /undefined|NaN/);
  const B = swap(A); await Fr.setLevel('min'); swap(B); await Fr.refresh(); h = Fr.friendsCard(); assert.ok(!/Секретное/.test(h)); UI.frOpen = []; UI.frSort = 'p';
});
test('чужие данные проверяются: разметка и мусор не ломают карточку', () => {
  const d = Fr.cleanData({ n: '<b>x', p: 1e9, s: -5, d: 'x', w: ['a', 200, null], wa: 'y', i: [['<img src=x>', 7, 'bad'], 5], m: 'z' });
  assert.deepEqual([d.p, d.s, d.d, d.w, d.wa, d.i, d.m], [100, 0, '', [null, 100, null], null, [['<img src=x>', 0, '']], 0]); assert.equal(Fr.cleanData('x'), null);
});
test('открыта другая конфигурация: смена показа не отправляет друзьям её данные', async () => {
  await pair(); S.root = { list: [{ id: Fr.group().cfg }] }; const n = sent.length; fresh(); assert.notEqual(S.cfg.meta.id, Fr.group().cfg); S.root = { list: [{ id: Fr.group().cfg }, S.cfg] };
  await assert.rejects(Fr.setLevel('plan'), /Откройте профиль/); assert.equal(sent.length, n);
});
test('две группы сразу: свои участники, имя и показ; группы друг о друге не знают', async () => {
  const p = await pair(); await Fr.refresh(); await Fr.decide(Fr.group().list.find(m => !m.me).id, true); const first = Fr.group().mid;
  swap(null); await Fr.createGroup(SRV, 'Вера', 'nums', 'Работа'); const link2 = Fr.linkOf(Fr.group()), V = swap(null);
  swap(p.A); await Fr.refresh(); await Fr.joinGroup(link2, 'Анна', 'plan'); const second = Fr.group().mid; assert.equal(Fr.groups().length, 2); assert.notEqual(first, second);
  let A = swap(V); await Fr.refresh(); await Fr.decide(Fr.group().list.find(m => !m.ok).id, true); assert.equal(Fr.group().list.find(m => !m.me).n, 'Анна'); swap(A); await Fr.refresh();
  let h = Fr.friendsCard(); assert.match(h, /Работа/); assert.match(h, /Вера/); assert.ok(!h.includes('<span>Боря'), 'открыта группа «Работа»'); assert.equal(Fr.group().title, 'Работа');
  Fr.openGroup(first); h = Fr.friendsCard(); assert.match(h, /<span>Боря/); assert.ok(!h.includes('<span>Вера')); assert.deepEqual(Fr.groups().map(g => [g.name, g.lvl]), [['Аня', 'min'], ['Анна', 'plan']]);
  await assert.rejects(Fr.joinGroup(link2, 'Анна'), /уже в этой группе/);
  await Fr.leaveGroup(); assert.deepEqual(Fr.groups().map(g => g.mid), [second], 'вышли только из одной'); await Fr.leaveGroup(); assert.equal(localStorage.getItem(LS), null);
});
test('участие, сохранённое прошлой версией (одна группа), открывается и продолжает работать', async () => {
  await pair(); const old = { ...Fr.group() }; delete old.title; localStorage.setItem(LS, JSON.stringify(old)); assert.equal(Fr.groups().length, 1); await Fr.refresh(); assert.equal(Fr.group().mid, old.mid); assert.equal(Fr.group().err, ''); assert.equal(Fr.group().list.length, 2);
  await Fr.createGroup(SRV, 'Аня', 'nums'); assert.equal(Fr.groups().length, 2); assert.ok(Fr.groups().some(g => g.mid === old.mid && g.auth === old.auth));
});
test('ведущий переименовал группу — название видят участники, сервер его не знает; ошибка одной группы не мешает другой', async () => {
  const p = await pair(); await Fr.refresh(); await Fr.decide(Fr.group().list.find(m => !m.me).id, true); await Fr.renameGroup('Зимняя <b>команда'); let A = swap(p.B); await Fr.refresh(); assert.equal(Fr.group().title, 'Зимняя <b>команда'); assert.ok(!Fr.friendsCard().includes('Зимняя <b>')); assert.ok(!sent.join().includes('Зимняя'));
  const first = Fr.group().mid; await Fr.createGroup(SRV, 'Боря', 'min', 'Вторая'); const B = swap(A); await Fr.leaveGroup(true); swap(B); await Fr.refresh(); const [x, y] = Fr.groups(); assert.equal(x.mid, first); assert.ok(x.gone); assert.ok(!y.gone && !y.err); Fr.openGroup(first); assert.match(Fr.friendsCard(), /Вторая/);
});
test('не удалось сменить показ (нет связи) — остаётся прежний', async () => { await pair(); offline = true; await assert.rejects(Fr.setLevel('plan'), /Нет связи/); assert.equal(Fr.group().lvl, 'min'); });
