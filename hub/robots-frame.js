// @ts-check

export const framePage = "robots-wall.html";
export const livePath = "/api/robots/drive/live";
export const againMs = 1_000;
export const againMost = 15_000;
export const movingMs = 60_000;
export const putAwayMs = 20_000;
export const loadMost = 45_000;
export const fadeMs = 220;
export const mostLine = 4_096;
export const padRest = 0.08;
/** @type {readonly [number, string][]} */
export const fonts = [[600, "fonts/chakra-petch-latin-600-normal.woff2"], [700, "fonts/chakra-petch-latin-700-normal.woff2"]];

/** @typedef {{ axes: readonly number[], buttons: readonly { pressed: boolean, value: number }[], mapping?: string, connected?: boolean }} PadLike */
/** @typedef {{ s: number[], a: number }} Pushed */
/**
 * @typedef {{
 *   doc: Pick<Document, "createElement">, win: Pick<Window, "addEventListener" | "requestAnimationFrame" | "cancelAnimationFrame" | "devicePixelRatio">,
 *   before: HTMLElement, fetch: (address: string, init?: RequestInit) => Promise<Response>,
 *   pads?: () => readonly (PadLike | null)[], now: () => number, wait: (run: () => void, ms: number) => any, unwait: (timer: any) => void, again: () => void, busy?: () => boolean,
 * }} FrameParts
 */

/** @param {number} value @returns {number} */
const rested = (value) => (Math.abs(value) < padRest ? 0 : Math.max(-1, Math.min(1, value)));

/** @param {PadLike} pad @returns {number[]} */
export function sticksOf(pad) {
  const axis = (/** @type {number} */ at) => rested(Number(pad.axes[at] ?? 0));
  const button = (/** @type {number} */ at) => Math.max(0, rested(Number(pad.buttons[at]?.value ?? 0)));
  return [axis(0), 0 - axis(1), axis(2), 0 - axis(3), button(6), button(7)];
}

/** @param {() => readonly (PadLike | null)[]} pads */
export function createPadReader(pads) {
  let count = 0;
  let held = false;
  /** @returns {Pushed | null} */
  return () => {
    const pad = pads().find((one) => one !== null && one.connected !== false && one.mapping === "standard") ?? null;
    if (pad === null) return null;
    const pressed = pad.buttons[0]?.pressed === true;
    if (pressed && !held) count++;
    held = pressed;
    return { s: sticksOf(pad), a: count };
  };
}

/** @param {string} text @returns {{ messages: unknown[], left: string }} */
export function messagesIn(text) {
  const parts = text.split("\n\n");
  const left = parts.pop() ?? "";
  const messages = [];
  for (const part of parts) {
    if (!part.startsWith("data: ")) continue;
    try {
      messages.push(JSON.parse(part.slice(6)));
    } catch {
      continue;
    }
  }
  return { messages, left: left.length > mostLine * 16 ? "" : left };
}

/** @param {() => boolean} busy */
export function createSticksGate(busy) {
  /** @type {Map<boolean, { heard: number, skipped: number }>} */
  const counts = new Map();
  /** @param {any} message */
  return (message) => {
    if (typeof message !== "object" || message === null || !Array.isArray(message.s) || typeof message.a !== "number") return message;
    const from = message.own === true;
    const was = counts.get(from) ?? { heard: message.a, skipped: 0 };
    const held = busy();
    const skipped = message.a < was.heard ? 0 : was.skipped + (held ? message.a - was.heard : 0);
    counts.set(from, { heard: message.a, skipped });
    return { ...message, ...(held ? { s: message.s.map(() => 0) } : {}), a: message.a - skipped };
  };
}

/** @param {FrameParts} parts */
export function createRobotsFrame(parts) {
  /** @type {HTMLIFrameElement | null} */
  let frame = null;
  /** @type {"loading" | "ready" | "cant"} */
  let state = "loading";
  /** @type {object | null} */
  let shown = null;
  /** @type {object | null} */
  let past = null;
  let pastA = 1;
  let up = false;
  let leaving = false;
  let scale = 0;
  /** @type {any} */
  let away = null;
  /** @type {any} */
  let late = null;
  /** @type {{ yaw: number, pitch: number, zoom: number, still: boolean } | null} */
  let turned = null;
  /** @type {AbortController | null} */
  let live = null;
  let padFrame = 0;
  /** @type {Pushed | null} */
  let own = null;
  let ownMovedAt = -Infinity;
  /** @type {(() => void) | null} */
  let sayMoving = null;
  /** @type {Record<string, string>} */
  const pace = {};

  /** @param {object} message */
  const tell = (message) => frame?.contentWindow?.postMessage(message, "*");
  const gate = createSticksGate(() => parts.busy?.() === true);

  const sized = () => {
    if (frame === null) return;
    const box = frame.getBoundingClientRect();
    const next = Math.round((box.width / Math.max(1, frame.offsetWidth)) * parts.win.devicePixelRatio * 100) / 100;
    if (next > 0 && next !== scale) tell({ kind: "size", scale: (scale = next) });
  };

  const sendFonts = async () => {
    for (const [weight, file] of fonts) {
      try {
        const got = await parts.fetch(file);
        if (got.ok) tell({ kind: "font", weight, file: await got.arrayBuffer() });
      } catch {
        return;
      }
    }
  };

  const driving = (/** @type {object | null} */ draw) => /** @type {Record<string, any> | null} */ (draw)?.look === "drive";

  const cant = () => {
    state = "cant";
    if (late !== null) parts.unwait(late);
    late = null;
    stopLive();
    if (frame !== null) frame.hidden = true;
    parts.again();
  };

  /** @param {MessageEvent} event */
  const hear = (event) => {
    if (frame === null || event.source !== frame.contentWindow || typeof event.data !== "object" || event.data === null) return;
    const message = /** @type {Record<string, unknown>} */ (event.data);
    if (message.kind === "ready") {
      state = "ready";
      if (late !== null) parts.unwait(late);
      late = null;
      scale = 0;
      sized();
      void sendFonts();
      if (up && shown !== null) tell({ kind: "show", draw: shown });
      if (turned !== null) tell({ kind: "turn", ...turned });
      if (up && driving(shown)) startLive();
      parts.again();
    } else if (message.kind === "cant") cant();
    else if (message.kind === "pace" && typeof message.fps === "number" && typeof message.detail === "number") {
      frame.dataset.fps = pace.fps = String(message.fps);
      frame.dataset.detail = pace.detail = String(message.detail);
    }
  };
  parts.win.addEventListener("message", /** @type {EventListener} */ (hear));

  const make = () => {
    if (frame !== null) return;
    const made = parts.doc.createElement("iframe");
    made.setAttribute("sandbox", "allow-scripts");
    made.setAttribute("allow", "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; gamepad 'none'");
    made.setAttribute("referrerpolicy", "no-referrer");
    made.setAttribute("aria-hidden", "true");
    made.tabIndex = -1;
    made.title = "Robots, moving";
    made.src = framePage;
    Object.assign(made.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", border: "0", pointerEvents: "none", background: "transparent", colorScheme: "normal", opacity: "0" });
    state = "loading";
    frame = made;
    parts.before.before(made);
    if (late !== null) parts.unwait(late);
    late = parts.wait(() => (state === "loading" && frame === made ? cant() : undefined), loadMost);
  };

  const readPad = createPadReader(parts.pads ?? (() => []));
  const watchPad = () => {
    padFrame = 0;
    if (live === null) return;
    const seen = readPad();
    if (seen !== null) {
      const before = own;
      const moved = seen.s.some((one) => one !== 0) || (before !== null && (seen.a !== before.a || seen.s.some((one, at) => one !== before.s[at])));
      if (moved) {
        ownMovedAt = parts.now();
        sayMoving?.();
      }
      if (moved || before === null) tell({ kind: "live", message: gate({ ...seen, own: true }) });
      own = seen;
    }
    padFrame = parts.win.requestAnimationFrame(watchPad);
  };

  /** @param {AbortController} mine */
  const follow = async (mine) => {
    let wait = againMs;
    while (live === mine) {
      const cut = new AbortController();
      const stop = () => cut.abort();
      mine.signal.addEventListener("abort", stop);
      const startedAt = parts.now();
      const moving = startedAt - ownMovedAt < movingMs;
      let early = false;
      const refresh = parts.pads === undefined || !moving ? null : parts.wait(() => (parts.now() - ownMovedAt < movingMs ? cut.abort() : (sayMoving = nowMoving)), movingMs);
      const nowMoving = () => {
        sayMoving = null;
        early = true;
        cut.abort();
      };
      sayMoving = moving ? null : nowMoving;
      try {
        const got = await parts.fetch(`${livePath}${moving ? "?moving=yes" : ""}`, { signal: cut.signal, cache: "no-store" });
        if (got.ok && got.body !== null) {
          const reader = got.body.getReader();
          const words = new TextDecoder();
          let left = "";
          for (;;) {
            const { done, value } = await reader.read();
            if (done || live !== mine) break;
            wait = againMs;
            const read = messagesIn(left + words.decode(value, { stream: true }));
            left = read.left;
            for (const message of read.messages) tell({ kind: "live", message: gate(message) });
          }
        }
      } catch {
        if (live !== mine) return;
      } finally {
        sayMoving = null;
        mine.signal.removeEventListener("abort", stop);
        if (refresh !== null) parts.unwait(refresh);
      }
      if (live !== mine) return;
      if (cut.signal.aborted && (early || parts.now() - startedAt >= movingMs)) continue;
      await new Promise((resolve) => parts.wait(() => resolve(undefined), wait));
      wait = Math.min(againMost, wait * 2);
    }
  };

  const startLive = () => {
    if (live !== null) return;
    live = new AbortController();
    own = null;
    ownMovedAt = -Infinity;
    void follow(live);
    if (parts.pads !== undefined && padFrame === 0) padFrame = parts.win.requestAnimationFrame(watchPad);
  };
  const stopLive = () => {
    live?.abort();
    live = null;
    if (padFrame !== 0) parts.win.cancelAnimationFrame(padFrame);
    padFrame = 0;
  };

  const hide = () => {
    leaving = false;
    up = false;
    shown = null;
    stopLive();
    if (frame === null) return;
    frame.hidden = true;
    tell({ kind: "rest" });
    if (away !== null) parts.unwait(away);
    away = parts.wait(() => {
      if (up || frame === null) return;
      frame.remove();
      frame = null;
      state = "loading";
    }, putAwayMs);
  };

  return {
    /** @param {Record<string, any>} draw @param {number} a @returns {"loading" | "ready" | "cant"} */
    show(draw, a) {
      if (draw === past) {
        const going = a < 1 && a <= pastA;
        pastA = a;
        if (going) return state;
        past = null;
      }
      leaving = false;
      if (state === "cant" && frame !== null) return state;
      make();
      const box = /** @type {HTMLIFrameElement} */ (frame);
      if (away !== null) parts.unwait(away);
      away = null;
      box.hidden = false;
      box.style.transition = "none";
      box.style.opacity = state === "ready" ? String(Math.max(0, Math.min(1, a))) : "0";
      up = true;
      if (shown !== draw) {
        if (shown !== null) [past, pastA] = [shown, 1];
        shown = draw;
        if (state === "ready") tell({ kind: "show", draw });
      }
      if (state === "ready") sized();
      if (draw.look !== "drive") stopLive();
      else if (state === "ready") startLive();
      return state;
    },
    left() {
      if (!up || leaving) return;
      leaving = true;
      [past, pastA] = [shown, 1];
      stopLive();
      if (frame !== null) Object.assign(frame.style, { transition: `opacity ${fadeMs}ms`, opacity: "0" });
      parts.wait(() => (leaving ? hide() : undefined), fadeMs + 40);
    },
    /** @param {{ yaw: number, pitch: number, zoom: number }} next @param {boolean} still */
    turn(next, still) {
      if (turned !== null && turned.yaw === next.yaw && turned.pitch === next.pitch && turned.zoom === next.zoom && turned.still === still) return;
      turned = { ...next, still };
      if (state === "ready") tell({ kind: "turn", ...turned });
    },
    hide,
    state: () => state,
    driving: () => live !== null,
    pace: () => ({ ...pace }),
  };
}

/** @type {ReturnType<typeof createRobotsFrame> | null} */
let one = null;

/** @returns {ReturnType<typeof createRobotsFrame> | null} */
export function robotsFrame() {
  if (one !== null || typeof document === "undefined") return one;
  const before = document.getElementById("look-frame");
  if (before === null) return null;
  const pads = typeof navigator !== "undefined" && typeof navigator.getGamepads === "function" ? () => /** @type {(PadLike | null)[]} */ ([...navigator.getGamepads()]) : undefined;
  one = createRobotsFrame({ doc: document, win: window, before, fetch: (address, init) => fetch(address, init), pads, now: () => performance.now(), wait: (run, ms) => setTimeout(run, ms), unwait: (timer) => clearTimeout(timer), again: () => ask?.(), busy: () => busy() });
  return one;
}

/** @type {(() => void) | null} */
let ask = null;

/** @param {() => void} run */
export function whenItChanges(run) {
  ask = run;
}

/** @type {() => boolean} */
let busy = () => false;

/** @param {() => boolean} is */
export function sticksRestWhile(is) {
  busy = is;
}

/** @returns {boolean} */
export const robotDriven = () => one?.driving() === true;
