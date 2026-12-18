const selectScreen = document.getElementById("selectScreen");
const mainScreen = document.getElementById("mainScreen");
const operatorSelect = document.getElementById("operatorSelect");
const chooseBtn = document.getElementById("chooseBtn");
const switchBtn = document.getElementById("switchBtn");
const currentName = document.getElementById("currentName");
const statusText = document.getElementById("statusText");
const timerEl = document.getElementById("timer");
const errorBox = document.getElementById("errorBox");
const breakReasons = document.getElementById("breakReasons");
const reasonButtons = document.querySelectorAll(".reason-btn");
const reasonText = document.getElementById("reasonText");
const lunchBtn = document.getElementById("lunchBtn");
const endBtn = document.getElementById("endBtn");
const breaksUsedEl = document.getElementById("breaksUsed");
const lunchUsedEl = document.getElementById("lunchUsed");

let currentOperator = localStorage.getItem("operatorName") || null;
let limits = { break: { seconds: 900 }, lunch: { seconds: 1800 } };
let tickHandle = null;

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove("hidden");
  setTimeout(() => errorBox.classList.add("hidden"), 4000);
}

function fmt(sec) {
  const m = Math.floor(sec / 60).toString().padStart(2, "0");
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

async function loadOperators() {
  const res = await fetch("/api/operators");
  const data = await res.json();
  limits = data.limits;
  operatorSelect.innerHTML = '<option value="">— выбрать —</option>';
  data.operators.forEach((op) => {
    const opt = document.createElement("option");
    opt.value = op.name;
    opt.textContent = op.name;
    operatorSelect.appendChild(opt);
  });
  return data.operators;
}

function findOperator(list, name) {
  return list.find((o) => o.name === name);
}

function renderState(op) {
  breaksUsedEl.textContent = op.breaksUsed;
  lunchUsedEl.textContent = op.lunchUsed ? "да" : "нет";

  breakReasons.classList.toggle("hidden", op.status !== "idle");
  lunchBtn.classList.toggle("hidden", op.status !== "idle");
  endBtn.classList.toggle("hidden", op.status === "idle");

  const breaksLeft = op.breaksUsed >= limits.break.maxPerDay;
  reasonButtons.forEach((btn) => (btn.disabled = breaksLeft));
  lunchBtn.disabled = op.lunchUsed >= limits.lunch.maxPerDay;

  clearInterval(tickHandle);

  if (op.status === "idle") {
    statusText.textContent = "Статус: свободен";
    reasonText.classList.add("hidden");
    timerEl.classList.add("hidden");
  } else {
    const label = op.status === "break" ? "Перерыв" : "Обед";
    statusText.textContent = `Статус: ${label}`;
    if (op.status === "break" && op.reason) {
      reasonText.textContent = `Причина: ${op.reason}`;
      reasonText.classList.remove("hidden");
    } else {
      reasonText.classList.add("hidden");
    }
    timerEl.classList.remove("hidden");

    const limitSec = limits[op.status].seconds;
    const startedAt = new Date(op.startedAt).getTime();

    const tick = () => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = limitSec - elapsed;
      timerEl.textContent = remaining >= 0 ? fmt(remaining) : "-" + fmt(Math.abs(remaining));
      timerEl.classList.toggle("over", remaining < 0);
    };
    tick();
    tickHandle = setInterval(tick, 1000);
  }
}

async function refresh() {
  if (!currentOperator) return;
  const list = await loadOperators();
  const op = findOperator(list, currentOperator);
  if (op) renderState(op);
}

chooseBtn.addEventListener("click", () => {
  const name = operatorSelect.value;
  if (!name) return showError("Выберите имя из списка");
  currentOperator = name;
  localStorage.setItem("operatorName", name);
  enterMain();
});

switchBtn.addEventListener("click", () => {
  currentOperator = null;
  localStorage.removeItem("operatorName");
  clearInterval(tickHandle);
  mainScreen.classList.add("hidden");
  selectScreen.classList.remove("hidden");
  loadOperators();
});

async function startActivity(type, reason) {
  const res = await fetch("/api/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: currentOperator, type, reason }),
  });
  const data = await res.json();
  if (!data.ok) return showError(data.error);
  refresh();
}

endBtn.addEventListener("click", async () => {
  const res = await fetch("/api/end", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: currentOperator }),
  });
  const data = await res.json();
  if (!data.ok) return showError(data.error);
  if (data.overtime) showError("Внимание: время превышено, это зафиксировано");
  refresh();
});

reasonButtons.forEach((btn) => {
  btn.addEventListener("click", () => startActivity("break", btn.dataset.reason));
});
lunchBtn.addEventListener("click", () => startActivity("lunch"));

async function enterMain() {
  currentName.textContent = currentOperator;
  selectScreen.classList.add("hidden");
  mainScreen.classList.remove("hidden");
  await refresh();
}

(async function init() {
  const list = await loadOperators();
  if (currentOperator && findOperator(list, currentOperator)) {
    enterMain();
  } else {
    currentOperator = null;
    localStorage.removeItem("operatorName");
  }
  setInterval(refresh, 5000); // периодическое обновление статуса
})();
