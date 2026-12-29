// @ts-check
import { bootWord, limits, times } from "./drive-shared.js";
import { cameraChoices, cantStartWords } from "./hands-page.js";

/**
 * @typedef {0 | 90 | 180 | 270} Turn
 * @typedef {{ x: number, y: number, wide: number, high: number }} Box
 * @typedef {{ wide: number, high: number, angle: number, lens: string }} Frame
 * @typedef {{ turn: Turn, lens: string, zoom: number, boxes: Box[], seen: Frame | null }} Eye
 * @typedef {{ name: string, eyes: Record<string, Eye> }} Kept
 * @typedef {{ n: number, want: boolean, wide: number, quality: number, everyMs: number }} Told
 * @typedef {"none" | "refused" | "busy" | "stuck" | "moved" | "swapped"} CameraTrouble
 * @typedef {"hidden" | "signal" | "hub" | "login" | "address" | "off" | "guests" | "locked" | "odd"} HubTrouble
 * @typedef {CameraTrouble | HubTrouble} Trouble
 * @typedef {{ stage: "set" | "on" | "taken", id: string, name: string, live: boolean, jarvis: boolean, trouble: Trouble | null }} View
 * @typedef {{ wide: number, high: number, at: [number, number, number, number, number, number] }} Plan
 * @typedef {{ image: CanvasImageSource, frame: () => Frame, fresh: (signal: AbortSignal, ms: number) => Promise<boolean>, lenses: { id: string, label: string }[], close: () => void }} Camera
 * @typedef {{ ask: (path: string, init: RequestInit) => Promise<Response>, open: (lens: string, robot: boolean, gone: () => void) => Promise<Camera | CameraTrouble>, context: () => CanvasRenderingContext2D, encode: (quality: number) => Promise<Blob | null>, hidden: () => boolean, online: () => boolean, now: () => number, show: (view: View) => void, boot: string }} Parts
 */

export const storeKey = "drive-camera";
export const mostName = 24;
const boardId = /^camera-\d+$/;
export const mostBoxes = 12;
export const mostZoom = 4;
export const leastBox = 0.02;
export const readyMs = times.readyWaitMs + 10_000;
export const sendMs = times.pictureWaitMs * 2;
export const stuckMs = 3_000;
export const promptMs = 10_000;
export const restMs = 30_000;
export const dimAfterMs = 8_000;
export const previewMs = 70;
export const askGapMs = 250;
export const heldMs = 1_000;
export const signMs = 200;
export const againMs = Object.freeze([300, 1_000, 2_000, 5_000]);

export const readySays = "Nothing's being sent. It starts when drive mode's on and somebody's looking.";
export const liveSays = "Its pictures are going to the hub now.";
export const stoppedSays = "Stopped. The camera's off.";
export const pickSays = "Pick what it's looking from first.";
export const nameSays = "Give it a name with a letter or a number in it, up to 24 characters.";
export const pretendSays = "That name belongs to the pretend robot. Pick another.";
export const unlinedSays = "What you hid may be in the wrong place now. Look at the picture, then hide it again, or tap Get it ready again if it's right.";
export const busySays = "Something else is using the camera. Close it, then tap Turn the camera on.";
export const awakeSays = "This device may switch its own screen off, which stops the camera. Turn its screen timeout up in its settings.";
/** @type {Readonly<Record<Trouble, string>>} */
export const troubleSays = Object.freeze({
  none: "No camera was found. Plug one in, or use another device.",
  refused: "This page isn't allowed the camera. Tap the icon left of the address, then Permissions, and turn Camera on.",
  busy: "Something else is using the camera. Close it, and this carries on by itself.",
  stuck: "The camera stopped giving pictures. It's being started again.",
  moved: "This device was turned, so what you hid would be in the wrong place. Turn it back, or tap Change it.",
  swapped: "The camera you picked isn't there, so nothing's sent. Plug it back in, or tap Change it.",
  hidden: "It stops while this page is out of view. Keep it open, with the screen on.",
  signal: "No signal. Check this device's Wi-Fi, and it carries on by itself.",
  hub: "The hub isn't answering. Check it's on, and this carries on by itself.",
  login: "This device's login has run out. Log in, and it carries on by itself.",
  address: "The hub won't take pictures from this address. Open https://hub.home on this device instead.",
  off: "Drive mode is switched off on the server: set DRIVE_MODE to on in api/.env.",
  guests: "Guests are here, so no pictures are sent. It carries on by itself once they've gone.",
  locked: "The hub's locked down, so no pictures are sent. It carries on by itself afterwards.",
  odd: "The hub didn't answer properly. It's being tried again.",
});
/** @type {readonly Trouble[]} */
const cameraTroubles = ["none", "refused", "busy", "stuck", "moved", "swapped"];
/** @type {Readonly<Record<number, HubTrouble>>} */
const statusTroubles = Object.freeze({ 401: "login", 403: "address", 404: "off", 409: "guests", 423: "locked", 502: "hub", 503: "hub", 504: "hub" });

/** @type {readonly number[]} */
const hubsOwn = [404, 409, 410, 423];

/**
 * @param {string} name
 * @returns {string}
 */
export function eyeIdOf(name) {
  const id = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 16).replace(/-+$/, "");
  return boardId.test(id) ? `phone-${id}`.slice(0, 16) : id;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function hiddenSays(count) {
  return count === 0 ? "Nothing's hidden." : count === 1 ? "1 part is hidden." : `${count} parts are hidden.`;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function nameTrouble(name) {
  const id = eyeIdOf(name);
  if (id === "" || name.length > mostName) return nameSays;
  return id.startsWith("pretend-") ? pretendSays : "";
}

/** @returns {Eye} */
export function newEye() {
  return { turn: 0, lens: "", zoom: 1, boxes: [], seen: null };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function within(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {Box | null}
 */
function readBox(value) {
  if (!isObject(value)) return null;
  const { x, y, wide, high } = value;
  return within(x, 0, 1) && within(y, 0, 1) && within(wide, 0, 1) && within(high, 0, 1) ? { x, y, wide, high } : null;
}

/**
 * @param {unknown} value
 * @returns {Eye | null}
 */
function readEye(value) {
  if (!isObject(value)) return null;
  const { turn, lens, zoom, boxes, seen } = value;
  if ((turn !== 0 && turn !== 90 && turn !== 180 && turn !== 270) || typeof lens !== "string" || !within(zoom, 1, mostZoom) || !Array.isArray(boxes) || boxes.length > mostBoxes) return null;
  const read = boxes.map(readBox);
  const frame = isObject(seen) && within(seen.wide, 1, 100_000) && within(seen.high, 1, 100_000) && typeof seen.angle === "number" && typeof seen.lens === "string" ? { wide: seen.wide, high: seen.high, angle: seen.angle, lens: seen.lens } : null;
  if (read.some((box) => box === null)) return null;
  return { turn, lens, zoom, boxes: /** @type {Box[]} */ (read), seen: frame };
}

/**
 * @param {string | null} text
 * @returns {Kept}
 */
export function readKept(text) {
  /** @type {Kept} */
  const kept = { name: "", eyes: {} };
  try {
    const value = JSON.parse(text ?? "");
    if (!isObject(value) || !isObject(value.eyes)) return kept;
    if (typeof value.name === "string" && nameTrouble(value.name) === "") kept.name = value.name;
    for (const [id, one] of Object.entries(value.eyes).slice(-20)) {
      const eye = readEye(one);
      if (eye !== null && eyeIdOf(id) === id) kept.eyes[id] = eye;
    }
  } catch {
    return kept;
  }
  return kept;
}

/**
 * @param {unknown} value
 * @returns {Told | null}
 */
export function readTold(value) {
  if (!isObject(value) || value.v !== 1 || typeof value.want !== "boolean") return null;
  const { n, want, wide, quality, everyMs } = value;
  if (!Number.isInteger(n) || !within(n, 0, 2 ** 31 - 1) || !within(wide, 64, 1920) || !within(quality, 0.05, 1) || !within(everyMs, 20, 10_000)) return null;
  return { n, want, wide, quality, everyMs };
}

/**
 * @param {{ wide: number, high: number }} frame
 * @param {Pick<Eye, "turn" | "zoom">} eye
 * @param {number} wide
 * @returns {Plan}
 */
export function planOf(frame, eye, wide) {
  const turned = eye.turn % 180 === 0 ? { wide: frame.wide, high: frame.high } : { wide: frame.high, high: frame.wide };
  const cut = { wide: turned.wide / eye.zoom, high: turned.high / eye.zoom };
  const size = Math.min(1, wide / Math.max(cut.wide, cut.high));
  const left = (turned.wide - cut.wide) / 2;
  const top = (turned.high - cut.high) / 2;
  /** @type {Record<Turn, Plan["at"]>} */
  const ways = {
    0: [size, 0, 0, size, -left * size, -top * size],
    90: [0, size, -size, 0, (frame.high - left) * size, -top * size],
    180: [-size, 0, 0, -size, (frame.wide - left) * size, (frame.high - top) * size],
    270: [0, -size, size, 0, -left * size, (frame.wide - top) * size],
  };
  return { wide: Math.max(2, Math.round(cut.wide * size)), high: Math.max(2, Math.round(cut.high * size)), at: ways[eye.turn] };
}

/**
 * @param {Plan} plan
 * @param {{ wide: number, high: number }} frame
 * @param {Box} box
 * @returns {[number, number, number, number] | null}
 */
export function hiddenPart(plan, frame, box) {
  const [a, b, c, d, e, f] = plan.at;
  const spot = (/** @type {number} */ x, /** @type {number} */ y) => [a * x + c * y + e, b * x + d * y + f];
  const [x1, y1] = spot(box.x * frame.wide, box.y * frame.high);
  const [x2, y2] = spot((box.x + box.wide) * frame.wide, (box.y + box.high) * frame.high);
  const left = Math.max(0, Math.floor(Math.min(x1, x2)) - 1);
  const top = Math.max(0, Math.floor(Math.min(y1, y2)) - 1);
  const right = Math.min(plan.wide, Math.ceil(Math.max(x1, x2)) + 1);
  const bottom = Math.min(plan.high, Math.ceil(Math.max(y1, y2)) + 1);
  return right <= left || bottom <= top ? null : [left, top, right - left, bottom - top];
}

/**
 * @param {Plan} plan
 * @param {{ wide: number, high: number }} frame
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} to
 * @returns {Box | null}
 */
export function boxBetween(plan, frame, from, to) {
  if (Math.abs(from.x - to.x) < plan.wide * leastBox || Math.abs(from.y - to.y) < plan.high * leastBox) return null;
  const [a, b, c, d, e, f] = plan.at;
  const size = a * a + b * b;
  const back = (/** @type {{ x: number, y: number }} */ one) => {
    const x = Math.min(plan.wide, Math.max(0, one.x)) - e;
    const y = Math.min(plan.high, Math.max(0, one.y)) - f;
    return { x: Math.min(1, Math.max(0, (a * x + b * y) / size / frame.wide)), y: Math.min(1, Math.max(0, (c * x + d * y) / size / frame.high)) };
  };
  const one = back(from);
  const two = back(to);
  return { x: Math.min(one.x, two.x), y: Math.min(one.y, two.y), wide: Math.abs(one.x - two.x), high: Math.abs(one.y - two.y) };
}

/**
 * @param {Eye} eye
 * @param {Frame} frame
 * @returns {boolean}
 */
export function linesUp(eye, frame) {
  if (eye.boxes.length === 0) return true;
  const { seen } = eye;
  if (seen === null || seen.angle !== frame.angle || seen.lens !== frame.lens) return false;
  return Math.abs(seen.wide * frame.high - seen.high * frame.wide) <= 0.01 * seen.wide * frame.high;
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {CanvasImageSource} image
 * @param {Frame} frame
 * @param {Eye} eye
 * @param {number} wide
 * @returns {Plan}
 */
export function drawEye(context, image, frame, eye, wide) {
  const plan = planOf(frame, eye, wide);
  const { canvas } = context;
  if (canvas.width !== plan.wide || canvas.height !== plan.high) Object.assign(canvas, { width: plan.wide, height: plan.high });
  context.setTransform(...plan.at);
  context.drawImage(image, 0, 0, frame.wide, frame.high);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#000";
  for (const box of eye.boxes) {
    const part = hiddenPart(plan, frame, box);
    if (part !== null) context.fillRect(...part);
  }
  return plan;
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
function rest(ms, signal) {
  return new Promise((done) => {
    if (ms <= 0 || signal?.aborted === true) return done();
    const over = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", over);
      done();
    };
    const timer = setTimeout(over, ms);
    signal?.addEventListener("abort", over);
  });
}

/** @param {Parts} parts */
export function createEye(parts) {
  let run = 0;
  let turn = new AbortController();
  /** @type {() => void} */
  let woken = () => undefined;
  /** @type {Camera | null} */
  let camera = null;
  /** @type {Promise<Camera | CameraTrouble> | null} */
  let opening = null;
  let openings = 0;
  let openedAs = "";
  let late = false;
  let nudged = false;
  let signedAt = -Infinity;
  let eye = newEye();
  /** @type {string | null} */
  let using = null;
  /** @type {View} */
  let view = { stage: "set", id: "", name: "", live: false, jarvis: false, trouble: null };

  /** @param {Partial<View>} more */
  function change(more) {
    view = { ...view, ...more };
    parts.show(view);
  }

  function shut() {
    openings += 1;
    opening = null;
    camera?.close();
    camera = null;
  }

  function gone() {
    shut();
    if (view.stage === "set") change({ trouble: "busy" });
    turn.abort();
  }

  /**
   * @param {string} lens
   * @param {boolean} robot
   * @returns {Promise<CameraTrouble | null>}
   */
  async function open(lens, robot) {
    if (openedAs !== `${robot} ${lens}`) shut();
    if (camera !== null) return null;
    late = false;
    if (opening === null) {
      openings += 1;
      openedAs = `${robot} ${lens}`;
      const mine = openings;
      opening = parts.open(lens, robot, () => {
        if (openings === mine) gone();
      });
      opening.then((found) => {
        if (openings !== mine) {
          if (typeof found !== "string") found.close();
          return;
        }
        opening = null;
        if (typeof found !== "string") camera = found;
        if (late) turn.abort();
      });
    }
    const found = await opening;
    if (typeof found === "string") return found;
    if (view.stage === "set" && view.trouble !== null) change({ trouble: null });
    return null;
  }

  /**
   * @param {Frame} frame
   * @returns {CameraTrouble | null}
   */
  function wrongPicture(frame) {
    if (using !== null && frame.lens !== using) return "swapped";
    return linesUp(eye, frame) ? null : "moved";
  }

  /** @returns {Promise<CameraTrouble | null>} */
  async function reopen() {
    const over = new AbortController();
    const found = await Promise.race([open(eye.lens, view.id === "robot"), rest(promptMs, over.signal).then(() => /** @type {const} */ ("late"))]);
    over.abort();
    if (found !== "late") return found;
    late = true;
    return "refused";
  }

  /**
   * @param {Response} reply
   * @param {AbortSignal} signal
   */
  function heard(reply, signal) {
    if (signal.aborted) return;
    const jarvis = view.id === "robot" && reply.headers.get("x-jarvis") === "1";
    if (jarvis && !view.jarvis) signedAt = parts.now();
    if (jarvis !== view.jarvis && (jarvis || reply.ok || hubsOwn.includes(reply.status))) change({ jarvis });
  }

  /**
   * @param {string} path
   * @param {RequestInit} init
   * @param {number} ms
   * @param {AbortSignal} signal
   * @returns {Promise<Told | HubTrouble | "taken" | "unready">}
   */
  async function ask(path, init, ms, signal) {
    const own = new AbortController();
    const cut = () => own.abort();
    const timer = setTimeout(cut, ms);
    signal.addEventListener("abort", cut);
    if (signal.aborted) cut();
    try {
      const reply = await parts.ask(`/api/drive/cameras/${view.id}/${path}`, { method: "POST", cache: "no-store", signal: own.signal, ...init });
      heard(reply, signal);
      if (reply.status === 410) return "taken";
      if (reply.status === 409 && path !== "ready") return "unready";
      if (!reply.ok) return statusTroubles[reply.status] ?? "odd";
      return readTold(await reply.json().catch(() => null)) ?? "odd";
    } catch {
      return parts.online() ? "hub" : "signal";
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cut);
    }
  }

  /**
   * @param {Told} told
   * @param {AbortSignal} signal
   * @returns {Promise<Blob | CameraTrouble>}
   */
  async function take(told, signal) {
    const cannot = await reopen();
    if (cannot !== null) return cannot;
    await rest(signedAt + signMs - parts.now(), signal);
    const mine = camera;
    if (mine === null || !(await mine.fresh(signal, stuckMs))) return "stuck";
    const frame = mine.frame();
    if (frame.wide < 2 || frame.high < 2) return "stuck";
    const wrong = wrongPicture(frame);
    if (wrong !== null) return wrong;
    drawEye(parts.context(), mine.image, frame, eye, told.wide);
    for (const share of [1, 0.6, 0.35, 0.15]) {
      const jpeg = await parts.encode(told.quality * share);
      if (!linesUp(eye, mine.frame())) return "moved";
      if (jpeg !== null && jpeg.size <= limits.pictureBytes) return jpeg;
    }
    return "stuck";
  }

  /** @param {AbortSignal} signal */
  async function look(signal) {
    const cannot = await reopen();
    if (cannot !== null) return cannot;
    if (camera === null || !(await camera.fresh(signal, stuckMs))) return "stuck";
    const wrong = wrongPicture(camera.frame());
    if (wrong === "swapped") shut();
    return wrong;
  }

  /**
   * @param {AbortSignal} signal
   * @param {AbortSignal} answered
   */
  async function checkHeld(signal, answered) {
    await rest(heldMs, answered);
    if (answered.aborted || signal.aborted) return;
    const reply = await parts.ask("/api/drive", { method: "GET", cache: "no-store", signal: answered }).catch(() => null);
    if (reply?.ok === true && !answered.aborted && !signal.aborted && view.trouble !== null && !cameraTroubles.includes(view.trouble)) change({ trouble: null });
  }

  /** @param {number} mine */
  async function carry(mine) {
    /** @type {Told} */
    let told = { n: -1, want: false, wide: limits.pictureWide, quality: limits.pictureQuality, everyMs: limits.pictureEveryMs };
    /** @type {number | null} */
    let restingAt = null;
    let misses = 0;
    let stumbles = 0;
    let wanted = false;
    while (run === mine) {
      if (parts.hidden()) {
        told = { ...told, want: false };
        await new Promise((done) => {
          woken = () => done(undefined);
        });
        continue;
      }
      turn = new AbortController();
      const { signal } = turn;
      const began = parts.now();
      /** @type {Told | Trouble | "taken" | "unready" | null} */
      let answer = null;
      if (told.want) {
        restingAt = null;
        const jpeg = await take(told, signal);
        if (run !== mine) return;
        if (typeof jpeg === "string") answer = jpeg;
        else if (!signal.aborted && parts.now() - began <= times.watchedMs) {
          stumbles = 0;
          if (!view.live || view.trouble !== null) change({ live: true, trouble: null });
          answer = await ask(`frame?boot=${parts.boot}`, { headers: { "content-type": "image/jpeg" }, body: jpeg }, sendMs, signal);
        }
      } else {
        restingAt ??= began;
        if (view.live) change({ live: false });
        const rested = began - restingAt >= restMs;
        if (view.trouble !== null && cameraTroubles.includes(view.trouble) && !wanted && (!rested || nudged || (view.trouble !== "moved" && view.trouble !== "swapped"))) {
          const still = await look(signal);
          if (run !== mine) return;
          if (!signal.aborted) change({ trouble: still });
        }
        nudged = false;
        if (camera !== null && rested) shut();
        const body = JSON.stringify({ v: 1, boot: parts.boot, name: view.name, kind: "phone", after: told.n });
        const answered = new AbortController();
        if (!signal.aborted) {
          if (view.trouble !== null && !cameraTroubles.includes(view.trouble)) void checkHeld(signal, answered.signal);
          answer = await ask("ready", { headers: { "content-type": "application/json", "x-sign": view.jarvis ? "1" : "0" }, body }, readyMs, signal);
        }
        answered.abort();
      }
      if (run !== mine) return;
      if (signal.aborted || answer === null) {
        told = { ...told, want: false };
        continue;
      }
      if (typeof answer === "object") {
        const sent = told.want;
        told = answer;
        wanted = told.want;
        misses = 0;
        if (view.trouble !== null && !cameraTroubles.includes(view.trouble)) change({ trouble: null });
        const gap = sent ? (told.want ? told.everyMs : 0) : told.want ? 0 : askGapMs;
        await rest(gap - (parts.now() - began), signal);
        continue;
      }
      told = { ...told, want: false };
      if (answer === "taken") {
        shut();
        return change({ stage: "taken", live: false, jarvis: false, trouble: null });
      }
      if (answer === "stuck" || answer === "swapped") shut();
      change({ live: false, trouble: answer === "unready" ? view.trouble : answer });
      const ours = answer !== "unready" && cameraTroubles.includes(answer);
      await rest(againMs[Math.min(ours ? stumbles : misses, againMs.length - 1)] ?? 0, signal);
      if (ours) stumbles += 1;
      else misses += 1;
    }
  }

  return {
    now: () => view,
    camera: () => camera,
    open,
    shut,
    /**
     * @param {string} lens
     * @param {boolean} robot
     */
    fits: (lens, robot) => camera !== null && openedAs === `${robot} ${lens}`,
    /**
     * @param {Eye} next
     * @param {string | null} [lens]
     */
    set(next, lens = null) {
      eye = next;
      using = lens;
    },
    /** @param {string} name */
    start(name) {
      run += 1;
      turn.abort();
      woken();
      change({ stage: "on", id: eyeIdOf(name), name, live: false, jarvis: false, trouble: null });
      void carry(run);
    },
    stop() {
      run += 1;
      turn.abort();
      woken();
      shut();
      change({ stage: "set", live: false, jarvis: false, trouble: null });
    },
    back() {
      run += 1;
      turn.abort();
      woken();
      change({ stage: "set", live: false, jarvis: false, trouble: null });
    },
    hide() {
      shut();
      turn.abort();
      if (view.stage === "on") change({ live: false, trouble: "hidden" });
    },
    wake() {
      nudged = true;
      woken();
      if (view.stage === "on" && !view.live) turn.abort();
    },
  };
}

/**
 * @param {{ kind: string, deviceId: string, label: string }[]} devices
 * @returns {{ id: string, label: string }[]}
 */
export function lensNames(devices) {
  const found = cameraChoices(/** @type {MediaDeviceInfo[]} */ (devices));
  const back = found.filter((one) => /\b(back|rear|environment)\b/i.test(one.label)).length;
  let at = 0;
  return found.map(({ id, label }) => {
    if (/\b(front|user)\b/i.test(label)) return { id, label: "Front" };
    if (!/\bfacing (back|rear)\b|^(back|rear|environment)$/i.test(label)) return { id, label };
    at += 1;
    return { id, label: back > 1 ? `Back ${at}` : "Back" };
  });
}

/**
 * @param {unknown} error
 * @returns {CameraTrouble}
 */
export function cameraTrouble(error) {
  const name = error instanceof Error || (isObject(error) && typeof error.name === "string") ? String(/** @type {Error} */ (error).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "refused";
  return name === "NotFoundError" || name === "OverconstrainedError" ? "none" : "busy";
}

/** @returns {number} */
function screenAngle() {
  return globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation ?? 0;
}

/**
 * @param {HTMLVideoElement} video
 * @param {string} lens
 * @param {boolean} robot
 * @param {() => void} gone
 * @returns {Promise<Camera | CameraTrouble>}
 */
async function openCamera(video, lens, robot, gone) {
  const size = robot ? { width: { ideal: 640 }, height: { ideal: 480 } } : { width: { ideal: 1280 }, height: { ideal: 960 } };
  const asked = (/** @type {MediaTrackConstraints} */ which) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, frameRate: { ideal: 30 }, ...which } });
  const back = { facingMode: { ideal: "environment" } };
  /** @type {MediaStream} */
  let stream;
  try {
    stream = await asked(lens === "" ? back : { deviceId: { exact: lens } }).catch((error) => {
      if (lens === "" || cameraTrouble(error) !== "none") throw error;
      return asked(back);
    });
  } catch (error) {
    return cameraTrouble(error);
  }
  const track = stream.getVideoTracks()[0];
  let count = 0;
  let used = 0;
  let open = true;
  /** @type {Set<() => void>} */
  const waiting = new Set();
  const came = () => {
    for (const done of waiting) done();
    waiting.clear();
  };
  const counts = typeof video.requestVideoFrameCallback === "function";
  const next = () => {
    if (!open) return;
    count += 1;
    came();
    video.requestVideoFrameCallback(next);
  };
  const close = () => {
    open = false;
    came();
    for (const one of stream.getTracks()) one.stop();
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (track === undefined) {
    close();
    return "none";
  }
  track.addEventListener("ended", () => {
    if (open) gone();
  });
  if (robot) {
    const zoom = /** @type {{ zoom?: { min?: number } }} */ (track.getCapabilities?.() ?? {}).zoom;
    if (typeof zoom?.min === "number") await track.applyConstraints({ advanced: [/** @type {MediaTrackConstraintSet} */ ({ zoom: zoom.min })] }).catch(() => undefined);
  }
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  video.srcObject = stream;
  if (counts) video.requestVideoFrameCallback(next);
  await video.play().catch(() => undefined);
  const using = track.getSettings?.().deviceId ?? "";
  return {
    image: video,
    frame: () => ({ wide: video.videoWidth, high: video.videoHeight, angle: screenAngle(), lens: using }),
    async fresh(signal, ms) {
      const there = () => (counts ? count > used : video.videoWidth > 0 && !track.muted);
      const end = performance.now() + ms;
      while (open && !there() && !signal.aborted && performance.now() < end) {
        await new Promise((done) => {
          const over = () => done(undefined);
          waiting.add(over);
          void rest(counts ? end - performance.now() : 50, signal).then(over);
        });
      }
      const is = open && there();
      used = count;
      return is;
    },
    lenses: lensNames(devices),
    close,
  };
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

function startPage() {
  const page = byId("dc-page");
  const video = /** @type {HTMLVideoElement} */ (byId("dc-video"));
  const picture = /** @type {HTMLCanvasElement} */ (byId("dc-picture"));
  const nameBox = /** @type {HTMLInputElement} */ (byId("dc-name"));
  const go = /** @type {HTMLButtonElement} */ (byId("dc-go"));
  const zoom = /** @type {HTMLInputElement} */ (byId("dc-zoom"));
  const lens = /** @type {HTMLSelectElement} */ (byId("dc-lens"));
  const picks = { robot: byId("dc-robot"), room: byId("dc-room"), other: byId("dc-other") };
  const context = /** @type {CanvasRenderingContext2D} */ (picture.getContext("2d", { alpha: false }));
  const kept = stored();
  /** @type {keyof typeof picks | null} */
  let pick = null;
  let said = "";
  let starting = false;
  let doubted = false;
  let waking = false;
  let wasOpen = false;
  let previews = 0;
  /** @type {{ from: { x: number, y: number }, to: { x: number, y: number } } | null} */
  let drag = null;
  /** @type {{ release: () => unknown } | null} */
  let awake = null;
  let sleepy = false;
  let shown = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let dimming;

  const view = createEye({
    ask: (path, init) => fetch(path, init),
    open: (which, robot, gone) => openCamera(video, which, robot, gone),
    context: () => context,
    encode: (quality) => new Promise((done) => picture.toBlob(done, "image/jpeg", quality)),
    hidden: () => document.hidden,
    online: () => navigator.onLine !== false,
    now: () => performance.now(),
    show,
    boot: bootWord(),
  });

  const nameNow = () => (pick === "robot" ? "Robot" : pick === "room" ? "Room" : nameBox.value.replace(/\s+/g, " ").trim());
  const idNow = () => eyeIdOf(nameNow());
  const fits = () => view.fits(eyeNow().lens, idNow() === "robot");
  const eyeNow = () => {
    const eye = kept.eyes[idNow()] ?? newEye();
    return idNow() === "robot" ? { ...eye, zoom: 1, boxes: [], seen: null } : eye;
  };

  /** @returns {Kept} */
  function stored() {
    try {
      return readKept(window.localStorage.getItem(storeKey));
    } catch {
      return readKept(null);
    }
  }

  function keep() {
    try {
      window.localStorage.setItem(storeKey, JSON.stringify(kept));
    } catch {
      return;
    }
  }

  /** @param {Partial<Eye>} more */
  function setEye(more) {
    if (idNow() === "") return;
    const frame = view.camera()?.frame();
    const seen = frame !== undefined && linesUp(eyeNow(), frame) ? { seen: frame } : {};
    kept.eyes[idNow()] = { ...eyeNow(), ...seen, ...more };
    doubted = false;
    if (said === unlinedSays) said = "";
    keep();
    draw();
  }

  /** @param {View} now */
  function show(now) {
    if (now.stage === "on") void stayAwake();
    else letSleep();
    const state = `${now.stage} ${now.live} ${now.jarvis} ${now.trouble}`;
    if (state !== shown) brighten();
    shown = state;
    draw();
  }

  function draw() {
    const now = view.now();
    const set = now.stage === "set";
    const open = view.camera() !== null;
    const eye = eyeNow();
    const robot = (set ? idNow() : now.id) === "robot";
    page.classList.toggle("dc-live", now.live);
    page.classList.toggle("dc-jarvis", now.jarvis);
    byId("dc-looks").hidden = !now.jarvis;
    page.classList.toggle("dc-paused", now.stage === "taken" || now.trouble !== null);
    byId("dc-head").hidden = !set;
    byId("dc-from").hidden = !set;
    byId("dc-tools").hidden = !set || !open;
    byId("dc-hide").hidden = robot;
    byId("dc-on").hidden = set;
    byId("dc-acts").hidden = set;
    picture.hidden = set ? !open : !now.live || robot;
    go.hidden = !set;
    go.disabled = starting;
    go.textContent = starting ? "Starting the camera..." : open ? "Get it ready" : "Turn the camera on";
    for (const [name, button] of Object.entries(picks)) button.setAttribute("aria-pressed", String(name === pick));
    byId("dc-name-box").hidden = pick !== "other";
    nameBox.disabled = starting || open;
    byId("dc-line").textContent = !set ? "" : said !== "" ? said : now.trouble !== null ? wordsFor(now.trouble) : "";
    byId("dc-word").textContent = now.live ? "Live" : now.stage === "taken" ? "Stopped" : now.trouble !== null ? "Paused" : "Ready";
    byId("dc-who").textContent = now.name;
    byId("dc-on-line").textContent = now.stage === "taken" ? `Another device is ${now.name} now, so this one has stopped.` : now.trouble !== null ? troubleSays[now.trouble] : now.live ? liveSays : readySays;
    byId("dc-login").hidden = now.trouble !== "login";
    byId("dc-awake").hidden = !sleepy || set;
    byId("dc-awake").textContent = awakeSays;
    byId("dc-stop").hidden = now.stage === "taken";
    byId("dc-again").hidden = now.stage !== "taken";
    zoom.value = String(eye.zoom);
    byId("dc-hidden").textContent = hiddenSays(eye.boxes.length);
    /** @type {HTMLButtonElement} */ (byId("dc-box-last")).disabled = eye.boxes.length === 0;
    /** @type {HTMLButtonElement} */ (byId("dc-box-all")).disabled = eye.boxes.length === 0;
    document.title = set ? "Camera" : `${byId("dc-word").textContent}: ${now.name}`;
  }

  /** @param {Trouble} trouble */
  const wordsFor = (trouble) => (trouble === "busy" ? busySays : troubleSays[trouble]);

  function drawLenses() {
    const camera = view.camera();
    const lenses = camera?.lenses ?? [];
    byId("dc-lens-box").hidden = lenses.length < 2;
    lens.replaceChildren(...lenses.map((one) => {
      const option = document.createElement("option");
      option.value = one.id;
      option.textContent = one.label;
      return option;
    }));
    if (camera !== null) lens.value = camera.frame().lens;
  }

  async function stayAwake() {
    if (awake !== null || document.hidden) return;
    const wanted = navigator.wakeLock?.request("screen").catch(() => null) ?? Promise.resolve(null);
    awake = { release: () => wanted.then((lock) => lock?.release()) };
    const mine = awake;
    const lock = await wanted;
    if (awake !== mine) return;
    sleepy = lock === null;
    if (lock === null) awake = null;
    lock?.addEventListener("release", () => {
      if (awake !== mine) return;
      awake = null;
      setTimeout(() => {
        if (view.now().stage === "on") void stayAwake();
      }, againMs[1]);
    });
    draw();
  }

  function letSleep() {
    void awake?.release();
    awake = null;
    clearTimeout(dimming);
    page.classList.remove("dc-dim");
  }

  function brighten() {
    clearTimeout(dimming);
    page.classList.remove("dc-dim");
    const now = view.now();
    if (now.stage !== "on" || now.id !== "robot" || now.jarvis) return;
    dimming = setTimeout(() => page.classList.add("dc-dim"), dimAfterMs);
  }

  /** @param {CanvasRenderingContext2D} on */
  function outline(on) {
    const camera = view.camera();
    if (camera === null) return;
    const frame = camera.frame();
    const eye = eyeNow();
    const plan = planOf(frame, eye, limits.pictureWide);
    const dragged = drag === null ? null : boxBetween(plan, frame, drag.from, drag.to);
    on.strokeStyle = "#5fd4f4";
    on.lineWidth = 2;
    for (const box of [...eye.boxes, ...(dragged === null ? [] : [dragged])]) {
      const part = hiddenPart(plan, frame, box);
      if (part !== null) on.strokeRect(...part);
    }
  }

  async function preview() {
    previews += 1;
    const mine = previews;
    const never = new AbortController();
    while (mine === previews && view.now().stage === "set") {
      const camera = view.camera();
      if (camera === null) return;
      if (await camera.fresh(never.signal, stuckMs)) {
        if (mine !== previews || view.now().stage !== "set") return;
        drawEye(context, camera.image, camera.frame(), eyeNow(), limits.pictureWide);
        outline(context);
      }
      await rest(previewMs);
    }
  }

  async function turnOn() {
    if (starting) return;
    if (document.hidden) {
      wasOpen = true;
      return;
    }
    const cant = cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function");
    if (cant !== "") {
      said = cant;
      return draw();
    }
    starting = true;
    doubted = false;
    said = "";
    draw();
    let trouble = null;
    do trouble = await view.open(eyeNow().lens, idNow() === "robot");
    while (trouble === null && pick !== "other" && !document.hidden && !fits());
    starting = false;
    if (view.now().stage !== "set") return;
    said = trouble === null ? "" : wordsFor(trouble);
    drawLenses();
    draw();
    if (view.camera() !== null) void preview();
  }

  /** @param {keyof typeof picks} which */
  function choose(which) {
    pick = which;
    said = "";
    doubted = false;
    if (which === "other" || (view.camera() !== null && !fits())) view.shut();
    draw();
    if (which === "other") nameBox.focus();
    if (which !== "other" && view.camera() === null) void turnOn();
  }

  function goOn() {
    const wrong = pick === null ? pickSays : nameTrouble(nameNow());
    if (wrong !== "") {
      said = wrong;
      return draw();
    }
    const camera = view.camera();
    if (camera === null || !fits()) return void turnOn();
    if (!linesUp(eyeNow(), camera.frame())) {
      if (!doubted) {
        doubted = true;
        said = unlinedSays;
        return draw();
      }
      setEye({ seen: camera.frame() });
    }
    kept.name = nameNow();
    setEye({});
    previews += 1;
    said = "";
    view.set(eyeNow(), camera.frame().lens);
    view.start(nameNow());
  }

  /** @param {PointerEvent} event */
  function spotAt(event) {
    const box = picture.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * picture.width, y: ((event.clientY - box.top) / box.height) * picture.height };
  }

  const named = /^(robot|room)$/.exec(new URLSearchParams(window.location.search).get("as") ?? "")?.[1] ?? eyeIdOf(kept.name);
  if (named === "robot" || named === "room") pick = named;
  else if (named !== "") {
    pick = "other";
    nameBox.value = kept.name;
  }

  picks.robot.addEventListener("click", () => choose("robot"));
  picks.room.addEventListener("click", () => choose("room"));
  picks.other.addEventListener("click", () => choose("other"));
  nameBox.addEventListener("input", () => {
    said = "";
    draw();
  });
  go.addEventListener("click", goOn);
  zoom.addEventListener("input", () => setEye({ zoom: Number(zoom.value) }));
  byId("dc-turn").addEventListener("click", () => setEye({ turn: /** @type {Turn} */ ((eyeNow().turn + 90) % 360) }));
  byId("dc-box-last").addEventListener("click", () => setEye({ boxes: eyeNow().boxes.slice(0, -1) }));
  byId("dc-box-all").addEventListener("click", () => setEye({ boxes: [] }));
  lens.addEventListener("change", () => {
    setEye({ lens: lens.value });
    view.shut();
    void turnOn();
  });
  picture.addEventListener("pointerdown", (event) => {
    if (view.now().stage !== "set" || idNow() === "robot" || view.camera() === null) return;
    picture.setPointerCapture(event.pointerId);
    drag = { from: spotAt(event), to: spotAt(event) };
  });
  picture.addEventListener("pointermove", (event) => {
    if (drag !== null) drag.to = spotAt(event);
  });
  picture.addEventListener("pointercancel", () => {
    drag = null;
  });
  picture.addEventListener("pointerup", (event) => {
    const camera = view.camera();
    if (drag === null) return;
    const { from } = drag;
    drag = null;
    if (camera === null) return;
    const frame = camera.frame();
    const box = boxBetween(planOf(frame, eyeNow(), limits.pictureWide), frame, from, spotAt(event));
    if (box === null) return;
    said = "";
    if (eyeNow().boxes.length >= mostBoxes) {
      said = `That's ${mostBoxes} hidden already, the most there can be. Drag one bigger box instead.`;
      return draw();
    }
    setEye({ boxes: [...eyeNow().boxes, box] });
  });
  byId("dc-stop").addEventListener("click", () => {
    said = stoppedSays;
    view.stop();
  });
  byId("dc-again").addEventListener("click", () => view.start(view.now().name));
  byId("dc-change").addEventListener("click", () => {
    view.back();
    if (view.camera() === null) void turnOn();
    else {
      drawLenses();
      void preview();
    }
  });
  document.addEventListener("pointerdown", () => {
    waking = page.classList.contains("dc-dim");
    brighten();
  }, true);
  document.addEventListener("click", (event) => {
    const swallow = waking && event.target !== byId("dc-stop");
    waking = false;
    if (!swallow) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      wasOpen = view.now().stage === "set" && view.camera() !== null;
      view.hide();
      return;
    }
    awake = null;
    if (view.now().stage === "on") void stayAwake();
    else if (wasOpen) void turnOn();
    view.wake();
  });
  window.addEventListener("online", () => view.wake());
  navigator.mediaDevices?.addEventListener?.("devicechange", () => view.wake());
  window.addEventListener("pagehide", () => view.hide());
  globalThis.screen?.orientation?.addEventListener?.("change", () => view.wake());
  navigator.permissions?.query({ name: /** @type {PermissionName} */ ("camera") }).then((state) => {
    state.addEventListener("change", () => {
      if (state.state !== "granted") return;
      if (view.now().stage === "set" && said === troubleSays.refused) void turnOn();
      view.wake();
    });
  }, () => undefined);
  draw();
}

if (globalThis.document?.getElementById("dc-page") != null) startPage();
