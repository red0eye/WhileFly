const canvas = document.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;
const series = [
  { color: "#0ea5e9", range: 0.75, enabled: true },
  { color: "#ffac24", range: 6, enabled: true },
];
type Point = { time: number; values: (number | null)[] };
const history: Point[] = [];
const duration = 15000;

function draw() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const ratio = devicePixelRatio || 1;
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#24324d";
  for (let i = 1; i < 4; i++) ctx.fillRect(8, (h * i) / 4, w - 16, 1);
  const now = history.at(-1)?.time ?? 0;
  series.forEach(({ color, range, enabled }, index) => {
    if (!enabled) return;
    const valid = history.map((p) => p.values[index]).filter((n) => n != null);
    if (!valid.length) return;
    const min = Math.min(...valid),
      max = Math.max(...valid);
    const scale = Math.max(range, (max - min) * 1.7);
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    let previous = -Infinity;
    for (const point of history) {
      const n = point.values[index];
      if (n == null) {
        previous = -Infinity;
        continue;
      }
      const x = w - 8 - ((now - point.time) * (w - 16)) / duration;
      const y =
        h * ((index === 0 ? 0.34 : 0.66) - (n - (max + min) / 2) / scale);
      if (point.time - previous > 500) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      previous = point.time;
    }
    ctx.stroke();
  });
}
new ResizeObserver(draw).observe(canvas);
document.querySelectorAll(".chart button").forEach((button, i) => {
  button.addEventListener("click", () => {
    series[i].enabled = !series[i].enabled;
    button.setAttribute("aria-pressed", String(series[i].enabled));
    draw();
  });
});
export function plot(volt: number | null, curr: number | null) {
  const time = performance.now();
  history.push({ time, values: [volt, curr] });
  while (history[0].time < time - duration) history.shift();
  requestAnimationFrame(draw);
}
