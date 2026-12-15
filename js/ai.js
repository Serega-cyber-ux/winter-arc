// Необязательный модуль ИИ-анализа: отправляет текст загруженных файлов в Claude API с ключом пользователя
// и получает структурированный черновик конфигурации. Ключ хранится только на этом устройстве
// и не попадает в резервные копии. Запрос уходит только по явному нажатию кнопки.
// Сайт статический, без сборки, поэтому запрос делается напрямую через fetch.
import { aiKey } from './store.js';
import { emptyDraft } from './parse.js';
import { analyzeStyle } from './themes.js';
import { isTime, isKey } from './util.js';

const MODEL = 'claude-opus-5-5';
const S = { type: 'string' }, I = { type: 'integer' };
const obj = (props, req = Object.keys(props)) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const SCHEMA = obj({
  name: S,
  schedule: { type: 'array', items: obj({ title: S, days: { type: 'array', items: I }, date: S, start: S, end: S, type: { type: 'string', enum: ['busy', 'activity', 'rest'] }, category: { type: 'string', enum: ['work', 'study', 'sport', 'health', 'growth', 'personal', 'home', 'rest', 'other'] } }) },
  goals: { type: 'array', items: obj({ title: S, horizon: { type: 'string', enum: ['week', 'month', 'season'] }, priority: I, due: S }) },
  habits: { type: 'array', items: obj({ title: S, days: { type: 'array', items: I } }) },
  tasks: { type: 'array', items: obj({ title: S, priority: I, due: S, duration: I }) },
  priorities: { type: 'array', items: S },
  rules: { type: 'array', items: S },
  limits: obj({ dayStart: S, dayEnd: S, maxTaskHours: I, bufferMin: I }),
  notes: S,
  style: S
});

const SYSTEM = `Ты извлекаешь данные для приложения планирования из файлов пользователя.
Верни только то, что явно написано в тексте. Ничего не придумывай: если чего-то нет — оставь пустую строку, пустой список или 0.
Дни недели — числа: 0 воскресенье, 1 понедельник … 6 суббота. Время — ЧЧ:ММ (24 часа). Даты — ГГГГ-ММ-ДД.
schedule: регулярные дела с днями (date пустая) или разовые с датой (days пустой). type: busy — работа, учёба и прочая занятость; rest — сон, еда, отдых; activity — остальное.
priority: 1 высокий, 2 средний, 3 низкий (0 если не указан). duration — минуты (0 если не указано).
limits — ограничения дня, если они явно названы (иначе пустые строки и 0).
style — описание желаемого визуального стиля приложения своими словами пользователя, если оно есть.
Названия пиши на языке оригинала.`;

export const aiReady = () => !!aiKey.get();

export async function aiAnalyze(text, signal) {
  const k = aiKey.get(); if (!k) throw new Error('Добавьте ключ Claude API в разделе «Данные» → «Анализ с помощью ИИ».');
  if (!text || !text.trim()) throw new Error('Нет текста для анализа.');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 16000, fallbacks: 'default',
      system: SYSTEM,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: 'Файлы пользователя:\n\n' + text.slice(0, 400000) }]
    })
  });
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    const m = j && j.error && j.error.message || '';
    if (r.status === 401) throw new Error('Ключ API не принят. Проверьте его в разделе «Данные» → «Анализ с помощью ИИ».');
    if (r.status === 429) throw new Error('Слишком много запросов. Подождите минуту и попробуйте снова.');
    if (r.status === 400 && /credit|balance/i.test(m)) throw new Error('На аккаунте API недостаточно средств.');
    throw new Error('Ошибка сервиса ИИ (' + r.status + ')' + (m ? ': ' + m : ''));
  }
  if (!j || j.stop_reason === 'refusal') throw new Error('ИИ отказался обрабатывать этот текст.');
  if (j.stop_reason === 'max_tokens') throw new Error('Ответ ИИ оказался слишком длинным. Загрузите файлы по частям.');
  const block = (j.content || []).find(b => b.type === 'text');
  let o; try { o = JSON.parse(block && block.text || ''); } catch (e) { throw new Error('ИИ вернул ответ в неожиданном виде.'); }
  return toDraft(o);
}

function toDraft(o) {
  const d = emptyDraft(), days = v => [...new Set((v || []).filter(x => x >= 0 && x <= 6))];
  d.sources.push({ name: 'Анализ ИИ', kind: 'Claude', chars: 0, note: '' });
  d.name = o.name || '';
  (o.schedule || []).forEach(x => { if (!x.title) return; const it = { title: x.title, days: isKey(x.date) ? [] : days(x.days), date: isKey(x.date) ? x.date : '', start: isTime(x.start) ? x.start : '', end: isTime(x.end) ? x.end : '', type: x.type || 'activity', cat: x.category || 'other', include: true, warn: '' }; if (!it.date && !it.days.length) it.warn = 'не указан день — выберите'; d.schedule.push(it); });
  (o.goals || []).forEach(x => x.title && d.goals.push({ title: x.title, horizon: x.horizon || 'month', priority: [1, 2, 3].includes(x.priority) ? x.priority : 2, due: isKey(x.due) ? x.due : '', cat: 'other', include: true }));
  (o.habits || []).forEach(x => x.title && d.habits.push({ title: x.title, days: days(x.days).length ? days(x.days) : [0, 1, 2, 3, 4, 5, 6], cat: 'other', include: true }));
  (o.tasks || []).forEach(x => x.title && d.tasks.push({ title: x.title, priority: [1, 2, 3].includes(x.priority) ? x.priority : 2, due: isKey(x.due) ? x.due : '', duration: x.duration > 0 ? x.duration : 30, cat: 'other', include: true }));
  (o.priorities || []).forEach(t => t && d.priorities.push({ text: t, include: true }));
  (o.rules || []).forEach(t => t && d.rules.push({ text: t, include: true }));
  const lm = o.limits || {};
  if (isTime(lm.dayStart)) d.settings.dayStart = lm.dayStart; if (isTime(lm.dayEnd)) d.settings.dayEnd = lm.dayEnd;
  if (lm.maxTaskHours > 0) d.settings.maxTaskHours = lm.maxTaskHours; if (lm.bufferMin > 0) d.settings.bufferMin = lm.bufferMin;
  d.notes = o.notes || '';
  if (o.style) { d.style.text = o.style; Object.assign(d.style, analyzeStyle(o.style)); }
  return d;
}
