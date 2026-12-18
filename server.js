const express = require("express");
const path = require("path");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

db.syncOperatorsFromFile();

// Список операторов + статус
app.get("/api/operators", (req, res) => {
  const ops = db.getOperators().map((o) => ({
    name: o.name,
    status: o.status,
    startedAt: o.started_at,
    reason: o.reason,
    breaksUsed: o.breaks_used,
    lunchUsed: o.lunch_used,
  }));
  res.json({ operators: ops, limits: db.LIMITS, breakReasons: db.BREAK_REASONS });
});

// Начать перерыв/обед
app.post("/api/start", (req, res) => {
  const { name, type, reason } = req.body || {};
  if (!name || !type) {
    return res.status(400).json({ ok: false, error: "Не хватает данных" });
  }
  const result = db.startActivity(name, type, reason);
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

// Завершить перерыв/обед
app.post("/api/end", (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ ok: false, error: "Не хватает данных" });
  const result = db.endActivity(name);
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

// История за день (для супервизора): /api/history?date=2026-12-18
app.get("/api/history", (req, res) => {
  const rows = db.getHistory(req.query.date);
  res.json({ history: rows, date: req.query.date || db.todayStr() });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
