// Структура разделов: каждый пункт ровно в одном разделе, у кнопок и полей есть обработчики.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.Notification = { permission: 'default' };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test', platform: '', maxTouchPoints: 0 }, configurable: true });
globalThis.matchMedia = () => ({ matches: false });
globalThis.location = { protocol: 'https:', search: '', pathname: '/' };
globalThis.document = { documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} }, querySelector: () => null, addEventListener() {}, getElementById: () => null };

const { fresh } = await import('./helpers.js');
const { snapshot } = await import('../js/store.js');
const { UI, ACTIONS } = await import('../js/ui.js');
const { CHANGES } = await import('../js/forms.js');
const { PCHANGES } = await import('../js/personalize.js');
const { SCHANGES } = await import('../js/settings.js');
const { viewNotify, viewLook, viewData, viewSettings } = await import('../js/sections.js');
await import('../js/alarm.js');

const SECTIONS = { notify: viewNotify, look: viewLook, data: viewData, settings: viewSettings };
const render = () => { const o = {}; for (const [id, v] of Object.entries(SECTIONS)) { UI.tab = id; o[id] = v(); } return o; };

test('каждый пункт — ровно в одном разделе, на своём месте', () => {
  fresh(); snapshot();
  const html = render();
  const where = {
    'data-a="p-pick"': 'data', 'data-a="s-key"': 'data', 'data-c="s-cfg"': 'data', 'data-a="s-new"': 'data', 'data-a="backup-one"': 'data', 'data-a="restore"': 'data', 'data-a="s-reset"': 'data', 'data-a="p-undo"': 'data',
    'data-a="th-tab"': 'look', 'data-a="s-desc"': 'look', 'data-c="s-name"': 'look',
    'data-a="al-test"': 'notify', 'data-c="n-tone"': 'notify', 'data-a="n-def"': 'notify', 'data-a="cal-export"': 'notify', 'data-a="n-alarms"': 'notify', 'Журнал уведомлений': 'notify',
    'data-c="s-set"': 'settings', 'data-c="s-season"': 'settings', 'data-a="s-cat-add"': 'settings'
  };
  for (const [mark, tab] of Object.entries(where)) {
    const hits = Object.keys(html).filter(id => html[id].includes(mark));
    assert.deepEqual(hits, [tab], mark);
    assert.equal(html[tab].split(mark).length - 1 >= 1, true);
  }
  assert.equal((html.data.match(/data-a="p-undo"/g) || []).length, 1);
  assert.equal(html.data.includes('id="p-style"'), false);
});

test('у всех кнопок и полей разделов есть обработчики', () => {
  fresh();
  const all = { ...CHANGES, ...PCHANGES, ...SCHANGES };
  for (const [id, h] of Object.entries(render())) {
    for (const [, a] of h.matchAll(/data-a="([^"]+)"/g)) assert.ok(a === 'go' || ACTIONS[a], `${id}: ${a}`);
    for (const [, c] of h.matchAll(/data-c="([^"]+)"/g)) assert.ok(all[c], `${id}: ${c}`);
    assert.doesNotMatch(h.replace(/data-[a-z]+="[^"]*"/g, ''), /undefined|NaN/, id);
  }
});
