// Синхронизация WINTER ARC между устройствами. Сервер хранит только зашифрованные записи:
// содержимое, названия и даты шифруются на устройстве ключом из кода синхронизации, ключ на сервер не попадает.
// Сервер видит: номер хранилища, хэш пароля записи, номера записей (HMAC), размер и время изменений.
//
// Все запросы — POST с JSON { space, auth, ... }. space — 32 hex, auth — 64 hex (из кода на устройстве).
// Порядок изменений — номер ревизии хранилища (rev), а не часы устройств. Запись принимается, только если
// устройство видело её последнюю версию (base = rev этой записи), иначе сервер возвращает конфликт с текущей
// версией, и устройство решает его само (проигравшая версия уходит в зашифрованную историю на 30 дней).
//
// Отдельно — общие реакции на напоминания: «Сделано» и «Отложить» на одном устройстве снимают или переносят
// это напоминание на других устройствах хранилища (таблица sync_ract, rid напоминания и так открыт серверу push).

const HEX = n => new RegExp(`^[a-f0-9]{${n}}$`);
const isSpace = v => typeof v === 'string' && HEX(32).test(v);
const isAuth = v => typeof v === 'string' && HEX(64).test(v);
const isRid = v => typeof v === 'string' && /^[a-z0-9]{8,64}$/.test(v);
const isDevice = v => typeof v === 'string' && HEX(32).test(v);
const MAX_BLOB = 64 * 1024, MAX_PUSH = 200, PAGE = 500, HIST_DAYS = 30, RACT_DAYS = 3;
const str = (v, n) => String(v ?? '').slice(0, n);

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Строки одинаковой длины сравниваются за одно и то же время.
const same = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

const ready = new WeakSet();
export async function ensureSync(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS sync_spaces (id TEXT PRIMARY KEY, auth TEXT NOT NULL, epoch INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 0, created INTEGER, used INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sync_records (space TEXT NOT NULL, rid TEXT NOT NULL, rev INTEGER NOT NULL, blob TEXT NOT NULL, PRIMARY KEY (space, rid))'),
    db.prepare('CREATE INDEX IF NOT EXISTS sync_records_rev ON sync_records (space, rev)'),
    db.prepare('CREATE TABLE IF NOT EXISTS sync_history (space TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, blob TEXT NOT NULL, PRIMARY KEY (space, id))'),
    db.prepare('CREATE TABLE IF NOT EXISTS sync_devices (space TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (space, device))'),
    db.prepare('CREATE TABLE IF NOT EXISTS sync_ract (space TEXT NOT NULL, rid TEXT NOT NULL, act TEXT NOT NULL, at INTEGER NOT NULL, title TEXT, body TEXT, upd INTEGER NOT NULL, PRIMARY KEY (space, rid))')
  ]);
  ready.add(db);
}

// Хранилище, к которому привязано push-устройство (или null).
export async function spaceOf(db, device) {
  await ensureSync(db);
  const r = await db.prepare('SELECT space FROM sync_devices WHERE device = ?1').bind(device).first();
  return r ? r.space : null;
}
// Реакция на напоминание: запомнить для хранилища и применить к остальным его push-устройствам.
export async function remindAct(db, space, from, a, now) {
  const act = a.act === 's' ? 's' : 'd', rid = str(a.rid, 200);
  const at = act === 's' ? Math.round(+a.at) : now;
  if (!rid || (act === 's' && !(at > now - 60e3 && at < now + 864e5))) return false;
  const others = (await db.prepare('SELECT device FROM sync_devices WHERE space = ?1 AND device != ?2').bind(space, from || '').all()).results.map(r => r.device);
  const st = [db.prepare('INSERT INTO sync_ract (space, rid, act, at, title, body, upd) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(space, rid) DO UPDATE SET act = ?3, at = ?4, title = ?5, body = ?6, upd = ?7').bind(space, rid, act, at, str(a.title, 200), str(a.body, 300), now),
    db.prepare('DELETE FROM sync_ract WHERE space = ?1 AND upd < ?2').bind(space, now - RACT_DAYS * 864e5)];
  for (const d of others) {
    if (act === 'd') st.push(db.prepare('DELETE FROM reminders WHERE device = ?1 AND rid = ?2').bind(d, rid));
    else st.push(db.prepare('INSERT INTO reminders (device, rid, at, title, body, snooze) SELECT ?1, ?2, ?3, ?4, ?5, 1 WHERE EXISTS (SELECT 1 FROM devices WHERE id = ?1) ON CONFLICT(device, rid) DO UPDATE SET at = ?3, snooze = 1, n = 0').bind(d, rid, at, str(a.title, 200), str(a.body, 300)));
  }
  await db.batch(st);
  return true;
}
// Для PUT /sync устройства из хранилища: «Сделано» на другом устройстве — не присылать; «Отложить» — в новое время.
export async function filterByActs(db, device, list, now) {
  const space = await spaceOf(db, device); if (!space) return list;
  const acts = (await db.prepare('SELECT rid, act, at FROM sync_ract WHERE space = ?1 AND upd >= ?2').bind(space, now - RACT_DAYS * 864e5).all()).results;
  if (!acts.length) return list;
  const m = new Map(acts.map(a => [a.rid, a]));
  return list.filter(r => !(m.has(r.id) && m.get(r.id).act === 'd')).map(r => (m.has(r.id) ? { ...r, at: m.get(r.id).at } : r));
}

export async function handleSync(pathname, b, db, json, now) {
  if (!pathname.startsWith('/s/')) return null;
  await ensureSync(db);
  if (!isSpace(b.space) || !isAuth(b.auth)) return json({ error: 'space' }, 400);
  const hash = await sha256(b.auth);
  let sp = await db.prepare('SELECT id, auth, epoch, rev FROM sync_spaces WHERE id = ?1').bind(b.space).first();
  if (pathname === '/s/open' && !sp && b.create) {
    await db.prepare('INSERT INTO sync_spaces (id, auth, epoch, rev, created, used) VALUES (?1, ?2, 1, 0, ?3, ?3)').bind(b.space, hash, now).run();
    sp = { id: b.space, auth: hash, epoch: 1, rev: 0 };
    return json({ ok: true, created: true, epoch: 1, rev: 0, now });
  }
  if (!sp) return json({ error: 'gone' }, 404);
  if (!same(sp.auth, hash)) return json({ error: 'auth' }, 403);
  const S = b.space, head = { epoch: sp.epoch, now };
  await db.prepare('UPDATE sync_spaces SET used = ?2 WHERE id = ?1').bind(S, now).run();

  if (pathname === '/s/open') return json({ ok: true, created: false, epoch: sp.epoch, rev: sp.rev, now });

  if (pathname === '/s/pull') {
    const since = Math.max(0, Math.round(+b.since || 0));
    const L = (await db.prepare('SELECT rid, rev, blob FROM sync_records WHERE space = ?1 AND rev > ?2 ORDER BY rev LIMIT ?3').bind(S, since, PAGE + 1).all()).results;
    const more = L.length > PAGE; if (more) L.length = PAGE;
    return json({ ...head, rev: L.length ? L[L.length - 1].rev : Math.max(since, more ? since : sp.rev), top: sp.rev, more, records: L });
  }

  if (pathname === '/s/push') {
    if (+b.epoch !== sp.epoch) return json({ error: 'epoch', ...head }, 409);
    const list = Array.isArray(b.records) ? b.records : [];
    if (list.length > MAX_PUSH) return json({ error: 'records' }, 400);
    const applied = [], conflicts = [];
    for (const r of list) {
      if (!r || !isRid(r.rid) || typeof r.blob !== 'string' || r.blob.length > MAX_BLOB) return json({ error: 'record' }, 400);
      const cur = await db.prepare('SELECT rev, blob FROM sync_records WHERE space = ?1 AND rid = ?2').bind(S, r.rid).first();
      const base = Math.max(0, Math.round(+r.base || 0));
      if ((cur ? cur.rev : 0) !== base) { conflicts.push({ rid: r.rid, rev: cur.rev, blob: cur.blob }); continue; }
      const nr = (await db.prepare('UPDATE sync_spaces SET rev = rev + 1 WHERE id = ?1 RETURNING rev').bind(S).first()).rev;
      // Запись условная: если между чтением и записью её успел изменить другой запрос, она не перезапишется.
      await db.prepare('INSERT INTO sync_records (space, rid, rev, blob) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(space, rid) DO UPDATE SET rev = ?3, blob = ?4 WHERE sync_records.rev = ?5').bind(S, r.rid, nr, r.blob, base).run();
      const now2 = await db.prepare('SELECT rev, blob FROM sync_records WHERE space = ?1 AND rid = ?2').bind(S, r.rid).first();
      if (now2.rev === nr) applied.push({ rid: r.rid, rev: nr }); else conflicts.push({ rid: r.rid, rev: now2.rev, blob: now2.blob });
    }
    const top = (await db.prepare('SELECT rev FROM sync_spaces WHERE id = ?1').bind(S).first()).rev;
    return json({ ...head, top, applied, conflicts });
  }

  // «Взять данные с этого устройства»: новая эпоха, все записи хранилища удаляются; другие устройства,
  // увидев новую эпоху, сохраняют у себя копию и принимают данные этого устройства.
  if (pathname === '/s/reset') {
    await db.batch([db.prepare('DELETE FROM sync_records WHERE space = ?1').bind(S), db.prepare('UPDATE sync_spaces SET epoch = epoch + 1, rev = 0 WHERE id = ?1').bind(S)]);
    return json({ ok: true, epoch: sp.epoch + 1, rev: 0, now });
  }

  if (pathname === '/s/history/add') {
    const items = Array.isArray(b.items) ? b.items.slice(0, 100) : [];
    const st = items.filter(x => x && isRid(x.id) && typeof x.blob === 'string' && x.blob.length <= MAX_BLOB)
      .map(x => db.prepare('INSERT OR REPLACE INTO sync_history (space, id, at, blob) VALUES (?1, ?2, ?3, ?4)').bind(S, x.id, now, x.blob));
    st.push(db.prepare('DELETE FROM sync_history WHERE space = ?1 AND at < ?2').bind(S, now - HIST_DAYS * 864e5));
    await db.batch(st);
    return json({ ok: true, added: st.length - 1 });
  }
  if (pathname === '/s/history') {
    const L = (await db.prepare('SELECT id, at, blob FROM sync_history WHERE space = ?1 AND at >= ?2 ORDER BY at DESC LIMIT 300').bind(S, now - HIST_DAYS * 864e5).all()).results;
    return json({ ok: true, items: L, now });
  }
  if (pathname === '/s/history/del') {
    if (!isRid(b.id)) return json({ error: 'id' }, 400);
    await db.prepare('DELETE FROM sync_history WHERE space = ?1 AND id = ?2').bind(S, b.id).run();
    return json({ ok: true });
  }

  // Push-устройство этого хранилища — чтобы «Сделано» и «Отложить» доходили до него, даже если оно не открыто.
  if (pathname === '/s/device') {
    if (!isDevice(b.device)) return json({ error: 'device' }, 400);
    if (b.remove) await db.prepare('DELETE FROM sync_devices WHERE device = ?1').bind(b.device).run();
    else await db.batch([db.prepare('DELETE FROM sync_devices WHERE device = ?1').bind(b.device), db.prepare('INSERT INTO sync_devices (space, device) VALUES (?1, ?2)').bind(S, b.device)]);
    return json({ ok: true });
  }
  if (pathname === '/s/remind') {
    const ok = await remindAct(db, S, isDevice(b.device) ? b.device : '', b, now);
    return json({ ok }, ok ? 200 : 400);
  }
  if (pathname === '/s/ract') {
    const L = (await db.prepare('SELECT rid, act, at, title, body, upd FROM sync_ract WHERE space = ?1 AND upd >= ?2').bind(S, now - RACT_DAYS * 864e5).all()).results;
    return json({ ok: true, items: L, now });
  }
  // Удалить хранилище целиком (смена кода): другие устройства увидят «gone» и попросят новый код.
  if (pathname === '/s/delete') {
    await db.batch(['sync_records', 'sync_history', 'sync_devices', 'sync_ract'].map(t => db.prepare(`DELETE FROM ${t} WHERE space = ?1`).bind(S)).concat(db.prepare('DELETE FROM sync_spaces WHERE id = ?1').bind(S)));
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}
