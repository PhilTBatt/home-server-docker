// @ts-check
import { ease, lookTall, lookTheme, lookWide, Pen } from "./wall-look-pen.js";
import { turningMs } from "./wall-turned.js";
import { askingAgain, nothingThere } from "./wall-look-things.js";
import { changeMs, paceAfter, startPace, stepKeptMs } from "./wall-look.js";

/** @typedef {import("./wall-look-pen.js").Look} Look */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-pen.js").LookBody} LookBody */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {import("./wall-look-pen.js").LookSpot} LookSpot */
/** @typedef {{ key: string, page: LookPage, tab: string, body: LookBody, look: Look | null, flip: boolean, pick: string | null }} Scene */
/** @typedef {{ still: boolean, dim: boolean, awake: boolean, spin?: number, turn?: { yaw: number, pitch: number, zoom: number } | null, orb?: [number, number] }} Mood */
/** @typedef {{ now: () => number, ask: (run: () => void) => number, cancel: (id: number) => void, makeCanvas: (wide: number, tall: number) => HTMLCanvasElement, visible: () => boolean, held?: () => boolean, stepped?: (step: number) => void, failed?: (key: string) => void, later?: (run: () => void, ms: number) => unknown, unlater?: (timer: any) => void }} StageParts */

const restGap = 62;
const changeGap = 31;
const frameMs = 17;
export const heldAgainMs = 50;
export const easyMs = 8;
const barelyBegun = 0.3;
const spinLeast = 0.002;
export const settlingMs = 3_000;
export const loadingMs = 8_000;
export const wholeEvery = 48;
export const orbReach = 96;

/** @param {Scene} scene @returns {string} */
function sceneKey(scene) {
  return `${scene.key}/${scene.tab}/${scene.flip}/${scene.pick ?? ""}`;
}

/** @param {Scene} one @param {Scene} other @returns {boolean} */
function sameScene(one, other) {
  return one === other || (sceneKey(one) === sceneKey(other) && one.body === other.body && one.page === other.page && one.look === other.look);
}

/** @param {Mood["turn"]} one @param {Mood["turn"]} other @returns {boolean} */
function sameTurn(one, other) {
  return one === other || (!!one && !!other && one.yaw === other.yaw && one.pitch === other.pitch && one.zoom === other.zoom);
}

/** @param {Scene} scene */
function drawsOf(scene) {
  return Object.fromEntries(scene.page.tabs.map((tab) => [tab.id, tab.body?.draw ?? null]));
}

/** @param {Scene} scene @returns {boolean} */
export function canPaint(scene) {
  if (scene.look === null || scene.body.draw === null || scene.body.state === "failed") return false;
  try {
    return scene.look.fits(scene.tab, scene.body.draw);
  } catch {
    return false;
  }
}

/** @returns {(scene: Scene) => boolean} */
function checkedOnce() {
  /** @type {WeakMap<object, Map<string, { look: Look, good: boolean }>>} */
  const checked = new WeakMap();
  return (scene) => {
    const { look, tab, body } = scene;
    if (look === null || body.draw === null || body.state === "failed") return false;
    const tabs = checked.get(body.draw) ?? new Map();
    checked.set(body.draw, tabs);
    if (tabs.get(tab)?.look !== look) tabs.set(tab, { look, good: canPaint(scene) });
    return tabs.get(tab).good;
  };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {StageParts} parts
 * @param {number} [firstStep]
 */
export function createStage(context, parts, firstStep = 0) {
  const pen = new Pen(context, parts.makeCanvas);
  const fits = checkedOnce();
  /** @type {Scene | null} */
  let scene = null;
  /** @type {Scene | null} */
  let from = null;
  /** @type {Mood} */
  let mood = { still: false, dim: false, awake: true };
  let changedAt = -Infinity;
  let drawnAt = -Infinity;
  let turnedAt = -Infinity;
  let cost = 0;
  let busy = 0;
  let waited = 0;
  let frame = 0;
  /** @type {unknown} */
  let timer = null;
  let spin = 0;
  let going = false;
  let startedAt = -Infinity;
  let owed = true;
  let step = firstStep;
  let steppedAt = parts.now();
  let atRest = startPace(step);
  let atChange = startPace(step);
  /** @type {LookSpot[]} */
  let spots = [];
  /** @type {Set<string>} */
  const broken = new Set();
  /** @type {{ canvas: HTMLCanvasElement, left: number, top: number, scene: Scene, at: string } | null} */
  let underOrb = null;
  /** @type {HTMLCanvasElement | null} */
  let orbSheet = null;
  let parts_ = 0;

  const still = () => mood.still || step >= 3;

  /** @param {Scene} one @param {number} t @param {string} was @param {number} e @param {number} a @returns {LookFrame} */
  const frameOf = (one, t, was, e, a) => ({ t, tab: one.tab, from: was, e, a, draw: one.body.draw, draws: drawsOf(one), body: one.body, page: one.page, flip: one.flip, pick: one.pick, still: still(), spin, look: mood.turn ?? null });

  /** @param {Scene} one @param {number} t @param {string} was @param {number} e @param {number} a */
  const paint = (one, t, was, e, a) => {
    const f = frameOf(one, t, was, e, a);
    if (fits(one) && !broken.has(sceneKey(one))) {
      try {
        /** @type {Look} */ (one.look).paint(pen, f);
        return;
      } catch {
        broken.add(sceneKey(one));
        parts.failed?.(one.key);
      }
    }
    pen.scatter = 0;
    if (one.look === null && one.body.draw !== null && one.body.state !== "failed" && parts.now() - Math.max(changedAt, startedAt) < loadingMs) return;
    if (one.body.state === "failed" || broken.has(sceneKey(one)) || (one.look !== null && one.body.draw !== null && !fits(one))) {
      pen.bare = true;
      try {
        if (one.look?.bare) one.look.bare(pen, f);
        else nothingThere(pen, 0, a);
      } catch {
        nothingThere(pen, 0, a);
      }
      pen.bare = false;
      askingAgain(pen, t, a, f.still);
      return;
    }
    nothingThere(pen, f.still ? 0 : t, a, f.spin);
    if (!f.still && pen.grains > 0) pen.swarm(1250, 520, 150, t, a, { s: 0.5, w: 0.18, j: 0.12, n: 5200 });
  };

  /** @returns {{ left: number, top: number, wide: number, tall: number }} */
  const orbBox = () => {
    const [x, y] = mood.orb ?? [132, 96];
    const { s, x: fx, y: fy } = pen.fitted;
    const left = Math.floor((x - orbReach) * s + fx), top = Math.floor((y - orbReach) * s + fy);
    return { left, top, wide: Math.ceil((x + orbReach) * s + fx) - left, tall: Math.ceil((y + orbReach) * s + fy) - top };
  };

  /** @returns {string} */
  const orbKey = () => `${mood.orb?.join("/") ?? ""}/${mood.dim}/${mood.awake}/${step}/${pen.fitted.s}/${pen.fitted.x}/${pen.fitted.y}`;

  /** @param {number} t @returns {[number, number, number, number] | null} */
  const movingBox = (t) => {
    if (scene === null || scene.look?.moves === undefined || !fits(scene) || broken.has(sceneKey(scene))) return null;
    try {
      const box = scene.look.moves(frameOf(scene, t, scene.tab, 1, 1));
      if (box === null) return null;
      const [x, y] = mood.orb ?? [132, 96];
      const apart = box[2] <= box[0] || box[3] <= box[1] || box[2] <= x - orbReach || box[0] >= x + orbReach || box[3] <= y - orbReach || box[1] >= y + orbReach;
      return apart ? box : null;
    } catch {
      return null;
    }
  };

  /** @param {number} t @returns {[number, number, number, number] | null} */
  const restBox = (t) => {
    if (scene === null || underOrb === null || !sameScene(underOrb.scene, scene) || underOrb.at !== orbKey()) return null;
    return parts_ >= wholeEvery ? null : movingBox(t);
  };

  /** @param {boolean} [whole] */
  const draw = (whole = true) => {
    if (scene === null) return;
    const now = parts.now();
    const quiet = still();
    const spinTo = mood.spin ?? 0;
    const spun = spin;
    spin = quiet || Math.abs(spinTo - spin) < spinLeast ? spinTo : spin + (spinTo - spin) * 0.3;
    const p = quiet ? 1 : Math.min(1, (now - changedAt) / changeMs);
    const t = quiet ? 6 : (now / 1000) % 86_400;
    const k = pen.k;
    pen.home();
    k.globalCompositeOperation = "source-over";
    k.globalAlpha = 1;
    pen.grains = step === 0 ? 1 : step === 1 ? 0.4 : 0;
    pen.scatter = 0;
    pen.bare = false;
    const e = ease(p);
    const was = from;
    const changing = p < 1 && was !== null;
    const box = whole || changing || was !== null || spun !== spin || quiet ? null : restBox(t);
    if (box !== null) {
      parts_ += 1;
      const { s, x: fx, y: fy } = pen.fitted;
      if (box[2] > box[0] && box[3] > box[1]) {
        const left = Math.floor(box[0] * s + fx), top = Math.floor(box[1] * s + fy);
        k.save();
        k.setTransform(1, 0, 0, 1, 0, 0);
        k.beginPath();
        k.rect(left, top, Math.ceil(box[2] * s + fx) - left, Math.ceil(box[3] * s + fy) - top);
        k.clip();
        pen.home();
        pen.ground(scene.body.tone, scene.body.tone, 1);
        paint(scene, t, scene.tab, 1, 1);
        pen.scatter = 0;
        pen.bare = false;
        if (mood.dim) {
          k.globalAlpha = 0.55;
          k.fillStyle = "#040409";
          k.fillRect(0, 0, lookWide, lookTall);
          k.globalAlpha = 1;
        }
        k.restore();
      }
      const under = /** @type {NonNullable<typeof underOrb>} */ (underOrb);
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.globalAlpha = 1;
      k.drawImage(under.canvas, under.left, under.top);
      pen.home();
      try {
        spots = scene.look?.spots !== undefined ? scene.look.spots(frameOf(scene, t, scene.tab, 1, 1)) : [];
      } catch {
        spots = [];
      }
      pen.ring(t, mood.awake, mood.orb);
      return;
    }
    parts_ = 0;
    pen.ground(changing ? was.body.tone : scene.body.tone, scene.body.tone, changing ? e : 1);
    const same = changing && was.look === scene.look && was.key === scene.key && fits(was) && fits(scene);
    const cont = same ? /** @type {Look} */ (scene.look).cont : 0;
    if (!changing) paint(scene, t, scene.tab, 1, 1);
    else if (cont === 2 && pen.grains === 0) {
      const old = p < 0.45;
      paint(old ? was : scene, t, (old ? was : scene).tab, 1, 1);
      pen.veil(old ? ease(p / 0.45) : 1 - ease((p - 0.45) / 0.55));
    } else if (cont !== 0) {
      if (cont === 2) pen.scatter = pen.grains > 0 ? Math.sin(Math.PI * Math.min(1, p * 1.05)) : 0;
      paint(scene, t, was.tab, e, 1);
    } else {
      const out = ease(p / 0.45);
      if (out < 0.98) {
        pen.scatter = pen.grains > 0 ? out : 0;
        paint(was, t, was.tab, 1, 1 - out);
      }
      const back = ease((p - 0.28) / 0.72);
      if (back > 0.01) {
        pen.scatter = pen.grains > 0 ? 1 - back : 0;
        paint(scene, t, scene.tab, 1, back);
      }
    }
    pen.scatter = 0;
    pen.bare = false;
    try {
      spots = fits(scene) && !broken.has(sceneKey(scene)) && scene.look?.spots !== undefined ? scene.look.spots(frameOf(scene, t, scene.tab, 1, 1)) : [];
    } catch {
      spots = [];
    }
    if (mood.dim) {
      k.globalAlpha = 0.55;
      k.fillStyle = "#040409";
      k.fillRect(0, 0, lookWide, lookTall);
      k.globalAlpha = 1;
    }
    underOrb = null;
    if (!changing && !quiet && spun === spin && k.canvas !== undefined && movingBox(t) !== null) {
      const at = orbBox();
      if (orbSheet === null || orbSheet.width !== at.wide || orbSheet.height !== at.tall) orbSheet = parts.makeCanvas(at.wide, at.tall);
      const sheet = orbSheet.getContext("2d");
      if (sheet !== null) {
        sheet.drawImage(k.canvas, at.left, at.top, at.wide, at.tall, 0, 0, at.wide, at.tall);
        underOrb = { canvas: orbSheet, left: at.left, top: at.top, scene, at: orbKey() };
      }
    }
    pen.ring(t, mood.awake, mood.orb);
    if (p >= 1) from = null;
  };

  /** @returns {boolean} */
  const moving = () => {
    if (scene === null || still()) return false;
    if (from !== null || spin !== (mood.spin ?? 0)) return true;
    if (!fits(scene) || broken.has(sceneKey(scene)) || scene.look?.rests === undefined) return true;
    try {
      return !scene.look.rests(frameOf(scene, 0, scene.tab, 1, 1));
    } catch {
      return false;
    }
  };

  /** @param {number} to */
  const stepTo = (to) => {
    step = to;
    steppedAt = parts.now();
    atRest = startPace(step);
    atChange = startPace(step);
  };

  /** @param {{ cost: number, gap: number, changing: boolean }} drawn */
  const judge = (drawn) => {
    const { pace, stepped } = paceAfter(drawn.changing ? atChange : atRest, drawn);
    if (drawn.changing) atChange = pace;
    else atRest = pace;
    if (!stepped) return;
    stepTo(pace.step);
    owed = true;
    parts.stepped?.(step);
  };

  /** @returns {number} */
  const gapNow = () => (from !== null || parts.now() - turnedAt < turningMs ? Math.max(changeGap, cost * 3) : Math.max(restGap, cost * 3, busy * 2));

  const loop = () => {
    frame = 0;
    const now = parts.now();
    if (scene === null || !parts.visible()) {
      going = false;
      return;
    }
    if (step > 0 && now - steppedAt >= stepKeptMs) stepTo(0);
    const changing = from !== null;
    if (!owed && !changing && busy > easyMs && parts.held?.() === true) {
      going = false;
      return rest(heldAgainMs);
    }
    if (owed || (moving() && now - drawnAt >= gapNow())) {
      const whole = owed;
      owed = false;
      const gap = now - drawnAt - waited;
      drawnAt = now;
      draw(whole);
      const took = parts.now() - now;
      cost = cost * 0.8 + took * 0.2;
      parts.ask(() => {
        busy = busy * 0.5 + Math.max(0, parts.now() - now - frameMs) * 0.5;
      });
      if (going && !still() && now - startedAt >= settlingMs) judge({ cost: took, gap, changing });
      going = moving();
    }
    waited = from === null ? Math.max(0, gapNow() - Math.max(restGap, cost * 3, busy + frameMs)) : 0;
    if (owed) wake();
    else if (moving()) rest(drawnAt + gapNow() - parts.now() - (changing ? frameMs : frameMs / 2));
  };

  /** @param {number} ms */
  const rest = (ms) => {
    if (parts.later === undefined || ms < frameMs) return wake();
    if (timer === null) {
      timer = parts.later(() => {
        timer = null;
        wake();
      }, ms);
    }
  };

  const unrest = () => {
    if (timer !== null) parts.unlater?.(timer);
    timer = null;
  };

  const wake = () => {
    unrest();
    if (frame === 0 && scene !== null && parts.visible()) frame = parts.ask(loop);
  };
  pen.again = () => {
    owed = true;
    wake();
  };
  pen.up = () => (scene === null || !parts.visible() ? null : { draw: scene.body.draw, guest: scene.page.guest, still: from === null && !owed && !mood.dim });

  return {
    pen,
    /** @param {Scene} next */
    show(next) {
      const first = scene === null;
      if (first) startedAt = parts.now();
      if (scene?.key !== next.key) spots = [];
      const changed = scene === null || sceneKey(scene) !== sceneKey(next);
      if (changed && !first && scene !== null && (scene.key !== next.key || scene.tab !== next.tab || scene.flip !== next.flip)) {
        const early = from !== null && parts.now() - changedAt < changeMs * barelyBegun;
        if (!early) {
          from = scene;
          changedAt = parts.now();
        } else if (from !== null && from.key === next.key && from.tab === next.tab && from.flip === next.flip) from = null;
      }
      const fresh = changed || scene?.body !== next.body || scene?.page !== next.page || scene?.look !== next.look;
      if (fresh) {
        owed = true;
        broken.delete(sceneKey(next));
      }
      if (scene !== null && scene.look?.left !== undefined && (scene.look !== next.look || !canPaint(next))) scene.look.left();
      scene = next;
      if (fresh || (timer === null && frame === 0)) wake();
    },
    /** @param {Mood} next */
    feel(next) {
      if (next.still !== mood.still || next.dim !== mood.dim || next.awake !== mood.awake || next.spin !== mood.spin || next.orb !== mood.orb || !sameTurn(next.turn, mood.turn)) {
        if (!sameTurn(next.turn, mood.turn)) turnedAt = parts.now();
        owed = true;
        mood = next;
        wake();
      }
    },
    again() {
      owed = true;
      wake();
    },
    fresh() {
      pen.fresh();
      owed = true;
      wake();
    },
    /** @param {number} s @param {number} x @param {number} y */
    fit(s, x, y) {
      if (!pen.fit(s, x, y)) return;
      owed = true;
      wake();
    },
    blank() {
      unrest();
      scene?.look?.left?.();
      scene = null;
      from = null;
      going = false;
      spots = [];
      if (frame !== 0) parts.cancel(frame);
      frame = 0;
      const k = pen.k;
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.globalAlpha = 1;
      k.fillStyle = lookTheme.bg;
      k.fillRect(0, 0, lookWide, lookTall);
    },
    spots: () => spots,
    step: () => step,
    changing: () => from !== null,
    settled: () => scene !== null && from === null && !owed,
    cost: () => cost,
    draw: () => draw(),
  };
}
