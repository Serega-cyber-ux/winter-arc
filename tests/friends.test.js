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
  world(); data(); await Fr.refresh(); assert.equal(sent.length, 0); assert.match(Fr.friendsCard(), /только имя, процент дня и серию/);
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
