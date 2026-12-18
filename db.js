const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const DB_PATH = path.join(__dirname, "data.sqlite");
const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");

// --- Схема ---
db.exec(`
CREATE TABLE IF NOT EXISTS operators (
  name TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle',   -- idle | break | lunch
  started_at TEXT,                        -- ISO время начала текущего перерыва/обеда
  breaks_used INTEGER NOT NULL DEFAULT 0, -- сколько 15-мин перерывов использовано сегодня
  lunch_used INTEGER NOT NULL DEFAULT 0,  -- использован ли обед сегодня (0/1)
  last_reset_date TEXT                    -- дата (YYYY-MM-DD), на которую считаются лимиты
);

CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,        -- break | lunch
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_sec INTEGER,
  overtime INTEGER NOT NULL DEFAULT 0 -- 1 если превышен лимит времени
);
`);

// --- Лимиты (в секундах) ---
const LIMITS = {
  break: { seconds: 15 * 60, maxPerDay: 2 },
  lunch: { seconds: 30 * 60, maxPerDay: 1 },
};

function todayStr() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

// Подтягиваем список операторов из operators.json, не трогая существующих
function syncOperatorsFromFile() {
  const filePath = path.join(__dirname, "operators.json");
  if (!fs.existsSync(filePath)) return;
  const names = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const insert = db.prepare(
    `INSERT OR IGNORE INTO operators (name, status, last_reset_date) VALUES (?, 'idle', ?)`
  );
  const today = todayStr();
  const tx = db.transaction((list) => {
    for (const n of list) insert.run(n.trim(), today);
  });
  tx(names);
}

// Сбрасывает дневные лимиты оператора, если наступил новый день
function resetIfNewDay(op) {
  const today = todayStr();
  if (op.last_reset_date !== today) {
    db.prepare(
      `UPDATE operators SET breaks_used = 0, lunch_used = 0, last_reset_date = ? WHERE name = ?`
    ).run(today, op.name);
    op.breaks_used = 0;
    op.lunch_used = 0;
    op.last_reset_date = today;
  }
  return op;
}

function getOperators() {
  const rows = db.prepare(`SELECT * FROM operators ORDER BY name`).all();
  return rows.map(resetIfNewDay);
}

function getOperator(name) {
  const op = db.prepare(`SELECT * FROM operators WHERE name = ?`).get(name);
  if (!op) return null;
  return resetIfNewDay(op);
}

function startActivity(name, type) {
  const op = getOperator(name);
  if (!op) return { ok: false, error: "Оператор не найден" };
  if (op.status !== "idle") {
    return { ok: false, error: "У вас уже активен перерыв/обед" };
  }
  const limit = LIMITS[type];
  if (!limit) return { ok: false, error: "Неизвестный тип активности" };

  if (type === "break" && op.breaks_used >= limit.maxPerDay) {
    return { ok: false, error: "Лимит перерывов на сегодня исчерпан (2 из 2)" };
  }
  if (type === "lunch" && op.lunch_used >= limit.maxPerDay) {
    return { ok: false, error: "Обед на сегодня уже использован" };
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE operators SET status = ?, started_at = ? WHERE name = ?`
  ).run(type, now, name);

  const info = db
    .prepare(
      `INSERT INTO history (name, type, started_at) VALUES (?, ?, ?)`
    )
    .run(name, type, now);

  return { ok: true, historyId: info.lastInsertRowid, startedAt: now };
}

function endActivity(name) {
  const op = getOperator(name);
  if (!op) return { ok: false, error: "Оператор не найден" };
  if (op.status === "idle") {
    return { ok: false, error: "Нет активного перерыва/обеда" };
  }

  const type = op.status;
  const now = new Date();
  const started = new Date(op.started_at);
  const durationSec = Math.max(0, Math.round((now - started) / 1000));
  const limit = LIMITS[type];
  const overtime = durationSec > limit.seconds ? 1 : 0;

  const row = db
    .prepare(
      `SELECT id FROM history WHERE name = ? AND type = ? AND started_at = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1`
    )
    .get(name, type, op.started_at);

  if (row) {
    db.prepare(
      `UPDATE history SET ended_at = ?, duration_sec = ?, overtime = ? WHERE id = ?`
    ).run(now.toISOString(), durationSec, overtime, row.id);
  }

  const updates = { status: "idle", started_at: null };
  if (type === "break") updates.breaks_used = op.breaks_used + 1;
  if (type === "lunch") updates.lunch_used = 1;

  db.prepare(
    `UPDATE operators SET status = 'idle', started_at = NULL, breaks_used = ?, lunch_used = ? WHERE name = ?`
  ).run(
    type === "break" ? op.breaks_used + 1 : op.breaks_used,
    type === "lunch" ? 1 : op.lunch_used,
    name
  );

  return { ok: true, durationSec, overtime: !!overtime };
}

function getHistory(dateStr) {
  const date = dateStr || todayStr();
  const rows = db
    .prepare(
      `SELECT * FROM history WHERE started_at LIKE ? ORDER BY started_at DESC`
    )
    .all(`${date}%`);
  return rows;
}

module.exports = {
  LIMITS,
  syncOperatorsFromFile,
  getOperators,
  getOperator,
  startActivity,
  endActivity,
  getHistory,
  todayStr,
};
