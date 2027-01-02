const look = `html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000;color:#e4ecf5;font:24px system-ui,sans-serif}
main{display:grid;grid-template-columns:760px 1fr;gap:40px;width:1200px;height:540px;box-sizing:border-box;padding:16px 20px}
canvas{width:760px;height:508px}section{display:flex;flex-direction:column;gap:22px;justify-content:center}
.big{font:600 64px ui-monospace,monospace;color:#5ee3b0}.small{color:#a9b8ca;font-size:22px;line-height:1.35}
label{display:flex;justify-content:space-between;font-size:24px}output{font-family:ui-monospace,monospace;color:#5fd4f4}
input{width:100%;height:44px;appearance:none;background:transparent}input::-webkit-slider-runnable-track{height:12px;border-radius:6px;background:#26303f}
input::-webkit-slider-thumb{appearance:none;width:40px;height:40px;margin-top:-14px;border-radius:50%;background:#5fd4f4}
input::-moz-range-track{height:12px;border-radius:6px;background:#26303f}input::-moz-range-thumb{width:40px;height:40px;border:0;border-radius:50%;background:#5fd4f4}`;

const page = (title, controls, script) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${look}</style></head><body><main><canvas id="view" width="1520" height="1016" role="img" aria-label="${title}"></canvas><section>${controls}</section></main><script>
"use strict";
const view = document.getElementById("view");
const pen = view.getContext("2d");
pen.scale(2, 2);
const read = (id) => Number(document.getElementById(id).value);
const say = (id, words) => { document.getElementById(id).textContent = words; };
const disc = (x, y, r, paint) => { pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2); pen.fillStyle = paint; pen.fill(); };
${script}
</script></body></html>`;

const slider = (id, words, least, most, value) => `<div><label for="${id}"><span>${words}</span><output id="${id}-now">${value}</output></label><input id="${id}" type="range" min="${least}" max="${most}" value="${value}"></div>`;

const gears = page(
  "Two gears",
  `<div><div class="big" id="ratio">3 to 1</div><div class="small" id="means"></div></div>${slider("small", "Teeth on the blue gear", 8, 30, 12)}${slider("large", "Teeth on the orange gear", 8, 48, 36)}<div class="small">Try this: make them the same size, then make the orange one smaller.</div>`,
  `let turn = 0;
let last = performance.now();
function cog(x, y, teeth, size, angle, paint) {
  const r = teeth * size;
  pen.save();
  pen.translate(x, y);
  pen.rotate(angle);
  pen.beginPath();
  for (let k = 0; k < teeth; k += 1) {
    const a = (k / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    for (const [share, out] of [[-0.25, -1], [-0.13, 1], [0.13, 1], [0.25, -1]]) pen.lineTo(Math.cos(a + step * share) * (r + out * size), Math.sin(a + step * share) * (r + out * size));
  }
  pen.closePath();
  pen.fillStyle = paint;
  pen.fill();
  pen.restore();
  disc(x, y, Math.max(10, r * 0.2), "#000");
  disc(x + Math.cos(angle) * r * 0.66, y + Math.sin(angle) * r * 0.66, Math.max(5, size), "#fff");
}
function draw(now) {
  const a = read("small");
  const b = read("large");
  turn += ((now - last) / 1000) * 1.6;
  last = now;
  say("small-now", a);
  say("large-now", b);
  const times = Math.round((b / a) * 100) / 100;
  say("ratio", times + " to 1");
  say("means", times === 1 ? "They turn at the same speed." : times > 1 ? "Blue turns " + times + " times for each orange turn, so orange is slower and " + times + " times stronger." : "Orange turns faster than blue, and pushes less hard.");
  const size = Math.min(10, 700 / (2 * (a + b) + 6), 480 / (2 * Math.max(a, b) + 4));
  const left = 380 - (a + b) * size + a * size;
  pen.clearRect(0, 0, 760, 508);
  cog(left, 254, a, size, turn, "#5fa8ff");
  cog(left + (a + b) * size, 254, b, size, Math.PI + Math.PI / b - (turn * a) / b, "#ff9f5a");
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);`,
);

const pendulum = page(
  "A pendulum",
  `<div><div class="big" id="beat">2.0 s</div><div class="small">there and back once</div></div>${slider("long", "Length in cm", 10, 200, 100)}${slider("heavy", "Weight in grams", 50, 2000, 500)}<div class="small">Try this: change the weight. Nothing happens to the time. Only the length, and gravity, set the beat.</div>`,
  `let phase = 0;
let last = performance.now();
function draw(now) {
  const long = read("long");
  const heavy = read("heavy");
  const beat = 2 * Math.PI * Math.sqrt(long / 100 / 9.81);
  phase += (Math.min(50, now - last) / 1000 / beat) * Math.PI * 2;
  last = now;
  say("long-now", long + " cm");
  say("heavy-now", heavy + " g");
  say("beat", beat.toFixed(2) + " s");
  const angle = 0.32 * Math.cos(phase);
  const far = 60 + long * 1.85;
  const [x, y] = [380 + Math.sin(angle) * far, 24 + Math.cos(angle) * far];
  pen.clearRect(0, 0, 760, 508);
  pen.strokeStyle = "#26303f";
  pen.lineWidth = 3;
  pen.beginPath();
  pen.arc(380, 24, far, Math.PI / 2 - 0.32, Math.PI / 2 + 0.32);
  pen.stroke();
  pen.strokeStyle = "#a9b8ca";
  pen.beginPath();
  pen.moveTo(380, 24);
  pen.lineTo(x, y);
  pen.stroke();
  disc(380, 24, 8, "#a9b8ca");
  disc(x, y, 12 + Math.cbrt(heavy) * 2, "#f5d547");
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);`,
);

const moon = page(
  "Why the moon changes shape",
  `<div><div class="big" id="name" style="font-size:44px">Full moon</div><div class="small" id="why"></div></div>${slider("day", "Days since new moon", 0, 29, 7)}<div class="small">Try this: drag slowly. Half the moon is always lit. What changes is how much of that half faces us.</div>`,
  `function draw() {
  const day = read("day");
  const round = (day / 29.5) * Math.PI * 2;
  const lit = (1 - Math.cos(round)) / 2;
  const names = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  say("day-now", day);
  say("name", names[Math.round(day / 29.5 * 8) % 8]);
  say("why", "We can see " + Math.round(lit * 100) + "% of the lit side.");
  pen.clearRect(0, 0, 760, 508);
  const glow = pen.createLinearGradient(0, 0, 130, 0);
  glow.addColorStop(0, "#f5d547");
  glow.addColorStop(1, "rgba(245,213,71,0)");
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 130, 508);
  pen.fillStyle = "#e4ecf5";
  pen.font = "20px system-ui, sans-serif";
  pen.fillText("Sunlight", 12, 490);
  const [cx, cy, far] = [330, 254, 180];
  pen.strokeStyle = "#26303f";
  pen.lineWidth = 2;
  pen.beginPath();
  pen.arc(cx, cy, far, 0, Math.PI * 2);
  pen.stroke();
  disc(cx, cy, 42, "#5fa8ff");
  pen.fillText("Earth", cx - 24, cy + 72);
  const [x, y] = [cx - Math.cos(round) * far, cy + Math.sin(round) * far];
  disc(x, y, 24, "#39424f");
  pen.beginPath();
  pen.arc(x, y, 24, Math.PI / 2, (Math.PI * 3) / 2);
  pen.fillStyle = "#e4ecf5";
  pen.fill();
  const [mx, my, r] = [640, 254, 92];
  disc(mx, my, r, "#232a35");
  pen.beginPath();
  const waxing = round <= Math.PI;
  pen.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, !waxing);
  pen.ellipse(mx, my, Math.abs(Math.cos(round)) * r, r, 0, Math.PI / 2, -Math.PI / 2, waxing ? Math.cos(round) > 0 : Math.cos(round) < 0);
  pen.fillStyle = "#f2eedd";
  pen.fill();
  pen.fillStyle = "#e4ecf5";
  pen.fillText("From here", mx - 46, my + 134);
}
document.getElementById("day").addEventListener("input", draw);
draw();`,
);

export const pages = [
  { id: "two-gears", title: "How two gears share the work", summary: "Change the teeth and watch speed turn into strength.", type: "explainer", from: "claude-code", html: gears, days: 6 },
  { id: "pendulum-beat", title: "What sets a pendulum's beat", summary: "Make it longer, make it heavier, and see which one matters.", type: "toy", from: "jarvis", html: pendulum, days: 15 },
  { id: "moon-shapes", title: "Why the moon changes shape", summary: "Drag the days and see it from above and from the ground.", type: "explainer", from: "claude-code", html: moon, days: 23 },
];
