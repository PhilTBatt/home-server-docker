// @ts-check

import { handPixels } from "./hands-crop.js";
import { drawScene, ground } from "./hands-draw.js";
import { createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { cameraFrame } from "./hands-follow.js";
import { glyphFrame } from "./hands-glyph.js";
import { brightnessEveryMs, brightnessOf, cameraChoices, cameraLostWords, cameraStore, cameraWanted, cameraWords, cantStartWords, createRate, darkBelow, eased, featureGate, hiddenWords, isPhone, pickedCamera, pictureStore, problemFor, readyWords, sampleHigh, sampleWide, stateWords, statsWords, statusOff, statusOn, statusStarting, trackerStoppedWords, trackerWords, whyOf } from "./hands-page.js";
import { createPractice, mergeTuned, readStored, storeText, tunedKeys, tunedLines, tuningStore } from "./hands-practice.js";
import { createSender, createSignals, gesturePath, noteWords } from "./hands-send.js";

/**
 * @typedef {import("./hands-follow.js").Seen} Seen
 * @typedef {{ hands: Seen[], ms: number, jobs: number, following: number }} Tracked
 * @typedef {{ where: "worker" | "page", delegate: "GPU" | "CPU", track: (video: HTMLVideoElement, now: number) => Promise<Tracked | null>, expect: (hand: number) => void, stop: () => void }} Tracker
 * @typedef {{ startTracker: (options: { expectHand?: number }) => Promise<Tracker> }} TrackerModule
 * @typedef {import("./hands-practice.js").Tuned} Tuned
 * @typedef {import("./hands-practice.js").Defaults} Defaults
 */

const trackerFile = "./dist/hands-tracker.js";

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

const status = byId("hn-status");
const message = byId("hn-message");
const all = byId("hn-all");
const startButton = /** @type {HTMLButtonElement} */ (byId("hn-start"));
const stopButton = /** @type {HTMLButtonElement} */ (byId("hn-stop"));
const cameraPick = /** @type {HTMLSelectElement} */ (byId("hn-camera"));
const pictureTick = /** @type {HTMLInputElement} */ (byId("hn-picture"));
const stage = byId("hn-stage");
const video = /** @type {HTMLVideoElement} */ (byId("hn-video"));
const canvas = /** @type {HTMLCanvasElement} */ (byId("hn-canvas"));
const stateLine = byId("hn-state");
const statsLine = byId("hn-stats");
const wandLine = byId("hn-wand");
const lesson = byId("hn-lesson");
const glyph = /** @type {HTMLCanvasElement} */ (byId("hn-glyph"));
const stepCount = byId("hn-step-count");
const stepLine = byId("hn-step");
const hintLine = byId("hn-hint");
const practiseButton = /** @type {HTMLButtonElement} */ (byId("hn-practise"));
const skipButton = /** @type {HTMLButtonElement} */ (byId("hn-skip"));
const endButton = /** @type {HTMLButtonElement} */ (byId("hn-end"));
const tunedList = byId("hn-tuned");
const resetButton = /** @type {HTMLButtonElement} */ (byId("hn-reset"));

/** @type {Defaults} */
const defaults = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
const engine = createHandEngine();
const signals = createSignals();
const practice = createPractice({ measure: (hand, aspect) => measureHand(hand, aspect, handTuning.depth), defaults });
const rate = createRate();
const sample = document.createElement("canvas");
sample.width = sampleWide;
sample.height = sampleHigh;

/** @type {ReturnType<typeof createSender> | null} */
let sender = null;
/** @type {MediaStream | null} */
let stream = null;
/** @type {Tracker | null} */
let tracker = null;
/** @type {Tuned | null} */
let tuned = null;
let running = false;
let handsOn = false;
let run = 0;
let dark = false;
let lastLook = -Infinity;
let lastHand = 0;
let msEased = 0;
let pixelsEased = 0;
let glyphTimer = 0;

/**
 * @param {string} key
 * @returns {string | null}
 */
function stored(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string | null} value
 */
function store(key, value) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

/**
 * @param {string} path
 * @param {Record<string, unknown>} body
 * @returns {Promise<number | { status: number, kept: boolean }>}
 */
async function postJson(path, body) {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    if (path !== gesturePath || !response.ok) return response.status;
    /** @type {unknown} */
    const answer = await response.json().catch(() => null);
    return { status: response.status, kept: !(typeof answer === "object" && answer !== null && "kept" in answer && answer.kept === false) };
  } catch {
    return 0;
  }
}

/**
 * @param {string} words
 */
function say(words) {
  message.textContent = words;
}

function showTuned() {
  const lines = tuned === null ? [] : tunedLines(tuned, defaults, video.videoHeight);
  tunedList.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    }),
  );
  resetButton.hidden = tuned === null || lines.length === 0;
}

/**
 * @param {Tuned | null} next
 * @param {boolean} keep
 */
function applyTuned(next, keep) {
  tuned = next;
  engine.tune(Object.fromEntries(tunedKeys.map((key) => [key, /** @type {Record<string, number>} */ (defaults)[key]])));
  if (next !== null) engine.tune(next.tuning);
  tracker?.expect(next === null ? 0 : next.span * video.videoHeight);
  if (keep) store(tuningStore, next === null ? null : storeText(next));
  showTuned();
}

function showPractice() {
  const view = practice.view();
  skipButton.hidden = !view.on;
  endButton.hidden = !view.on;
  practiseButton.hidden = view.on;
  practiseButton.disabled = !running;
  practiseButton.textContent = view.done ? "Practise again" : "Start practice";
  stepCount.textContent = view.on ? `Move ${view.index + 1} of ${view.count}${view.id === "corners" ? ` · ${view.corners.filter(Boolean).length} of 4 corners` : ""}` : "";
  stepLine.textContent = view.line;
  hintLine.textContent = view.hint;
  lesson.hidden = !view.on && !view.done;
  glyph.hidden = !view.on;
}

function drawGlyph() {
  const view = practice.view();
  const pen = glyph.getContext("2d");
  if (pen === null || view.id === null) return;
  const frame = glyphFrame(view.id, performance.now());
  drawScene(pen, glyph.width, glyph.height, { hands: frame.hands.map((points) => ({ side: "right", sure: 1, points })), state: { mode: frame.mode, awake: false, waking: frame.waking, x: 0, y: 0, side: "right", seen: { hands: frame.hands.length, span: 0, cut: false } }, picture: false });
}

function blank() {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = ground;
  pen.fillRect(0, 0, canvas.width, canvas.height);
}

function look() {
  const pen = sample.getContext("2d", { willReadFrequently: true });
  if (pen === null || video.videoWidth === 0) return;
  pen.drawImage(video, 0, 0, sampleWide, sampleHigh);
  dark = brightnessOf(pen.getImageData(0, 0, sampleWide, sampleHigh).data) < darkBelow;
}

function showWand() {
  const note = sender === null ? "" : sender.note();
  wandLine.textContent = note === "" ? (running ? (engine.state().awake ? "Your moves are going to the wall." : "Nothing is sent while it's asleep.") : "") : noteWords(note);
}

/**
 * @param {string} [words]
 */
function stop(words) {
  running = false;
  run += 1;
  window.clearInterval(glyphTimer);
  tracker?.stop();
  tracker = null;
  if (stream !== null) for (const track of stream.getTracks()) track.stop();
  stream = null;
  video.pause();
  video.srcObject = null;
  video.hidden = true;
  const awake = engine.state().awake;
  engine.reset();
  sender?.rest(awake);
  practice.stop();
  rate.clear();
  status.textContent = statusOff;
  status.classList.remove("is-on");
  startButton.hidden = false;
  startButton.disabled = false;
  stopButton.hidden = true;
  stateLine.textContent = "";
  statsLine.textContent = "";
  blank();
  showPractice();
  showWand();
  say(words ?? readyWords);
}

/**
 * @param {string} wanted
 * @returns {Promise<MediaStream>}
 */
async function openCamera(wanted) {
  const phone = isPhone(navigator.userAgent);
  try {
    return await navigator.mediaDevices.getUserMedia(cameraWanted(wanted, phone));
  } catch (error) {
    if (wanted === "" || !(error instanceof DOMException) || (error.name !== "OverconstrainedError" && error.name !== "NotFoundError")) throw error;
    return navigator.mediaDevices.getUserMedia(cameraWanted("", phone));
  }
}

async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const choices = cameraChoices(devices);
  const using = stream?.getVideoTracks()[0]?.getSettings().deviceId ?? "";
  cameraPick.replaceChildren(
    ...choices.map((choice) => {
      const option = document.createElement("option");
      option.value = choice.id;
      option.textContent = choice.label;
      return option;
    }),
  );
  cameraPick.value = pickedCamera(choices, using, stored(cameraStore) ?? "");
  cameraPick.disabled = choices.length < 2;
}

/**
 * @param {string} wanted
 * @param {number} mine
 * @returns {Promise<boolean>}
 */
async function showCamera(wanted, mine) {
  const next = await openCamera(wanted);
  if (run !== mine) {
    for (const track of next.getTracks()) track.stop();
    return false;
  }
  if (stream !== null) for (const track of stream.getTracks()) track.stop();
  stream = next;
  for (const track of next.getTracks()) track.addEventListener("ended", () => {
    if (stream === next) stop(cameraLostWords);
  });
  video.srcObject = next;
  await video.play().catch(() => undefined);
  if (run !== mine) return false;
  if (video.videoWidth > 0) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    stage.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  }
  return true;
}

/**
 * @param {number} mine
 */
async function loop(mine) {
  while (running && run === mine && tracker !== null) {
    const now = performance.now();
    /** @type {Tracked | null} */
    let tracked = null;
    try {
      tracked = await tracker.track(video, now);
    } catch (error) {
      const why = whyOf(error);
      if (run === mine) stop(why === "failed" ? trackerStoppedWords : trackerWords(why));
      return;
    }
    if (!running || run !== mine) return;
    if (tracked !== null && video.videoWidth > 0) {
      const picture = { width: video.videoWidth, height: video.videoHeight };
      const frame = cameraFrame(tracked.hands, now, picture);
      const events = engine.push(frame);
      const state = engine.state();
      sender?.take(signals.take(events, now), state.awake);
      if (practice.take(events, state, frame.hands, frame.aspect, now)) applyTuned(mergeTuned(tuned, practice.tuned()), true);
      const pen = canvas.getContext("2d");
      if (pen !== null) drawScene(pen, canvas.width, canvas.height, { hands: frame.hands, state, picture: pictureTick.checked });
      if (now - lastLook >= brightnessEveryMs) {
        lastLook = now;
        look();
      }
      if (frame.hands.length > 0) lastHand = now;
      rate.mark(now);
      msEased = eased(msEased, tracked.ms);
      const followed = frame.hands.find((hand) => hand.side === state.side) ?? frame.hands[0];
      pixelsEased = followed === undefined ? 0 : eased(pixelsEased, handPixels(followed.points, picture));
      stateLine.textContent = stateWords(state);
      statsLine.textContent = statsWords({ rate: rate.rate(now), ms: msEased, pixels: pixelsEased, delegate: tracker.delegate, where: tracker.where });
      say(problemFor({ dark, seen: state.seen, pixels: pixelsEased, sinceHandMs: now - lastHand }));
      showPractice();
      showWand();
    }
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
  }
}

async function start() {
  const cant = cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function");
  if (cant !== "") return say(cant);
  if (running || startButton.disabled || !handsOn) return;
  startButton.disabled = true;
  run += 1;
  const mine = run;
  status.textContent = statusStarting;
  say("Getting the hand tracker ready...");
  startButton.hidden = true;
  stopButton.hidden = false;
  try {
    const loaded = /** @type {TrackerModule} */ (await import(trackerFile));
    const made = await loaded.startTracker({});
    if (run !== mine) return made.stop();
    tracker = made;
  } catch (error) {
    if (run === mine) stop(trackerWords(whyOf(error)));
    return;
  }
  try {
    if (!(await showCamera(stored(cameraStore) ?? "", mine))) return;
  } catch (error) {
    if (run === mine) stop(cameraWords(error instanceof DOMException ? error.name : "", window.location.hostname));
    return;
  }
  if (document.hidden) return stop(hiddenWords);
  running = true;
  status.textContent = statusOn;
  status.classList.add("is-on");
  startButton.hidden = true;
  stopButton.hidden = false;
  video.hidden = !pictureTick.checked;
  lastHand = performance.now();
  if (tuned !== null) tracker.expect(tuned.span * video.videoHeight);
  void listCameras();
  say("");
  glyphTimer = window.setInterval(drawGlyph, 50);
  showPractice();
  void loop(mine);
}

async function begin() {
  const reply = await fetch("/api/system/features", { cache: "no-store" }).catch(() => null);
  /** @type {unknown} */
  const body = reply !== null && reply.ok ? await reply.json().catch(() => null) : null;
  const opening = featureGate(reply === null ? null : { status: reply.status, body });
  if (!opening.open) return say(opening.words);
  handsOn = true;
  sender = createSender({ post: postJson, features: { wand: opening.wand, hands: true } });
  all.hidden = false;
  pictureTick.checked = stored(pictureStore) === "yes";
  applyTuned(readStored(stored(tuningStore)), false);
  blank();
  showPractice();
  showWand();
  say(cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function") || readyWords);
}

startButton.addEventListener("click", () => void start());
stopButton.addEventListener("click", () => stop());
document.addEventListener("visibilitychange", () => {
  if (document.hidden && (running || startButton.disabled)) stop(hiddenWords);
});
window.addEventListener("pagehide", () => {
  if (running) stop(hiddenWords);
});
pictureTick.addEventListener("change", () => {
  store(pictureStore, pictureTick.checked ? "yes" : null);
  video.hidden = !running || !pictureTick.checked;
});
cameraPick.addEventListener("change", () => {
  store(cameraStore, cameraPick.value);
  if (!running) return;
  engine.reset();
  const mine = run;
  showCamera(cameraPick.value, mine).catch((error) => {
    if (run === mine) stop(cameraWords(error instanceof DOMException ? error.name : "", window.location.hostname));
  });
});
practiseButton.addEventListener("click", () => {
  if (!running) return;
  engine.reset();
  practice.start();
  showPractice();
});
skipButton.addEventListener("click", () => {
  if (practice.skip()) applyTuned(mergeTuned(tuned, practice.tuned()), true);
  showPractice();
});
endButton.addEventListener("click", () => {
  practice.stop();
  showPractice();
});
resetButton.addEventListener("click", () => applyTuned(null, true));

void begin();
