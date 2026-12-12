import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../js/store.js';
import { parseText } from '../js/parse.js';
import { applyDraft } from '../js/personalize.js';
import { fresh } from './helpers.js';

test('applyDraft: ночное дело сохраняется с концом (раньше конец отбрасывался)', () => {
  fresh();
  const r = applyDraft(parseText('каждый день 23:00–07:00 сон'), 'add');
  assert.equal(r.n, 1);
  assert.equal(S.cfg.schedule[0].start, '23:00');
  assert.equal(S.cfg.schedule[0].end, '07:00');
});

test('applyDraft: лимит задач 0 из файла не теряется', () => {
  fresh();
  const d = parseText('Правила:\nперерыв 0 минут'); d.settings.maxTaskHours = 0;
  applyDraft(d, 'add');
  assert.equal(S.cfg.settings.maxTaskHours, 0);
  assert.equal(S.cfg.settings.bufferMin, 0);
});
