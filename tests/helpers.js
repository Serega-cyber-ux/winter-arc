// Общая подготовка: чистая конфигурация в памяти (в Node нет localStorage — запись просто не удаётся, это нормально).
import { S, emptyConfig } from '../js/store.js';
import { key, addDays, today } from '../js/util.js';

export function fresh(settings = {}) {
  S.root = { active: '', list: [] };
  S.cfg = emptyConfig('Тест');
  Object.assign(S.cfg.settings, { dayStart: '00:00', dayEnd: '23:59', bufferMin: 0, maxTaskHours: 16, overloadHours: 24 }, settings);
  return S.cfg;
}
export const dayKey = n => key(addDays(today(), n));
// Пользователь с историей: первый день пользования — n дней назад (как его вычислит приложение по отметкам).
export const since = (c, n) => { c.hist.start = dayKey(n); return c; };
export const ALL = [0, 1, 2, 3, 4, 5, 6];
export const sched = (title, start, end, extra = {}) => ({ id: 's_' + title, title, cat: 'other', type: 'activity', start, end, note: '', days: ALL, from: '', until: '', ...extra });
