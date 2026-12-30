// Ядро синхронизации: не зависит от браузера (хранилище и сеть передаются снаружи), поэтому его проверяют
// тесты с двумя «устройствами» против настоящего кода сервера.
//
// Как это работает:
// 1. Все конфигурации раскладываются на записи (syncmodel.js). То, что изменилось с прошлой синхронизации,
//    становится «ожидающим отправки» (pend) — это переживает работу без интернета и перезапуск.
// 2. С сервера забираются новые записи (по номеру ревизии). Если та же запись изменена и здесь, побеждает
//    одна версия по правилу wins(), проигравшая уходит в зашифрованную историю (30 дней), её можно вернуть.
// 3. Ожидающие записи отправляются с номером версии, которую устройство видело. Если кто-то успел раньше —
//    сервер возвращает конфликт, и он решается так же.
// 4. Новая эпоха (другое устройство выбрало «взять мои данные») — сначала копия здесь, затем данные сервера.
import { flatten, known, unflatten, cidOf, wins, hlc, hashOf, summary, hasData, describe } from './syncmodel.js';
import { newCode, deriveKeys, ridOf, seal, unseal, randomId } from './synccrypto.js';

const E = encodeURIComponent;
const BATCH = 100;

export function createSync({ adapter, fetchFn = (...a) => fetch(...a), now = () => Date.now() }) {
  let K = null, Kcode = '', running = null, joining = null;
  // Группы друзей (f/<группа>) лежат отдельно от конфигураций: их хранит js/friends.js. had — что было здесь в начале обмена.
  const isExtra = k => !!adapter.extra && k.startsWith('f/'); let had = new Set();
  const st = () => adapter.getState();
  const put = s => adapter.setState(s);
  const keys = async s => { if (!K || Kcode !== s.code) { K = await deriveKeys(s.code); Kcode = s.code; } return K; };

  async function post(s, path, body = {}) {
    const k = await keys(s), t0 = now();
    let r;
    try { r = await fetchFn(s.server.replace(/\/+$/, '') + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ space: k.space, auth: k.auth, ...body }) }); }
    catch (e) { const err = new Error('Нет связи с сервером синхронизации.'); err.code = 'offline'; throw err; }
    let j = {}; try { j = await r.json(); } catch (e) {}
    // Поправка часов по серверу: неправильные часы устройства не влияют на порядок изменений.
    // Оценка неточна на половину времени запроса: в этих пределах прежнюю поправку не трогаем, иначе
    // она «прыгала» бы с каждым запросом и меняла, чья правка позже.
    if (j && j.now) { const t1 = now(), est = Math.round(j.now - (t0 + t1) / 2); if (Math.abs(est - (s.off || 0)) > (t1 - t0) / 2 + 1) s.off = est; }
    if (!r.ok) {
      const msg = { gone: 'Хранилище не найдено: код неверный или его сменили на другом устройстве.', auth: 'Код не подходит к этому хранилищу.', epoch: 'Данные заменили на другом устройстве.' }[j.error] || 'Сервер синхронизации ответил ошибкой ' + r.status + '.';
      const err = new Error(msg); err.code = j.error || 'http'; err.epoch = j.epoch; throw err;
    }
    return j;
  }
  const clock = s => (s.t = hlc(now() + (s.off || 0), s.t));

  // Текущие записи устройства: все конфигурации + сведения об устройствах.
  function current(s) {
    const m = new Map();
    // В проверенном виде (normalize): запись, только что созданная формой, и та же запись после загрузки
    // выглядят одинаково — иначе другое устройство считало бы её изменённой.
    adapter.configs().forEach(c => { let n = c; try { n = adapter.normalize(JSON.parse(JSON.stringify(c))); } catch (e) {} flatten(n, m); });
    // Прежняя версия приложения сохранила группы, не зная, что это: принимаем их, а не считаем удалёнными.
    const held = Object.entries(s.misc || {}).filter(([k]) => isExtra(k));
    if (held.length) { held.forEach(([k]) => { delete s.misc[k]; }); adapter.applyExtra(held, [], new Set()); }
    Object.entries(s.misc || {}).forEach(([k, v]) => m.set(k, v));
    if (adapter.extra) { const X = adapter.extra(); had = new Set(X.map(x => x[0])); X.forEach(([k, v]) => m.set(k, v)); }
    m.set('d/' + s.dev, adapter.device());
    return m;
  }
  // Что изменилось на этом устройстве с прошлой синхронизации.
  // Время правки — когда изменение замечено (при сохранении, mark()), а не когда отправлено: правка, сделанная
  // без интернета утром, не перебивает более позднюю с другого устройства. Уже ожидающая запись получает новое
  // время, только если изменилась снова (ph — её вид при прошлой отметке). Одно время на все записи отметки.
  function markLocal(s, cur) {
    let t = 0; const at = () => t || (t = clock(s));
    for (const [k, v] of cur) {
      const rec = s.recs[k], h = hashOf(v), p = s.pend[k];
      if (rec && !rec.x && rec.h === h) { delete s.pend[k]; continue; }
      if (p) { if (p.ph !== h) { p.t = at(); p.ph = h; } }
      else s.pend[k] = { g: (rec ? rec.g : 0) + 1, t: at(), ph: h };
    }
    for (const k of Object.keys(s.recs)) if (!s.recs[k].x && !cur.has(k) && known(k) && (!s.pend[k] || s.pend[k].ph !== null)) s.pend[k] = { g: s.pend[k] ? s.pend[k].g : s.recs[k].g + 1, t: at(), ph: null };
    for (const k of Object.keys(s.pend)) if (!cur.has(k) && (!s.recs[k] || s.recs[k].x)) delete s.pend[k];
  }
  const envOf = (s, k, cur) => ({ k, v: cur.has(k) ? cur.get(k) : null, g: s.pend[k].g, t: s.pend[k].t, d: s.dev });
  const setRec = (s, R, rid, srev) => { s.recs[R.k] = { r: rid, g: R.g, t: R.t, d: R.d, h: hashOf(R.v), s: srev, x: R.v === null }; };
  const setCur = (cur, k, v) => { if (v === null || v === undefined) cur.delete(k); else cur.set(k, v); };

  // Пришла версия записи R с сервера (номер srev).
  function incoming(s, cur, ctx, R, rid, srev) {
    const k = R.k; s.t = Math.max(s.t || 0, R.t || 0);
    if (s.pend[k]) {
      const L = envOf(s, k, cur);
      if (wins(R, L, k)) { if (!k.startsWith('f/') && L.v !== null && hashOf(L.v) !== hashOf(R.v)) ctx.hist.push({ ...L, by: R.d }); setCur(cur, k, R.v); delete s.pend[k]; setRec(s, R, rid, srev); ctx.changed = true; }
      else { if (!k.startsWith('f/') && R.v !== null && hashOf(L.v) !== hashOf(R.v)) ctx.hist.push({ ...R, by: s.dev }); setRec(s, R, rid, srev); if (s.pend[k].g < R.g) s.pend[k].g = R.g; }
    } else {
      const was = cur.has(k) ? hashOf(cur.get(k)) : null;
      setCur(cur, k, R.v); setRec(s, R, rid, srev);
      if (was !== (R.v === null ? null : hashOf(R.v))) ctx.changed = true;
    }
  }

  async function pullAll(s, since) {
    const k = await keys(s), out = []; let rev = since, epoch = s.epoch;
    for (let i = 0; i < 1000; i++) {
      const j = await post(s, '/s/pull', { since: rev });
      epoch = j.epoch;
      for (const r of j.records) { try { out.push({ R: await unseal(k, r.rid, r.blob), rid: r.rid, srev: r.rev }); } catch (e) { /* чужая или повреждённая запись — пропускаем */ } }
      rev = j.rev; if (!j.more) break;
    }
    return { list: out, rev, epoch };
  }
  async function pushPending(s, cur, ctx) {
    const k = await keys(s);
    for (let round = 0; round < 6; round++) {
      const P = Object.keys(s.pend); if (!P.length) return;
      for (let i = 0; i < P.length; i += BATCH) {
        const part = P.slice(i, i + BATCH), envs = {}, recs = [];
        for (const key of part) {
          if (!s.pend[key]) continue;
          const rid = (s.recs[key] && s.recs[key].r) || await ridOf(k, key), env = envOf(s, key, cur);
          envs[rid] = env; recs.push({ rid, base: s.recs[key] ? s.recs[key].s : 0, blob: await seal(k, rid, env) });
        }
        if (!recs.length) continue;
        const j = await post(s, '/s/push', { epoch: s.epoch, records: recs });
        j.applied.forEach(a => { const env = envs[a.rid]; setRec(s, env, a.rid, a.rev); delete s.pend[env.k]; });
        for (const c of j.conflicts) { try { incoming(s, cur, ctx, await unseal(k, c.rid, c.blob), c.rid, c.rev); } catch (e) {} }
        put(s);
      }
    }
  }
  async function sendHistory(s, ctx) {
    if (!ctx.hist.length) return;
    const k = await keys(s), items = [];
    for (const h of ctx.hist.splice(0)) { const id = randomId(); items.push({ id, blob: await seal(k, id, { ...h, lost: now() + (s.off || 0) }) }); }
    for (let i = 0; i < items.length; i += 100) await post(s, '/s/history/add', { items: items.slice(i, i + 100) });
  }
  // Записать собранные записи обратно в конфигурации устройства.
  function writeBack(s, cur) {
    const local = new Map(adapter.configs().map(c => [c.meta.id, c])), cids = new Set();
    for (const k of cur.keys()) { const id = cidOf(k); if (id && k === 'c/' + E(id)) cids.add(id); }
    const write = [...cids].map(id => adapter.normalize(unflatten(id, cur, local.get(id) || null, adapter.base)));
    const remove = [...local.keys()].filter(id => !cids.has(id));
    s.misc = {}; for (const [k, v] of cur) if (!k.startsWith('c/') && k !== 'd/' + s.dev && !isExtra(k)) s.misc[k] = v;
    adapter.apply(write, remove);
    if (adapter.extra) adapter.applyExtra([...cur].filter(([k]) => isExtra(k)), Object.keys(s.recs).filter(k => isExtra(k) && s.recs[k].x && !cur.has(k)), had);
  }
  async function linkPush(s) {
    const p = adapter.device().push || '';
    if (p && s.linked !== p) { await post(s, '/s/device', { device: p }); s.linked = p; put(s); }
    if (s.ract && s.ract.length) { // реакции на напоминания, нажатые без интернета
      while (s.ract.length) { await post(s, '/s/remind', { ...s.ract[0], device: p }); s.ract.shift(); put(s); }
    }
    if (adapter.onActs) { const j = await post(s, '/s/ract'); adapter.onActs(j.items || []); }
  }

  async function syncOnce(s) {
    const cur = current(s), ctx = { hist: [], changed: false };
    markLocal(s, cur); put(s);
    let p = await pullAll(s, s.rev);
    if (s.epoch && p.epoch !== s.epoch) return adopt(s, p.epoch);
    // Подключилось ещё одно устройство (объединение) — сначала копия данных здесь.
    const join = p.list.find(x => x.R.k === 'x/join' && x.R.v && x.R.v.dev !== s.dev);
    if (join) adapter.backup('Перед объединением с устройством «' + (join.R.v.name || 'другое') + '»');
    p.list.forEach(x => incoming(s, cur, ctx, x.R, x.rid, x.srev));
    s.rev = p.rev; s.epoch = p.epoch; put(s);
    try { await pushPending(s, cur, ctx); }
    catch (e) { if (e.code === 'epoch') return adopt(s, e.epoch); throw e; }
    if (ctx.changed) writeBack(s, cur);
    await sendHistory(s, ctx);
    s.last = now(); s.err = ''; put(s);
    await linkPush(s);
    return { changed: ctx.changed };
  }
  // Данные заменили на другом устройстве: копия здесь, затем принять данные сервера целиком.
  async function adopt(s, epoch) {
    adapter.backup('Перед заменой данными другого устройства');
    s.recs = {}; s.pend = {}; s.rev = 0; s.epoch = epoch; s.misc = {};
    const p = await pullAll(s, 0), cur = new Map();
    p.list.forEach(x => { setCur(cur, x.R.k, x.R.v); setRec(s, x.R, x.rid, x.srev); });
    s.rev = p.rev; s.epoch = p.epoch;
    writeBack(s, cur); put(s);
    return syncOnce(s);
  }

  const api = {
    on: () => !!(st() && st().on),
    state: () => st(),
    // Сохранение на устройстве: запомнить время изменений сейчас (без сети). Отправка — потом, syncNow().
    mark() {
      const s = st(); if (!s || !s.on || running) return;
      markLocal(s, current(s)); put(s);
    },
    async syncNow() {
      const s = st(); if (!s || !s.on) return null;
      if (running) return running;
      running = syncOnce(s).catch(e => { s.err = e.message; s.errCode = e.code || ''; put(s); throw e; }).finally(() => { running = null; });
      return running;
    },
    // Первое устройство: новый код и новое хранилище.
    async enable(server, name) {
      const code = newCode(), s = { on: true, server, code, dev: randomId().slice(0, 16), name, epoch: 0, rev: 0, t: 0, off: 0, recs: {}, pend: {}, misc: {}, ract: [] };
      const j = await post(s, '/s/open', { create: true });
      adapter.backup('Перед включением синхронизации');
      s.epoch = j.epoch; put(s);
      await api.syncNow();
      return code;
    },
    // Следующее устройство: подключение по коду. Если данные есть и здесь, и на сервере — ничего не перезаписываем,
    // а показываем, что где есть, и ждём выбора: объединить, взять с сервера или взять с этого устройства.
    async join(server, code, name) {
      const s = { on: false, server, code, dev: randomId().slice(0, 16), name, epoch: 0, rev: 0, t: 0, off: 0, recs: {}, pend: {}, misc: {}, ract: [] };
      const o = await post(s, '/s/open', { create: false }); s.epoch = o.epoch;
      const p = await pullAll(s, 0), remote = new Map();
      p.list.forEach(x => setCur(remote, x.R.k, x.R.v));
      adapter.backup('Перед подключением к синхронизации');
      const local = current(s), ls = summary(local), rs = summary(remote);
      const devs = [...remote.entries()].filter(([k, v]) => k.startsWith('d/') && v).map(([, v]) => v.name);
      joining = { s, p };
      // Данные только с одной стороны — перезаписывать нечего: пустое устройство берёт данные сервера,
      // пустой сервер — данные этого устройства (пустая конфигурация по умолчанию не добавляется второй).
      if (!hasData(ls)) { await api.choose('remote'); return { auto: 'remote' }; }
      if (!hasData(rs)) { await api.choose('local'); return { auto: 'local' }; }
      return { choose: true, local: ls, remote: rs, remoteName: devs[devs.length - 1] || 'другое устройство' };
    },
    async choose(mode) {
      if (!joining) throw new Error('Подключение не начато.');
      const { s, p } = joining; joining = null; s.on = true;
      if (mode === 'remote') {
        const cur = new Map(); p.list.forEach(x => { setCur(cur, x.R.k, x.R.v); setRec(s, x.R, x.rid, x.srev); });
        s.rev = p.rev; put(s); writeBack(s, cur);
      } else if (mode === 'local') {
        const j = await post(s, '/s/reset'); s.epoch = j.epoch; s.rev = 0; put(s);
        s.misc = { 'x/join': { dev: s.dev, name: s.name, at: now() } };
      } else {
        const cur = current(s), ctx = { hist: [], changed: false };
        markLocal(s, cur);
        p.list.forEach(x => incoming(s, cur, ctx, x.R, x.rid, x.srev));
        s.rev = p.rev; writeBack(s, cur);
        // Отметка о подключении: другие устройства, увидев её, сначала сохранят у себя копию.
        s.misc['x/join'] = { dev: s.dev, name: s.name, at: now() }; put(s);
        await sendHistory(s, ctx);
      }
      put(s);
      await api.syncNow();
      return true;
    },
    cancelJoin() { joining = null; },
    // История: проигравшие версии за 30 дней.
    async history() {
      const s = st(), k = await keys(s), j = await post(s, '/s/history'), out = [];
      for (const it of j.items) { try { const h = await unseal(k, it.id, it.blob); out.push({ id: it.id, at: it.at, key: h.k, v: h.v, d: h.d, by: h.by, what: describe(h.k, h.v) }); } catch (e) {} }
      return out;
    },
    // Вернуть версию из истории: это новое изменение на этом устройстве (оно видит текущую версию, поэтому побеждает).
    async restore(item) {
      const s = st(), cur = current(s);
      setCur(cur, item.key, item.v);
      if (item.key.startsWith('c/')) {
        const id = cidOf(item.key), mk = 'c/' + E(id);
        if (!cur.has(mk)) { const m = (await api.history()).find(h => h.key === mk && h.v); cur.set(mk, m ? m.v : { name: 'Восстановленный профиль', created: now() }); }
      }
      writeBack(s, cur); put(s);
      await post(s, '/s/history/del', { id: item.id });
      return api.syncNow();
    },
    // Реакция на напоминание: «Сделано» (d) или «Отложить» (s) — снять или перенести его на других устройствах.
    async remind(rid, act, at, title = '', body = '') {
      const s = st(); if (!s || !s.on || String(rid).startsWith('test:')) return;
      (s.ract || (s.ract = [])).push({ rid, act, at, title, body }); s.ract = s.ract.slice(-50); put(s);
      try { await linkPush(s); } catch (e) { /* без интернета — отправится при следующей синхронизации */ }
    },
    devices() { const s = st(); if (!s) return []; const L = Object.entries(s.misc || {}).filter(([k, v]) => k.startsWith('d/') && v).map(([k, v]) => ({ id: k.slice(2), name: v.name, me: false })); return [{ id: s.dev, name: s.name, me: true }, ...L]; },
    async disable() {
      const s = st(); if (!s) return;
      const p = adapter.device().push; if (p && s.linked) try { await post(s, '/s/device', { device: p, remove: true }); } catch (e) {}
      put(null); K = null;
    },
    // Сменить код (если старый мог попасть к посторонним): данные переезжают в новое хранилище, старое удаляется.
    async changeCode() {
      const s = st(); try { await post(s, '/s/delete'); } catch (e) {}
      put(null); K = null;
      return api.enable(s.server, s.name);
    }
  };
  return api;
}
