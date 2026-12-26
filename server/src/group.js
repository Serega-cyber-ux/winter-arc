// Челлендж с друзьями. Сервер хранит только: номер группы, хэши паролей, срок ссылки-приглашения и
// зашифрованную запись каждого участника (имя, процент дня, серия, дата). Ключ шифра — в ссылке, на сервер не попадает.
// Записи отдаются только подтверждённым участникам. Названия дел и дневник приложение сюда не отправляет.
//
// Все запросы — POST с JSON { group, member, auth, ... }: group и member — 32 hex, auth и invite — 64 hex.
const hex = n => v => typeof v === 'string' && v.length === n && /^[a-f0-9]+$/.test(v);
const isId = hex(32), isSecret = hex(64);
const isBlob = v => typeof v === 'string' && v.length > 0 && v.length <= 2048;
export const MAX_MEMBERS = 10, MAX_GROUPS = 200, INVITE_MS = 7 * 864e5, IDLE_MS = 60 * 864e5;

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS grp (id TEXT PRIMARY KEY, invite TEXT, until INTEGER NOT NULL DEFAULT 0, created INTEGER, used INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS grp_members (grp TEXT NOT NULL, id TEXT NOT NULL, auth TEXT NOT NULL, owner INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 0, blob TEXT NOT NULL, joined INTEGER, upd INTEGER, PRIMARY KEY (grp, id))')
  ]);
  ready.add(db);
}
// Группа, которой никто не пользовался 60 дней, удаляется со всеми записями (вызывается по расписанию).
export async function cleanGroups(db, now) {
  await ensure(db);
  await db.batch([db.prepare('DELETE FROM grp_members WHERE grp IN (SELECT id FROM grp WHERE used < ?1)').bind(now - IDLE_MS), db.prepare('DELETE FROM grp WHERE used < ?1').bind(now - IDLE_MS)]);
}
const drop = (db, G) => db.batch([db.prepare('DELETE FROM grp_members WHERE grp = ?1').bind(G), db.prepare('DELETE FROM grp WHERE id = ?1').bind(G)]);

export async function handleGroup(pathname, b, db, json, now) {
  await ensure(db);
  const G = b.group, M = b.member;
  if (!isId(G) || !isId(M) || !isSecret(b.auth)) return json({ error: 'group' }, 400);
  const hash = await sha256(b.auth);
  const me = await db.prepare('SELECT auth, owner, ok FROM grp_members WHERE grp = ?1 AND id = ?2').bind(G, M).first();
  if (me && !same(me.auth, hash)) return json({ error: 'gone' }, 404);

  if (pathname === '/g/create') {
    if (!isSecret(b.invite) || !isBlob(b.blob)) return json({ error: 'data' }, 400);
    if (await db.prepare('SELECT id FROM grp WHERE id = ?1').bind(G).first()) return me && me.owner ? json({ ok: true, until: now + INVITE_MS }) : json({ error: 'exists' }, 409);
    if ((await db.prepare('SELECT count(*) AS n FROM grp').first()).n >= MAX_GROUPS) return json({ error: 'full' }, 409);
    await db.batch([db.prepare('INSERT INTO grp (id, invite, until, created, used) VALUES (?1, ?2, ?3, ?4, ?4)').bind(G, await sha256(b.invite), now + INVITE_MS, now),
      db.prepare('INSERT INTO grp_members (grp, id, auth, owner, ok, blob, joined, upd) VALUES (?1, ?2, ?3, 1, 1, ?4, ?5, ?5)').bind(G, M, hash, b.blob, now)]);
    return json({ ok: true, until: now + INVITE_MS });
  }
  // Вход по приглашению: участник ждёт подтверждения и до него не видит никого.
  if (pathname === '/g/join') {
    if (me) return json({ ok: true, wait: !me.ok });
    if (!isSecret(b.invite) || !isBlob(b.blob)) return json({ error: 'data' }, 400);
    const g = await db.prepare('SELECT invite, until FROM grp WHERE id = ?1').bind(G).first();
    if (!g || !g.invite || g.until < now || !same(g.invite, await sha256(b.invite))) return json({ error: 'invite' }, 403);
    // Число мест проверяется в самом запросе, чтобы одновременные входы его не превысили.
    await db.prepare('INSERT INTO grp_members (grp, id, auth, owner, ok, blob, joined, upd) SELECT ?1, ?2, ?3, 0, 0, ?4, ?5, ?5 WHERE (SELECT count(*) FROM grp_members WHERE grp = ?1) < ?6').bind(G, M, hash, b.blob, now, MAX_MEMBERS).run();
    if (!await db.prepare('SELECT id FROM grp_members WHERE grp = ?1 AND id = ?2').bind(G, M).first()) return json({ error: 'full' }, 409);
    return json({ ok: true, wait: true });
  }

  if (!me) return json({ error: 'gone' }, 404);
  await db.prepare('UPDATE grp SET used = ?2 WHERE id = ?1').bind(G, now).run();

  if (pathname === '/g/put') {
    if (!isBlob(b.blob)) return json({ error: 'data' }, 400);
    await db.prepare('UPDATE grp_members SET blob = ?3, upd = ?4 WHERE grp = ?1 AND id = ?2').bind(G, M, b.blob, now).run();
    return json({ ok: true });
  }
  if (pathname === '/g/list') {
    if (!me.ok) return json({ ok: true, wait: true });
    const L = (await db.prepare(`SELECT id, owner, ok, blob, upd FROM grp_members WHERE grp = ?1 ${me.owner ? '' : 'AND ok = 1'} ORDER BY joined, id`).bind(G).all()).results;
    const g = await db.prepare('SELECT until FROM grp WHERE id = ?1').bind(G).first();
    return json({ ok: true, wait: false, owner: !!me.owner, members: L, ...(me.owner ? { until: g.until } : {}) });
  }
  // Выйти: запись участника удаляется сразу. Уходит создатель — группу ведёт следующий; больше никого нет — группы нет.
  if (pathname === '/g/leave') {
    const next = me.owner ? await db.prepare('SELECT id FROM grp_members WHERE grp = ?1 AND ok = 1 AND id != ?2 ORDER BY joined, id LIMIT 1').bind(G, M).first() : null;
    if (me.owner && !next) await drop(db, G);
    else await db.batch([db.prepare('DELETE FROM grp_members WHERE grp = ?1 AND id = ?2').bind(G, M),
      ...(next ? [db.prepare('UPDATE grp_members SET owner = 1 WHERE grp = ?1 AND id = ?2').bind(G, next.id), db.prepare('UPDATE grp SET until = 0 WHERE id = ?1').bind(G)] : [])]);
    return json({ ok: true });
  }

  if (!['/g/ok', '/g/kick', '/g/invite', '/g/delete'].includes(pathname)) return json({ error: 'not found' }, 404);
  if (!me.owner) return json({ error: 'owner' }, 403);
  if (pathname === '/g/ok') {
    if (!isId(b.id)) return json({ error: 'id' }, 400);
    await db.prepare('UPDATE grp_members SET ok = 1 WHERE grp = ?1 AND id = ?2').bind(G, b.id).run();
  }
  // Исключить или отклонить. Вместе с исключением старая ссылка перестаёт работать.
  if (pathname === '/g/kick') {
    if (!isId(b.id) || b.id === M) return json({ error: 'id' }, 400);
    await db.batch([db.prepare('UPDATE grp SET until = 0 WHERE id = ?1 AND EXISTS (SELECT 1 FROM grp_members WHERE grp = ?1 AND id = ?2 AND ok = 1)').bind(G, b.id), db.prepare('DELETE FROM grp_members WHERE grp = ?1 AND id = ?2').bind(G, b.id)]);
  }
  if (pathname === '/g/invite') {
    if (!isSecret(b.invite)) return json({ error: 'data' }, 400);
    await db.prepare('UPDATE grp SET invite = ?2, until = ?3 WHERE id = ?1').bind(G, await sha256(b.invite), now + INVITE_MS).run();
    return json({ ok: true, until: now + INVITE_MS });
  }
  if (pathname === '/g/delete') await drop(db, G);
  return json({ ok: true });
}
