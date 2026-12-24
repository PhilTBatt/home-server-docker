// @ts-check
import { aimFromTilt, aimFromTouch, aimsPerSecond, codeFrom, joinRefusedLine, meEveryMs, padLines, roundAim, seatViewFrom, shouldSend, startRefusedLine } from "./pong-pad.js";
import { centreFrom, createSeq, isReading } from "./wand.js";

/** @typedef {{ requestPermission?: () => Promise<string> }} AskingSensor */
/** @typedef {{ release: () => Promise<void> }} Lock */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

const joinSection = byId("pp-join");
const joinForm = /** @type {HTMLFormElement} */ (byId("pp-join-form"));
const codeInput = /** @type {HTMLInputElement} */ (byId("pp-code"));
const startButton = byId("pp-start");
const padSection = byId("pp-pad");
const title = byId("pp-title");
const line = byId("pp-line");
const area = byId("pp-area");
const paddle = byId("pp-paddle");
const allow = byId("pp-allow");
const centreButton = byId("pp-centre");
const leave = byId("pp-leave");
const message = byId("pp-message");

const touchHoldsMs = 3_000;

/** @type {{ playing: boolean, aim: number, sent: number | null, sentAt: number, sending: boolean, touchedAt: number, centre: import("./wand.js").Centre | null, listening: boolean, timer: number | undefined, meTimer: number | undefined, lock: Lock | null, seq: ReturnType<typeof createSeq> }} */
const pad = { playing: false, aim: 0, sent: null, sentAt: 0, sending: false, touchedAt: -Infinity, centre: null, listening: false, timer: undefined, meTimer: undefined, lock: null, seq: createSeq() };

/**
 * @param {string} text
 */
function say(text) {
  if (message.textContent !== text) message.textContent = text;
}

/**
 * @param {import("./pong-pad.js").SeatView} view
 */
function showView(view) {
  const lines = padLines(view);
  title.textContent = lines.title;
  line.textContent = lines.line;
}

/**
 * @param {number} aim
 */
function showAim(aim) {
  paddle.style.setProperty("--y", String(aim));
  area.setAttribute("aria-valuenow", String(roundAim(aim)));
}

function screenAngle() {
  return typeof screen !== "undefined" && screen.orientation !== undefined ? screen.orientation.angle : 0;
}

/**
 * @param {DeviceOrientationEvent} event
 */
function onTilt(event) {
  const reading = { alpha: event.alpha, beta: event.beta, gamma: event.gamma };
  if (!isReading(reading) || performance.now() - pad.touchedAt < touchHoldsMs) return;
  const angle = screenAngle();
  if (pad.centre === null) pad.centre = centreFrom(reading, angle);
  pad.aim = aimFromTilt(reading, pad.centre, angle);
  showAim(pad.aim);
}

/**
 * @param {PointerEvent} event
 */
function onTouch(event) {
  const box = area.getBoundingClientRect();
  pad.touchedAt = performance.now();
  pad.aim = aimFromTouch(event.clientY, box.top, box.height);
  showAim(pad.aim);
}

function startTilt() {
  if (pad.listening || !window.isSecureContext || typeof DeviceOrientationEvent === "undefined") return;
  pad.listening = true;
  window.addEventListener("deviceorientation", onTilt);
}

function stopTilt() {
  if (!pad.listening) return;
  pad.listening = false;
  window.removeEventListener("deviceorientation", onTilt);
}

async function allowTilt() {
  const orientation = /** @type {AskingSensor | undefined} */ (/** @type {unknown} */ (globalThis.DeviceOrientationEvent));
  try {
    const answer = await (orientation?.requestPermission?.() ?? Promise.resolve("granted"));
    if (answer !== "granted") {
      say("The phone said no to its tilt: slide a finger on the pad instead.");
      return;
    }
    allow.hidden = true;
    startTilt();
  } catch {
    say("Couldn't ask the phone for its tilt: slide a finger on the pad instead.");
  }
}

async function keepAwake() {
  const wake = /** @type {{ request?: (kind: string) => Promise<Lock> } | undefined} */ (/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (navigator)).wakeLock);
  if (pad.lock !== null || typeof wake?.request !== "function") return;
  try {
    pad.lock = await wake.request("screen");
  } catch {
    pad.lock = null;
  }
}

function letSleep() {
  const lock = pad.lock;
  pad.lock = null;
  if (lock !== null) void lock.release().catch(() => undefined);
}

/**
 * @param {string} text
 */
function ended(text) {
  pad.playing = false;
  clearInterval(pad.timer);
  clearInterval(pad.meTimer);
  stopTilt();
  letSleep();
  padSection.hidden = true;
  joinSection.hidden = false;
  say(text);
}

async function sendAim() {
  if (!pad.playing || pad.sending || document.hidden) return;
  const now = performance.now();
  if (!shouldSend(pad.sent, pad.aim, now - pad.sentAt)) return;
  pad.sending = true;
  const aim = roundAim(pad.aim);
  try {
    const response = await fetch("/api/games/pong/aim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seq: pad.seq.next(Date.now()), y: aim }), cache: "no-store" });
    if (response.status === 401) return ended("The game has ended. Look at the wall for the score.");
    if (response.ok) {
      pad.sent = aim;
      pad.sentAt = now;
      const view = seatViewFrom(await response.json());
      if (view !== null) showView(view);
    }
  } catch {
    say("Couldn't reach the hub: trying again...");
  } finally {
    pad.sending = false;
  }
}

async function readMe() {
  try {
    const response = await fetch("/api/games/pong/me", { cache: "no-store" });
    if (response.status === 401) return "out";
    if (response.status === 404) return "off";
    if (!response.ok) return "failed";
    return seatViewFrom(await response.json()) ?? "failed";
  } catch {
    return "failed";
  }
}

async function checkMe() {
  if (!pad.playing || document.hidden) return;
  const seen = await readMe();
  if (seen === "out") return ended("The game has ended. Look at the wall for the score.");
  if (typeof seen === "object") {
    showView(seen);
    say("");
  }
}

/**
 * @param {import("./pong-pad.js").SeatView} view
 */
function enterPad(view) {
  pad.playing = true;
  pad.sent = null;
  pad.centre = null;
  joinSection.hidden = true;
  padSection.hidden = false;
  showView(view);
  showAim(pad.aim);
  say("");
  const orientation = /** @type {AskingSensor | undefined} */ (/** @type {unknown} */ (globalThis.DeviceOrientationEvent));
  if (!window.isSecureContext || typeof DeviceOrientationEvent === "undefined") say("This phone doesn't share its tilt here: slide a finger on the pad to move.");
  else if (typeof orientation?.requestPermission === "function") allow.hidden = false;
  else startTilt();
  void keepAwake();
  clearInterval(pad.timer);
  clearInterval(pad.meTimer);
  pad.timer = setInterval(() => void sendAim(), 1000 / aimsPerSecond);
  pad.meTimer = setInterval(() => void checkMe(), meEveryMs);
}

/**
 * @param {string} code
 */
async function join(code) {
  say("Joining...");
  try {
    const response = await fetch("/api/games/pong/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }), cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) return say(joinRefusedLine(response.status, body));
    const seen = await readMe();
    if (typeof seen === "object") enterPad(seen);
    else say("Joined, but couldn't read the game: reload the page.");
  } catch {
    say(joinRefusedLine(0, null));
  }
}

async function start() {
  say("Starting a game...");
  try {
    const response = await fetch("/api/games/pong", { method: "POST", cache: "no-store" });
    if (!response.ok) return say(startRefusedLine(response.status));
    const body = await response.json();
    const code = typeof body?.code === "string" ? codeFrom(body.code) : null;
    if (code === null) return say(startRefusedLine(0));
    await join(code);
  } catch {
    say(startRefusedLine(0));
  }
}

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = codeFrom(codeInput.value);
  if (code === null) return say("The code is the 6 digits on the wall.");
  void join(code);
});
startButton.addEventListener("click", () => void start());
allow.addEventListener("click", () => void allowTilt());
centreButton.addEventListener("click", () => {
  pad.centre = null;
  pad.touchedAt = -Infinity;
  say("Centred: hold the phone as you like and tilt from there.");
});
leave.addEventListener("click", async () => {
  try {
    await fetch("/api/games/pong/leave", { method: "POST", cache: "no-store" });
  } catch {
    say("Couldn't reach the hub.");
  }
  ended("You left the game.");
});
area.addEventListener("pointerdown", (event) => {
  area.setPointerCapture(event.pointerId);
  onTouch(event);
});
area.addEventListener("pointermove", (event) => {
  if (event.buttons !== 0 || event.pointerType === "touch") onTouch(event);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopTilt();
    letSleep();
  } else if (pad.playing) {
    if (allow.hidden) startTilt();
    void keepAwake();
  }
});

const first = await readMe();
if (first === "off") {
  joinSection.hidden = true;
  say("Games are switched off on the hub.");
} else if (typeof first === "object") enterPad(first);
else {
  joinSection.hidden = false;
  say("");
}
