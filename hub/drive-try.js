// @ts-check
import { buttons, clamp, readLook, times } from "./drive-shared.js";
import { createSticks, kindNames, unknownPad } from "./drive-sticks.js";

/**
 * @typedef {import("./drive-shared.js").Look} Look
 * @typedef {import("./drive-shared.js").SticksKind} Kind
 * @typedef {import("./drive-sticks.js").Held} Held
 * @typedef {{ x: number, y: number, turn: number }} At
 * @typedef {"unread" | "read" | "off" | "login" | "locked" | "lost"} HubSays
 * @typedef {{ held: Held | null, far: boolean }} Seen
 */

export const doesRows = Object.freeze(/** @type {const} */ (["go", "drive", "slide", "spin", "swap", "slower", "faster", "menu", "leave"]));
export const doesNames = Object.freeze({ go: "Hold to drive", drive: "Forwards and back", slide: "Lean, or slide", spin: "Turn", swap: "Next view", slower: "Slower", faster: "Faster", menu: "Menu", leave: "Leave" });
/** @type {Readonly<Record<Kind, Partial<Record<(typeof doesRows)[number], string>>>>} */
export const doesHow = Object.freeze({
  nunchuk: { go: "Z", drive: "push it, pull it", slide: "lean it", spin: "thumb stick", swap: "tap C", slower: "C held, stick down", faster: "C held, stick up", menu: "hold C for a second" },
  pad: { go: "right trigger", drive: "left stick", slide: "left stick", spin: "right stick", swap: "Y", slower: "LB", faster: "RB", menu: "Menu", leave: "B" },
  controller: { go: "A held", drive: "joystick", spin: "joystick", swap: "X", menu: "Y", leave: "B" },
  handheld: { go: "L or R", drive: "Circle Pad", slide: "Circle Pad", spin: "D-pad, or tilt", swap: "X", slower: "bottom screen", faster: "bottom screen", menu: "Start", leave: "B" },
  keys: { go: "Space", drive: "W, S", slide: "Q, E", spin: "A, D", swap: "V", slower: "-", faster: "=", menu: "M", leave: "Esc" },
  touch: { go: "thumb on the left stick", drive: "left stick", slide: "left stick", spin: "right stick" },
  tilt: { go: "thumb on the left stick", drive: "tilt it", slide: "tilt it", spin: "right stick" },
});
const using = Object.freeze({ nunchuk: "You're holding a Nunchuk", controller: "You're holding your own controller", handheld: "You're holding a handheld", keys: "You're using the keyboard", touch: "You're using the sticks on the screen", tilt: "You're tilting this phone" });

/** @param {Held} held @returns {boolean} */
export const doing = (held) => held.go || held.buttons !== 0 || Math.abs(held.drive) + Math.abs(held.slide) + Math.abs(held.spin) > 0;

/**
 * @param {Held | null} here
 * @param {Look | null} look
 * @returns {Seen}
 */
export function heldNow(here, look) {
  const far = look?.on === true && look.driver !== null && ["nunchuk", "controller", "handheld"].includes(look.driver.kind) ? look.driver : null;
  if (far === null || (here !== null && doing(here))) return { held: here, far: false };
  return { held: { kind: far.kind, name: far.name, go: far.go, drive: far.drive, slide: far.slide, spin: far.spin, buttons: 0 }, far: true };
}

/** @param {Held} held @param {boolean} far @returns {string} */
function whoWords(held, far) {
  if (held.kind === "pad") return `You're holding ${held.name === kindNames.pad ? "a game controller" : `${/^[AEIOUX]/.test(held.name) ? "an" : "a"} ${held.name}`}`;
  return `${using[held.kind]}${far ? ", over the Wi-Fi" : held.kind === "nunchuk" ? ", plugged into this device" : ""}`;
}

/**
 * @param {Seen} seen
 * @param {readonly { kind: Kind, name: string }[]} there
 * @param {{ awake: boolean, menu: boolean }} page
 * @returns {{ who: string, hint: string }}
 */
export function wordsFor({ held, far }, there, { awake, menu }) {
  if (!awake) return { who: "This page isn't in front", hint: "Tap or click it, and what you're holding counts again." };
  const pads = there.filter((one) => one.kind === "pad" || one.kind === "nunchuk");
  if (pads.some((one) => one.name === unknownPad) && (held === null || !doing(held))) return { who: "There's a controller here this browser doesn't know", hint: "Its buttons can't be told apart, so it isn't used. Try it in Chrome, or on another device." };
  if (held !== null) {
    const who = whoWords(held, far);
    const how = doesHow[held.kind].go ?? "";
    if (far && !menu) return { who, hint: "Drive mode's on, so holding it to go moves the robot." };
    if (held.go) return { who, hint: "It's going. Let go and it stops." };
    return { who, hint: `Hold to drive: ${how}. This page only shows what gets through: no menu opens here, and the real robot stays still.` };
  }
  if (pads.length > 0) return { who: `${pads.map((one) => one.name).join(" and ")}: joined`, hint: "Move it, or press something on it." };
  const other = there.some((one) => one.kind === "touch") ? "put a thumb on the left stick" : "press a key: Space, then W, A, S or D";
  return { who: "Nothing's being held yet", hint: `Press and let go of a button on a controller, or ${other}. A browser only shows a controller once you've pressed something on it.` };
}

/**
 * @param {HubSays} says
 * @param {Look | null} look
 * @returns {string}
 */
export function hubWords(says, look) {
  if (says === "off") return "Drive mode is switched off on the hub, so only what's joined to this device shows here.";
  if (says === "login") return "You're not logged in to the hub, so only what's joined to this device shows here.";
  if (says === "locked") return "The hub is locked down, so only what's joined to this device shows here.";
  if (says === "lost") return "Can't reach the hub, so only what's joined to this device shows here.";
  if (says === "unread" || look === null) return "";
  if (!look.on) return "Drive mode is off. A Nunchuk on its own battery, your controller or a handheld shows here once it's on.";
  if (look.driver !== null) return "";
  return look.menu
    ? "A Nunchuk on its own battery shows here when it's the one that opened the menu: hold C for a second to shut it, then again to open it."
    : "A Nunchuk on its own battery shows here once it has opened the menu: hold C for a second. Nothing moves while the menu's open.";
}

/**
 * @param {At} at
 * @param {Pick<Held, "go" | "drive" | "slide" | "spin">} held
 * @param {"two" | "three"} wheels
 * @param {number} ms
 * @param {{ x: number, y: number }} room
 * @returns {At}
 */
export function moved(at, held, wheels, ms, room) {
  if (!held.go) return at;
  const spin = clamp(held.spin + (wheels === "two" ? held.slide : 0), -1, 1);
  const slide = wheels === "two" ? 0 : held.slide;
  const angle = (at.turn * Math.PI) / 180, far = (260 * ms) / 1000;
  return {
    x: clamp(at.x + (held.drive * Math.sin(angle) + slide * Math.cos(angle)) * far, -room.x, room.x),
    y: clamp(at.y + (held.drive * Math.cos(angle) - slide * Math.sin(angle)) * far, -room.y, room.y),
    turn: (at.turn + (spin * 170 * ms) / 1000 + 360) % 360,
  };
}

/**
 * @param {Held | null} held
 * @returns {{ id: string, name: string, how: string, on: boolean }[]}
 */
export function rowsFor(held) {
  if (held === null) return [];
  const how = doesHow[held.kind];
  return doesRows.filter((id) => how[id] !== undefined).map((id) => {
    const on = id === "go" ? held.go : id === "drive" || id === "slide" || id === "spin" ? held[id] !== 0 : (held.buttons & buttons[id]) !== 0;
    return { id, name: doesNames[id], how: how[id] ?? "", on };
  });
}

/**
 * @param {Held | null} held
 * @param {readonly (Gamepad | null)[]} pads
 * @returns {string}
 */
export function rawWords(held, pads) {
  const lines = [held === null ? "nothing held" : `${held.kind}: go ${held.go}, drive ${held.drive}, slide ${held.slide}, spin ${held.spin}, buttons ${held.buttons}`];
  for (const pad of pads) {
    if (pad === null) continue;
    lines.push("", `${pad.id} (${pad.mapping === "" ? "no layout known" : pad.mapping})`, `sticks ${pad.axes.map((one) => one.toFixed(2)).join("  ")}`, `buttons ${pad.buttons.map((one, i) => (one.value > 0 ? `${i}:${one.value.toFixed(2)}` : "")).filter(Boolean).join("  ") || "none"} of ${pad.buttons.length}`);
  }
  return lines.join("\n");
}

/**
 * @param {CanvasRenderingContext2D} pen
 * @param {{ wide: number, high: number, at: At, held: Held | null, wheels: "two" | "three", colours: { line: string, body: string, accent: string } }} what
 */
function draw(pen, { wide, high, at, held, wheels, colours }) {
  pen.clearRect(0, 0, wide, high);
  pen.strokeStyle = colours.line;
  pen.lineWidth = 1;
  pen.beginPath();
  for (let x = (wide / 2) % 40; x < wide; x += 40) {
    pen.moveTo(x, 0);
    pen.lineTo(x, high);
  }
  for (let y = (high / 2) % 40; y < high; y += 40) {
    pen.moveTo(0, y);
    pen.lineTo(wide, y);
  }
  pen.stroke();
  pen.save();
  pen.translate(wide / 2 + at.x, high / 2 - at.y);
  pen.rotate((at.turn * Math.PI) / 180);
  pen.fillStyle = colours.line;
  for (const degrees of wheels === "two" ? [-90, 90] : [-60, 60, 180]) {
    pen.save();
    pen.rotate((degrees * Math.PI) / 180);
    pen.fillRect(-11, -33, 22, 9);
    pen.restore();
  }
  pen.fillStyle = colours.body;
  pen.strokeStyle = held?.go === true ? colours.accent : colours.line;
  pen.lineWidth = 3;
  pen.beginPath();
  pen.arc(0, 0, 25, 0, Math.PI * 2);
  pen.fill();
  pen.stroke();
  pen.fillStyle = colours.accent;
  pen.beginPath();
  pen.arc(0, -15, 4, 0, Math.PI * 2);
  pen.fill();
  if (held !== null) {
    pen.strokeStyle = colours.accent;
    pen.globalAlpha = held.go ? 1 : 0.5;
    pen.lineWidth = 4;
    pen.lineCap = "round";
    const far = Math.hypot(held.drive, held.slide);
    if (far > 0.02) {
      const x = held.slide, y = -held.drive, end = 34 + 40 * far;
      pen.beginPath();
      pen.moveTo((x / far) * 34, (y / far) * 34);
      pen.lineTo((x / far) * end, (y / far) * end);
      pen.stroke();
    }
    if (Math.abs(held.spin) > 0.02) {
      const from = -Math.PI / 2;
      pen.beginPath();
      pen.arc(0, 0, 84, from, from + held.spin * 1.4, held.spin < 0);
      pen.stroke();
    }
  }
  pen.restore();
}

/** @param {Window & typeof globalThis} page */
export function startTry(page) {
  const find = (/** @type {string} */ id) => /** @type {HTMLElement} */ (page.document.getElementById(id));
  const mat = find("try-mat"), who = find("try-who"), hint = find("try-hint"), does = find("try-does"), hub = find("try-hub"), raw = find("try-raw");
  const canvas = /** @type {HTMLCanvasElement} */ (find("try-robot"));
  const tilt = /** @type {HTMLButtonElement} */ (find("try-tilt"));
  const pen = canvas.getContext("2d");
  const style = page.getComputedStyle(page.document.documentElement);
  const colours = { line: style.getPropertyValue("--line").trim(), body: style.getPropertyValue("--raised").trim(), accent: style.getPropertyValue("--accent").trim() };
  const sticks = createSticks({ send: () => ({ menu: false }), surface: mat }, { page });
  /** @type {At} */
  let at = { x: 0, y: 0, turn: 0 };
  /** @type {Look | null} */
  let look = null;
  /** @type {HubSays} */
  let says = "unread";
  let last = page.performance.now(), shown = "", worded = 0;

  const put = (/** @type {HTMLElement} */ where, /** @type {string} */ words) => {
    if (where.textContent !== words) where.textContent = words;
  };

  /** @param {Held | null} held */
  function showRows(held) {
    const rows = rowsFor(held);
    const key = JSON.stringify(rows);
    if (key === shown) return;
    shown = key;
    does.replaceChildren(...rows.map((row) => {
      const line = page.document.createElement("li");
      line.className = row.on ? "on" : "";
      line.dataset.does = row.id;
      for (const words of [row.name, row.how]) line.append(Object.assign(page.document.createElement("span"), { textContent: words }));
      return line;
    }));
  }

  function frame() {
    const now = page.performance.now();
    const seen = heldNow(sticks.now(), look);
    const wide = canvas.clientWidth, high = canvas.clientHeight, dense = Math.min(2, page.devicePixelRatio || 1);
    const wheels = look?.setup.wheels ?? "two";
    if (seen.held !== null) at = moved(at, seen.held, wheels, Math.min(100, now - last), { x: Math.max(0, wide / 2 - 30), y: Math.max(0, high / 2 - 30) });
    last = now;
    if (canvas.width !== Math.round(wide * dense) || canvas.height !== Math.round(high * dense)) [canvas.width, canvas.height] = [Math.round(wide * dense), Math.round(high * dense)];
    if (pen !== null) {
      pen.setTransform(dense, 0, 0, dense, 0, 0);
      draw(pen, { wide, high, at, held: seen.held, wheels, colours });
    }
    showRows(seen.held);
    if (now - worded > 100) {
      worded = now;
      const words = wordsFor(seen, sticks.there(), { awake: page.document.hasFocus(), menu: look?.menu === true });
      put(who, words.who);
      put(hint, words.hint);
      put(hub, hubWords(says, look));
      const there = sticks.there();
      tilt.hidden = !there.some((one) => one.kind === "touch" || one.kind === "tilt");
      put(tilt, there.some((one) => one.kind === "tilt") ? "Use the stick instead" : "Tilt this phone instead");
      if (raw.closest("details")?.open === true) put(raw, rawWords(seen.held, page.navigator.getGamepads?.() ?? []));
    }
    page.requestAnimationFrame(frame);
  }

  async function watch() {
    for (;;) {
      const asked = page.performance.now();
      let wait = 3000;
      if (page.document.visibilityState === "visible") {
        try {
          const reply = await page.fetch(`/api/drive/live?after=${look?.n ?? -1}`);
          look = reply.ok ? readLook(await reply.json()) : null;
          says = reply.ok ? (look === null ? "lost" : "read") : reply.status === 404 ? "off" : reply.status === 401 ? "login" : reply.status === 423 ? "locked" : "lost";
          if (look !== null) wait = Math.max(0, times.lookEveryMs - (page.performance.now() - asked));
        } catch {
          look = null;
          says = "lost";
        }
      } else wait = times.robotRestMs;
      await new Promise((done) => page.setTimeout(done, wait));
    }
  }

  tilt.addEventListener("click", async () => {
    if (sticks.there().some((one) => one.kind === "tilt")) {
      sticks.stop();
      sticks.start();
      return;
    }
    tilt.disabled = true;
    const on = await sticks.tilt();
    tilt.disabled = false;
    if (on) return;
    put(tilt, "This device has no tilt to read");
    worded = page.performance.now() + 3000;
  });
  sticks.start();
  frame();
  void watch();
}

if (typeof document !== "undefined" && document.getElementById("try-mat") !== null) startTry(window);
