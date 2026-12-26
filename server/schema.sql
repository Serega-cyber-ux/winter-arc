-- Хранилище push-сервера WINTER ARC (Cloudflare D1 / SQLite).
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,          -- случайный идентификатор устройства (32 hex), создаётся приложением
  sub TEXT NOT NULL,            -- подписка браузера (JSON: endpoint и ключи)
  server TEXT,                  -- адрес этого сервера, как его видит приложение (для кнопки «Отложить»)
  updated INTEGER,              -- время последней синхронизации, мс
  akey TEXT,                    -- хэш ключа ссылки для будильников iPhone (GET /alarms)
  tz TEXT,                      -- часовой пояс устройства (для времени будильников)
  asum TEXT                     -- '0' — утренняя сводка, итог дня и обзор недели без будильника
);
CREATE TABLE IF NOT EXISTS reminders (
  device TEXT NOT NULL,
  rid TEXT NOT NULL,            -- id напоминания из приложения
  at INTEGER NOT NULL,          -- когда отправить, мс UTC
  title TEXT,
  body TEXT,
  snooze INTEGER DEFAULT 0,     -- 1 — отложено или уже повторяется, синхронизация его не стирает
  every INTEGER DEFAULT 0,      -- повтор: через сколько минут прислать ещё раз
  "left" INTEGER DEFAULT 0,     -- сколько повторов осталось
  n INTEGER DEFAULT 0,          -- сколько раз уже повторили
  PRIMARY KEY (device, rid)
);
CREATE INDEX IF NOT EXISTS idx_reminders_at ON reminders (at);
-- Результат последней отправки на устройство (для диагностики). Сервер создаёт таблицу и сам.
CREATE TABLE IF NOT EXISTS delivery (device TEXT PRIMARY KEY, status INTEGER, info TEXT, at INTEGER, rid TEXT);
-- Синхронизация между устройствами (таблицы создаются и сами при первом запросе, см. src/sync.js).
CREATE TABLE IF NOT EXISTS sync_spaces (id TEXT PRIMARY KEY, auth TEXT NOT NULL, epoch INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 0, created INTEGER, used INTEGER);
CREATE TABLE IF NOT EXISTS sync_records (space TEXT NOT NULL, rid TEXT NOT NULL, rev INTEGER NOT NULL, blob TEXT NOT NULL, PRIMARY KEY (space, rid));
CREATE INDEX IF NOT EXISTS sync_records_rev ON sync_records (space, rev);
CREATE TABLE IF NOT EXISTS sync_history (space TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, blob TEXT NOT NULL, PRIMARY KEY (space, id));
CREATE TABLE IF NOT EXISTS sync_devices (space TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (space, device));
CREATE TABLE IF NOT EXISTS sync_ract (space TEXT NOT NULL, rid TEXT NOT NULL, act TEXT NOT NULL, at INTEGER NOT NULL, title TEXT, body TEXT, upd INTEGER NOT NULL, PRIMARY KEY (space, rid));
-- Челлендж с друзьями (таблицы создаются и сами при первом запросе, см. src/group.js).
CREATE TABLE IF NOT EXISTS grp (id TEXT PRIMARY KEY, invite TEXT, until INTEGER NOT NULL DEFAULT 0, created INTEGER, used INTEGER);
CREATE TABLE IF NOT EXISTS grp_members (grp TEXT NOT NULL, id TEXT NOT NULL, auth TEXT NOT NULL, owner INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 0, blob TEXT NOT NULL, joined INTEGER, upd INTEGER, PRIMARY KEY (grp, id));
