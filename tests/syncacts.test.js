// Открытое приложение: «Сделано» и «Отложить», нажатые на другом устройстве, — здесь напоминание не звонит в старое время.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('./dom.js');
const { fresh, dayKey, since } = await import('./helpers.js');
const { S } = await import('../js/store.js');
const { applyRemoteActs } = await import('../js/alarm.js');
const { dueReminders, remindersBetween } = await import('../js/remind.js');

const st = () => JSON.parse(localStorage.getItem('wa3:alarms:' + S.cfg.meta.id) || '{"fired":{},"snooze":[]}');
test('«Сделано» с другого устройства — не звонит; «Отложить» — звонит в новое время', () => {
  const c = since(fresh(), -1), now = Date.now(), d = new Date(now + 5 * 6e4), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (d.getDate() !== new Date(now).getDate()) return; // около полуночи пропускаем
  c.events.push({ id: 'e1', title: 'Звонок', cat: 'other', type: 'activity', date: dayKey(0), start: hm, end: '', note: '', remind: [0], important: false });
  c.events.push({ id: 'e2', title: 'Встреча', cat: 'other', type: 'activity', date: dayKey(0), start: hm, end: '', note: '', remind: [0], important: false });
  const [r1, r2] = remindersBetween(now, now + 864e5).filter(r => r.itemId === 'e1' || r.itemId === 'e2').sort((a, b) => a.itemId.localeCompare(b.itemId));
  const later = now + 3600e3;
  applyRemoteActs([{ rid: r1.id, act: 'd', upd: now }, { rid: r2.id, act: 's', at: later }]);
  const s = st();
  assert.ok(s.fired[r1.id], '«Звонок» отмечен как снятый');
  const due = dueReminders(r1.at + 1000, s).map(r => r.id);
  assert.equal(due.includes(r1.id), false, 'в старое время «Звонок» не звонит');
  assert.equal(due.includes(r2.id), false, 'в старое время «Встреча» не звонит');
  assert.ok(dueReminders(later + 1000, s).some(r => r.id === r2.id), '«Встреча» звонит в новое время');
});
