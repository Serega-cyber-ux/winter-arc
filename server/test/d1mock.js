// Мини-имитация Cloudflare D1 поверх встроенного node:sqlite — для тестов без wrangler.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

// schema — свой SQL вместо schema.sql (например, старая схема без новых столбцов).
export function makeD1(schema) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema ?? readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map(r => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    _exec: () => db.prepare(sql).run(...args)
  });
  return {
    raw: db,
    prepare: sql => stmt(sql),
    batch: async list => { db.exec('BEGIN'); try { list.forEach(s => s._exec()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return list.map(() => ({ success: true })); }
  };
}
