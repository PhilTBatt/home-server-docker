// @ts-check
import { bend, bootWord, buttons, calm, clamp, smooth, sticksOf as wholeSticks, tidy, times } from "./drive-shared.js";
import { isNunchuk, sticksOf } from "./pad-sticks.js";

export { isNunchuk };

/**
 * @typedef {import("./drive-shared.js").Sticks} Sticks
 * @typedef {import("./drive-shared.js").SticksKind} Kind
 * @typedef {keyof typeof buttons} ButtonName
 * @typedef {{ kind: Kind, name: string, go: boolean, drive: number, slide: number, spin: number, buttons: number, y?: number, extra?: number }} Held
 * @typedef {Omit<Held, "kind" | "name"> & { felt?: Three }} Seen
 * @typedef {{ boot: string, n: number, every: number, felt: Three[] }} Drawn
 * @typedef {Sticks & { y: number, extra?: number, drawing?: true }} HandSticks
 * @typedef {Held & { key: string, quiet?: boolean }} Reading
 * @typedef {{ id: string, index: number, mapping: string, axes: readonly number[], buttons: readonly { pressed: boolean, value: number }[] }} Pad
 * @typedef {[number, number, number]} Three
 * @typedef {{ up: Three, right: Three, ahead: Three }} Level
 * @typedef {{ x: number, y: number, held: boolean }} Thumb
 * @typedef {{ menu?: boolean, set?: string } | null | undefined} Answer
 */

export const sticksRules = Object.freeze({ pollMs: 10, restMs: 500, soonMs: 25, lateMs: 1500, againMs: 250, lostMs: 2000, beatOldMs: 300, letGoMs: 250, stillMs: 3000, goIn: 0.4, goOut: 0.25, menuPush: 0.5, pushStart: 0.3, pushRest: 0.1, tiltDead: 4, tiltFull: 35, tiltEveryMs: 10, thumbDead: 0.08, sensorMs: 1000, mostWaiting: 3, metMs: 1000, drawnEveryMs: 20, drawnMost: 200 });
export const kindNames = Object.freeze({ nunchuk: "Nunchuk", pad: "Controller", touch: "Touch", keys: "Keyboard", tilt: "This phone's tilt", controller: "My controller", handheld: "Handheld" });
export const unknownPad = "A controller this browser doesn't know";

/** @type {Readonly<Record<string, keyof typeof keyWays | ButtonName>>} */
export const keyDoes = Object.freeze({ Space: "go", KeyW: "ahead", KeyS: "back", KeyQ: "left", KeyE: "right", KeyA: "turnLeft", KeyD: "turnRight", KeyV: "swap", Minus: "slower", Equal: "faster", KeyM: "menu", Escape: "leave" });
/** @type {Readonly<Record<string, string>>} */
export const liftKeys = Object.freeze({ ArrowUp: "up", ArrowDown: "down" });
export const keyWays = Object.freeze({ go: 0, ahead: 0, back: 0, left: 0, right: 0, turnLeft: 0, turnRight: 0 });
const padDoes = Object.freeze(/** @type {[number, number][]} */ ([[3, buttons.swap], [9, buttons.menu], [4, buttons.slower], [5, buttons.faster], [1, buttons.leave]]));
const nunchukAt = Object.freeze(/** @type {Record<"computer" | "phone", { go: number, does: [number, number][] }>} */ ({
  computer: { go: 7, does: [[6, buttons.swap], [11, buttons.menu], [13, buttons.slower], [14, buttons.faster]] },
  phone: { go: 5, does: [[4, buttons.swap], [9, buttons.menu], [10, buttons.slower], [11, buttons.faster]] },
}));
const hubNunchukAt = Object.freeze({
  phone: { go: 5, does: /** @type {[number, number][]} */ ([[4, buttons.swap]]), spin: 2, beat: 3, lean: 6, push: 7 },
  linux: { go: 7, does: /** @type {[number, number][]} */ ([[6, buttons.swap], [8, buttons.menu], [9, buttons.slower], [15, buttons.faster]]), spin: 2, beat: 3, lean: 4, push: 5 },
  computer: { go: 7, does: /** @type {[number, number][]} */ ([[6, buttons.swap], [8, buttons.menu], [9, buttons.slower], [15, buttons.faster]]), spin: 2, beat: 5, lean: 7, push: 8 },
});
const linuxAxes = 8;
const linuxCuts = 15 / 127, linuxLeaves = 97 / 127;
const keptBack = 4 / 127;
const beatTaps = Object.freeze(/** @type {Record<number, number>} */ ({ 18: buttons.menu, 19: buttons.slower, 20: buttons.faster }));
const beatLeast = 26;
const oldBeats = [25, 40, 55];
const pushSteps = 7;
const extraBeat = 21;
const extraMost = 4;
const drawBeat = 17;
const dropBeat = 16;
const typing = "input, textarea, select, [contenteditable]";

/** @param {readonly number[]} a @param {readonly number[]} b @returns {number} */
const dot = (a, b) => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
/** @param {Three} a @param {Three} b @returns {Three} */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {Three} a @returns {Three} */
const unit = (a) => {
  const size = Math.sqrt(dot(a, a));
  return size > 0 ? [a[0] / size, a[1] / size, a[2] / size] : [0, 0, 1];
};
/** @param {Three} a @param {Three} along @returns {Three} */
const without = (a, along) => {
  const much = dot(a, along);
  return [a[0] - much * along[0], a[1] - much * along[1], a[2] - much * along[2]];
};

/** @param {number} beta @param {number} gamma @param {number} angle @returns {Three} */
export function upOf(beta, gamma, angle) {
  const b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180, a = (angle * Math.PI) / 180;
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), Math.cos(b) * Math.cos(g)];
}

/** @param {Three} at @returns {Level} */
export function levelOf(at) {
  const up = unit(at);
  const right = without([1, 0, 0], up);
  if (dot(right, right) > 0.1) return { up, right: unit(right), ahead: cross(up, unit(right)) };
  const ahead = unit(without([0, 1, 0], up));
  return { up, right: cross(ahead, up), ahead };
}

/** @param {Level} level @param {Three} up @returns {{ fore: number, lean: number }} */
export function tiltOf(level, up) {
  const high = dot(up, level.up);
  return { fore: (Math.atan2(-dot(up, level.ahead), high) * 180) / Math.PI, lean: (Math.atan2(-dot(up, level.right), high) * 180) / Math.PI };
}

/** @param {string} id @returns {string} */
export function padName(id) {
  if (/xbox|xinput|045e/i.test(id)) return "Xbox controller";
  if (/dualsense|dualshock|playstation|054c/i.test(id)) return "PlayStation controller";
  return kindNames.pad;
}

/** @param {readonly { pressed: boolean }[]} down @param {readonly [number, number][]} does @returns {number} */
const bitsOf = (down, does) => does.reduce((all, [at, bit]) => (down[at]?.pressed === true ? all | bit : all), 0);

/** @param {number} beat @returns {number} */
export function pushOf(beat) {
  const size = Math.round(Math.abs(beat) * 127);
  if (size < beatLeast || oldBeats.includes(size)) return 0;
  const from = size - beatLeast - oldBeats.filter((old) => old > beatLeast && old < size).length;
  return clamp(tidy((from >> 1) / pushSteps - 1), -1, 1);
}

/** @param {Pad} pad */
const onPhone = (pad) => pad.buttons.length > 16;
/** @param {Pad} pad */
const hubOnly = (pad) => /hub only/i.test(pad.id);
/** @param {Pad} pad */
const hubAt = (pad) => hubNunchukAt[onPhone(pad) ? "phone" : onLinux(pad) ? "linux" : "computer"];
/** @param {Pad} pad */
const onLinux = (pad) => !onPhone(pad) && (hubOnly(pad) ? pad.axes.length === linuxAxes : pad.axes.length < 6);
/** @param {Pad} pad @returns {number} */
function beatIn(pad) {
  const beat = (hubOnly(pad) ? pad.axes[hubAt(pad).beat] : pad.axes.at(-1)) ?? 0;
  return unstretched(pad, beat);
}
/** @param {Pad} pad @param {number} value @returns {number} */
const unstretched = (pad, value) => (onLinux(pad) && value !== 0 ? Math.sign(value) * (Math.abs(value) * linuxLeaves + linuxCuts) : value);
/** @param {Pad} pad @returns {number} */
const beatSize = (pad) => Math.round(Math.abs(beatIn(pad)) * 127);

/** @param {Pad} pad @returns {number} */
export function extraOf(pad) {
  if (onLinux(pad)) return 0;
  const which = beatSize(pad) - extraBeat;
  return which >= 0 && which < extraMost ? 1 << which : 0;
}

/** @param {Pad} pad @returns {Three} */
function feltIn(pad) {
  const at = hubAt(pad);
  const [right, ahead, up] = !hubOnly(pad) ? [pad.axes[0], pad.axes[1], pad.axes[2]] : onPhone(pad) ? [...[at.lean, at.push].map((which) => (pad.buttons[which]?.value ?? 0.5) * 2 - 1), pad.axes[at.spin]] : [pad.axes[at.lean], pad.axes[at.push], pad.axes[at.spin]];
  const whole = (/** @type {number | undefined} */ value) => clamp(Math.round(unstretched(pad, value ?? 0) * 127), -127, 127) + 0;
  return [whole(right), whole(ahead), whole(up)];
}

/** @param {Pad} pad @returns {boolean} */
const drawingIn = (pad) => beatSize(pad) === drawBeat;
/** @param {Pad} pad @returns {boolean} */
const droppedIn = (pad) => beatSize(pad) === dropBeat || (beatSize(pad) >= extraBeat && beatSize(pad) < extraBeat + extraMost);

/** @param {readonly { at: number, felt: Three }[]} seen @returns {Three[]} */
export function evenly(seen) {
  const first = seen[0], last = seen.at(-1);
  if (first === undefined || last === undefined) return [];
  /** @type {Three[]} */
  const out = [];
  let next = 0;
  for (let at = first.at; at <= last.at && out.length < sticksRules.drawnMost; at += sticksRules.drawnEveryMs) {
    while ((seen[next]?.at ?? Infinity) < at) next += 1;
    const after = seen[next] ?? last, before = seen[next - 1] ?? first;
    const share = after.at === before.at ? 1 : (at - before.at) / (after.at - before.at);
    const between = (/** @type {0 | 1 | 2} */ which) => Math.round(before.felt[which] + (after.felt[which] - before.felt[which]) * share) + 0;
    out.push([between(0), between(1), between(2)]);
  }
  return out;
}

/** @param {Pad} pad @returns {Seen} */
export function readNunchuk(pad) {
  if (drawingIn(pad)) return { go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, felt: feltIn(pad) };
  if (hubOnly(pad)) return readHubNunchuk(pad);
  const extra = extraOf(pad);
  const at = onPhone(pad) ? nunchukAt.phone : nunchukAt.computer;
  return { go: pad.buttons[at.go]?.pressed === true, drive: tidy(-(pad.axes[1] ?? 0)), slide: tidy(pad.axes[0] ?? 0), spin: tidy(pad.axes[2] ?? 0), buttons: bitsOf(pad.buttons, at.does), y: pushOf(beatIn(pad)), ...(extra === 0 ? {} : { extra }) };
}

/** @param {Pad} pad @returns {Omit<Held, "kind" | "name">} */
function readHubNunchuk(pad) {
  const phone = onPhone(pad), at = hubAt(pad), extra = extraOf(pad), size = beatSize(pad);
  const pull = (/** @type {number} */ which) => {
    if (!phone) return tidy(pad.axes[which] ?? 0);
    const much = (pad.buttons[which]?.value ?? 0.5) * 2 - 1;
    return Math.abs(much) < keptBack ? 0 : tidy(clamp(much, -1, 1));
  };
  return { go: pad.buttons[at.go]?.pressed === true, drive: tidy(-pull(at.push)), slide: pull(at.lean), spin: tidy(pad.axes[at.spin] ?? 0), buttons: bitsOf(pad.buttons, at.does) | (phone ? beatTaps[size] ?? 0 : 0), y: pushOf(beatIn(pad)), ...(extra === 0 ? {} : { extra }) };
}

/** @param {Pad} pad @returns {boolean} */
const coded = (pad) => extraOf(pad) !== 0 || (hubOnly(pad) && beatTaps[beatSize(pad)] !== undefined);

/** @param {Pad} pad @param {boolean} was @param {boolean} [lift] @returns {Omit<Held, "kind" | "name">} */
export function readPad(pad, was, lift = false) {
  const { left, right, rt } = sticksOf(pad);
  return { go: rt > (was ? sticksRules.goOut : sticksRules.goIn), drive: tidy(-left.y), slide: tidy(left.x), spin: tidy(right.x), buttons: bitsOf(pad.buttons, padDoes), ...(lift ? { y: tidy(-right.y) } : {}) };
}

/** @param {ReadonlySet<string>} down @param {boolean} [lift] @returns {Omit<Held, "kind" | "name">} */
export function readKeys(down, lift = false) {
  const has = (/** @type {string} */ name) => Number(down.has(name));
  const pressed = Object.entries(buttons).reduce((all, [name, bit]) => (down.has(name) ? all | bit : all), 0);
  return { go: down.has("go"), drive: has("ahead") - has("back"), slide: has("right") - has("left"), spin: has("turnRight") - has("turnLeft"), buttons: pressed, ...(lift ? { y: has("up") - has("down") } : {}) };
}

/** @param {number} x @param {number} y @returns {{ x: number, y: number }} */
export function thumbOf(x, y) {
  const far = Math.hypot(x, y);
  const much = bend(Math.min(far, 1), sticksRules.thumbDead, 1);
  return far === 0 ? { x: 0, y: 0 } : { x: tidy((x / far) * much), y: tidy((y / far) * much) };
}

/**
 * @param {HTMLElement} surface
 * @param {Document} page
 * @param {boolean} [lift]
 */
function drawThumbs(surface, page, lift = false) {
  const look = {
    ring: { position: "absolute", bottom: "5%", height: "min(36vmin, 168px, 90%)", aspectRatio: "1", borderRadius: "50%", border: "2px solid currentColor", background: "rgb(0 0 0 / 0.25)", opacity: "0.55", touchAction: "none", userSelect: "none", boxSizing: "border-box", zIndex: "2" },
    knob: { position: "absolute", left: "29%", top: "29%", width: "42%", height: "42%", borderRadius: "50%", background: "currentColor", pointerEvents: "none" },
  };
  const off = new AbortController();
  if (page.defaultView?.getComputedStyle(surface).position === "static") surface.style.position = "relative";
  const make = (/** @type {"left" | "right"} */ side, /** @type {string} */ label) => {
    const ring = page.createElement("div");
    const knob = page.createElement("div");
    ring.className = `drive-thumb drive-thumb-${side}`;
    ring.setAttribute("role", "img");
    ring.setAttribute("aria-label", label);
    Object.assign(ring.style, look.ring, { [side]: "max(5%, 16px)" });
    Object.assign(knob.style, look.knob);
    ring.append(knob);
    surface.append(ring);
    /** @type {Thumb} */
    const thumb = { x: 0, y: 0, held: false };
    let id = -1, fromX = 0, fromY = 0;
    const show = () => {
      ring.style.opacity = thumb.held ? "0.9" : "0.55";
      knob.style.transform = `translate(${thumb.x * 70}%, ${thumb.y * 70}%)`;
    };
    const drop = () => {
      id = -1;
      Object.assign(thumb, { x: 0, y: 0, held: false });
      show();
    };
    const on = (/** @type {string} */ type, /** @type {(event: PointerEvent) => void} */ run) => ring.addEventListener(type, /** @type {EventListener} */ (/** @type {unknown} */ (run)), { signal: off.signal });
    on("pointerdown", (event) => {
      event.preventDefault();
      if (id !== -1) return;
      id = event.pointerId;
      ring.setPointerCapture?.(id);
      [fromX, fromY] = [event.clientX, event.clientY];
      Object.assign(thumb, { x: 0, y: 0, held: true });
      show();
    });
    on("pointermove", (event) => {
      if (event.pointerId !== id) return;
      const far = Math.max(1, ring.clientWidth * 0.42);
      const x = (event.clientX - fromX) / far, y = (event.clientY - fromY) / far;
      const most = Math.max(1, Math.hypot(x, y));
      Object.assign(thumb, { x: x / most, y: y / most });
      show();
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(type, (event) => event.pointerId === id && drop());
    on("contextmenu", (event) => event.preventDefault());
    return { thumb, drop, ring };
  };
  const left = make("left", lift ? "Left stick: push it to fly forwards, back or sideways" : "Left stick: hold it to go, push it to drive");
  const right = make("right", lift ? "Right stick: push it to go up, down or round" : "Right stick: push it to turn");
  return {
    left: left.thumb,
    right: right.thumb,
    drop() {
      left.drop();
      right.drop();
    },
    /** @param {boolean} on */
    show(on) {
      const display = on ? "" : "none";
      if (left.ring.style.display === display) return;
      left.drop();
      right.drop();
      for (const { ring } of [left, right]) ring.style.display = display;
    },
    remove() {
      off.abort();
      left.ring.remove();
      right.ring.remove();
    },
  };
}

/**
 * @param {{ send: (sticks: Sticks) => Promise<Answer> | Answer, hand?: (sticks: HandSticks) => Promise<Answer> | Answer, drawn?: (move: Drawn) => void, only?: boolean, lift?: boolean, ageMs?: () => number | null, surface?: HTMLElement | null }} parts
 * @param {{ page?: Window & typeof globalThis, now?: () => number }} [around]
 */
export function createSticks({ send, hand, drawn, only = false, lift = false, ageMs = () => null, surface = null }, { page = window, now = () => performance.now() } = {}) {
  const rules = sticksRules;
  const boot = bootWord();
  const beside = { boot: bootWord(), n: 0, at: -Infinity };
  /** @type {Set<string>} */
  const down = new Set();
  /** @type {Map<string, { free: boolean, was: boolean, before: number, open: number }>} */
  const gates = new Map();
  /** @type {Set<string>} */
  const repeats = new Set();
  /** @type {Map<string, { beat: number, at: number }>} */
  const beats = new Map();
  /** @type {Map<string, { says: string, at: number }>} */
  const felt = new Map();
  /** @type {Map<string, { still: boolean, buttons: number }>} */
  const hands = new Map();
  /** @type {Map<number, number>} */
  const waiting = new Map();
  /** @type {Map<string, number>} */
  const pushes = new Map();
  /** @type {Map<number, number>} */
  const extras = new Map();
  /** @type {Map<string, { at: number, felt: Three }[]>} */
  const moves = new Map();
  let drawing = false, movesTold = 0;
  let extraHeld = 0, extraSent = 0, extraAt = -Infinity, extraLost = false;
  /** @type {ReturnType<typeof drawThumbs> | null} */
  let thumbs = null;
  /** @type {AbortController | null} */
  let running = null;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;
  /** @type {Reading | null} */
  let mine = null;
  /** @type {Sticks | null} */
  let sent = null;
  /** @type {Answer} */
  let answer = null;
  let handAt = -Infinity, zRose = false, zMissed = false;
  let n = 0, sentAt = -Infinity, failedAt = -Infinity, flying = 0, flight = 0, held = 0, typed = false, pushSent = false;
  /** @type {{ on: boolean, up: Three | null, smooth: Three | null, at: number, level: Level | null }} */
  const lean = { on: false, up: null, smooth: null, at: 0, level: null };

  const matches = (/** @type {string} */ query) => page.matchMedia?.(query).matches === true;
  const awake = () => page.document.visibilityState === "visible" && page.document.hasFocus();
  const padsHere = () => /** @type {Pad[]} */ ([...(page.navigator.getGamepads?.() ?? [])].filter((pad) => pad !== null && pad.connected !== false));

  const doesOf = (/** @type {string} */ code) => keyDoes[code] ?? (lift ? liftKeys[code] : undefined);

  const plugged = () => padsHere().some((pad) => isNunchuk(pad.id));

  /** @param {Pad} pad @returns {boolean} */
  function fresh(pad) {
    const key = `pad-${pad.index}`, beat = beatIn(pad), was = beats.get(key);
    if (was === undefined || was.beat !== beat) beats.set(key, { beat, at: now() });
    return was !== undefined && !(hubOnly(pad) && beat === 0) && now() - (beats.get(key)?.at ?? 0) <= rules.beatOldMs;
  }

  /** @param {Pad} pad @returns {boolean} */
  function silent(pad) {
    const key = `pad-${pad.index}`, says = JSON.stringify([pad.axes, pad.buttons.map((one) => one.value)]);
    if (felt.get(key)?.says !== says) felt.set(key, { says, at: now() });
    return now() - (felt.get(key)?.at ?? 0) > rules.stillMs;
  }

  /** @param {Pad} pad @param {string} key @param {Three | undefined} reading */
  function follow(pad, key, reading) {
    const move = moves.get(key);
    if (reading === undefined) {
      moves.set(key, []);
      if (move === undefined || move.length === 0 || droppedIn(pad)) return;
      movesTold += 1;
      return drawn?.({ boot, n: movesTold, every: rules.drawnEveryMs, felt: evenly(move) });
    }
    drawing = true;
    zRose = zMissed = false;
    if (move === undefined) return;
    const before = move.at(-1), at = beats.get(key)?.at ?? now();
    if (before === undefined || at > before.at) move.push({ at, felt: reading });
    else if (before.felt.some((one, i) => one !== reading[i])) move.push({ at: now(), felt: reading });
  }

  /** @returns {Reading[]} */
  function read() {
    drawing = false;
    /** @type {Reading[]} */
    const all = [];
    const none = { go: false, drive: 0, slide: 0, spin: 0, buttons: 0 };
    for (const pad of padsHere()) {
      const key = `pad-${pad.index}`;
      if (isNunchuk(pad.id)) {
        if (onPhone(pad)) repeats.add(key);
        else repeats.delete(key);
        const heard = fresh(pad);
        const { felt: drew, ...says } = heard ? readNunchuk(pad) : /** @type {Seen} */ ({ ...none, y: 0 });
        if (heard) follow(pad, key, drew);
        else moves.delete(key);
        if (!heard || !coded(pad)) pushes.set(key, says.y ?? 0);
        all.push({ key, kind: "nunchuk", name: kindNames.nunchuk, ...says, ...(heard ? { y: pushes.get(key) ?? 0 } : {}), quiet: !heard });
      }
      if (!only && !isNunchuk(pad.id) && pad.mapping === "standard") all.push({ key, kind: "pad", name: padName(pad.id), ...readPad(pad, gates.get(key)?.was === true, lift), ...(silent(pad) ? { drive: 0, slide: 0, spin: 0, ...(lift ? { y: 0 } : {}) } : {}) });
    }
    if (!only) all.push({ key: "keys", kind: "keys", name: kindNames.keys, ...readKeys(down, lift) });
    const bare = !plugged();
    thumbs?.show(bare);
    if (thumbs !== null && bare) {
      const { left, right } = thumbs;
      const push = thumbOf(left.x, left.y);
      const turn = thumbOf(right.x, right.y);
      const spin = turn.x;
      if (!left.held) lean.level = null;
      else if (lean.on && lean.level === null && lean.smooth !== null) lean.level = levelOf(lean.smooth);
      const tilt = lean.level === null || lean.smooth === null ? null : tiltOf(lean.level, lean.smooth);
      if (lean.on) all.push({ key: "thumbs", kind: "tilt", name: kindNames.tilt, go: left.held && tilt !== null, drive: bend(tilt?.fore ?? 0, rules.tiltDead, rules.tiltFull), slide: bend(tilt?.lean ?? 0, rules.tiltDead, rules.tiltFull), spin, buttons: 0 });
      else all.push({ key: "thumbs", kind: "touch", name: kindNames.touch, go: left.held || (lift && right.held), drive: tidy(-push.y), slide: push.x, spin, buttons: 0, ...(lift ? { y: tidy(-turn.y) } : {}) });
    }
    for (const key of gates.keys()) if (!all.some((one) => one.key === key)) gates.delete(key);
    for (const key of beats.keys()) if (!all.some((one) => one.key === key)) {
      beats.delete(key);
      pushes.delete(key);
      moves.delete(key);
    }
    for (const key of felt.keys()) if (!all.some((one) => one.key === key)) felt.delete(key);
    return all.map((one) => {
      if (one.key === "keys" || one.key === "thumbs" || one.quiet === true) return one;
      const gate = gates.get(one.key) ?? { free: false, was: false, before: one.buttons, open: now() };
      gate.was = one.go;
      if (one.go && !gate.free) gate.open = now();
      if (!one.go && (!repeats.has(one.key) || now() - gate.open >= rules.letGoMs)) gate.free = true;
      gate.before &= one.buttons;
      gates.set(one.key, gate);
      return { ...one, go: one.go && gate.free, buttons: one.buttons & ~gate.before };
    });
  }

  /** @param {Reading} one @returns {boolean} */
  function taken(one) {
    const was = hands.get(one.key);
    const far = Math.max(Math.abs(one.drive), Math.abs(one.slide), Math.abs(one.spin), Math.abs(one.y ?? 0));
    const still = far < rules.pushRest || (far < rules.pushStart && was?.still === true);
    hands.set(one.key, { still, buttons: one.buttons });
    return was !== undefined && ((was.still && !still) || (one.extra ?? 0) !== 0 || (one.buttons & ~was.buttons) !== 0);
  }

  function pick() {
    const all = read();
    const same = all.find((one) => one.key === mine?.key) ?? null;
    const picked = all.filter((one) => !one.quiet).filter(taken);
    if (same?.go) mine = same;
    else mine = all.find((one) => one.go) ?? picked[0] ?? same;
    const bits = all.reduce((every, one) => every | one.buttons, 0);
    for (const bit of Object.values(buttons)) if ((bits & bit) !== 0 && (held & bit) === 0) tap(bit);
    held = bits;
    const more = hand === undefined ? 0 : all.reduce((every, one) => every | (one.extra ?? 0), 0);
    if (awake()) for (let bit = 1; bit <= more; bit <<= 1) if ((more & ~extraHeld & bit) !== 0) extras.set(bit, Math.min(rules.mostWaiting, (extras.get(bit) ?? 0) + 1));
    extraHeld = more;
  }

  const extraWaits = () => extraLost || [...extras.values()].some((more) => more > 0);

  function nextExtra() {
    if (extraLost && now() - extraAt < rules.lateMs) return extraSent;
    let out = 0;
    for (const [bit, more] of extras) {
      if (more === 0 || (extraSent & bit) !== 0) continue;
      out |= bit;
      extras.set(bit, more - 1);
    }
    if (out !== 0) extraAt = now();
    return out;
  }

  /** @param {number} bit */
  function tap(bit) {
    waiting.set(bit, Math.min(rules.mostWaiting, (waiting.get(bit) ?? 0) + 1));
  }

  function nextButtons() {
    let out = 0;
    for (const bit of Object.values(buttons)) {
      const more = waiting.get(bit) ?? 0;
      if (((sent?.buttons ?? 0) & bit) !== 0) {
        if (more === 0 && (held & bit) !== 0) out |= bit;
      } else if (more > 0) {
        out |= bit;
        waiting.set(bit, more - 1);
      }
    }
    return out;
  }

  const pushing = () => hand !== undefined && mine?.kind === "nunchuk" && ((mine.y ?? 0) !== 0 || Math.abs(mine.spin) >= rules.pushStart);

  const own = () => hand !== undefined && mine?.kind === "nunchuk";

  /** @param {"still" | "tap"} what @param {number} [extra] */
  function postOwn(what, extra = 0) {
    const at = own() ? { boot, n: (n += 1) } : { boot: beside.boot, n: (beside.n += 1) };
    fly(wholeSticks({ ...at, kind: "nunchuk", go: what === "tap", drive: 0, buttons: 0 }), 0, extra);
  }

  /** @param {boolean} go */
  function post(go) {
    if ((own() || extraWaits()) && now() - (own() ? handAt : beside.at) > rules.metMs) return postOwn("still");
    if (!own() && extraWaits()) return postOwn("still", nextExtra());
    n += 1;
    const robot = !own() || answer?.set === undefined || answer.set === "robot";
    const much = go && robot ? calm(ageMs()) : 1;
    const kind = mine?.kind ?? (only ? "nunchuk" : null);
    const push = tidy((mine?.y ?? 0) * much);
    fly(wholeSticks({ boot, n, kind: kind ?? (matches("(any-pointer: coarse)") ? "touch" : "keys"), go, drive: (mine?.drive ?? 0) * much, slide: (mine?.slide ?? 0) * much, spin: (mine?.spin ?? 0) * much, buttons: nextButtons() }), push, own() ? nextExtra() : 0);
  }

  /** @param {Sticks} message @param {number} push @param {number} [extra] */
  function fly(message, push, extra = 0) {
    const aside = message.boot === beside.boot;
    if (!aside) sent = message;
    if (message.go) zRose = false;
    const theirs = message.kind === "nunchuk" && hand !== undefined ? hand : null;
    if (theirs !== null) {
      if (aside) beside.at = now();
      else handAt = now();
      extraSent = extra;
      extraLost = false;
    }
    sentAt = now();
    const number = (flight += 1);
    flying = number;
    pushSent = pushing();
    const back = (/** @type {Answer} */ said, /** @type {boolean} */ worked) => {
      if (flying !== number) return;
      flying = 0;
      answer = worked ? said : null;
      if (!worked) failedAt = now();
      if (theirs !== null && !worked && extra !== 0) extraLost = now() - extraAt < rules.lateMs;
      if (running !== null) step();
    };
    new Promise((done) => done(theirs !== null ? theirs({ ...message, y: push, ...(extra === 0 ? {} : { extra }), ...(drawing ? { drawing: /** @type {const} */ (true) } : {}) }) : send(message))).then((said) => back(/** @type {Answer} */ (said), said !== null && said !== undefined), () => back(null, false));
  }

  function step() {
    if (!awake()) forget();
    pick();
    const at = now();
    const go = mine?.go === true;
    quickZ(go);
    if (flying !== 0 && at - sentAt < rules.lostMs) return;
    if (only && mine === null && sent?.go !== true) return;
    if (zMissed && at - sentAt >= rules.soonMs) {
      zMissed = false;
      return postOwn("tap");
    }
    const tapped = extraWaits() || [...waiting.values()].some((more) => more > 0);
    const busy = go || held !== 0 || tapped || pushing() || (own() && answer?.set === "game") || (answer?.menu === true && Math.abs(mine?.drive ?? 0) >= rules.menuPush);
    const changed = tapped || go !== (sent?.go ?? false) || pushing() !== pushSent;
    const letGo = sent?.go === true && !go;
    const wait = letGo ? 0 : at - failedAt < rules.againMs ? rules.againMs : changed ? rules.soonMs : busy ? times.sticksEveryMs : rules.restMs;
    if (at - sentAt >= wait) post(go);
  }

  /** @param {boolean} go */
  function quickZ(go) {
    if (go && sent?.go !== true) zRose = true;
    if (go || !zRose) return;
    zRose = false;
    zMissed = own() && answer?.set !== undefined && answer.set !== "robot";
  }

  function forget() {
    zRose = zMissed = false;
    moves.clear();
    down.clear();
    thumbs?.drop();
    gates.clear();
    hands.clear();
    waiting.clear();
    extras.clear();
    extraLost = false;
    held = 0;
    if (mine !== null) mine = { ...mine, go: false, drive: 0, slide: 0, spin: 0, buttons: 0, ...(mine.y === undefined ? {} : { y: 0 }) };
    if (sent?.go === true || pushSent) post(false);
  }

  function letKeysGo() {
    down.clear();
    step();
  }

  /** @param {KeyboardEvent} event */
  function pressed(event) {
    if (event.key === "Meta") return letKeysGo();
    const does = doesOf(event.code);
    if (does === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/** @type {Element | null} */ (event.target)?.closest?.(typing)) return;
    if (event.code === "Space" || event.code in liftKeys) event.preventDefault();
    if (event.repeat) return;
    typed = true;
    down.add(does);
    step();
  }

  /** @param {KeyboardEvent} event */
  function released(event) {
    if (event.key === "Meta") return letKeysGo();
    const does = doesOf(event.code);
    if (does === undefined || !down.delete(does)) return;
    if (event.code === "Space") event.preventDefault();
    step();
  }

  /** @param {DeviceOrientationEvent} event */
  function leaned(event) {
    if (typeof event.beta !== "number" || typeof event.gamma !== "number") return;
    lean.up = upOf(event.beta, event.gamma, page.screen?.orientation?.angle ?? 0);
    const at = now();
    const share = 1 - 0.8 ** (clamp(at - lean.at, 1, 100) / rules.tiltEveryMs);
    const was = lean.smooth, to = lean.up;
    lean.smooth = was === null ? to : [smooth(was[0], to[0], share), smooth(was[1], to[1], share), smooth(was[2], to[2], share)];
    lean.at = at;
  }

  function straighten() {
    page.removeEventListener("deviceorientation", leaned);
    Object.assign(lean, { on: false, up: null, smooth: null, level: null });
  }

  return {
    start() {
      if (running !== null) return;
      running = new AbortController();
      const { signal } = running;
      if (!only) {
        page.addEventListener("keydown", pressed, { signal });
        page.addEventListener("keyup", released, { signal });
      }
      for (const type of ["blur", "pagehide"]) page.addEventListener(type, forget, { signal });
      page.document.addEventListener("visibilitychange", () => page.document.visibilityState !== "visible" && forget(), { signal });
      if (surface !== null && matches("(any-pointer: coarse)")) thumbs = drawThumbs(surface, page.document, lift);
      timer = setInterval(step, rules.pollMs);
      step();
    },
    stop() {
      if (running === null) return;
      forget();
      running.abort();
      running = null;
      clearInterval(timer);
      straighten();
      thumbs?.remove();
      thumbs = null;
      mine = null;
    },
    /** @returns {Held | null} */
    now() {
      if (mine === null) return null;
      const { key: _, quiet: __, ...rest } = mine;
      return rest;
    },
    /** @returns {{ kind: Kind, name: string }[]} */
    there() {
      /** @type {{ kind: Kind, name: string }[]} */
      const all = padsHere().map((pad) => (isNunchuk(pad.id) ? { kind: "nunchuk", name: kindNames.nunchuk } : { kind: "pad", name: pad.mapping === "standard" ? padName(pad.id) : unknownPad }));
      if (typed || matches("(any-pointer: fine)")) all.push({ kind: "keys", name: kindNames.keys });
      if (surface !== null && !plugged() && matches("(any-pointer: coarse)")) all.push(lean.on ? { kind: "tilt", name: kindNames.tilt } : { kind: "touch", name: kindNames.touch });
      return all;
    },
    plugged,
    /** @returns {Promise<boolean>} */
    async tilt() {
      if (lean.on) return true;
      const sensor = /** @type {{ requestPermission?: () => Promise<string> } | undefined} */ (/** @type {unknown} */ (page.DeviceOrientationEvent));
      if (sensor === undefined || !page.isSecureContext || surface === null) return false;
      try {
        if (typeof sensor.requestPermission === "function" && (await sensor.requestPermission()) !== "granted") return false;
      } catch {
        return false;
      }
      page.addEventListener("deviceorientation", leaned);
      const until = now() + rules.sensorMs;
      while (lean.up === null && now() < until) await new Promise((done) => setTimeout(done, 20));
      if (lean.up === null) {
        straighten();
        return false;
      }
      lean.on = true;
      return true;
    },
    /** @param {ButtonName} name */
    press(name) {
      const bit = buttons[name];
      if (bit === undefined) return;
      tap(bit);
      if (running !== null) step();
    },
  };
}
