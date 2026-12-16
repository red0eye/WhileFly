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
} from "lucide";
import { plot } from "./plot";

createIcons({
  icons: {
    Navigation,
    Wifi,
    FileText,
    Activity,
    Settings,
    BatteryFull,
    LocateFixed,
    Signal,
    Gauge,
  },
});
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
el("live").onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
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
