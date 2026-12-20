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
  fw?: string;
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
  el("source").textContent = s?.sitl
    ? "BF SITL"
    : s
      ? s.fw === "ardupilot"
        ? "ARDUPILOT"
        : "BETAFLIGHT"
      : "OFFLINE";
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
let settingsTimer: number | undefined;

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
  clearInterval(settingsTimer);
  if (isLogs) {
    loadLogs();
    logsTimer = window.setInterval(loadLogs, 5000);
  }
  if (isSettings) {
    loadSettings();
    settingsTimer = window.setInterval(loadSettings, 3000);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

liveBtn.onclick = () => showView("telemetry");
logsBtn.onclick = () => showView("logs");
settingsBtn.onclick = () => showView("settings");

// Settings state & ESP32 API bindings (Wi-Fi tab kept as UI placeholder)
interface SettingsState {
  fcFirmware: "betaflight" | "ardupilot";
  fcProtocol: "mavlink1" | "mavlink2";
  fcBaud: number;
  fcOnline: boolean;
  fcHeartAgeMs: number;
  logAutoDelete: boolean;
  logKeepFiles: number;
  logStorageLimitPct: number;
  firmware: string;
  uptimeSec: number;
  freeHeap: number;
}

const devSettings: SettingsState = {
  fcFirmware: "betaflight",
  fcProtocol: "mavlink2",
  fcBaud: 57600,
  fcOnline: false,
  fcHeartAgeMs: -1,
  logAutoDelete: true,
  logKeepFiles: 20,
  logStorageLimitPct: 80,
  firmware: "v1.8.4",
  uptimeSec: 125,
  freeHeap: 184 * 1024,
};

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

let toastTimer: number | undefined;
function showToast(text: string, isError = false) {
  const toast = el("settingsToast");
  el("toastText").textContent = text;
  toast.className = isError ? "toast error" : "toast";
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2400);
}

function fmtUptime(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function renderSettings(s: SettingsState) {
  document
    .querySelectorAll<HTMLButtonElement>("[data-fc-fw]")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", String(btn.dataset.fcFw === s.fcFirmware)),
    );
  document
    .querySelectorAll<HTMLButtonElement>("[data-fc-proto]")
    .forEach((btn) =>
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset.fcProto === s.fcProtocol),
      ),
    );
  (el("fcBaud") as HTMLSelectElement).value = String(s.fcBaud);

  const box = el("fcStatusBox");
  box.className = s.fcOnline ? "status-box ok" : "status-box";
  el("fcStatusTitle").textContent = s.fcOnline
    ? "FC responding · heartbeat OK"
    : "Waiting for flight controller";
  el("fcHeartbeatAge").textContent =
    s.fcOnline && s.fcHeartAgeMs >= 0
      ? `Heartbeat age · ${(s.fcHeartAgeMs / 1000).toFixed(2)} s`
      : "No FC heartbeat · simulation active";

  (el("autoDeleteLogs") as HTMLInputElement).checked = s.logAutoDelete;
  (el("keepFiles") as HTMLSelectElement).value = String(s.logKeepFiles);
  (el("storageLimit") as HTMLSelectElement).value = String(s.logStorageLimitPct);

  el("devFirmware").textContent = s.firmware;
  el("devUptime").textContent = fmtUptime(s.uptimeSec);
  el("devHeap").textContent = fmtBytes(s.freeHeap);
}

async function loadSettings() {
  if (import.meta.env.DEV) {
    devSettings.uptimeSec = Math.floor(performance.now() / 1000);
    renderSettings(devSettings);
    return;
  }
  try {
    const resp = await fetch("/api/settings");
    if (resp.ok) renderSettings(await resp.json());
  } catch {
    // Keep last rendered values if bridge is temporarily unreachable
  }
}

async function saveSettings(patch: Record<string, string | number | boolean>) {
  if (import.meta.env.DEV) {
    Object.assign(devSettings, patch);
    renderSettings(devSettings);
    showToast("Settings saved (dev)");
    return;
  }
  try {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(patch)) body.set(k, String(v));
    const resp = await fetch("/api/settings", { method: "POST", body });
    if (!resp.ok) throw new Error();
    renderSettings(await resp.json());
    showToast("Settings saved");
  } catch {
    showToast("Failed to save settings", true);
  }
}

// Wi-Fi tab remains local UI placeholder for teammate
document
  .querySelectorAll<HTMLButtonElement>("[data-wifi-mode]")
  .forEach((btn, _, all) => {
    btn.onclick = () => {
      all.forEach((other) =>
        other.setAttribute("aria-pressed", String(other === btn)),
      );
    };
  });

document
  .querySelectorAll<HTMLButtonElement>("[data-fc-fw]")
  .forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.fcFw) saveSettings({ fcFirmware: btn.dataset.fcFw });
    };
  });
document
  .querySelectorAll<HTMLButtonElement>("[data-fc-proto]")
  .forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.fcProto)
        saveSettings({ fcProtocol: btn.dataset.fcProto });
    };
  });
(el("fcBaud") as HTMLSelectElement).onchange = (e) => {
  saveSettings({ fcBaud: Number((e.target as HTMLSelectElement).value) });
};
(el("autoDeleteLogs") as HTMLInputElement).onchange = (e) => {
  saveSettings({ logAutoDelete: (e.target as HTMLInputElement).checked });
};
(el("keepFiles") as HTMLSelectElement).onchange = (e) => {
  saveSettings({ logKeepFiles: Number((e.target as HTMLSelectElement).value) });
};
(el("storageLimit") as HTMLSelectElement).onchange = (e) => {
  saveSettings({
    logStorageLimitPct: Number((e.target as HTMLSelectElement).value),
  });
};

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
function showSaved(message: string, title = "Settings saved", isError = false) {
  const head = el("savedHead");
  head.className = isError ? "dialog-head err" : "dialog-head ok";
  el("savedIcon").innerHTML = `<i data-lucide="${isError ? "triangle-alert" : "check"}"></i>`;
  createIcons({ icons, nameAttr: "data-lucide" });
  el("savedTitle").textContent = title;
  el("savedMessage").textContent = message;
  savedDialog.showModal();
}

el("saveWifiBtn").onclick = () =>
  showSaved("Wi-Fi settings are currently a placeholder and not applied on ESP32.");
el("scanWifiBtn").onclick = () => {
  const btn = el("scanWifiBtn") as HTMLButtonElement;
  btn.disabled = true;
  window.setTimeout(() => {
    btn.disabled = false;
  }, 600);
};

const otaFile = el("otaFile") as HTMLInputElement;
const otaBtn = el("otaBtn") as HTMLButtonElement;
const otaProgress = el("otaProgress");
const otaDialog = el("otaDialog") as HTMLDialogElement;
let pendingOtaFile: File | undefined;

otaBtn.onclick = () => otaFile.click();
otaFile.onchange = () => {
  const file = otaFile.files?.[0];
  otaFile.value = "";
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".bin")) {
    showToast("Please select a .bin firmware file", true);
    return;
  }
  pendingOtaFile = file;
  el("otaConfirmText").textContent =
    `Flash "${file.name}" (${fmtBytes(file.size)}) to ESP32? The bridge will reboot automatically when done.`;
  otaDialog.showModal();
};

el("confirmOtaBtn").onclick = () => {
  const file = pendingOtaFile;
  pendingOtaFile = undefined;
  otaDialog.close();
  if (!file) return;
  if (import.meta.env.DEV) {
    showSaved(`Simulated OTA upload of ${file.name} (dev mode).`);
    return;
  }

  otaBtn.disabled = true;
  otaProgress.hidden = false;
  el("otaLabel").textContent = `Uploading ${file.name}…`;
  el("otaPct").textContent = "0%";
  el("otaFill").style.width = "0%";

  const form = new FormData();
  form.append("firmware", file, file.name);
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `/api/device/ota?size=${file.size}`);
  xhr.upload.onprogress = (ev) => {
    if (!ev.lengthComputable) return;
    const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
    el("otaPct").textContent = `${pct}%`;
    el("otaFill").style.width = `${pct}%`;
  };
  xhr.onload = () => {
    otaBtn.disabled = false;
    otaProgress.hidden = true;
    if (xhr.status >= 200 && xhr.status < 300) {
      showSaved(
        "Firmware uploaded successfully. The ESP32 is rebooting — reconnect to Wi-Fi in a few seconds.",
      );
    } else {
      let msg = "OTA update failed.";
      try {
        const res = JSON.parse(xhr.responseText);
        if (res.error) msg = `OTA update failed: ${res.error}`;
      } catch {
        // ignore JSON parse error
      }
      showSaved(msg, "OTA update failed", true);
    }
  };
  xhr.onerror = () => {
    otaBtn.disabled = false;
    otaProgress.hidden = true;
    showToast("OTA upload interrupted", true);
  };
  xhr.send(form);
};

el("rebootBtn").onclick = () => rebootDialog.showModal();
el("factoryResetBtn").onclick = () => resetDialog.showModal();
el("confirmRebootBtn").onclick = async () => {
  rebootDialog.close();
  if (import.meta.env.DEV) {
    showSaved("Bridge reboot requested (dev mode).");
    return;
  }
  try {
    await fetch("/api/device/reboot", { method: "POST" });
    showSaved(
      "ESP32 Drone Bridge is rebooting. Reconnect to Wi-Fi in a few seconds.",
    );
  } catch {
    showToast("Failed to send reboot command", true);
  }
};
el("confirmResetBtn").onclick = async () => {
  resetDialog.close();
  if (import.meta.env.DEV) {
    Object.assign(devSettings, {
      fcFirmware: "betaflight",
      fcProtocol: "mavlink2",
      fcBaud: 57600,
      logAutoDelete: true,
      logKeepFiles: 20,
      logStorageLimitPct: 80,
    });
    renderSettings(devSettings);
    showSaved("Settings reset to defaults (dev mode).");
    return;
  }
  try {
    await fetch("/api/device/reset", { method: "POST" });
    showSaved(
      "Settings erased and restored to defaults. The ESP32 is rebooting — reconnect in a few seconds.",
    );
  } catch {
    showToast("Failed to reset settings", true);
  }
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
