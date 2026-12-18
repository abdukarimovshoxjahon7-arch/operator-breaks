const liveBody = document.querySelector("#liveTable tbody");
const historyBody = document.querySelector("#historyTable tbody");
const dateInput = document.getElementById("dateInput");

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
dateInput.value = todayStr();

function fmtDuration(sec) {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} мин ${s} сек`;
}

function fmtTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function elapsedNow(iso) {
  const sec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  return fmtDuration(sec);
}

async function loadLive() {
  const res = await fetch("/api/operators");
  const data = await res.json();
  liveBody.innerHTML = "";
  data.operators.forEach((op) => {
    const tr = document.createElement("tr");
    if (op.status !== "idle") tr.classList.add("on-break");

    const statusLabel = op.status === "idle" ? "Свободен" : op.status === "break" ? "Перерыв" : "Обед";
    const timeCell = op.status === "idle" ? "—" : elapsedNow(op.startedAt);

    const reasonCell = op.status === "break" && op.reason ? escapeHtml(op.reason) : "—";

    tr.innerHTML = `
      <td>${escapeHtml(op.name)}</td>
      <td class="status-cell">${statusLabel}</td>
      <td>${reasonCell}</td>
      <td>${timeCell}</td>
      <td>${op.breaksUsed} / 2</td>
      <td>${op.lunchUsed ? "использован" : "нет"}</td>
    `;
    liveBody.appendChild(tr);
  });
}

async function loadHistory() {
  const date = dateInput.value || todayStr();
  const res = await fetch(`/api/history?date=${encodeURIComponent(date)}`);
  const data = await res.json();
  historyBody.innerHTML = "";
  data.history.forEach((h) => {
    const tr = document.createElement("tr");
    if (h.overtime) tr.classList.add("overtime-row");
    const typeLabel = h.type === "break" ? "Перерыв" : "Обед";
    const reasonCell = h.type === "break" && h.reason ? escapeHtml(h.reason) : "—";
    tr.innerHTML = `
      <td>${escapeHtml(h.name)}</td>
      <td>${typeLabel}</td>
      <td>${reasonCell}</td>
      <td>${fmtTime(h.started_at)}</td>
      <td>${fmtTime(h.ended_at)}</td>
      <td class="duration-cell">${fmtDuration(h.duration_sec)}</td>
      <td>${h.overtime ? "да" : "нет"}</td>
    `;
    historyBody.appendChild(tr);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

dateInput.addEventListener("change", loadHistory);

async function refreshAll() {
  await loadLive();
  await loadHistory();
}

refreshAll();
setInterval(refreshAll, 5000);
