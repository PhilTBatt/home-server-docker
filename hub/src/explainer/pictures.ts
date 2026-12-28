import type { Showing } from "./format.js";

type Ctx = CanvasRenderingContext2D;
const family = "Sora, system-ui, sans-serif";

export const moves = (showing: Showing): boolean => showing === "wave";
export const nameOf = (showing: Showing): string => (typeof showing === "string" ? showing : `${showing.words}|${showing.under ?? ""}`);

function wrap(ctx: Ctx, text: string, most: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line === "" ? word : `${line} ${word}`;
    if (line !== "" && ctx.measureText(next).width > most) {
      out.push(line);
      line = word;
    } else line = next;
  }
  return line === "" ? out : [...out, line];
}

function cloud(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (const [dx, dy, size] of [[-1.1, 0.15, 0.62], [-0.35, -0.3, 0.85], [0.55, -0.12, 0.72], [1.2, 0.2, 0.5]] as const) {
    ctx.moveTo(x + dx * r + size * r, y + dy * r);
    ctx.arc(x + dx * r, y + dy * r, size * r, 0, Math.PI * 2);
  }
  ctx.rect(x - 1.1 * r, y, 2.3 * r, 0.7 * r);
  ctx.fill();
}

export function wave(at: number, seconds: number): number {
  const body = Math.sin(at * 9.1 + seconds * 7) * 0.5 + Math.sin(at * 23.7 - seconds * 11) * 0.3 + Math.sin(at * 51.3 + seconds * 17) * 0.2;
  const word = 0.35 + 0.65 * Math.abs(Math.sin(at * 2.6 + seconds * 2.3) * Math.sin(at * 1.1 - seconds * 1.7));
  return body * word;
}

export function paintPicture(ctx: Ctx, showing: Showing, w: number, h: number, seconds: number): void {
  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (showing === "weather") {
    sky.addColorStop(0, "#22406b");
    sky.addColorStop(0.62, "#5b7fa8");
    sky.addColorStop(1, "#9db4c8");
  } else {
    sky.addColorStop(0, "#0b1322");
    sky.addColorStop(1, "#111d33");
  }
  ctx.fillStyle = showing === "off" ? "#020305" : sky;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "alphabetic";
  if (showing === "clock") {
    ctx.fillStyle = "#eef4ff";
    ctx.textAlign = "left";
    ctx.font = `600 ${h * 0.3}px ${family}`;
    ctx.fillText("7:42", w * 0.08, h * 0.48);
    ctx.fillStyle = "#93a9c9";
    ctx.font = `500 ${h * 0.075}px ${family}`;
    ctx.fillText("Monday morning", w * 0.085, h * 0.62);
    ctx.fillStyle = "rgba(127, 233, 255, 0.8)";
    ctx.fillRect(w * 0.085, h * 0.76, w * 0.34, h * 0.012);
  } else if (showing === "wave") {
    ctx.strokeStyle = "#7fe9ff";
    ctx.lineCap = "round";
    const count = 54;
    ctx.lineWidth = (w / count) * 0.42;
    for (let k = 0; k < count; k += 1) {
      const tall = Math.max(0.02, Math.abs(wave(k * 0.11, seconds))) * h * 0.36;
      const x = w * 0.06 + (k / (count - 1)) * w * 0.88;
      ctx.beginPath();
      ctx.moveTo(x, h / 2 - tall);
      ctx.lineTo(x, h / 2 + tall);
      ctx.stroke();
    }
  } else if (showing === "weather") {
    const sun = ctx.createRadialGradient(w * 0.74, h * 0.3, 0, w * 0.74, h * 0.3, h * 0.42);
    sun.addColorStop(0, "rgba(255, 240, 200, 0.95)");
    sun.addColorStop(0.22, "rgba(255, 224, 150, 0.85)");
    sun.addColorStop(0.27, "rgba(255, 224, 150, 0.25)");
    sun.addColorStop(1, "rgba(255, 224, 150, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(238, 244, 252, 0.9)";
    cloud(ctx, w * 0.66, h * 0.43, h * 0.105);
    ctx.fillStyle = "rgba(226, 235, 246, 0.6)";
    cloud(ctx, w * 0.88, h * 0.24, h * 0.06);
    ctx.fillStyle = "#1c2f38";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.84);
    ctx.quadraticCurveTo(w * 0.4, h * 0.74, w, h * 0.86);
    ctx.lineTo(w, h);
    ctx.fill();
    ctx.fillStyle = "#0f1b24";
    ctx.fillRect(w * 0.68, h * 0.64, w * 0.16, h * 0.17);
    ctx.beginPath();
    ctx.moveTo(w * 0.655, h * 0.645);
    ctx.lineTo(w * 0.76, h * 0.52);
    ctx.lineTo(w * 0.865, h * 0.645);
    ctx.fill();
    ctx.fillStyle = "#ffd98a";
    ctx.fillRect(w * 0.705, h * 0.69, w * 0.035, h * 0.055);
    ctx.fillRect(w * 0.78, h * 0.69, w * 0.035, h * 0.055);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.font = `600 ${h * 0.27}px ${family}`;
    ctx.fillText("12\u00b0", w * 0.07, h * 0.42);
    ctx.font = `500 ${h * 0.082}px ${family}`;
    ctx.fillText("Dry, with some sun", w * 0.075, h * 0.555);
    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.font = `500 ${h * 0.058}px ${family}`;
    ctx.fillText("Tonight 6\u00b0     Tomorrow 11\u00b0", w * 0.075, h * 0.66);
  } else if (typeof showing === "object") {
    ctx.textAlign = "center";
    let size = h * 0.19;
    let lines: string[] = [];
    for (; size > h * 0.06; size *= 0.92) {
      ctx.font = `600 ${size}px ${family}`;
      lines = wrap(ctx, showing.words, w * 0.86);
      if (lines.length * size * 1.22 < h * (showing.under === undefined ? 0.8 : 0.62)) break;
    }
    const tall = lines.length * size * 1.22;
    const top = (showing.under === undefined ? h * 0.5 : h * 0.44) - tall / 2;
    ctx.fillStyle = "#f3f7ff";
    lines.forEach((line, k) => ctx.fillText(line, w / 2, top + size * (0.92 + k * 1.22)));
    if (showing.under !== undefined) {
      ctx.fillStyle = "#8fd9f0";
      ctx.font = `500 ${h * 0.075}px ${family}`;
      ctx.fillText(showing.under, w / 2, h * 0.86);
    }
  }
  ctx.restore();
}
