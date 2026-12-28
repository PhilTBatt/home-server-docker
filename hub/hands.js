// @ts-check

import { handPixels } from "./hands-crop.js";
import { chooseFileWords, createGate, createReplay, doorAddress, doorStats, doorWords, handShare, isDoor, latenessOf, readRecording, recordingAspect, recordingChoice, recordingMark, recordingMostBytes, recordingName, recordingTooBig, retryMs, saveMostFrames, sensorBlockedWords, sensorChoice, sourceChoices, statusRecording, statusSensor, writeRecording } from "./hands-door.js";
import { addTrail, drawCues, drawPaused, drawScene, drawWall, flashMs, ground, inks, wallWords } from "./hands-draw.js";
import { createHandEngine, handTuning, measureHand } from "./hands-engine.js";
import { cameraFrame } from "./hands-follow.js";
import { glyphFrame } from "./hands-glyph.js";
import { brightnessEveryMs, brightnessOf, cameraChoices, cameraLostWords, cameraStore, cameraWanted, cameraWords, cantStartWords, coachPlace, createCoach, createGreyWatch, createRate, eased, featureGate, greyBelow, hiddenWords, isPhone, nearEdge, offWords, pickedCamera, pictureStore, problemFor, readyWords, restingState, sampleHigh, sampleWide, slowBelow, stateWords, statsWords, statusOff, statusOn, spreadOf, statusStarting, trackerStoppedWords, trackerWords, whyOf } from "./hands-page.js";
import { createPractice, doneLine, easedWords, engineTuning, mergeTuned, nextLine, practiceSteps, readStored, skippedLine, storeText, tunedLines, tuningStore } from "./hands-practice.js";
import { greyStore } from "./hands-prepare.js";
import { createSender, createSignals, gesturePath, noteWords } from "./hands-send.js";

/**
 * @typedef {import("./hands-follow.js").Seen} Seen
 * @typedef {{ hands: Seen[], ms: number, jobs: number, following: number }} Tracked
 * @typedef {{ where: "worker" | "page", delegate: "GPU" | "CPU", paced: boolean, track: (video: HTMLVideoElement, now: number) => Promise<Tracked | null>, expect: (hand: number) => void, grey: (on: boolean) => void, stop: () => void }} Tracker
 * @typedef {{ startTracker: (options: { expectHand?: number, grey?: boolean }) => Promise<Tracker> }} TrackerModule
 * @typedef {import("./hands-practice.js").Tuned} Tuned
 * @typedef {import("./hands-practice.js").Defaults} Defaults
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {import("./hands-door.js").DoorPhase} DoorPhase
 */

const trackerFile = "./dist/hands-tracker.js";
const introEveryMs = 66;
const slowAfterMs = 3_000;
const replayTickMs = 8;
const doorWide = 1280;
const openMostMs = 15_000;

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
const greyTick = /** @type {HTMLInputElement} */ (byId("hn-grey"));
const fileRow = byId("hn-file-row");
const pictureRow = byId("hn-picture-row");
const greyRow = byId("hn-grey-row");
const filePick = /** @type {HTMLInputElement} */ (byId("hn-file"));
const saveButton = /** @type {HTMLButtonElement} */ (byId("hn-save"));
const saveRow = byId("hn-save-row");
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
const coachLine = byId("hn-coach");
const wallCanvas = /** @type {HTMLCanvasElement} */ (byId("hn-wall"));
const wallLine = byId("hn-wall-words");
const progress = byId("hn-progress");
const doneMark = byId("hn-done-mark");
const meterBox = byId("hn-meter");
const meterFill = byId("hn-meter-fill");
const meterMark = byId("hn-meter-mark");
const checkList = byId("hn-checks");
const meterLabel = byId("hn-meter-label");
const practiceAbout = byId("hn-practice-about");
const nextWords = byId("hn-next");
const learned = byId("hn-learned");

/** @type {Defaults} */
const defaults = { pinchOn: handTuning.pinchOn, pinchOff: handTuning.pinchOff, pinchDeep: handTuning.pinchDeep, grabOn: handTuning.grabOn, grabOff: handTuning.grabOff, grabDeep: handTuning.grabDeep, grabMost: handTuning.grabMost, gainSlow: handTuning.gainSlow, gainFast: handTuning.gainFast };
const engine = createHandEngine();
const signals = createSignals();
const practice = createPractice({ measure: (hand, aspect) => measureHand(hand, aspect, handTuning.depth), defaults, current: () => engineTuning(tuned, defaults), limits: { wakeFace: handTuning.wakeFace, wakeLeast: handTuning.wakeLeast, wakeReach: handTuning.wakeReach, wakeTilt: handTuning.wakeTilt, flickSpeed: handTuning.flickSpeed } });
const coach = createCoach();
const rate = createRate();
const gate = createGate();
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
let light = 255;
let grey = false;
const greyWatch = createGreyWatch();
let lastLook = -Infinity;
let lastHand = 0;
let doorShare = 0;
let msEased = 0;
let pixelsEased = 0;
let glyphTimer = 0;
let source = "";
/** @type {WebSocket | null} */
let door = null;
let doorTimer = 0;
let replayTimer = 0;
let failures = 0;
/** @type {DoorPhase} */
let phase = "connecting";
/** @type {number | null} */
let late = null;
/** @type {HandFrame[] | null} */
let saved = null;
let heard = "";
/** @type {import("./hands-draw.js").Spot[]} */
let trail = [];
let flashAt = -Infinity;
let busy = false;
let paused = false;
/** @type {import("./hands-engine.js").Refusal | null} */
let refusal = null;
let refusedAt = -Infinity;
let awakeSince = 0;
let runSince = 0;
/** @type {import("./hands-format.js").Hand[]} */
let lastHands = [];
let shownDone = false;
let shownOn = false;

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
 * @param {AbortSignal} [signal]
 * @returns {Promise<number | { status: number, kept: boolean }>}
 */
async function postJson(path, body, signal) {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal });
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
  if (running) {
    heard = words;
    message.textContent = "";
    return;
  }
  message.textContent = words;
  message.classList.toggle("is-off", words === offWords);
  message.classList.toggle("is-calm", words === readyWords);
}

function showTuned() {
  const view = practice.view();
  const lines = tuned === null || view.on ? [] : tunedLines(tuned, defaults, source === "" ? video.videoHeight : 0);
  const skipped = view.done ? skippedLine(view.results) : "";
  if (skipped !== "") lines.push(skipped);
  nextWords.hidden = !view.done;
  learned.hidden = !view.done || lines.length === 0;
  nextWords.textContent = nextLine;
  tunedList.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    }),
  );
  resetButton.hidden = tuned === null || view.on;
}

/**
 * @param {Tuned | null} next
 * @param {boolean} keep
 */
function applyTuned(next, keep) {
  tuned = next;
  engine.tune(engineTuning(next, defaults));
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
  practiceAbout.hidden = view.on;
  practiceAbout.textContent = view.done ? doneLine : running ? "About a minute. It teaches each move by having you do it, and tunes itself to your hand and how far away you are." : "About a minute. Press Start first: practice needs your hand in view.";
  stepCount.textContent = view.on ? `Move ${view.index + 1} of ${view.count}: ${view.name}` : view.done ? "All done" : "";
  stepLine.textContent = view.line;
  hintLine.textContent = view.hint !== "" && view.eased ? `${view.hint} ${easedWords}` : view.hint;
  lesson.hidden = !view.on;
  doneMark.hidden = view.ticked === null;
  document.body.classList.toggle("is-practising", view.on || view.done);
  progress.hidden = !view.on && !view.done;
  if (!progress.hidden) {
    progress.replaceChildren(
      ...practiceSteps.map((step, at) => {
        const item = document.createElement("li");
        const result = view.results[at];
        item.textContent = view.on && at === view.index ? `${at + 1} ${step.name}` : result === "done" ? "\u2713" : String(at + 1);
        item.title = step.name;
        item.className = result === "done" ? "is-done" : result === "skipped" ? "is-skipped" : view.on && at === view.index ? "is-now" : "";
        return item;
      }),
    );
  }
  const meter = view.meter;
  meterBox.hidden = meter === null;
  if (meter !== null) {
    meterBox.classList.toggle("is-ok", meter.ok);
    meterFill.style.width = `${Math.round(meter.share * 100)}%`;
    meterMark.hidden = meter.mark === null;
    if (meter.mark !== null) meterMark.style.left = `${Math.round(meter.mark * 100)}%`;
    const checks = meter.kind === "corners" ? ["Top left", "Top right", "Bottom left", "Bottom right"].map((label, at) => ({ label, ok: meter.corners[at] === true })) : meter.checks;
    checkList.replaceChildren(
      ...checks.map((check) => {
        const item = document.createElement("li");
        item.textContent = check.ok ? `${check.label} \u2713` : check.label;
        item.className = check.ok ? "is-ok" : "";
        return item;
      }),
    );
    meterLabel.textContent = meter.label;
  }
  if (view.done !== shownDone || view.on !== shownOn) {
    shownDone = view.done;
    shownOn = view.on;
    showTuned();
  }
  showCoach();
}

function showCoach() {
  const now = performance.now();
  const state = engine.state();
  const view = practice.view();
  const followed = lastHands.find((hand) => hand.side === state.side) ?? lastHands[0];
  const line = coach.next({ running, practising: view.on, problem: heard, edge: followed !== undefined && nearEdge(followed.points), slow: source === "" && running && now - runSince >= slowAfterMs && rate.rate(now) < slowBelow, greyAdvice: source === "" ? greyWatch.advice(greyTick.checked, now) : "", picture: pictureTick.checked, mode: state.mode, awake: state.awake, busy, awakeMs: state.awake ? now - awakeSince : 0, paused, refused: refusal === null ? null : { ms: now - refusedAt, move: refusal.move, why: refusal.why } }, now);
  coachLine.hidden = line === null;
  if (line === null) return;
  coachLine.textContent = line.words;
  coachLine.classList.toggle("is-problem", line.tone === "problem");
  coachLine.classList.toggle("is-nudge", line.tone === "nudge");
  coachLine.classList.toggle("is-top", coachPlace(lastHands) === "top");
}

/**
 * @param {import("./hands-practice.js").HandEvent[]} events
 * @param {import("./hands-page.js").EngineState} state
 * @param {HandFrame} frame
 */
function showWall(events, state, frame) {
  const now = performance.now();
  lastHands = frame.hands;
  for (const event of events) {
    if (event.kind === "wake") {
      busy = false;
      awakeSince = now;
      trail = [];
    } else if (event.kind === "pinch-start" || event.kind === "grab") busy = true;
    else if (event.kind === "tap") flashAt = now;
  }
  if (state.awake && state.mode !== "waking") trail = addTrail(trail, { x: state.x, y: state.y });
  else trail = [];
  const pen = wallCanvas.getContext("2d");
  const since = now - flashAt;
  if (pen !== null) drawWall(pen, wallCanvas.width, wallCanvas.height, { state, trail, flash: since < flashMs ? since / flashMs : 0 });
  if (pen !== null && paused) drawPaused(pen, wallCanvas.width, wallCanvas.height, state);
  wallLine.textContent = `On the wall: ${wallWords(state, since < flashMs, paused)}`;
}

function drawGlyph() {
  const view = practice.view();
  const pen = glyph.getContext("2d");
  if (pen === null || view.id === null) return;
  const frame = glyphFrame(view.id, performance.now());
  drawScene(pen, glyph.width, glyph.height, { hands: frame.hands.map((points) => ({ side: "right", sure: 1, points })), state: { mode: frame.mode, awake: false, waking: frame.waking, x: 0, y: 0, side: "right", seen: { hands: frame.hands.length, span: 0, cut: false } }, picture: false });
  drawCues(pen, glyph.width, glyph.height, frame.cues, inks[frame.mode] ?? inks.aim);
}

function drawIntro() {
  if (running || startButton.disabled) return;
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  const frame = glyphFrame("wake", performance.now());
  const squeeze = canvas.height / canvas.width;
  const hands = frame.hands.map((points) => ({ side: /** @type {"right"} */ ("right"), sure: 1, points: points.map(([x, y, z]) => /** @type {[number, number, number]} */ ([0.5 + (x - 0.5) * squeeze * 0.8, 0.5 + (y - 0.5) * 0.8, z])) }));
  drawScene(pen, canvas.width, canvas.height, { hands, state: { ...restingState, mode: frame.mode, waking: frame.waking, side: "right" }, picture: false });
}

function showRunning() {
  document.body.classList.toggle("is-running", running);
  if (!running) {
    heard = "";
    lastHands = [];
    trail = [];
    paused = false;
    refusal = null;
    coach.reset();
    coachLine.hidden = true;
    showWall([], restingState, { v: 1, t: 0, source: "page", aspect: 16 / 9, hands: [] });
    return;
  }
  runSince = performance.now();
  light = 255;
  grey = false;
  greyWatch.reset();
  stage.scrollIntoView({ block: "start", behavior: "smooth" });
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
  const pixels = pen.getImageData(0, 0, sampleWide, sampleHigh).data;
  light = brightnessOf(pixels);
  const spread = spreadOf(pixels);
  grey = spread < greyBelow;
  greyWatch.see(light, spread, performance.now());
}

function showWand() {
  const note = sender === null ? "" : sender.note();
  wandLine.textContent = note === "" ? (running ? (engine.state().awake ? "Your moves are going to the wall." : "Nothing is sent while it's asleep.") : "") : noteWords(note);
}

function showSave() {
  saveButton.hidden = !running || source === recordingChoice;
  saveRow.hidden = saveButton.hidden;
  saveButton.textContent = saved === null ? "Save a recording" : `Stop and save (${saved.length} frames)`;
}

function finishSave() {
  const frames = saved;
  saved = null;
  showSave();
  if (frames === null || frames.length === 0) return;
  const address = URL.createObjectURL(new Blob([writeRecording(frames)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = recordingName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(address), 1_000);
}

/**
 * @param {number} aspect
 */
function sizeStage(aspect) {
  const high = Math.round(doorWide / aspect);
  if (canvas.width === doorWide && canvas.height === high) return;
  canvas.width = doorWide;
  canvas.height = high;
  stage.style.aspectRatio = `${doorWide} / ${high}`;
}

/**
 * @param {HandFrame} frame
 * @param {number} now
 * @returns {ReturnType<typeof engine.state>}
 */
function take(frame, now) {
  const events = engine.push(frame);
  const state = engine.state();
  const listening = engine.listening();
  paused = listening.paused;
  if (listening.refused !== null && listening.refused !== refusal) refusedAt = now;
  refusal = listening.refused;
  sender?.take(signals.take(events, frame.t, listening.paused), state.awake);
  if (practice.take(events, state, frame.hands, frame.aspect, frame.t, listening)) applyTuned(mergeTuned(tuned, practice.tuned()), true);
  const pen = canvas.getContext("2d");
  if (pen !== null) drawScene(pen, canvas.width, canvas.height, { hands: frame.hands, state, picture: source === "" && pictureTick.checked, spot: false });
  showWall(events, state, frame);
  if (frame.hands.length > 0) lastHand = now;
  rate.mark(now);
  if (saved !== null) {
    saved.push(frame);
    if (saved.length >= saveMostFrames) finishSave();
    else showSave();
  }
  stateLine.textContent = source === recordingChoice ? `${recordingMark} · ${stateWords(state)}` : stateWords(state);
  return state;
}

function showDoor() {
  const counts = gate.counts();
  const now = performance.now();
  statsLine.textContent = phase === "live" || source === recordingChoice ? doorStats({ rate: rate.rate(now), late, span: doorShare, refused: counts.refused, dropped: counts.dropped, recording: source === recordingChoice }) : "";
  const words = source === recordingChoice ? "" : doorWords({ phase: gate.unreadable() ? "unreadable" : phase, retryMs: retryMs(failures), reason: counts.first });
  say(words !== "" ? words : problemFor({ seen: engine.state().seen, pixels: 0, sinceHandMs: now - lastHand, by: source === recordingChoice ? "recording" : "sensor" }));
  showPractice();
  showWand();
}

/**
 * @param {HandFrame} frame
 */
function doorFrame(frame) {
  sizeStage(frame.aspect);
  const state = take(frame, performance.now());
  doorShare = handShare(frame, state.side);
  showDoor();
}

function letGo() {
  const awake = engine.state().awake;
  engine.reset();
  sender?.rest(awake);
  stateLine.textContent = "";
  blank();
}

/**
 * @param {number} mine
 */
function connect(mine) {
  if (!running || run !== mine) return;
  /** @type {WebSocket} */
  let socket;
  try {
    socket = new WebSocket(doorAddress);
  } catch {
    return stop(sensorBlockedWords);
  }
  door = socket;
  socket.addEventListener("open", () => {
    if (run !== mine) return;
    phase = "waiting";
    showDoor();
  });
  socket.addEventListener("message", (event) => {
    if (run !== mine) return;
    const taken = gate.take(event.data, performance.now());
    if ("frame" in taken) {
      failures = 0;
      phase = "live";
      late = latenessOf(taken.frame.t, Date.now());
      doorFrame(taken.frame);
    } else showDoor();
  });
  socket.addEventListener("close", () => {
    if (run !== mine) return;
    door = null;
    letGo();
    failures += 1;
    phase = "retrying";
    doorTimer = window.setTimeout(() => {
      phase = "connecting";
      showDoor();
      connect(mine);
    }, retryMs(failures));
    showDoor();
  });
}

/**
 * @param {string} chosen
 */
async function startDoor(chosen) {
  if (running || startButton.disabled || !handsOn) return;
  /** @type {ReturnType<typeof createReplay> | null} */
  let replay = null;
  if (chosen === recordingChoice) {
    const file = filePick.files?.[0];
    if (file === undefined) return say(chooseFileWords);
    startButton.disabled = true;
    const asked = run;
    const read = file.size > recordingMostBytes ? { refused: recordingTooBig } : readRecording(await file.text().catch(() => ""));
    startButton.disabled = false;
    if (run !== asked) return;
    if ("refused" in read) return say(read.refused);
    replay = createReplay(read.frames);
  }
  run += 1;
  const mine = run;
  source = chosen;
  running = true;
  showRunning();
  engine.reset();
  gate.reset();
  rate.clear();
  failures = 0;
  late = null;
  phase = "connecting";
  status.textContent = chosen === sensorChoice ? statusSensor : statusRecording;
  status.classList.add("is-on");
  startButton.hidden = true;
  stopButton.hidden = false;
  video.hidden = true;
  lastHand = performance.now();
  sizeStage(recordingAspect);
  blank();
  glyphTimer = window.setInterval(drawGlyph, 50);
  showSave();
  showDoor();
  if (replay === null) return connect(mine);
  const player = replay;
  replayTimer = window.setInterval(() => {
    if (run !== mine) return;
    for (const frame of player.due(performance.now())) doorFrame(frame);
  }, replayTickMs);
}

/**
 * @param {string} [words]
 */
function stop(words) {
  running = false;
  run += 1;
  showRunning();
  if (saved !== null) finishSave();
  window.clearInterval(glyphTimer);
  window.clearInterval(replayTimer);
  window.clearTimeout(doorTimer);
  if (door !== null) door.close();
  door = null;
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
  showSave();
  say(words ?? (handsOn ? readyWords : offWords));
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
  const before = cameraPick.value;
  cameraPick.replaceChildren(
    ...sourceChoices(choices).map((choice) => {
      const option = document.createElement("option");
      option.value = choice.id;
      option.textContent = choice.label;
      return option;
    }),
  );
  cameraPick.value = isDoor(before) ? before : pickedCamera(choices, using, stored(cameraStore) ?? "");
  showPicks();
}

function showPicks() {
  fileRow.hidden = cameraPick.value !== recordingChoice;
  pictureRow.hidden = isDoor(cameraPick.value);
  greyRow.hidden = isDoor(cameraPick.value);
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
      const state = take(frame, now);
      if (now - lastLook >= brightnessEveryMs) {
        lastLook = now;
        look();
      }
      msEased = eased(msEased, tracked.ms);
      const followed = frame.hands.find((hand) => hand.side === state.side) ?? frame.hands[0];
      pixelsEased = followed === undefined ? 0 : eased(pixelsEased, handPixels(followed.points, picture));
      statsLine.textContent = statsWords({ rate: rate.rate(now), ms: msEased, pixels: pixelsEased, delegate: tracker.delegate, where: tracker.where });
      say(problemFor({ light, grey, seen: state.seen, pixels: pixelsEased, sinceHandMs: now - lastHand }));
      showPractice();
      showWand();
    }
    if (!tracker?.paced || tracked === null) await new Promise((done) => requestAnimationFrame(() => done(undefined)));
  }
}

async function start() {
  if (isDoor(cameraPick.value)) return startDoor(cameraPick.value);
  const cant = cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function");
  if (cant !== "") return say(cant);
  if (running || startButton.disabled || !handsOn) return;
  startButton.disabled = true;
  run += 1;
  const mine = run;
  source = "";
  status.textContent = statusStarting;
  say("Getting the hand tracker ready...");
  startButton.hidden = true;
  stopButton.hidden = false;
  try {
    const loaded = /** @type {TrackerModule} */ (await import(trackerFile));
    const made = await loaded.startTracker({ grey: greyTick.checked });
    if (run !== mine) return made.stop();
    tracker = made;
  } catch (error) {
    if (run === mine) stop(trackerWords(whyOf(error)));
    return;
  }
  try {
    const wanted = stored(cameraStore) ?? "";
    if (!(await showCamera(isDoor(wanted) ? "" : wanted, mine))) return;
  } catch (error) {
    if (run === mine) stop(cameraWords(error instanceof DOMException ? error.name : "", window.location.hostname));
    return;
  }
  if (document.hidden) return stop(hiddenWords);
  say("");
  running = true;
  showRunning();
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
  showSave();
  loop(mine).catch(() => {
    if (run === mine) stop(trackerStoppedWords);
  });
}

async function begin() {
  const reply = await fetch("/api/system/features", { cache: "no-store", ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(openMostMs) } : {}) }).catch(() => null);
  /** @type {unknown} */
  const body = reply !== null && reply.ok ? await reply.json().catch(() => null) : null;
  const opening = featureGate(reply === null ? null : { status: reply.status, body });
  if (!opening.open) return say(opening.words);
  handsOn = true;
  sender = createSender({ post: postJson, features: { wand: opening.wand, hands: true } });
  all.hidden = false;
  pictureTick.checked = stored(pictureStore) === "yes";
  greyTick.checked = stored(greyStore) === "yes";
  applyTuned(readStored(stored(tuningStore), defaults), false);
  window.setInterval(drawIntro, introEveryMs);
  const remembered = stored(cameraStore) ?? "";
  cameraPick.replaceChildren(
    ...sourceChoices([]).map((choice) => {
      const option = document.createElement("option");
      option.value = choice.id;
      option.textContent = choice.label;
      return option;
    }),
  );
  cameraPick.value = isDoor(remembered) ? remembered : "";
  showPicks();
  blank();
  showPractice();
  showWand();
  say(cantStartWords(window.isSecureContext, typeof navigator.mediaDevices?.getUserMedia === "function") || readyWords);
}

startButton.addEventListener("click", () => void start());
stopButton.addEventListener("click", () => stop());
document.addEventListener("visibilitychange", () => {
  if (document.hidden && source === "" && (running || startButton.disabled)) stop(hiddenWords);
});
document.addEventListener("securitypolicyviolation", (event) => {
  if (running && source === sensorChoice && event.blockedURI.startsWith("ws:")) stop(sensorBlockedWords);
});
saveButton.addEventListener("click", () => {
  if (saved !== null) return finishSave();
  if (!running || source === recordingChoice) return;
  saved = [];
  showSave();
});
window.addEventListener("pagehide", () => {
  if (running || startButton.disabled) stop(source === "" ? hiddenWords : readyWords);
});
pictureTick.addEventListener("change", () => {
  store(pictureStore, pictureTick.checked ? "yes" : null);
  video.hidden = !running || !pictureTick.checked;
});
greyTick.addEventListener("change", () => {
  store(greyStore, greyTick.checked ? "yes" : null);
  tracker?.grey(greyTick.checked);
});
cameraPick.addEventListener("change", () => {
  store(cameraStore, cameraPick.value);
  showPicks();
  if (!running) return;
  if (source !== "" || isDoor(cameraPick.value)) return stop();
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
  byId("hn-practice").scrollIntoView({ block: "nearest", behavior: "smooth" });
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
