// @ts-check
import { waysFrom } from "./maze-make.js";
import { clockWords } from "./maze-play.js";
import { homeRing, radius, wallHalf, wallsOf } from "./maze-roll.js";
import { lookColours, lookTheme } from "./wall-look-pen.js";

/** @typedef {ReturnType<ReturnType<typeof import("./maze-play.js").createPlay>["look"]>} PlayLook */
/** @typedef {(wide: number, tall: number) => HTMLCanvasElement} MakeCanvas */

export const areaLeft = 684;
export const areaTop = 176;
export const areaWide = 1152;
export const areaTall = 736;
export const cell = 78;
export const boardLeft = 71;
export const boardTop = 94;
export const marbleNames = { 1: "Gold", 2: "Blue" };
const marbleColours = { 1: lookColours.next, 2: lookColours.voice };
const marbleDeep = { 1: "#8A5A00", 2: "#0C5B77" };
const rise = 9;
const layers = 5;
const turn = Math.PI * 2;
const headY = 40;

/** @param {number} slot @returns {1 | 2} */
const slotOf = (slot) => (slot === 2 ? 2 : 1);

/** @param {PlayLook} now @returns {{ text: string, tone: string }} */
export function headWords(now) {
  if (now.n === 0 || now.marbles.length === 0) return { text: "", tone: lookTheme.soft };
  if (now.won !== null) {
    if (now.won.best) return { text: "Your best time yet", tone: lookColours.watch };
    return { text: now.best === null ? "" : `Best ${clockWords(now.best)}`, tone: lookTheme.soft };
  }
  return { text: now.best === null ? "" : `Best ${clockWords(now.best)}`, tone: lookTheme.soft };
}

/** @param {PlayLook} now @param {boolean} [guest] @returns {{ big: string, small: string, tone: string } | null} */
export function cardWords(now, guest = false) {
  if ((now.n === 0 || now.marbles.length === 0) && guest) return { big: "Space to start", small: "On a laptop, then roll it with the arrow keys", tone: lookColours.pink };
  if (now.n === 0 || now.marbles.length === 0) return { big: "Tap Z to start", small: "Then tilt it to roll the marble home", tone: lookColours.pink };
  if (now.won !== null) {
    const slot = slotOf(now.won.slot);
    return { big: now.race ? `${marbleNames[slot]} wins in ${clockWords(now.won.ms)}` : `Home in ${clockWords(now.won.ms)}`, small: now.keyed && !now.race ? "Space for another maze" : "Tap Z for another maze", tone: marbleColours[slot] };
  }
  if (now.held) return { big: "Paused", small: "It carries on when this page is back", tone: lookTheme.soft };
  if (now.paused) return now.heard ? { big: "Paused", small: "Waiting for the Nunchuk", tone: lookTheme.soft } : { big: "Paused", small: "Waiting for the hub", tone: lookTheme.soft };
  if (now.race && now.waitMs > 0) return { big: String(Math.ceil(now.waitMs / 1000)), small: `${marbleNames[1]} against ${marbleNames[2]}`, tone: lookColours.pink };
  return null;
}

/** @param {MakeCanvas} makeCanvas */
export function createMazeDrawing(makeCanvas) {
  /** @type {{ maze: object, scale: number, floor: HTMLCanvasElement, side: HTMLCanvasElement, top: HTMLCanvasElement, been: HTMLCanvasElement, last: Map<number, [number, number]> } | null} */
  let kept = null;
  /** @type {Map<string, HTMLCanvasElement>} */
  const balls = new Map();

  /** @param {number} scale @returns {[HTMLCanvasElement, CanvasRenderingContext2D]} */
  const sheet = (scale) => {
    const canvas = makeCanvas(Math.round(areaWide * scale), Math.round(areaTall * scale));
    const k = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    k.setTransform(scale, 0, 0, scale, 0, 0);
    return [canvas, k];
  };

  /** @param {CanvasRenderingContext2D} k @param {import("./maze-make.js").Maze} maze @param {number} grown */
  const wallPath = (k, maze, grown) => {
    k.beginPath();
    for (const [left, top, right, bottom] of wallsOf(maze)) {
      const [x, y, wide, tall] = [boardLeft + left * cell - grown, boardTop + top * cell - grown, (right - left) * cell + grown * 2, (bottom - top) * cell + grown * 2];
      k.roundRect(x, y, wide, tall, wallHalf * cell);
    }
  };

  /** @param {import("./maze-make.js").Maze} maze @param {number} scale */
  const laid = (maze, scale) => {
    if (kept !== null && kept.maze === maze && kept.scale === scale) return kept;
    for (const old of kept === null ? [] : [kept.floor, kept.side, kept.top, kept.been]) old.width = 0;
    const [floor, f] = sheet(scale);
    const [wide, tall] = [maze.wide * cell, maze.tall * cell];
    f.fillStyle = "rgba(4, 5, 11, 0.55)";
    f.beginPath();
    f.roundRect(boardLeft - 14, boardTop - 10, wide + 28, tall + 30, 20);
    f.fill();
    const shine = f.createLinearGradient(boardLeft, boardTop, boardLeft + wide, boardTop + tall);
    shine.addColorStop(0, "#20263A");
    shine.addColorStop(1, "#131726");
    f.fillStyle = shine;
    f.beginPath();
    f.roundRect(boardLeft - 5, boardTop - 5, wide + 10, tall + 10, 10);
    f.fill();
    f.fillStyle = "rgba(179, 187, 203, 0.13)";
    for (let x = 0; x < maze.wide; x++) for (let y = 0; y < maze.tall; y++) f.fillRect(boardLeft + (x + 0.5) * cell - 1.5, boardTop + (y + 0.5) * cell - 1.5, 3, 3);
    const [sx, sy] = [boardLeft + (maze.start[0] + 0.5) * cell, boardTop + (maze.start[1] + 0.5) * cell];
    const [[dx, dy] = [1, 0]] = waysFrom(maze, maze.start);
    f.strokeStyle = "rgba(255, 143, 194, 0.55)";
    f.lineWidth = 3;
    f.beginPath();
    f.moveTo(sx + dx * cell * 0.36 - dy * 9 - dx * 9, sy + dy * cell * 0.36 - dx * 9 - dy * 9);
    f.lineTo(sx + dx * cell * 0.36, sy + dy * cell * 0.36);
    f.lineTo(sx + dx * cell * 0.36 + dy * 9 - dx * 9, sy + dy * cell * 0.36 + dx * 9 - dy * 9);
    f.stroke();
    f.fillStyle = "rgba(0, 0, 0, 0.38)";
    f.translate(7, 10);
    wallPath(f, maze, 0);
    f.fill();
    const [side, s] = sheet(scale);
    s.fillStyle = "#4A5574";
    wallPath(s, maze, 0);
    s.fill();
    const [top, t] = sheet(scale);
    t.fillStyle = "#A9B6D3";
    wallPath(t, maze, 0);
    t.fill();
    t.fillStyle = "#C9D3EA";
    wallPath(t, maze, -2.4);
    t.fill();
    const [been] = sheet(scale);
    return (kept = { maze, scale, floor, side, top, been, last: new Map() });
  };

  /** @param {1 | 2} slot @param {number} scale @returns {HTMLCanvasElement} */
  const ball = (slot, scale) => {
    const key = `${slot}/${scale}`;
    const had = balls.get(key);
    if (had !== undefined) return had;
    const size = Math.ceil(radius * cell * 2 * scale);
    const canvas = makeCanvas(size, size);
    const k = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    const shine = k.createRadialGradient(size * 0.36, size * 0.3, size * 0.03, size * 0.5, size * 0.5, size * 0.5);
    shine.addColorStop(0, "#FFFFFF");
    shine.addColorStop(0.22, marbleColours[slot]);
    shine.addColorStop(0.62, marbleColours[slot]);
    shine.addColorStop(1, marbleDeep[slot]);
    k.fillStyle = shine;
    k.beginPath();
    k.arc(size / 2, size / 2, size / 2, 0, turn);
    k.fill();
    balls.set(key, canvas);
    return canvas;
  };

  /** @param {CanvasRenderingContext2D} k @param {string} text @param {number} x @param {number} y @param {number} size @param {string} colour @param {CanvasTextAlign} [align] @param {boolean} [plain] */
  const write = (k, text, x, y, size, colour, align = "left", plain = false) => {
    k.font = `${plain ? 500 : 700} ${size}px ${plain ? lookTheme.body : lookTheme.font}`;
    k.textAlign = align;
    k.textBaseline = "middle";
    k.fillStyle = colour;
    k.fillText(text, x, y);
  };

  /** @param {CanvasRenderingContext2D} k @param {PlayLook} now */
  const head = (k, now) => {
    if (now.n !== 0) write(k, clockWords(now.won?.ms ?? now.ms), boardLeft - 4, headY, 64, now.won === null ? lookTheme.ink : lookColours.watch);
    const { text, tone } = headWords(now);
    write(k, text, boardLeft + 13 * cell, headY + 2, 34, tone, "right", true);
    if (!now.race) return;
    now.marbles.forEach((one, at) => {
      const slot = slotOf(one.slot);
      const x = boardLeft + 300 + at * 170;
      k.fillStyle = marbleColours[slot];
      k.beginPath();
      k.arc(x, headY + 2, 13, 0, turn);
      k.fill();
      write(k, String(slot), x, headY + 4, 20, lookTheme.onInk, "center");
      write(k, marbleNames[slot], x + 24, headY + 2, 34, marbleColours[slot]);
    });
  };

  /** @param {CanvasRenderingContext2D} k @param {PlayLook} now @param {boolean} guest */
  const card = (k, now, guest) => {
    const words = cardWords(now, guest);
    if (words === null) return;
    k.font = `700 72px ${lookTheme.font}`;
    const wide = Math.max(k.measureText(words.big).width, words.small.length * 17) + 110;
    const [x, y] = [boardLeft + 6.5 * cell, boardTop + 4 * cell];
    k.fillStyle = "rgba(9, 10, 18, 0.9)";
    k.strokeStyle = words.tone;
    k.lineWidth = 3;
    k.beginPath();
    k.roundRect(x - wide / 2, y - 92, wide, 184, 26);
    k.fill();
    k.stroke();
    write(k, words.big, x, y - 22, 72, words.tone, "center");
    write(k, words.small, x, y + 48, 32, lookTheme.ink, "center", true);
  };

  return {
    /**
     * @param {CanvasRenderingContext2D} k
     * @param {PlayLook} now
     * @param {{ scale: number, t: number, calm: boolean, guest?: boolean }} how
     */
    draw(k, now, { scale, t, calm, guest = false }) {
      const { floor, side, top, been, last } = laid(now.maze, scale);
      const lean = calm ? { x: 0, y: 0 } : now.tilt;
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.globalAlpha = 1;
      k.clearRect(0, 0, floor.width, floor.height);
      k.drawImage(floor, 0, 0);
      k.setTransform(scale, 0, 0, scale, 0, 0);

      const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2.4);
      const [gx, gy] = [boardLeft + (now.maze.goal[0] + 0.5) * cell, boardTop + (now.maze.goal[1] + 0.5) * cell];
      const glow = k.createRadialGradient(gx, gy, 6, gx, gy, cell * 0.5);
      glow.addColorStop(0, `rgba(92, 232, 164, ${0.42 + beat * 0.22})`);
      glow.addColorStop(1, "rgba(92, 232, 164, 0)");
      k.fillStyle = glow;
      k.fillRect(gx - cell / 2, gy - cell / 2, cell, cell);
      k.fillStyle = "#05060C";
      k.strokeStyle = lookColours.watch;
      k.lineWidth = 4;
      k.beginPath();
      k.arc(gx, gy, homeRing * cell, 0, turn);
      k.fill();
      k.stroke();

      const b = been.getContext("2d");
      for (const one of now.marbles) {
        const at = /** @type {[number, number]} */ ([boardLeft + one.x * cell, boardTop + one.y * cell]);
        const from = last.get(one.slot);
        if (from !== undefined && Math.hypot(at[0] - from[0], at[1] - from[1]) < 5) continue;
        last.set(one.slot, at);
        if (from === undefined || b === null || Math.hypot(at[0] - from[0], at[1] - from[1]) > cell) continue;
        b.strokeStyle = marbleColours[slotOf(one.slot)];
        b.globalAlpha = 0.3;
        b.lineWidth = 7;
        b.beginPath();
        b.moveTo(...from);
        b.lineTo(...at);
        b.stroke();
      }
      const put = (/** @type {HTMLCanvasElement} */ canvas, /** @type {number} */ x, /** @type {number} */ y) => {
        k.setTransform(1, 0, 0, 1, 0, 0);
        k.drawImage(canvas, Math.round(x * scale), Math.round(y * scale));
        k.setTransform(scale, 0, 0, scale, 0, 0);
      };
      put(been, 0, 0);

      for (const one of now.marbles) {
        const slot = slotOf(one.slot);
        const r = radius * cell * (one.home ? 0.82 : 1);
        const [x, y] = [boardLeft + one.x * cell, boardTop + one.y * cell];
        if (!one.home) {
          k.fillStyle = "rgba(0, 0, 0, 0.45)";
          k.beginPath();
          k.ellipse(x + 5, y + 7, r, r * 0.92, 0, 0, turn);
          k.fill();
        }
        k.drawImage(ball(slot, scale), x - r, y - r, r * 2, r * 2);
        if (now.race) write(k, String(slot), x, y + 2, 24, lookTheme.onInk, "center");
      }
      const from = calm ? layers - 1 : 0;
      for (let at = from; at < layers; at++) {
        const high = (rise * at) / layers;
        put(side, (lean.x * high) / 1.6, -high * 0.7 - (lean.y * high) / 1.6);
      }
      put(top, (lean.x * rise) / 1.6, -rise * 0.7 - (lean.y * rise) / 1.6);
      head(k, now);
      card(k, now, guest);
    },
  };
}
