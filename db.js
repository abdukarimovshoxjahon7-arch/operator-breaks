const fs = require("fs");
const path = require("path");

const DATA_PATH = path.join(__dirname, "data.json");
const OPERATORS_FILE = path.join(__dirname, "operators.json");

// --- Лимиты (в секундах) ---
const LIMITS = {
  break: { seconds: 15 * 60, maxPerDay: 2 },
  lunch: { seconds: 30 * 60, maxPerDay: 1 },
};

function todayStr() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

// --- Загрузка/сохранение состояния ---
function loadState() {
  if (!fs.existsSync(DATA_PATH)) {
    return { operators: {}, history: [], nextHistoryId: 1 };
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  } catch (e) {
    console.error("Не удалось прочитать data.json, начинаю с пустого состояния:", e);
    return { operators: {}, history: [], nextHistoryId: 1 };
  }
}

function saveState(state) {
  const tmpPath = DATA_PATH + ".tmp";
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf-8");
  fs.renameSync(tmpPath, DATA_PATH);
}

let state = loadState();

function syncOperatorsFromFile() {
  if (!fs.existsSync(OPERATORS_FILE)) return;
  const names = JSON.parse(fs.readFileSync(OPERATORS_FILE, "utf-8"));
  const today = todayStr();
  let changed = false;
  for (const raw of names) {
    const name = raw.trim();
    if (!state.operators[name]) {
      state.operators[name] = {
        status: "idle",
        started_at: null,
        reason: null,
        breaks_used: 0,
        lunch_used: 0,
        last_reset_date: today,
      };
      changed = true;
    }
  }
  if (changed) saveState(state);
}

function resetIfNewDay(name) {
  const op = state.operators[name];
  if (!op) return null;
  const today = todayStr();
  if (op.last_reset_date !== today) {
    op.breaks_used = 0;
    op.lunch_used = 0;
    op.last_reset_date = today;
    saveState(state);
  }
  return op;
}

function getOperators() {
  return Object.keys(state.operators)
    .sort((a, b) => a.localeCompare(b, "ru"))
    .map((name) => {
      resetIfNewDay(name);
      return { name, ...state.operators[name] };
    });
}

function getOperator(name) {
  if (!state.operators[name]) return null;
  resetIfNewDay(name);
  return { name, ...state.operators[name] };
}

const BREAK_REASONS = ["Перекур", "WC", "Магазин", "Другое"];

function startActivity(name, type, reason) {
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

  let finalReason = null;
  if (type === "break") {
    finalReason = BREAK_REASONS.includes(reason) ? reason : "Другое";
  }

  const now = new Date().toISOString();
  state.operators[name].status = type;
  state.operators[name].started_at = now;
  state.operators[name].reason = finalReason;

  const historyId = state.nextHistoryId++;
  state.history.push({
    id: historyId,
    name,
    type,
    reason: finalReason,
    started_at: now,
    ended_at: null,
    duration_sec: null,
    overtime: 0,
  });

  saveState(state);
  return { ok: true, historyId, startedAt: now };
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

  for (let i = state.history.length - 1; i >= 0; i--) {
    const h = state.history[i];
    if (h.name === name && h.type === type && h.ended_at === null) {
      h.ended_at = now.toISOString();
      h.duration_sec = durationSec;
      h.overtime = overtime;
      break;
    }
  }

  state.operators[name].status = "idle";
  state.operators[name].started_at = null;
  state.operators[name].reason = null;
  if (type === "break") state.operators[name].breaks_used += 1;
  if (type === "lunch") state.operators[name].lunch_used = 1;

  saveState(state);
  return { ok: true, durationSec, overtime: !!overtime };
}

function getHistory(dateStr) {
  const date = dateStr || todayStr();
  return state.history
    .filter((h) => h.started_at.slice(0, 10) === date)
    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
}

module.exports = {
  LIMITS,
  BREAK_REASONS,
  syncOperatorsFromFile,
  getOperators,
  getOperator,
  startActivity,
  endActivity,
  getHistory,
  todayStr,
};
