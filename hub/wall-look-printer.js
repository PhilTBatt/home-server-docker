// @ts-check
import { finished, within } from "./finished.js";
import { lapseFrameAddress } from "./lapse.js";
import { ease, lookTheme } from "./wall-look-pen.js";
import { createEased, radians } from "./wall-turned.js";
import { drawAbove, drawPrint, dropShapes, pictureSize, printBed, printedOf, shapeKeyPattern, shapeOf, shapesKept, solidOf } from "./wall-look-print.js";

export { drawPrint, holdShape, isOutline, printThing, shapeOf } from "./wall-look-print.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ naturalWidth?: number, naturalHeight?: number, width: number, height: number, src: string, onload: (() => void) | null, onerror: (() => void) | null }} Shot */
/** @typedef {{ shown: any, shownAt: number, shownFor: string, asked: string, askedAt: number, waiting: boolean }} Slot */
/** @typedef {{ kind: "live", clock: string | null } | { kind: "last", id: string, clock: string } | { kind: "none", words: string } | null} Camera */
/** @typedef {{ name: string, note: string, more: string | null, tone: string, shape: string | null, picture: string | null }} Card */

export const cameraEveryMs = 1_000;
export const cameraStillMs = 10_000;
export const cameraDeadMs = 15_000;
export const cameraWaitMs = 10_000;
export const keepAskingMs = 30_000;
export const lapseAhead = 4;
const busyKinds = ["printing", "preparing", "paused"];
const kinds = [...busyKinds, "ended", "idle", "plate"];
const platePattern = /^[0-9a-f]{8,64}$/;
const printPattern = /^[0-9a-f]{12}$/;
const cardPicture = /^\/api\/(models\/pictures\/[0-9a-f]{32}|model-library\/[0-9a-f]{8}\/plates\/\d{1,3})$/;
export const idlePicture = "/pictures/printer-idle.webp";
const small = { camera: /** @type {const} */ ([1452, 190, 372, 300]), plate: /** @type {const} */ ([1452, 560, 372, 300]) };

let makeShot = () => /** @type {any} */ (new Image());
let clockNow = () => Date.now();
/** @type {Map<string, Slot>} */
const slots = new Map();
/** @type {{ id: string, at: number, stepAt: number, shots: Map<number, { shot: any, ready: boolean, failed: boolean }> }} */
const reel = { id: "", at: 0, stepAt: 0, shots: new Map() };

/** @param {{ shot?: () => any, now?: () => number }} parts */
export function printerSeams(parts) {
  if (parts.shot !== undefined) makeShot = parts.shot;
  if (parts.now !== undefined) clockNow = parts.now;
  slots.clear();
  reel.id = "";
  reel.shots.clear();
}

export function forgetPrinter() {
  slots.clear();
  reel.id = "";
  reel.shots.clear();
  dropShapes();
}

/** @returns {{ shots: number, frames: number, shapes: number }} */
export function printerKept() {
  return { shots: slots.size, frames: reel.shots.size, shapes: shapesKept() };
}

/** @param {string} name @param {string} address @param {() => void} again @returns {Slot} */
function shotIn(name, address, again) {
  let slot = slots.get(name);
  if (slot === undefined) slots.set(name, (slot = { shown: null, shownAt: 0, shownFor: "", asked: "", askedAt: -Infinity, waiting: false }));
  const now = clockNow();
  if (slot.waiting && now - slot.askedAt < cameraWaitMs) return slot;
  if (slot.asked === address && (slot.shownFor === address || now - slot.askedAt < keepAskingMs)) return slot;
  const mine = slot;
  mine.asked = address;
  mine.askedAt = now;
  mine.waiting = true;
  const shot = makeShot();
  shot.onload = () => {
    if (mine.asked !== address) return;
    mine.waiting = false;
    mine.shown = shot;
    mine.shownFor = address;
    mine.shownAt = clockNow();
    again();
  };
  shot.onerror = () => {
    if (mine.asked === address) mine.waiting = false;
  };
  shot.src = address;
  return mine;
}

/** @param {string} name @param {string} address @param {() => void} again @returns {any} */
function pictureIn(name, address, again) {
  const slot = shotIn(name, address, again);
  return slot.shownFor === address ? slot.shown : null;
}

/** @param {Camera} camera @param {boolean} still @param {() => void} again @returns {any} */
export function cameraShot(camera, still, again) {
  if (camera === null) return null;
  if (camera.kind === "last") {
    if (!printPattern.test(camera.id)) return null;
    return pictureIn("last", `/api/printer/camera/last?v=${camera.id}`, again);
  }
  const slot = shotIn("live", `/api/printer/camera?t=${Math.floor(clockNow() / (still ? cameraStillMs : cameraEveryMs))}`, again);
  return slot.shown !== null && clockNow() - slot.shownAt < cameraDeadMs + (still ? keepAskingMs : 0) ? slot.shown : null;
}

/** @param {{ id: string, frames: number[], fps: number }} lapse @param {boolean} still @param {() => void} again @returns {{ shot: any, at: number }} */
export function lapseShot(lapse, still, again) {
  const last = lapse.frames.length - 1;
  if (reel.id !== lapse.id) {
    reel.id = lapse.id;
    reel.at = still ? last : 0;
    reel.stepAt = clockNow();
    reel.shots.clear();
  }
  if (still) reel.at = last;
  const wanted = still ? [last] : Array.from({ length: lapseAhead + 1 }, (_, i) => (reel.at + i) % lapse.frames.length);
  for (const at of reel.shots.keys()) if (!wanted.includes(at)) reel.shots.delete(at);
  for (const at of wanted) {
    if (reel.shots.has(at)) continue;
    const entry = { shot: makeShot(), ready: false, failed: false };
    entry.shot.onload = () => {
      entry.ready = true;
      again();
    };
    entry.shot.onerror = () => {
      entry.failed = true;
    };
    entry.shot.src = lapseFrameAddress(lapse.id, lapse.frames[at]);
    reel.shots.set(at, entry);
  }
  const now = clockNow();
  const here = reel.shots.get(reel.at);
  const next = reel.shots.get((reel.at + 1) % lapse.frames.length);
  const hold = reel.at === last ? 2_500 : 1000 / Math.max(4, Math.min(12, lapse.fps));
  const shown = here?.ready ? here.shot : null;
  if (!still && now - reel.stepAt >= hold && next !== undefined && (next.ready || next.failed)) {
    reel.at = (reel.at + 1) % lapse.frames.length;
    reel.stepAt = now;
  }
  return { shot: shown, at: reel.at };
}

/** @param {Pen} pen @param {any} shot @param {number} x @param {number} y @param {number} w @param {number} h @param {number} a @param {boolean} [whole] */
function photo(pen, shot, x, y, w, h, a, whole = false) {
  const wide = shot.naturalWidth || shot.width;
  const high = shot.naturalHeight || shot.height;
  if (!(wide > 0) || !(high > 0)) return;
  const by = whole ? Math.min(w / wide, h / high) : Math.max(w / wide, h / high);
  const k = pen.k;
  k.save();
  pen.round(x, y, w, h, 18);
  k.clip();
  k.globalAlpha = Math.min(1, a);
  k.drawImage(shot, x + (w - wide * by) / 2, y + (h - high * by) / 2, wide * by, high * by);
  k.restore();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {LookFrame} f @param {Camera} camera @param {readonly [number, number, number, number]} box @param {boolean} big @returns {boolean} */
function cameraPanel(pen, f, camera, box, big) {
  if (camera === null) return false;
  const [x, y, w, h] = box;
  const a = f.a * (1 - ease(pen.scatter * 1.5));
  pen.card(x, y, w, h, a, { f: 0.95, bg: "#12141C", on: big, c: "jarvis" });
  const shot = cameraShot(camera, f.still, pen.again);
  if (shot !== null) {
    photo(pen, shot, x + 3, y + 3, w - 6, h - 6, a);
    return true;
  }
  const words = camera.kind === "none" ? camera.words : camera.kind === "last" ? "Getting the picture" : "Waiting for a picture";
  const lines = pen.wrap(words, w - 60, big ? 40 : 30, 3, 500, true);
  lines.forEach((line, i) => pen.text(line, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * (big ? 54 : 40), big ? 40 : 30, lookTheme.soft, a, "center", 500, true));
  return false;
}

/** @param {Pen} pen @param {LookFrame} f @param {import("./wall-look-print.js").Outline | null} outline @param {string | null} plate @param {number} share @returns {boolean} */
function platePanel(pen, f, outline, plate, share) {
  const picture = outline === null && typeof plate === "string" && platePattern.test(plate) ? pictureIn("plate", `/api/printer/plate?v=${plate}`, pen.again) : null;
  if (outline === null && picture === null) return false;
  const [x, y, w, h] = small.plate;
  const a = f.a * (1 - ease(pen.scatter * 1.5));
  pen.card(x, y, w, h, a, { f: 0.95, bg: "#10141F", c: "civic" });
  if (outline !== null) drawAbove(pen, outline, share, x + w / 2, y + h / 2, 236, a);
  else photo(pen, picture, x + 10, y + 10, w - 20, h - 20, a, true);
  return true;
}

/** @param {Record<string, any>} draw @returns {{ camera: Camera, plate: string | null, share: number }} */
function readDraw(draw) {
  return { camera: draw.camera ?? null, plate: draw.plate ?? null, share: typeof draw.share === "number" ? Math.max(0, Math.min(1, draw.share)) : 0 };
}

const eased = createEased();
/** @type {{ shape: string, outline: import("./wall-look-print.js").Outline, turned: { yaw: number, pitch: number, zoom: number } } | null} */
let modelled = null;

/** @param {Pen} pen @param {LookFrame} f @param {number} x */
function paintBare(pen, f, x) {
  const { state, shots } = finished([idlePicture], pen.again);
  if (state === "waiting") return;
  if (state === "ready") {
    const k = pen.k;
    const box = within(shots[0], x - 480, 184, 960, 698);
    k.save();
    k.globalAlpha = Math.min(1, f.a) * (1 - ease(pen.scatter * 1.5));
    k.drawImage(/** @type {any} */ (shots[0]), box.x, box.y, box.w, box.h);
    k.restore();
    return;
  }
  paintBed(pen, f, x);
}

/** @param {Pen} pen @param {LookFrame} f @param {number} x */
function paintBed(pen, f, x) {
  pen.lamp(x, 560, 460, "media", 0.13 * f.a);
  pen.camera(0.74 + f.spin, 0.62, 62, x, 640);
  pen.begin();
  printBed(pen, 4);
  pen.end(f.a);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function paintPrint(pen, f, draw) {
  const { camera, plate, share } = readDraw(draw);
  const outline = shapeOf(draw.shape, pen.again);
  const sides = draw.kind !== "idle" && (camera !== null || outline !== null || plate !== null);
  const x = sides ? 1040 : 1250;
  const faded = 1 - ease(pen.scatter * 1.5);
  if (outline !== null) {
    const tall = solidOf(outline).tall * 62 * Math.cos(0.62);
    const turned = eased(radians(f.look), f.t, f.still);
    modelled = { shape: draw.shape, outline, turned };
    drawPrint(pen, outline, share, f.t, x, Math.max(560, Math.min(700, 470 + tall / 2)), 62 * turned.zoom, f.a, { yaw: 0.74 + f.spin - turned.yaw, pitch: Math.max(0.12, Math.min(1.45, 0.62 + turned.pitch)), nozzle: draw.kind === "printing" && !f.still });
  } else if (draw.kind === "idle") {
    modelled = null;
    paintBare(pen, f, x);
  } else {
    modelled = null;
    paintBed(pen, f, x);
    if (typeof draw.share === "number") {
      pen.meter(x - 260, 372, 520, 20, share, "media", f.a * faded);
      const words = typeof draw.words === "string" ? pen.wrap(draw.words, 620, 32, 2, 500, true) : [];
      words.forEach((line, i) => pen.text(line, x, 320 + (i - words.length + 1) * 42, 32, lookTheme.soft, f.a * faded, "center", 500, true));
    }
  }
  if (!sides) return;
  if (cameraPanel(pen, f, camera, small.camera, false) || camera !== null) {
    const words = camera?.kind === "last" ? `Last picture, ${camera.clock}` : camera?.kind === "live" && camera.clock !== null ? `The camera, ${camera.clock}` : "The camera";
    pen.text(words, small.camera[0] + small.camera[2] / 2, 522, 32, lookTheme.soft, f.a * faded, "center", 500, true);
  }
  if (platePanel(pen, f, outline, plate, share)) pen.text(outline === null ? "As it was sliced" : "The plate", small.plate[0] + small.plate[2] / 2, 890, 32, lookTheme.soft, f.a * faded, "center", 500, true);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function paintFrame(pen, f, draw) {
  const { camera } = readDraw(draw);
  /** @type {readonly [number, number, number, number]} */
  const box = [700, 190, 1124, 690];
  const a = f.a * (1 - ease(pen.scatter * 1.5));
  const lapse = draw.lapse ?? null;
  if (lapse !== null) {
    const { shot, at } = lapseShot(lapse, f.still, pen.again);
    pen.card(...box, a, { f: 0.95, bg: "#12141C", on: 1, c: "jarvis" });
    if (shot !== null) photo(pen, shot, box[0] + 3, box[1] + 3, box[2] - 6, box[3] - 6, a);
    else pen.text("Getting the pictures", box[0] + box[2] / 2, box[1] + box[3] / 2, 40, lookTheme.soft, a, "center", 500, true);
    pen.text(`Layer ${lapse.frames[at]}`, 748, 818, 36, lookTheme.ink, a, "left", 600);
    pen.meter(748, 850, 1028, 10, (at + 1) / lapse.frames.length, "jarvis", a);
    return;
  }
  const seen = cameraPanel(pen, f, camera, box, true);
  if (!seen || camera === null) return;
  if (camera.kind === "live") {
    pen.arc(748, 836, 11, 0, 6.3, "bad", 6, a * (f.still ? 1 : 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(f.t * 3))));
    pen.text(camera.clock === null ? "Now" : `Now, ${camera.clock}`, 778, 838, 36, lookTheme.ink, a, "left", 600);
  } else if (camera.kind === "last") pen.text(camera.clock, 748, 838, 36, lookTheme.ink, a, "left", 600);
  if (draw.look !== null && draw.look !== undefined) pen.text(draw.look.words, 1788, 838, 40, draw.look.tone, a, "right", 700);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function paintPlate(pen, f, draw) {
  const { plate, share } = readDraw(draw);
  const outline = shapeOf(draw.shape, pen.again);
  const a = f.a * (1 - ease(pen.scatter * 1.5));
  pen.card(922, 190, 640, 640, a, { f: 0.95, bg: "#10141F", on: 1, c: "civic" });
  if (outline === null) {
    const picture = typeof plate === "string" && platePattern.test(plate) ? pictureIn("plate", `/api/printer/plate?v=${plate}`, pen.again) : null;
    if (picture !== null) photo(pen, picture, 940, 208, 604, 604, a, true);
    pen.text("The slicer’s own picture", 1242, 868, 32, lookTheme.soft, a, "center", 500, true);
    return;
  }
  const [x0, y0, x1, y1] = drawAbove(pen, outline, share, 1242, 510, 560, f.a);
  const wide = `${Math.max(1, Math.round(outline.size[0] / 10))} mm`;
  const deep = `${Math.max(1, Math.round(outline.size[1] / 10))} mm`;
  pen.lock((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 40, y1 - y0 + 40, "next", a, a);
  const over = y0 - 50 > 230;
  pen.text(wide, (x0 + x1) / 2, over ? y0 - 50 : Math.min(796, y1 + 52), 34, lookTheme.ink, a, "center", 700);
  const right = x1 + 40 + pen.wide(deep, 34, 700) < 1546;
  pen.text(deep, right ? x1 + 40 : Math.max(1060, x0 - 40), (y0 + y1) / 2, 34, lookTheme.ink, a, right ? "left" : "right", 700);
  if (typeof draw.words === "string") pen.text(draw.words, 1242, 868, 32, lookTheme.soft, a, "center", 500, false);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function paintModels(pen, f, draw) {
  /** @type {Card[]} */
  const cards = draw.found !== null && !f.flip ? draw.found : draw.cards;
  const wide = 385;
  const from = 1255 - ((cards.length - 1) * wide) / 2;
  const faded = 1 - ease(pen.scatter * 1.5);
  cards.slice(0, 3).forEach((card, j) => {
    const a = ease(f.a * 1.5 - j * 0.12);
    const x = from + j * wide;
    pen.card(x - 175, 210, 350, 640, a, { on: j === 0, c: card.tone });
    const outline = shapeOf(card.shape, pen.again);
    const shown = outline === null && typeof card.picture === "string" && cardPicture.test(card.picture) ? pictureIn(`card${j}`, card.picture, pen.again) : null;
    if (outline !== null) {
      const tall = solidOf(outline).tall * 40 * Math.cos(0.62);
      drawPrint(pen, outline, 1, f.t, x, 430 + tall / 2, 40, a, { yaw: 0.6, colour: card.tone, bed: false });
    } else if (shown !== null) photo(pen, shown, x - 150, 240, 300, 380, a * faded, true);
    else {
      pen.camera(0.6, 0.62, 27, x, 470);
      pen.begin();
      printBed(pen, 4);
      pen.end(a * 0.6);
    }
    const lines = pen.wrap(card.name, 318, 38, 2, 700);
    const low = card.more !== null ? 0 : lines.length > 1 ? 30 : 0;
    lines.forEach((line, i) => pen.text(line, x, 718 + low + (i - (lines.length - 1)) * 44, 38, lookTheme.ink, a * faded, "center", 700));
    pen.text(pen.clip(card.note, 318, 34, 700), x, 772 + low, 34, card.tone, a * faded, "center", 700);
    if (card.more !== null) pen.text(pen.clip(card.more, 318, 30, 500, true), x, 818, 30, lookTheme.soft, a * faded, "center", 500, true);
  });
}

/** @param {[number, number, number, number] | null} one @param {[number, number, number, number]} other @returns {[number, number, number, number]} */
function both(one, other) {
  return one === null ? other : [Math.min(one[0], other[0]), Math.min(one[1], other[1]), Math.max(one[2], other[2]), Math.max(one[3], other[3])];
}

/** @param {readonly [number, number, number, number]} panel @returns {[number, number, number, number]} */
function around([x, y, w, h]) {
  return [x - 10, y - 10, x + w + 10, y + h + 10];
}

/** @param {[number, number, number, number]} box @param {[number, number, number, number][]} cards @returns {[number, number, number, number]} */
function wholeCards(box, cards) {
  for (let pass = 0; pass <= cards.length; pass++) {
    for (const card of cards) {
      const apart = box[2] <= card[0] || box[0] >= card[2] || box[3] <= card[1] || box[1] >= card[3];
      if (!apart) box = both(box, card);
    }
  }
  return [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(1920, box[2]), Math.min(1080, box[3])];
}

/** @param {LookFrame} f @param {Record<string, any>} draw @returns {[number, number, number, number] | null} */
function printMoves(f, draw) {
  const { camera, share } = readDraw(draw);
  const live = draw.kind !== "idle" && camera !== null && camera.kind === "live" ? around(small.camera) : null;
  if (typeof draw.shape !== "string") return live ?? [0, 0, 0, 0];
  const want = radians(f.look);
  if (modelled === null || modelled.shape !== draw.shape) return null;
  const { turned, outline } = modelled;
  if (turned.yaw !== want.yaw || turned.pitch !== want.pitch || turned.zoom !== want.zoom) return null;
  if (draw.kind === "idle") return [0, 0, 0, 0];
  const solid = solidOf(outline);
  const printed = printedOf(solid, share);
  const slab = draw.kind === "printing" && printed > 0 && printed < solid.slabs.length ? solid.slabs[printed - 1] : null;
  if (slab === null && live === null) return [0, 0, 0, 0];
  const size = 62 * turned.zoom;
  const yaw = 0.74 + f.spin - turned.yaw;
  const pitch = Math.max(0.12, Math.min(1.45, 0.62 + turned.pitch));
  const c = Math.cos(yaw), s = Math.sin(yaw), p = Math.sin(pitch), q = Math.cos(pitch);
  const y = Math.max(560, Math.min(700, 470 + (solid.tall * 62 * Math.cos(0.62)) / 2));
  const by = size / pictureSize;
  const round = Math.ceil(5.6 * 0.75 * pictureSize) + 20, high = Math.ceil(solid.tall * q * pictureSize) + 20, low = Math.ceil(5.6 * 0.75 * p * pictureSize) + 20;
  /** @type {[number, number, number, number]} */
  let model = [1040 - round * by - 12, y - (high + low) * by - 12, 1040 + round * by + 12, y + low * by + 12];
  /** @param {number} ax @param {number} ay @param {number} az @param {number} reach */
  const hold = (ax, ay, az, reach) => {
    const X = 1040 + (ax * c - ay * s) * size, Y = y + ((ax * s + ay * c) * p - az * q) * size;
    model = both(model, [X - reach, Y - reach, X + reach, Y + reach]);
  };
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const z of [-0.5, 0.02]) hold(solid.bedX + dx * solid.tile, solid.bedY + dy * solid.tile, z, 16);
  if (slab !== null) {
    const glow = 0.12 * size * 9 + 16;
    for (const [px, py] of slab.rings[0].points) {
      hold(px, py, slab.z, glow);
      for (const dx of [-0.45, 0.45]) for (const dy of [-0.45, 0.45]) for (const dz of [0.6, 1.8]) hold(px + dx, py + dy, slab.z + dz, 24);
    }
  }
  const cards = [around(small.plate)];
  if (camera !== null) cards.push(around(small.camera));
  if (slab !== null) return wholeCards(live === null ? model : both(model, live), cards);
  return wholeCards(/** @type {[number, number, number, number]} */ (live), [model, ...cards]);
}

/** @param {unknown} value @returns {boolean} */
function isCamera(value) {
  if (value === null) return true;
  const one = /** @type {any} */ (value);
  if (typeof one !== "object") return false;
  if (one.kind === "live") return one.clock === null || typeof one.clock === "string";
  if (one.kind === "last") return typeof one.id === "string" && typeof one.clock === "string";
  return one.kind === "none" && typeof one.words === "string";
}

/** @param {unknown} value @returns {boolean} */
function isCard(value) {
  const one = /** @type {any} */ (value);
  return typeof one === "object" && one !== null && ["name", "note", "tone"].every((key) => typeof one[key] === "string") && ["more", "shape", "picture"].every((key) => one[key] === null || typeof one[key] === "string");
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(tab, draw) {
    if (tab === "models") return draw.kind === "models" && Array.isArray(draw.cards) && draw.cards.length <= 3 && draw.cards.every(isCard) && (draw.found === null || (Array.isArray(draw.found) && draw.found.length <= 3 && draw.found.every(isCard)));
    if (!kinds.includes(draw.kind) || !(draw.share === null || typeof draw.share === "number") || !(draw.shape === null || (typeof draw.shape === "string" && shapeKeyPattern.test(draw.shape))) || !isCamera(draw.camera ?? null)) return false;
    const { lapse } = draw;
    return tab !== "frame" || lapse === null || (typeof lapse === "object" && printPattern.test(lapse.id) && Array.isArray(lapse.frames) && lapse.frames.length >= 2 && lapse.frames.length <= 400 && lapse.frames.every(Number.isInteger) && typeof lapse.fps === "number");
  },
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (f.tab === "models") paintModels(pen, f, draw);
    else if (f.tab === "plate") paintPlate(pen, f, draw);
    else if (f.tab === "frame") paintFrame(pen, f, draw);
    else paintPrint(pen, f, draw);
  },
  moves(f) {
    const draw = f.draw;
    if (draw === null) return null;
    if (f.tab === "models" || f.tab === "plate") return [0, 0, 0, 0];
    if (f.tab !== "frame") return printMoves(f, draw);
    const { camera } = readDraw(draw);
    return (draw.lapse ?? null) !== null || (camera !== null && camera.kind === "live") ? [688, 178, 1836, 892] : [0, 0, 0, 0];
  },
  spots(f) {
    if (f.tab !== "printer" || f.draw === null) return [];
    const there = (/** @type {string} */ id) => f.page.tabs.some((tab) => tab.id === id);
    /** @type {import("./wall-look-pen.js").LookSpot[]} */
    const spots = [];
    for (const [id, [x, y, w, h]] of /** @type {const} */ ([["frame", small.camera], ["plate", small.plate]])) if (there(id)) spots.push({ key: `printer-${id}`, tab: id, box: [x, y, x + w, y + h] });
    return spots;
  },
};
