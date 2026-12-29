// Дана вошла в группу дважды, а на втором устройстве группы не видно. Приложение против настоящего кода сервера.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODAL } from './dom.js';
const { fresh } = await import('./helpers.js'), { S, emptyConfig, normalize } = await import('../js/store.js'), Fr = await import('../js/friends.js');
const { UI, ACTIONS } = await import('../js/ui.js'), { isOn } = await import('../js/features.js'), { createSync } = await import('../js/sync.js');
const { default: worker } = await import('../server/src/index.js'), { makeD1 } = await import('../server/test/d1mock.js');
UI.render = () => {}; globalThis.location.origin = 'https://app.test';
const SRV = 'https://srv.test', LS = 'wa3:friends', clone = o => JSON.parse(JSON.stringify(o)); let env, lost = 0, cut = null, types = [];
const world = () => { env = { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' }; lost = 0; cut = null; types = []; localStorage.removeItem(LS); fresh(); globalThis.fetch = async (u, i) => { types.push(i.headers['content-type']); if (cut && cut.test(u)) throw new TypeError('нет'); const r = await worker.fetch(new Request(u, i), env); if (lost && /\/g\//.test(u)) { lost--; throw new TypeError('обрыв'); } return r; }; };
const swap = o => { const cur = localStorage.getItem(LS); o ? localStorage.setItem(LS, o) : localStorage.removeItem(LS); return cur; };
const members = () => env.DB.raw.prepare('SELECT id, owner, ok FROM grp_members ORDER BY joined, id').all();
async function owner() { world(); await Fr.createGroup(SRV, 'Sugich', 'nums', 'Проверка'); const link = Fr.linkOf(Fr.group()); return { link, A: swap(null) }; }

test('ответ сервера потерялся, вошли ещё раз — в группе один человек, а не два', async () => {
  const { link } = await owner(); lost = 3; await assert.rejects(Fr.joinGroup(link, 'Дана'), /не отвечает|Нет связи/); await Fr.joinGroup(link, 'Дана'); assert.equal(members().length, 2); assert.equal(Fr.group().wait, true);
});
test('связь рвётся: ответ потерян дважды — приложение само повторяет, человек один', async () => {
  const { link } = await owner(); lost = 2; await Fr.joinGroup(link, 'Дана'); assert.equal(members().length, 2); assert.equal(Fr.group().err, '');
});
test('свои цифры не ушли — список друзей всё равно приходит; приём заявки виден', async () => {
  const { link, A } = await owner(); await Fr.joinGroup(link, 'Дана'); const D = swap(A); await Fr.refresh(); await Fr.decide(Fr.group().list.find(m => !m.me).id, true); swap(D);
  S.cfg.habits.push({ id: 'h', title: 'Ч', cat: 'other', days: [0, 1, 2, 3, 4, 5, 6] }); cut = /put/; await Fr.refresh(); assert.equal(Fr.group().wait, false); assert.equal(Fr.group().list.length, 2); assert.equal(Fr.group().sent.includes('"tt":1'), false, 'цифры уйдут в следующий раз');
});
test('без предварительного запроса браузера; интернет есть, а сервер молчит — сказано, что мешает', async () => {
  await owner(); assert.ok(types.every(t => /^text\/plain/.test(t))); swap(null); cut = /./; navigator.onLine = true; await assert.rejects(Fr.createGroup(SRV, 'А'), /VPN/); navigator.onLine = false; await assert.rejects(Fr.createGroup(SRV, 'А'), /Нет интернета/); delete navigator.onLine;
});
test('память устройства не приняла запись — честная ошибка, на сервере никого лишнего', async () => {
  const { link } = await owner(), set = localStorage.setItem; localStorage.setItem = (k, v) => { if (k === LS) throw new Error('quota'); set(k, v); };
  try { await assert.rejects(Fr.joinGroup(link, 'Дана'), /не сохранил/); } finally { localStorage.setItem = set; } assert.equal(members().length, 1);
});
test('уже в группе, но карточка выключена — ссылка включает её и открывает', async () => {
  const { link } = await owner(); await Fr.joinGroup(link, 'Дана'); S.cfg.features.friends = false; UI.tab = 'home'; Fr.joinDialog(link); assert.ok(isOn('friends')); assert.equal(UI.tab, 'season'); UI.tab = 'home';
});
test('два участника с одним именем: ведущий видит предупреждение; без пары — нет', async () => {
  const { link, A } = await owner(); await Fr.joinGroup(link, 'Дана'); swap(null); await Fr.joinGroup(link, 'дана '); swap(A); await Fr.refresh(); for (const m of Fr.group().list.filter(m => !m.me)) await Fr.decide(m.id, true);
  assert.match(Fr.friendsCard(), /id="fr-twins"/); assert.equal(Fr.friendsCard().split('обновлялась раньше</span>').length, 2, 'отмечена одна'); await Fr.decide(Fr.group().list.find(m => !m.me).id, false); assert.doesNotMatch(Fr.friendsCard(), /id="fr-twins"/);
});
test('iPhone, ссылка открыта в браузере: главная кнопка — скопировать, а не войти', async () => {
  const { link } = await owner(); const ua = navigator.userAgent; navigator.userAgent = 'iPhone'; try { Fr.joinDialog(link); } finally { navigator.userAgent = ua; }
  assert.match(MODAL.innerHTML, /class="btn p" data-a="fr-copy"/); assert.match(MODAL.innerHTML, /data-a="fr-join"/); MODAL.innerHTML = '';
});

/* ---------- синхронизация: у каждого устройства своя память ---------- */
const as = (d, f) => async (...a) => { const was = swap(d.fr); try { return await f(...a); } finally { d.fr = swap(was); } };
function device(c, old = false) {
  const d = { fr: null, configs: [normalize(clone(c))], state: null };
  const inn = f => (...a) => { const was = swap(d.fr); try { return f(...a); } finally { d.fr = swap(was); } };
  d.adapter = { getState: () => d.state, setState: s => { d.state = s ? clone(s) : null; }, configs: () => d.configs, base: () => emptyConfig(), normalize, backup() {}, device: () => ({ name: 'x', push: '' }),
    apply: (w, r) => { const m = new Map(d.configs.map(x => [x.meta.id, x])); w.forEach(x => m.set(x.meta.id, x)); r.forEach(i => m.delete(i)); d.configs = [...m.values()]; },
    ...(old ? {} : { extra: inn(() => Fr.syncList()), applyExtra: inn((...a) => Fr.syncTake(...a)) }) };
  d.go = f => as(d, f)(); d.boot = () => { d.sync = createSync({ adapter: d.adapter, fetchFn: (...a) => fetch(...a) }); return d; }; return d.boot();
}
const both = async (...D) => { for (let i = 0; i < 3; i++) for (const d of D) await d.sync.syncNow(); };
async function two() { const o = await owner(), P = device(S.cfg), Q = device(emptyConfig('Пустая')); const code = await P.sync.enable(SRV, 'Телефон'); await Q.sync.join(SRV, code, 'Компьютер'); return { ...o, P, Q }; }

test('вошли на телефоне — группа появилась и на компьютере, участник тот же', async () => {
  const { link, P, Q } = await two(); await P.go(() => Fr.joinGroup(link, 'Дана')); await both(P, Q); await Q.go(async () => { assert.ok(Fr.group(), 'группа видна'); await Fr.refresh(); assert.match(Fr.friendsCard(), /Заявка отправлена/); });
  assert.equal(members().length, 2); assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM sync_records').all()).includes(JSON.parse(P.fr).all[0].auth), 'пароль на сервер открыто не уходит');
});
test('уже вошли дважды (как у Даны) — остаётся один участник, лишний уходит сам', async () => {
  const { link, A, P, Q } = await two(); await P.go(() => Fr.joinGroup(link, 'Дана')); await Q.go(() => Fr.joinGroup(link, 'Дана')); swap(A); await Fr.refresh(); for (const m of Fr.group().list.filter(m => !m.me)) await Fr.decide(m.id, true); assert.equal(members().length, 3);
  await both(P, Q); for (const d of [P, Q]) await d.go(() => Fr.refresh()); await both(P, Q); assert.equal(members().length, 2); const id = async d => { let r; await d.go(async () => { await Fr.refresh(); r = [Fr.group().mid, !!Fr.group().gone]; }); return r; };
  const p = await id(P), q = await id(Q); assert.deepEqual(p, q); assert.equal(p[1], false); assert.ok(members().some(m => m.id === p[0]));
});
test('ведущий со второго устройства вошёл по своей же ссылке — остаётся ведущим', async () => {
  const { link, A, P, Q } = await two(); P.fr = A; await Q.go(() => Fr.joinGroup(link, 'Sugich')); await both(P, Q); for (const d of [P, Q]) await d.go(() => Fr.refresh()); await both(P, Q);
  assert.equal(members().length, 1); assert.equal(members()[0].owner, 1); await Q.go(async () => { await Fr.refresh(); assert.equal(Fr.group().owner, true); assert.equal(Fr.linkOf(Fr.group()), link); });
});
test('вышли на одном — исчезла на другом; старая версия на одном из устройств ничего не ломает', async () => {
  const { link, P, Q } = await two(); await P.go(() => Fr.joinGroup(link, 'Дана')); await both(P, Q); await Q.go(() => Fr.leaveGroup()); await both(Q, P); await P.go(() => assert.equal(Fr.group(), null));
  const o = await two(), R = device(emptyConfig('П'), true); await R.sync.join(SRV, o.P.state.code, 'Старое'); await o.P.go(() => Fr.joinGroup(o.link, 'Дана')); await both(o.P, R); await o.P.go(() => assert.ok(Fr.group()));
  const N = device(emptyConfig('x')); N.configs = R.configs; N.state = R.state; await both(N, o.P); await N.go(() => assert.ok(Fr.group(), 'после обновления группа появилась')); await o.P.go(() => assert.ok(Fr.group(), 'и не пропала у первого'));
});
test('подключили синхронизацию «взять с сервера» — своя группа не пропала', async () => {
  const { link, P } = await two(), R = device((() => { const c = emptyConfig('Своя'); c.habits = [{ id: 'h', title: 'Ч', cat: 'other', days: [1] }]; return c; })()); await R.go(() => Fr.joinGroup(link, 'Дана')); await R.sync.join(SRV, P.state.code, 'R'); if (!R.state || !R.state.on) await R.sync.choose('remote'); await both(R, P); await R.go(() => assert.ok(Fr.group())); await P.go(() => assert.ok(Fr.group()));
});
