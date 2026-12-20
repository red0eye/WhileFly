import {
  createIcons,
  Navigation,
  Wifi,
  FileText,
  Activity,
  Settings,
  BatteryFull,
  LocateFixed,
  Signal,
  Gauge,
  Download,
  Trash2,
  RefreshCw,
  HardDrive,
  TriangleAlert,
  Eye,
  EyeOff,
  Lock,
  Check,
  ChevronRight,
  Upload,
} from "lucide";
import { plot } from "./plot";

const icons = {
  Navigation,
  Wifi,
  FileText,
  Activity,
  Settings,
  BatteryFull,
  LocateFixed,
  Signal,
  Gauge,
  Download,
  Trash2,
  RefreshCw,
  HardDrive,
  TriangleAlert,
  Eye,
  EyeOff,
  Lock,
  Check,
  ChevronRight,
  Upload,
};
createIcons({ icons });
type Reading = number | null;
interface Sample {
  sim: boolean;
  sitl?: boolean;
  online: boolean;
  armed: boolean | null;
  volt: Reading;
  curr: Reading;
  bat: Reading;
  used: Reading;
  cells: Reading;
  alt: Reading;
  speed: Reading;
  sat: Reading;
  fix: Reading;
  lq: Reading;
}
const el = (id: string) => document.getElementById(id)!;
const dialog = document.querySelector("dialog")!;
const meter = document.querySelector("meter")!;
const mobile = matchMedia("(max-width:740px)");
const value = (n: Reading, unit = "", digits = 0) =>
  n == null ? "—" : n.toFixed(digits) + unit;
let last: Sample | undefined;
let received = 0;
let socket: WebSocket | undefined;
let reconnect: number | undefined;

function display(s?: Sample) {
  last = s;
  const data = s?.online ? s : undefined;
  el("link").textContent = !s
    ? "Disconnected"
    : s.sim
      ? "Simulator online"
      : s.online
        ? "FC UART OK"
        : "Waiting for FC";
  el("info").textContent =
    el("ssid").textContent + " · " + el("link").textContent;
  el("link").className = data ? "green" : "";
  el("source").textContent = s?.sitl ? "BF SITL" : s ? "BETAFLIGHT" : "OFFLINE";
  el("sim").hidden = !s?.sim;
  el("armed").textContent =
    data?.armed == null ? "UNKNOWN" : data.armed ? "ARMED" : "DISARMED";
  el("armed").className = data?.armed === false ? "green" : "";
  const warning = !s
    ? "Connection lost · Reconnecting…"
    : !data
      ? "Waiting for flight controller data"
      : data.fix != null && data.fix < 2
        ? "No GPS fix"
        : "";
  el("notice").hidden = !warning;
  el("notice").textContent = warning;
  const d = data ?? ({} as Sample);
  el("volt").textContent = value(
    d.volt,
    "",
    d.volt != null && d.volt < 10 ? 2 : 1,
  );
  el("cells").hidden = !d.cells;
  el("cells").textContent = d.cells + (s?.sim ? "S LIPO" : "S");
  el("perCell").textContent =
    d.cells && d.volt != null
      ? value(d.volt / d.cells, " V / cell", 2)
      : "— V / cell";
  meter.hidden = d.bat == null;
  meter.value = d.bat ?? 0;
  el("curr").textContent = value(d.curr, " A", 1);
  el("used").textContent = value(d.used, " mAh");
  el("sat").textContent = value(
    d.sat,
    mobile.matches ? " Sats" : " Satellites",
  );
  el("alt").textContent = value(d.alt, " m", 1);
  el("speed").textContent = value(d.speed, " m/s", 1);
  el("lq").textContent = d.lq == null ? "—" : "LQ " + value(d.lq, "%");
}
mobile.onchange = () => display(last);
function receive(sample: Sample) {
  received = Date.now();
  display(sample);
  plot(sample.volt, sample.curr);
}
function connect() {
  clearTimeout(reconnect);
  reconnect = undefined;
  if (socket) {
    socket.onclose = socket.onmessage = null;
    socket.close();
  }
  const ws = (socket = new WebSocket("ws://" + location.host + "/ws"));
  received = Date.now();
  ws.onmessage = (event) => receive(JSON.parse(event.data));
  ws.onclose = () => {
    display();
    reconnect = window.setTimeout(connect, 1800);
  };
}
el("connect").onclick = () => dialog.showModal();
const telemetryView = el("telemetryView");
const logsView = el("logsView");
const settingsView = el("settingsView");
const liveBtn = el("live");
const logsBtn = el("logsBtn");
const settingsBtn = el("settingsBtn");
let logsTimer: number | undefined;

interface LogFile {
  name: string;
  size: number;
  active: boolean;
}
interface LogsResponse {
  ready: boolean;
  total: number;
  used: number;
  free: number;
  files: LogFile[];
}

const fmtBytes = (b: number) =>
  b >= 1024 * 1024
    ? (b / (1024 * 1024)).toFixed(2) + " MB"
    : b >= 1024
      ? (b / 1024).toFixed(1) + " KB"
      : b + " B";

function renderLogs(res: LogsResponse) {
  const pct = res.total > 0 ? Math.min(100, Math.round((res.used / res.total) * 100)) : 0;
  el("storageText").textContent = res.ready
    ? `${fmtBytes(res.used)} / ${fmtBytes(res.total)} (${pct}% · ${fmtBytes(res.free)} free)`
    : "LittleFS unavailable";
  el("storageFill").style.width = pct + "%";
  const list = el("logsList");
  list.replaceChildren();
  if (!res.files.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "No flight logs recorded yet. Connect flight controller to start logging.";
    list.append(p);
    return;
  }
  for (const f of res.files) {
    const row = document.createElement("div");
    row.className = "log-item";

    const meta = document.createElement("div");
    meta.className = "log-meta";
    const name = document.createElement("span");
    name.className = "log-name";
    name.textContent = f.name;
    const size = document.createElement("span");
    size.className = "log-size";
    size.textContent = fmtBytes(f.size);
    meta.append(name, size);
    if (f.active) {
      const badge = document.createElement("span");
      badge.className = "log-badge";
      badge.textContent = "REC";
      meta.append(badge);
    }

    const actions = document.createElement("div");
    actions.className = "log-actions";
    const dl = document.createElement("a");
    dl.className = "blue";
    dl.href = `/api/logs/download?file=${encodeURIComponent(f.name)}`;
    dl.download = f.name;
    dl.textContent = "Download";

    const del = document.createElement("button");
    del.className = "danger";
    del.textContent = "Delete";
    del.onclick = async () => {
      if (import.meta.env.DEV) return;
      await fetch(`/api/logs/delete?file=${encodeURIComponent(f.name)}`, {
        method: "POST",
      });
      loadLogs();
    };

    actions.append(dl, del);
    row.append(meta, actions);
    list.append(row);
  }
}

async function loadLogs() {
  if (import.meta.env.DEV) {
    renderLogs({
      ready: true,
      total: 3 * 1024 * 1024,
      used: 512 * 1024,
      free: 2.5 * 1024 * 1024,
      files: [
        { name: "flight_0003.csv", size: 48210, active: true },
        { name: "flight_0002.csv", size: 215400, active: false },
        { name: "flight_0001.csv", size: 198320, active: false },
      ],
    });
    return;
  }
  try {
    const resp = await fetch("/api/logs");
    if (resp.ok) renderLogs(await resp.json());
  } catch {
    el("storageText").textContent = "Failed to load logs";
  }
}

function showView(view: "telemetry" | "logs" | "settings") {
  const isTelemetry = view === "telemetry";
  const isLogs = view === "logs";
  const isSettings = view === "settings";
  telemetryView.hidden = !isTelemetry;
  logsView.hidden = !isLogs;
  settingsView.hidden = !isSettings;
  liveBtn.toggleAttribute("aria-current", isTelemetry);
  if (isTelemetry) liveBtn.setAttribute("aria-current", "page");
  logsBtn.toggleAttribute("aria-current", isLogs);
  if (isLogs) logsBtn.setAttribute("aria-current", "page");
  settingsBtn.toggleAttribute("aria-current", isSettings);
  if (isSettings) settingsBtn.setAttribute("aria-current", "page");
  clearInterval(logsTimer);
  if (isLogs) {
    loadLogs();
    logsTimer = window.setInterval(loadLogs, 5000);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

liveBtn.onclick = () => showView("telemetry");
logsBtn.onclick = () => showView("logs");
settingsBtn.onclick = () => showView("settings");

// Settings UI state (placeholders — ESP32 actions wired later)
const settingsPanels = {
  wifi: el("settingsWifi"),
  fc: el("settingsFc"),
  logs: el("settingsLogs"),
  device: el("settingsDevice"),
} as const;
type SettingsTab = keyof typeof settingsPanels;

function showSettingsTab(tab: SettingsTab) {
  for (const [key, panel] of Object.entries(settingsPanels)) {
    panel.hidden = key !== tab;
  }
  document
    .querySelectorAll<HTMLButtonElement>("[data-settings-tab]")
    .forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.settingsTab === tab));
    });
}
document
  .querySelectorAll<HTMLButtonElement>("[data-settings-tab]")
  .forEach((btn) => {
    btn.onclick = () => showSettingsTab(btn.dataset.settingsTab as SettingsTab);
  });

function bindRadioGroup(selector: string) {
  const buttons = document.querySelectorAll<HTMLButtonElement>(selector);
  buttons.forEach((btn) => {
    btn.onclick = () => {
      buttons.forEach((other) =>
        other.setAttribute("aria-pressed", String(other === btn)),
      );
    };
  });
}
bindRadioGroup("[data-wifi-mode]");
bindRadioGroup("[data-fc-fw]");
bindRadioGroup("[data-fc-proto]");

const wifiSsid = el("wifiSsid") as HTMLInputElement;
const wifiPass = el("wifiPass") as HTMLInputElement;
const togglePassBtn = el("togglePassBtn");
togglePassBtn.onclick = () => {
  const show = wifiPass.type === "password";
  wifiPass.type = show ? "text" : "password";
  togglePassBtn.setAttribute("aria-pressed", String(show));
  togglePassBtn.setAttribute("aria-label", show ? "Hide password" : "Show password");
  togglePassBtn.innerHTML = `<i data-lucide="${show ? "eye-off" : "eye"}"></i>`;
  createIcons({ icons, nameAttr: "data-lucide" });
};

const networkItems = document.querySelectorAll<HTMLButtonElement>(".network-item");
networkItems.forEach((item) => {
  item.onclick = () => {
    const pill = el("networkList").querySelector(".selected-pill");
    networkItems.forEach((other) => {
      other.setAttribute("aria-selected", String(other === item));
    });
    if (pill) item.querySelector(".network-meta")?.append(pill);
    if (item.dataset.ssid) wifiSsid.value = item.dataset.ssid;
  };
});

const savedDialog = el("savedDialog") as HTMLDialogElement;
const rebootDialog = el("rebootDialog") as HTMLDialogElement;
const resetDialog = el("resetDialog") as HTMLDialogElement;
function showSaved(message: string) {
  el("savedMessage").textContent = message;
  savedDialog.showModal();
}

el("saveWifiBtn").onclick = () =>
  showSaved(
    "Wi-Fi configuration saved (placeholder). Changes will apply after ESP32 actions are connected.",
  );
el("scanWifiBtn").onclick = () => {
  const btn = el("scanWifiBtn") as HTMLButtonElement;
  btn.disabled = true;
  window.setTimeout(() => {
    btn.disabled = false;
  }, 600);
};
el("otaBtn").onclick = () =>
  showSaved("OTA update is a UI placeholder — ESP32 endpoint will be added later.");
el("rebootBtn").onclick = () => rebootDialog.showModal();
el("factoryResetBtn").onclick = () => resetDialog.showModal();
el("confirmRebootBtn").onclick = () => {
  rebootDialog.close();
  showSaved("Reboot requested (placeholder — ESP32 action not connected yet).");
};
el("confirmResetBtn").onclick = () => {
  resetDialog.close();
  showSaved(
    "Factory reset requested (placeholder — ESP32 action not connected yet).",
  );
};
el("refreshLogs").onclick = () => loadLogs();
el("clearLogs").onclick = async () => {
  if (!confirm("Delete all flight logs from ESP32?")) return;
  if (!import.meta.env.DEV) {
    await fetch("/api/logs/clear", { method: "POST" });
  }
  loadLogs();
};
el("retry").onclick = () => {
  if (!import.meta.env.DEV) connect();
};
if (import.meta.env.DEV) {
  const simulate = () => {
    const t = performance.now() / 1000;
    receive({
      sim: true,
      online: true,
      armed: false,
      volt: 22.8 + 0.08 * Math.sin(3 * t) + 0.04 * Math.cos(8 * t),
      curr: 11.4 + Math.cos(2 * t) + 0.6 * Math.sin(6 * t),
      bat: 74,
      used: 1420 + Math.floor(t * 3),
      cells: 6,
      alt: 42.5 + Math.sin(t),
      speed: 8.2 + 0.4 * Math.cos(t),
      sat: 14,
      fix: 3,
      lq: 99,
    });
  };
  simulate();
  setInterval(simulate, 100);
} else {
  connect();
  setInterval(() => {
    if (Date.now() - received > 3000 && reconnect == null) {
      display();
      connect();
    }
  }, 500);
  el("info").textContent = "Connecting to bridge…";
}
