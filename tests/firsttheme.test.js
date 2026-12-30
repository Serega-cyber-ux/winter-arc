// Тема первого запуска: новичку сразу «Серебряная ночь» и видно, что её можно сменить; у остальных оформление не меняется.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODAL } from './dom.js';
const { S, boot, emptyConfig, normalize, save } = await import('../js/store.js'), { sanitizeOverrides, readThemeCode, themeCode, FIRST_THEME, PRESETS } = await import('../js/themes.js');
const { startCard } = await import('../js/start.js'), { ACTIONS, UI } = await import('../js/ui.js'), { appearanceCard } = await import('../js/appearance.js'), { applyMode, isOn } = await import('../js/features.js'), D = await import('../js/discover.js');
UI.render = () => {};
const CODE = '{"wa":"theme","preset":"luxury","overrides":{"accent":"#EDEDED","accent2":"#8A8A8A","bgFx":"aurora","scale":1,"borderW":0,"shadow":"0 24px 60px -20px rgba(0,0,0,.9)","radius":26,"blur":18,"headWeight":800,"motion":1.3,"glow":1,"stroke":1.8,"font":"rounded","headFont":"mono"}}';
const clear = () => { ['wa3:root', S.root && S.root.active && 'wa3:c:' + S.root.active].forEach(k => k && localStorage.removeItem(k)); S.root = { active: '', list: [] }; S.cfg = null; };

test('первый запуск — присланная тема целиком', async () => {
  clear(); await boot(); const want = readThemeCode(CODE); assert.deepEqual(want.overrides, JSON.parse(CODE).overrides, 'код принят без потерь');
  assert.equal(S.cfg.theme.preset, 'luxury'); assert.deepEqual(S.cfg.theme.overrides, want.overrides);
});
test('второй запуск: выбранная тема остаётся; старые данные и копии без темы открываются как раньше', async () => {
  S.cfg.theme = { preset: 'light', overrides: {}, description: '' }; save(); const { root } = S; S.cfg = null; S.root = root; await boot(); assert.equal(S.cfg.theme.preset, 'light');
  S.cfg.theme = emptyConfig().theme; save(); S.cfg = null; await boot(); assert.equal(S.cfg.theme.preset, 'cinematic', 'у прежних пользователей ничего не меняется');
  const old = JSON.parse(JSON.stringify(emptyConfig())); delete old.theme; assert.equal(normalize(old).theme.preset, 'cinematic'); assert.deepEqual(normalize(old).theme.overrides, {});
});
test('на первом экране видна смена темы: одно нажатие меняет, «Все темы» открывает список', async () => {
  clear(); await boot(); let h = startCard(); assert.match(h, /id="themes"/); assert.match(h, /можно поменять/i); assert.match(h, /data-v="first"[^>]*aria-pressed="true"/); assert.ok(h.indexOf('id="themes"') < h.indexOf('data-a="start-go"'), 'раньше кнопки «Начать»');
  ACTIONS['theme-pick']({ dataset: { v: 'light' } }); assert.equal(S.cfg.theme.preset, 'light'); assert.match(startCard(), /data-v="light"[^>]*aria-pressed="true"/);
  ACTIONS['theme-all'](); for (const id of ['first', ...Object.keys(PRESETS)]) assert.ok(MODAL.innerHTML.includes(`data-v="${id}"`), id);
  ACTIONS['theme-pick']({ dataset: { v: 'first' } }); assert.deepEqual(S.cfg.theme.overrides, sanitizeOverrides(FIRST_THEME.overrides)); assert.equal(themeCode(S.cfg.theme), CODE); MODAL.innerHTML = '';
});
test('выбранная на первом экране тема из «Всех тем» видна и в ряду', () => { ACTIONS['theme-pick']({ dataset: { v: 'terminal' } }); assert.match(startCard(), /data-v="terminal"[^>]*aria-pressed="true"/); });
test('после старта тему легко найти: «Что умеет приложение» работает и в режиме «Просто»; первая тема есть в «Персонализации»', () => {
  applyMode('simple'); assert.equal(isOn('look'), false); assert.ok(D.CATALOG.some(x => x.id === 'theme')); ACTIONS['ds-run']({ dataset: { v: 'theme' } }); assert.match(MODAL.innerHTML, /data-a="theme-pick"/); assert.equal(isOn('look'), false, 'раздел сам не включается'); MODAL.innerHTML = '';
  UI.themeTab = 'presets'; assert.match(appearanceCard(), /data-a="theme-pick" data-v="first"/);
});
