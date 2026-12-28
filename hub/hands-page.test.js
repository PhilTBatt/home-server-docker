// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { addTrail, bones, drawHand, drawPaused, drawScene, drawWall, fingertips, followedIndex, inkFor, inks, onCanvas, palmOnCanvas, pausedWallWords, spotOnCanvas, trailMost, wallInset, wallRing, wallSpot, wallWords } from "./hands-draw.js";
import { openPose, placed } from "./hands-glyph.js";
import { brightnessOf, colourAbove, createGreyWatch, greyAfterMs, greyBelow, greyDarkBelow, isDark, spreadOf, cameraChoices, coachGraceMs, coachHoldMs, coachPlace, coachWants, coachWords, createCoach, edgeShare, nearEdge, nudgeSettleMs, pausedSettleMs, problemSettleMs, refusedRestMs, refusedSettleMs, refusedShowMs, refusedWords, restAfterMs, slowBelow, slowSettleMs, tipCapMs, tipRestMs, tipSettleMs, cameraLostWords, cameraStore, cameraWanted, cameraWords, cantStartWords, createRate, darkBelow, eased, farBelowPixels, featureGate, hiddenWords, hubTroubleWords, isPhone, loginWords, noHandAfterMs, offWords, pickedCamera, problemFor, stateWords, statsWords, statusOff, statusOn, trackerStoppedWords, trackerWords, unreachableWords, whyOf } from "./hands-page.js";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const scripts = ["hands.js", "hands-crop.js", "hands-door.js", "hands-draw.js", "hands-follow.js", "hands-glyph.js", "hands-page.js", "hands-practice.js", "hands-prepare.js", "hands-send.js"];
const sources = readdirSync(new URL("./src/", here)).filter((name) => /^hands-/.test(name));

/**
 * @param {Partial<import("./hands-page.js").EngineState>} [over]
 * @returns {import("./hands-page.js").EngineState}
 */
function state(over = {}) {
  return { mode: "asleep", awake: false, waking: 0, x: 0, y: 0, side: null, seen: { hands: 0, span: 0, cut: false }, ...over };
}

test("the status line says plainly whether the camera is on, and what leaves the device", () => {
  assert.equal(statusOff, "The camera is off.");
  assert.equal(statusOn, "The camera is on. Pictures stay on this device: only your moves go to the hub.");
  assert.match(hiddenWords, /^The camera was switched off because this page went out of view\./);
  assert.equal(loginWords, "Log in on the hub page first, then come back.");
});

test("plain words when something's wrong: too dark, half out of view, too far, no hand", () => {
  const fine = { light: 120, grey: false, seen: { hands: 1, span: 0.2, cut: false }, pixels: 144, sinceHandMs: 0 };
  assert.equal(problemFor(fine), "");
  assert.equal(problemFor({ ...fine, light: darkBelow - 1, seen: { hands: 0, span: 0, cut: false }, pixels: 0 }), "Too dark to see your hand. Turn a light on, or face the light.");
  assert.equal(problemFor({ ...fine, light: darkBelow, seen: { hands: 0, span: 0, cut: false }, pixels: 0 }), "");
  assert.equal(problemFor({ ...fine, light: 5 }), "", "a dark room with the hand plainly followed isn't a problem");
  assert.equal(problemFor({ ...fine, seen: { hands: 1, span: 0.2, cut: true } }), "Your hand is half out of view. Bring it back towards the middle.");
  assert.equal(problemFor({ ...fine, pixels: farBelowPixels - 1 }), "You're a bit far: come closer or use a camera with a narrower view.");
  assert.equal(problemFor({ ...fine, pixels: farBelowPixels }), "");
  assert.equal(farBelowPixels, 56, "a hand under 56 px across, about 2.5 m from a 720p webcam: at 3 m (46 px) fists read open and taps go astray");
  assert.equal(problemFor({ ...fine, seen: { hands: 1, span: 0.01, cut: false } }), "", "a fist's short span isn't far away: it goes by the hand's size in pixels");
  assert.equal(problemFor({ ...fine, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: noHandAfterMs - 1 }), "", "not straight away");
  assert.equal(problemFor({ ...fine, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: noHandAfterMs }), "No hand in view. Hold your hand up where the camera can see it.");
  assert.equal(problemFor({ light: 10, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: 99_999 }), "Too dark to see your hand. Turn a light on, or face the light.", "the darkness comes before no hand: it explains it");
  assert.equal(problemFor({ ...fine, pixels: 0 }), "", "a hand with no size yet isn't called far");
  assert.equal(problemFor({ seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: 0 }), "", "a sensor or a recording has no picture, so it's never too dark");
});

test("a black-and-white picture is only too dark when it's nearly black: an infrared camera's dark room with a bright hand is fine", () => {
  const gone = { light: 15, grey: true, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: 0 };
  assert.equal(problemFor(gone), "", "an infrared picture is mostly black: that alone isn't a problem");
  assert.equal(problemFor({ ...gone, sinceHandMs: noHandAfterMs }), "No hand in view. Hold your hand up where the camera can see it.", "it says what's really wrong");
  assert.equal(problemFor({ ...gone, light: greyDarkBelow - 1 }), "Too dark to see your hand, even for a black-and-white camera. Turn a light on.");
  assert.equal(problemFor({ ...gone, light: greyDarkBelow }), "");
  assert.equal(problemFor({ ...gone, grey: false }), "Too dark to see your hand. Turn a light on, or face the light.", "the same light in colour is too dark");
  assert.ok(isDark(darkBelow - 1, false) && !isDark(darkBelow, false) && isDark(greyDarkBelow - 1, true) && !isDark(greyDarkBelow, true) && greyDarkBelow < darkBelow);
});

test("colour spread tells a black-and-white picture from a colour one, however dark", () => {
  assert.equal(spreadOf(new Uint8ClampedArray([200, 200, 200, 255, 10, 10, 10, 255])), 0, "grey is no spread at all");
  assert.equal(spreadOf(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255])), 127.5);
  assert.equal(spreadOf(new Uint8ClampedArray([30, 20, 10, 255])), 20, "the biggest gap between red, green and blue");
  assert.equal(spreadOf(new Uint8ClampedArray([])), 0);
  assert.equal(spreadOf(new Uint8ClampedArray([1, 2])), 0, "a short read isn't a pixel");
  assert.ok(greyBelow < colourAbove);
});

test("after a few seconds of a black-and-white picture it suggests the grey tick, and after a few of colour with the tick on it suggests unticking", () => {
  const watch = createGreyWatch();
  for (let now = 0; now < greyAfterMs; now += 1_000) watch.see(20, 0.5, now);
  assert.equal(watch.advice(false, greyAfterMs - 1), "", "not straight away");
  watch.see(20, 0.5, greyAfterMs);
  assert.equal(watch.advice(false, greyAfterMs), "tick");
  assert.equal(watch.advice(true, greyAfterMs), "", "never once it's ticked");
  watch.see(20, 25, greyAfterMs + 1_000);
  assert.equal(watch.advice(false, greyAfterMs + 1_000), "", "one colourful picture starts it again");
  for (let now = greyAfterMs + 1_000; now <= 2 * greyAfterMs + 1_000; now += 1_000) watch.see(40, 25, now);
  assert.equal(watch.advice(true, 2 * greyAfterMs + 1_000), "untick");
  assert.equal(watch.advice(false, 2 * greyAfterMs + 1_000), "", "and never says to untick what isn't ticked");
  watch.see(40, 5, 2 * greyAfterMs + 2_000);
  assert.equal(watch.advice(true, 2 * greyAfterMs + 2_000), "", "a picture between grey and colourful says nothing either way");
  const black = createGreyWatch();
  for (let now = 0; now <= 2 * greyAfterMs; now += 1_000) black.see(greyDarkBelow - 1, 0, now);
  assert.equal(black.advice(false, 2 * greyAfterMs), "", "a covered or black picture has no colour to lose, so it isn't called black and white");
  watch.reset();
  watch.see(20, 0, 0);
  assert.equal(watch.advice(false, greyAfterMs - 1), "", "a reset starts from nothing");
});

test("brightness is the picture's average light, and a dim room counts as dark", () => {
  assert.ok(Math.abs(brightnessOf(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255])) - 127.5) < 0.001);
  assert.ok(Math.abs(brightnessOf(new Uint8ClampedArray([0, 255, 0, 255])) - 182.376) < 0.001, "green counts most, as the eye sees it");
  assert.equal(brightnessOf(new Uint8ClampedArray([])), 0);
  assert.ok(brightnessOf(new Uint8ClampedArray([5, 5, 5, 255])) < darkBelow && brightnessOf(new Uint8ClampedArray([48, 52, 58, 255])) > darkBelow);
});

test("the camera's own errors are said in the hub's words", () => {
  assert.equal(cameraWords("NotAllowedError", "hub.home"), "The camera isn't allowed: allow it for hub.home in the browser's site settings.");
  assert.equal(cameraWords("NotFoundError", "hub.home"), "No camera was found on this device.");
  assert.equal(cameraWords("OverconstrainedError", "hub.home"), "No camera was found on this device.");
  assert.equal(cameraWords("NotReadableError", "hub.home"), "The camera is busy: close whatever else is using it, then press Start.");
  assert.equal(cameraWords("", "hub.home"), "Couldn't use the camera on this device.");
  assert.equal(cantStartWords(false, true), "The camera needs the secure address: open https://hub.home on this device.");
  assert.equal(cantStartWords(true, false), "This browser can't use a camera.");
  assert.equal(cantStartWords(true, true), "");
});

test("a tracker that can't start says why: Caddy hasn't caught up with the switch, the files need building, or this browser can't", () => {
  assert.equal(trackerWords("blocked"), "The hub says hand control is on, but this page isn't allowed to run the tracker: restart Caddy so it picks up HANDS=on (docker compose up -d).");
  assert.equal(trackerWords("missing"), "The tracker's files look out of date or missing: on the server, run bash host/hub-build.sh, then reload.");
  assert.equal(trackerWords("failed"), "The hand tracker couldn't start in this browser.");
  assert.equal(whyOf({ why: "blocked" }), "blocked");
  assert.equal(whyOf({ why: "missing" }), "missing");
  assert.equal(whyOf(new TypeError("Failed to fetch dynamically imported module: https://hub.home/dist/hands-tracker.js")), "missing", "Chrome, with no built files");
  assert.equal(whyOf(new TypeError("error loading dynamically imported module")), "missing", "Firefox");
  assert.equal(whyOf(new TypeError("Importing a module script failed.")), "missing", "Safari");
  assert.equal(whyOf(new Error("anything else")), "failed");
  assert.equal(whyOf({ why: "odd" }), "failed");
  assert.equal(whyOf(null), "failed");
});

test("it asks for a 720p picture at 30 a second, the front camera on a phone, or exactly the camera he picked", () => {
  assert.deepEqual(cameraWanted("", false), { video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
  assert.deepEqual(cameraWanted("", true), { video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: "user" }, audio: false });
  assert.deepEqual(cameraWanted("abc", true), { video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, deviceId: { exact: "abc" } }, audio: false }, "a picked camera wins over front-facing, so an infrared one just works");
  assert.equal(isPhone("Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36"), true);
  assert.equal(isPhone("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36"), false);
});

test("the picker lists every camera once by its own name, and keeps to the one in use or the one remembered", () => {
  const devices = [
    { kind: "audioinput", deviceId: "mic", label: "A microphone" },
    { kind: "videoinput", deviceId: "a", label: " Integrated Webcam " },
    { kind: "videoinput", deviceId: "b", label: "" },
    { kind: "videoinput", deviceId: "a", label: "Integrated Webcam" },
    { kind: "videoinput", deviceId: "", label: "No permission yet" },
    { kind: "videoinput", deviceId: "c", label: "IR Camera".padEnd(200, "x") },
  ];
  const choices = cameraChoices(devices);
  assert.deepEqual(choices.map((one) => one.id), ["a", "b", "c"]);
  assert.deepEqual([choices[0].label, choices[1].label, choices[2].label.length], ["Integrated Webcam", "Camera 2", 80]);
  assert.equal(pickedCamera(choices, "b", "c"), "b", "what's really in use");
  assert.equal(pickedCamera(choices, "gone", "c"), "c", "else what was remembered");
  assert.equal(pickedCamera(choices, "", "gone"), "a");
  assert.equal(pickedCamera([], "", ""), "");
  assert.equal(cameraStore, "hands-camera");
});

test("the engine's state is said in a few words, and the corner shows honest numbers", () => {
  assert.equal(stateWords(state()), "Asleep", "what to do about it is the coach's line, so the state stays a word or two");
  assert.equal(stateWords(state({ mode: "waking", waking: 0.4 })), "Waking...");
  assert.equal(stateWords(state({ mode: "aim", awake: true })), "Awake: pointing");
  assert.equal(stateWords(state({ mode: "pinch", awake: true })), "Awake: pinching");
  assert.equal(stateWords(state({ mode: "grab", awake: true })), "Awake: holding");
  assert.equal(stateWords(state({ mode: "stretch", awake: true })), "Awake: stretching with both hands");
  assert.equal(statsWords({ rate: 14.6, ms: 63.7, pixels: 88.2, delegate: "CPU", where: "worker" }), "15 frames a second · 64 ms a frame · hand 88 px · processor");
  assert.equal(statsWords({ rate: 30, ms: 9, pixels: 0, delegate: "GPU", where: "page" }), "30 frames a second · 9 ms a frame · no hand · graphics chip, on the page");
  assert.match(statsWords({ rate: 1.2, ms: 900, pixels: 0, delegate: "CPU", where: "worker" }), /^1 frame a second /);
  const rate = createRate();
  for (let now = 0; now < 2000; now += 100) rate.mark(now);
  assert.equal(rate.rate(1900), 10);
  assert.equal(rate.rate(5000), 0, "frames from long ago don't count");
  rate.clear();
  assert.equal(rate.rate(1900), 0);
  assert.equal(eased(0, 50), 50);
  assert.equal(eased(50, 100), 60);
});

test("the hand is drawn as points and bones where it really is, lit by what the engine is doing", () => {
  assert.equal(bones.length, 21);
  assert.deepEqual([...new Set(bones.flat())].sort((a, b) => a - b), Array.from({ length: 21 }, (_, at) => at), "every point is joined to another");
  assert.deepEqual(fingertips, [4, 8, 12, 16, 20]);
  assert.deepEqual(onCanvas([0.25, 0.5, 0], 1280, 720), { x: 320, y: 360 });
  assert.deepEqual(spotOnCanvas(0, 0, 1280, 720), { x: 640, y: 360 });
  assert.deepEqual(spotOnCanvas(-1, 1, 1280, 720), { x: 0, y: 720 });
  assert.deepEqual(spotOnCanvas(9, -9, 1280, 720), { x: 1280, y: 0 }, "the spot stays on the wall");
  const points = placed(openPose, 0.5, 0.5, false, 0.5);
  const centre = palmOnCanvas(points, 1000, 1000);
  assert.ok(Math.abs(centre.x - 520) < 10 && centre.y > 500 && centre.y < 620 && centre.size > 150, JSON.stringify(centre));
  /** @type {import("./hands-draw.js").Hand[]} */
  const hands = [{ side: "left", sure: 1, points }, { side: "right", sure: 1, points }];
  assert.equal(followedIndex(hands, state()), -1);
  assert.equal(followedIndex(hands, state({ mode: "aim", awake: true, side: "right" })), 1);
  assert.equal(followedIndex([], state({ mode: "aim", awake: true, side: "right" })), -1);
  assert.equal(inkFor(state(), false, 1), inks.asleep);
  assert.equal(inkFor(state({ mode: "pinch", awake: true }), true, 1), inks.pinch);
  assert.equal(inkFor(state({ mode: "grab", awake: true }), true, 2), inks.grab);
  assert.equal(inkFor(state({ mode: "grab", awake: true }), false, 2), inks.other, "a hand that isn't steering is dimmed");
  assert.equal(inkFor(state({ mode: "stretch", awake: true }), false, 2), inks.stretch);
  assert.equal(new Set(Object.values(inks).map((ink) => ink.glow)).size, Object.keys(inks).length, "each state has a colour of its own");

  /** @type {string[]} */
  const calls = [];
  /** @type {any} */
  const pen = new Proxy({}, { get: (kept, name) => (name in kept ? kept[name] : (/** @type {unknown[]} */ ...given) => calls.push(`${String(name)}(${given.map((one) => (typeof one === "number" ? Math.round(one) : one)).join(",")})`)), set: (kept, name, value) => ((kept[name] = value), true) });
  drawHand(pen, points, 1000, 1000, inks.aim);
  assert.equal(calls.filter((call) => call.startsWith("moveTo")).length, 21);
  assert.equal(calls.filter((call) => call.startsWith("arc")).length, 21);
  calls.length = 0;
  drawHand(pen, points.slice(0, 5), 1000, 1000, inks.aim);
  assert.deepEqual(calls, [], "a hand without all its points isn't drawn");
  drawScene(pen, 1280, 720, { hands: [], state: state(), picture: false });
  assert.deepEqual(calls, ["clearRect(0,0,1280,720)", "fillRect(0,0,1280,720)"], "black, with nothing on it");
  calls.length = 0;
  drawScene(pen, 1280, 720, { hands: [], state: state(), picture: true });
  assert.deepEqual(calls, ["clearRect(0,0,1280,720)"], "with the picture shown the canvas is see-through, so the points sit over it");
  calls.length = 0;
  drawScene(pen, 1280, 720, { hands: [hands[1]], state: state({ mode: "waking", waking: 0.5, side: "right" }), picture: false });
  assert.equal(calls.filter((call) => call.startsWith("arc")).length, 23, "the hand's points, the ring and how far it has filled");
  assert.ok(calls.some((call) => /^arc\(\d+,\d+,\d+,-2,2\)$/.test(call)), "half filled, from the top");
  calls.length = 0;
  drawScene(pen, 1280, 720, { hands: [hands[1]], state: state({ mode: "aim", awake: true, side: "right", x: 0.5, y: -0.5 }), picture: false });
  assert.ok(calls.includes("arc(960,180,22,0,6)"), "the aim spot, where the engine says it is");
});

test("the page has Start and Stop, a camera picker, a tick for the picture and a practice card, and nothing the hub's policy would block", () => {
  const html = read("hands.html");
  for (const id of ["hn-status", "hn-message", "hn-all", "hn-start", "hn-stop", "hn-camera", "hn-picture", "hn-stage", "hn-video", "hn-canvas", "hn-state", "hn-stats", "hn-wand", "hn-lesson", "hn-glyph", "hn-step-count", "hn-step", "hn-hint", "hn-practise", "hn-skip", "hn-end", "hn-tuned", "hn-reset"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.match(html, /<p id="hn-status" class="hn-status" role="status">The camera is off\.<\/p>/, "the status line is outside the part hidden until the hub answers");
  assert.ok(html.indexOf('id="hn-status"') < html.indexOf('id="hn-all" hidden'));
  assert.match(html, /<video id="hn-video" class="hn-video" muted playsinline hidden><\/video>/, "the picture is hidden until he asks for it");
  assert.match(html, /<a href="\/#wall\/wand">Back to the hub<\/a>/);
  assert.match(html, /<link rel="stylesheet" href="style\.css">\n\s*<link rel="stylesheet" href="hands\.css">\n\s*<script type="module" src="hands\.js"><\/script>/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<button id="hn-stop" type="button" hidden>Stop<\/button>/);
  assert.match(html, /<input id="hn-picture" type="checkbox"> Show the picture<\/label>/);
  assert.doesNotMatch(html, /<script(?![^>]* src=)|<style|style=|\son[a-z]+=|<form|<!--|(src|href)="(https?:)?\/\//);
  const css = read("hands.css");
  assert.doesNotMatch(css, /\/\*|url\(|@import|https?:/);
  for (const [, name] of css.matchAll(/\.([a-z][a-z0-9-]*)/g)) assert.ok(name.startsWith("hn-") || name.startsWith("is-") || ["card", "primary", "small"].includes(name), name);
  assert.match(css, /\.hn-video \{\n  object-fit: fill;\n  transform: scaleX\(-1\);\n\}/, "the picture is flipped like a mirror, to match the points");
  assert.match(css, /\.hn-page button\[hidden\] \{\n  display: none;\n\}/);
  for (const name of ["hn-video", "hn-lesson"]) assert.match(css, new RegExp(`\\.${name}\\[hidden\\] \\{\\n  display: none;\\n\\}`), name);
  for (const other of ["style.css", "index.html", "wall.html", "app.js", "wall.js"]) assert.doesNotMatch(read(other), /\bhn-/, `${other} doesn't use the prefix`);
});

test("the camera runs only between Start and Stop with the page showing, and every track is released", () => {
  const script = read("hands.js");
  assert.match(script, /startButton\.addEventListener\("click", \(\) => void start\(\)\);\nstopButton\.addEventListener\("click", \(\) => stop\(\)\);/);
  assert.equal(script.split("getUserMedia(").length, 3, "asked for in one place only: openCamera, with one retry without the remembered camera");
  assert.match(script, /async function openCamera\(wanted\) \{[^]*?getUserMedia\(cameraWanted\(wanted, phone\)\)[^]*?getUserMedia\(cameraWanted\("", phone\)\);\n  \}\n\}/);
  assert.match(script, /function stop\(words\) \{\n  running = false;\n  run \+= 1;[^]*?if \(stream !== null\) for \(const track of stream\.getTracks\(\)\) track\.stop\(\);\n  stream = null;\n  video\.pause\(\);\n  video\.srcObject = null;\n  video\.hidden = true;/);
  assert.match(script, /document\.addEventListener\("visibilitychange", \(\) => \{\n  if \(document\.hidden && source === "" && \(running \|\| startButton\.disabled\)\) stop\(hiddenWords\);\n\}\);/, "hidden stops the camera and says so; a sensor program or a recording has no camera to stop");
  assert.match(script, /  run \+= 1;\n  const mine = run;\n  source = "";\n  status\.textContent = statusStarting;/, "and the camera's start always marks the camera as the source");
  assert.match(script, /window\.addEventListener\("pagehide", \(\) => \{\n  if \(running \|\| startButton\.disabled\) stop\(/, "leaving the page stops whatever was running, or still starting");
  assert.doesNotMatch(script, /visibilitychange[^]{0,200}start\(/, "and it never starts again by itself");
  assert.deepEqual(script.match(/(?<![.\w])start\(\)/g), ["start()", "start()"], "only the Start button starts it: the function and its one caller");
  assert.match(script, /if \(run !== mine\) \{\n    for \(const track of next\.getTracks\(\)\) track\.stop\(\);\n    return false;\n  \}/, "a camera that arrives after Stop is released at once");
  assert.match(script, /if \(document\.hidden\) return stop\(hiddenWords\);/);
  assert.ok(script.includes("await loaded.startTracker({ grey: greyTick.checked })") && script.indexOf("await loaded.startTracker({ grey: greyTick.checked })") < script.indexOf('await showCamera(isDoor(wanted) ? "" : wanted, mine)'), "the tracker is made ready first, so with the switch off the camera never comes on");
  assert.match(script, /status\.textContent = statusOn;/);
  assert.match(script, /status\.textContent = statusOff;/);
  assert.doesNotMatch(script, /autoplay|setTimeout\(start|setInterval\(start/);
});

test("pictures never leave the device: no script of the hand page can send, save or log one", () => {
  for (const name of scripts) assert.ok(readdirSync(here).includes(name), name);
  assert.deepEqual(sources.sort(), ["hands-core.ts", "hands-tracker.tsx", "hands-worker.tsx"]);
  for (const name of [...scripts, ...sources.map((one) => `src/${one}`)]) {
    const text = read(name);
    if (name !== "hands.js") assert.doesNotMatch(text, /WebSocket|createObjectURL|new Blob/, name);
    assert.doesNotMatch(text, /toDataURL|toBlob|convertToBlob|MediaRecorder|captureStream|sendBeacon|XMLHttpRequest|EventSource|RTCPeerConnection|indexedDB|caches\.|showSaveFilePicker|console\.|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|importScripts|https?:\/\/(?!hub\.home\b)/, name);
    assert.deepEqual(text.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)|\/\*(?!\*)|^\s*\*\s+[A-Z][a-z]+ /.test(line)), [], `${name} has no comments`);
    if (name !== "hands.js" && name !== "src/hands-core.ts") assert.doesNotMatch(text, /\bfetch\(/, name);
    if (name !== "hands.js") assert.doesNotMatch(text, /localStorage/, name);
  }
  const page = read("hands.js");
  assert.equal(page.split("new WebSocket(doorAddress)").length, 2, "the page's one socket goes to a sensor program on the same computer, which sends hand points and is sent nothing");
  assert.equal(page.split("WebSocket(").length, 2);
  assert.equal(read("hands-door.js").split('export const doorAddress = "ws://127.0.0.1:8787";').length, 2);
  assert.equal(page.split("createObjectURL(").length, 2, "the one file the page can make is a recording of hand points, as text");
  assert.match(page, /URL\.createObjectURL\(new Blob\(\[writeRecording\(frames\)\], \{ type: "text\/plain" \}\)\)/);
  assert.deepEqual([...page.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ["path", '"/api/system/features"'], "two requests: a move or gesture, and the features read");
  assert.match(page, /await fetch\(path, \{ method: "POST", headers: \{ "Content-Type": "application\/json" \}, body: JSON\.stringify\(body\), cache: "no-store", signal \}\);/, "the sender may give up on a request that never comes back");
  assert.match(page, /sender = createSender\(\{ post: postJson,/, "the only thing that posts is the sender, which makes its bodies in hands-send.js");
  assert.equal(page.split("postJson").length, 3);
  assert.doesNotMatch(page, /\bmode: "|credentials:/);
  assert.deepEqual([...page.matchAll(/(?<!function )\bstore\(([a-zA-Z]+),/g)].map(([, key]) => key).sort(), ["cameraStore", "greyStore", "pictureStore", "tuningStore"], "what it remembers: which camera, the two ticks, the tuning numbers");
  assert.match(page, /function stored\(key\) \{\n  try \{\n    return window\.localStorage\.getItem\(key\);\n  \} catch \{\n    return null;\n  \}\n\}/);
  assert.match(page, /function store\(key, value\) \{\n  try \{/);
  assert.equal(page.split("getImageData(").length, 2, "the page reads pixels once, a 16 by 9 thumbnail, to tell whether the room is dark and whether the picture is black and white");
  assert.match(page, /const pixels = pen\.getImageData\(0, 0, sampleWide, sampleHigh\)\.data;\n  light = brightnessOf\(pixels\);\n  const spread = spreadOf\(pixels\);\n  grey = spread < greyBelow;\n  greyWatch\.see\(light, spread, performance\.now\(\)\);\n\}/, "and keeps only two numbers from it");
  const core = read("src/hands-core.ts");
  assert.deepEqual([...core.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ["url"], "the tracker's one request of its own asks whether a file is there");
  assert.match(core, /await fetch\(url, \{ method: "HEAD", cache: "no-store" \}\)/);
  assert.match(core, /if \(origin !== home\) return Promise\.reject\(new TypeError\("Only the hub's own address is fetched\."\)\);/, "and the library it loads can fetch from nowhere but the hub");
  const worker = read("src/hands-worker.tsx");
  assert.match(worker, /const scope = globalThis as unknown as Scope;\nguardFetch\(scope\);/, "set before the library is loaded");
  assert.ok(worker.indexOf("guardFetch(scope)") < worker.indexOf("createCore("));
  assert.match(worker, /\} finally \{\n    picture\.close\(\);\n  \}/, "each picture is thrown away as soon as it has been looked at");
  const posted = [...worker.matchAll(/postMessage\(\{ kind: "([a-z]+)"/g)].map(([, kind]) => kind);
  assert.deepEqual([...new Set(posted)].sort(), ["failed", "hands", "ready"], "the worker hands back points and timings, never a picture");
});

test("the page opens only when the hub says hand control is on, and otherwise says why in plain words", () => {
  assert.equal(offWords, "Hand control is switched off: HANDS=on in the server's .env switches it on.");
  assert.deepEqual(featureGate({ status: 200, body: { wall: true, wand: true, hands: true } }), { open: true, wand: true });
  assert.deepEqual(featureGate({ status: 200, body: { hands: true } }), { open: true, wand: false });
  assert.deepEqual(featureGate({ status: 200, body: { wall: true, wand: true } }), { open: false, words: offWords }, "no word about hands means off");
  for (const odd of [false, "true", 1, null]) assert.deepEqual(featureGate({ status: 200, body: { wand: true, hands: odd } }), { open: false, words: offWords }, String(odd));
  assert.deepEqual(featureGate(null), { open: false, words: unreachableWords });
  assert.deepEqual(featureGate({ status: 401, body: null }), { open: false, words: loginWords });
  for (const status of [404, 500, 502]) assert.deepEqual(featureGate({ status, body: null }), { open: false, words: hubTroubleWords }, `a ${status} isn't taken for the switch being off`);
  for (const body of [null, "hands", [true], 7]) assert.deepEqual(featureGate({ status: 200, body }), { open: false, words: hubTroubleWords });
  assert.deepEqual(featureGate({ status: 500, body: { hands: true } }), { open: false, words: hubTroubleWords }, "an error's body is never read as the switch");
  assert.equal(hubTroubleWords, "The hub didn't answer properly. Wait a minute, then reload this page.");
});

test("with the switch off the page stays shut: nothing to press, no camera, nothing sent", () => {
  const script = read("hands.js");
  const begin = script.slice(script.indexOf("async function begin()"), script.indexOf("\n}\n", script.indexOf("async function begin()")));
  assert.match(begin, /const opening = featureGate\(reply === null \? null : \{ status: reply\.status, body \}\);\n  if \(!opening\.open\) return say\(opening\.words\);\n  handsOn = true;\n  sender = createSender\(/, "it reads the switch first and goes no further when it's off");
  assert.ok(begin.indexOf("if (!opening.open) return") < begin.indexOf("all.hidden = false;"), "the controls stay hidden");
  assert.equal(script.split("handsOn = true;").length, 2, "only the hub's answer turns it on");
  assert.match(script, /let handsOn = false;/);
  assert.match(begin, /signal: AbortSignal\.timeout\(openMostMs\)/, "a hub that never answers is said to be out of reach, not left at Loading...");
  assert.match(script, /const openMostMs = 15_000;/);
  assert.match(script, /if \(running \|\| startButton\.disabled \|\| !handsOn\) return;\n  startButton\.disabled = true;\n  run \+= 1;/, "and the camera's start refuses too, whatever calls it");
  assert.ok(script.indexOf("!handsOn) return;") < script.indexOf("await import(trackerFile)"), "before the tracker is fetched or the camera asked for");
});

test("whatever stops the camera releases it and says so: Stop while it starts, a lost camera, a tracker that dies", () => {
  const script = read("hands.js");
  assert.match(script, /say\("Getting the hand tracker ready\.\.\."\);\n  startButton\.hidden = true;\n  stopButton\.hidden = false;/, "Stop can be pressed while the tracker and camera are still getting ready");
  assert.match(script, /stream = next;\n  for \(const track of next\.getTracks\(\)\) track\.addEventListener\("ended", \(\) => \{\n    if \(stream === next\) stop\(cameraLostWords\);\n  \}\);/, "a camera unplugged or taken by another app stops everything and says so");
  assert.match(script, /const why = whyOf\(error\);\n      if \(run === mine\) stop\(why === "failed" \? trackerStoppedWords : trackerWords\(why\)\);/);
  assert.equal(trackerStoppedWords, "The hand tracker stopped working, so the camera is off. Press Start to try again.");
  assert.match(cameraLostWords, /^The camera stopped: .+ Press Start to use it again\.$/);
  const tracker = read("src/hands-tracker.tsx");
  assert.match(tracker, /overdue = setTimeout\(\(\) => fail\("failed"\), frameMostMs\);/, "a worker that never answers a frame counts as dead");
  assert.match(tracker, /export const frameMostMs = 15_000;/);
  assert.match(tracker, /const fail = \(why: FailWhy\) => \{\n      failed = why;\n      clearTimeout\(timer\);\n      clearTimeout\(overdue\);\n      worker\.terminate\(\);/);
});

test("the state and the numbers sit under the picture, never over a hand held high", () => {
  const html = read("hands.html");
  const stage = html.slice(html.indexOf('<div id="hn-stage"'), html.indexOf("</div>", html.indexOf('<div id="hn-stage"')));
  assert.doesNotMatch(stage, /hn-state|hn-stats/);
  assert.match(html, /<\/div>\n\s*<div class="hn-readout">\n\s*<p id="hn-state" class="hn-state" aria-live="polite"><\/p>\n\s*<p id="hn-stats" class="hn-stats"><\/p>\n\s*<\/div>/);
  assert.doesNotMatch(read("hands.css"), /\.hn-state[^{]*\{[^}]*position: absolute/);
});

/**
 * @param {Partial<import("./hands-page.js").CoachInput>} [over]
 * @returns {import("./hands-page.js").CoachInput}
 */
function asking(over = {}) {
  return { running: true, practising: false, problem: "", edge: false, slow: false, picture: false, mode: "asleep", awake: false, busy: false, awakeMs: 0, ...over };
}

test("the coach puts the one most useful thing first: a problem, then the hand at the edge, then a slow device, then a tip for what he's doing", () => {
  assert.deepEqual(coachWants(asking({ running: false, problem: "x", edge: true })), [], "with nothing running it says nothing");
  const all = coachWants(asking({ problem: "Too dark to see your hand. Turn a light on, or face the light.", edge: true, slow: true }));
  assert.deepEqual(all.map((one) => one.id), ["problem:Too dark to see your hand. Turn a light on, or face the light.", "edge", "slow", "wake"]);
  assert.deepEqual(all.map((one) => one.rank), [0, 1, 2, 3]);
  assert.deepEqual(coachWants(asking({ practising: true, edge: true })).map((one) => one.id), ["edge"], "practice has its own words, so no tips then");
  const tipFor = (/** @type {Partial<import("./hands-page.js").CoachInput>} */ over) => coachWants(asking(over)).map((one) => one.words);
  assert.deepEqual(tipFor({}), ["Hold an open palm up to wake it."]);
  assert.deepEqual(tipFor({ mode: "waking" }), ["Keep it still while the ring fills."]);
  assert.deepEqual(tipFor({ mode: "aim", awake: true }), ["Point to move the light. Pinch to open, fist to grab."]);
  assert.deepEqual(tipFor({ mode: "aim", awake: true, busy: true }), [], "once he's pinched or grabbed he knows");
  assert.deepEqual(tipFor({ mode: "aim", awake: true, busy: true, awakeMs: restAfterMs }), ["Drop your hand when you've finished: it goes back to sleep."]);
  assert.deepEqual(tipFor({ mode: "grab", awake: true, busy: true }), ["Move it, then open your hand to let go."]);
  assert.deepEqual(tipFor({ mode: "pinch", awake: true, busy: true }), []);
  assert.deepEqual(tipFor({ edge: true, mode: "aim", awake: true, busy: true }), ["Move a little towards the middle."]);
  assert.deepEqual(tipFor({ slow: true, mode: "pinch", awake: true }), ["This device is struggling: close other tabs and apps."]);
  assert.deepEqual(tipFor({ slow: true, picture: true, mode: "pinch", awake: true }), ["This device is struggling: close other tabs, or untick Show the picture."], "the picture costs time, so it says so when it's on");
  for (const words of Object.values(coachWords)) assert.ok(words.length <= 80 && /\.$/.test(words), words);
});

test("the coach doesn't flicker or nag: a line waits to settle, a problem stays a moment after it clears, a tip goes quiet and rests, and only a bigger problem cuts in", () => {
  const coach = createCoach();
  const dark = "Too dark to see your hand. Turn a light on, or face the light.";
  assert.equal(coach.next(asking({ problem: dark }), 0), null, "not straight away");
  let shown = null;
  for (let now = 0; now <= problemSettleMs + 100; now += 100) shown = coach.next(asking({ problem: now % 200 === 0 ? dark : "" }), now);
  assert.equal(shown?.words, dark, "a problem that comes and goes frame by frame still settles");
  assert.equal(shown?.tone, "problem");
  shown = coach.next(asking(), problemSettleMs + 1000);
  assert.equal(shown?.words, dark, "and stays a moment after it clears");
  for (let now = problemSettleMs + 1000; now < problemSettleMs + 100 + coachHoldMs + 200; now += 100) shown = coach.next(asking(), now);
  assert.equal(shown?.id, "wake", "then makes way");

  const quiet = createCoach();
  let now = 0;
  for (; now <= tipSettleMs; now += 100) shown = quiet.next(asking(), now);
  assert.equal(shown?.id, "wake");
  for (; now <= tipSettleMs + tipCapMs + 100; now += 100) shown = quiet.next(asking(), now);
  assert.equal(shown, null, "a tip says its piece, then goes quiet");
  for (; now <= tipSettleMs + tipCapMs + tipRestMs - 200; now += 500) shown = quiet.next(asking(), now);
  assert.equal(shown, null, "and rests");
  for (; now <= tipSettleMs + tipCapMs + tipRestMs + 1000; now += 100) shown = quiet.next(asking(), now);
  assert.equal(shown?.id, "wake", "before it may come back");

  const cut = createCoach();
  for (now = 0; now <= 1000; now += 100) shown = cut.next(asking(), now);
  assert.equal(shown?.id, "wake");
  for (; now <= 1000 + nudgeSettleMs + 100; now += 100) shown = cut.next(asking({ edge: true }), now);
  assert.equal(shown?.id, "edge", "the edge matters more than a tip, so it cuts in");
  const order = createCoach();
  for (now = 0; now <= 1000; now += 100) shown = order.next(asking({ edge: true }), now);
  assert.equal(shown?.id, "edge");
  shown = order.next(asking({ edge: true, problem: dark }), 1100);
  for (now = 1100; now <= 1100 + problemSettleMs + 100; now += 100) shown = order.next(asking({ edge: true, problem: dark }), now);
  assert.equal(shown?.tone, "problem");
  const switching = createCoach();
  for (now = 0; now <= 1000; now += 100) shown = switching.next(asking({ mode: "aim", awake: true }), now);
  assert.equal(shown?.id, "idle");
  shown = switching.next(asking({ mode: "grab", awake: true, busy: true }), 1100);
  assert.equal(shown, null, "a tip about what he was doing goes the moment he does something else");
  for (now = 1100; now <= 1100 + tipSettleMs; now += 100) shown = switching.next(asking({ mode: "grab", awake: true, busy: true }), now);
  assert.equal(shown?.id, "holding");
  const slow = createCoach();
  for (now = 0; now <= slowSettleMs + 600; now += 100) shown = slow.next(asking({ slow: now % 1000 < 800, mode: "pinch", awake: true, busy: true }), now);
  assert.equal(shown?.id, "slow", "a frame rate wobbling round the line still counts as slow");
  const coachReset = createCoach();
  for (now = 0; now <= 1000; now += 100) coachReset.next(asking(), now);
  coachReset.reset();
  assert.equal(coachReset.next(asking(), 1100), null, "Stop forgets everything");
  assert.equal(coach.next(asking({ running: false }), 1e6), null);
  assert.ok(coachGraceMs < coachHoldMs && tipSettleMs < tipCapMs && slowSettleMs >= 2000);
  assert.equal(slowBelow, 7, "it says the device is struggling below 7 frames a second, before taps and flicks fall apart");
});

test("the coach suggests the grey tick, or unticking it, ahead of everything for a few seconds, then rests like a tip, and never ticks it itself", () => {
  const gone = "No hand in view. Hold your hand up where the camera can see it.";
  const tick = coachWants(asking({ problem: gone, greyAdvice: "tick" }));
  assert.deepEqual(tick.map((one) => one.id), ["grey:tick", `problem:${gone}`, "wake"]);
  assert.equal(tick[0].words, "This camera looks black and white: tick Help with a grey camera in More options.");
  assert.ok(tick[0].rank < tick[1].rank, "it explains the missing hand, so it may cut in over it");
  assert.equal(coachWants(asking({ greyAdvice: "untick" }))[0].words, "This picture has colour: untick Help with a grey camera in More options.");
  assert.deepEqual(coachWants(asking({ practising: true, greyAdvice: "tick" })).map((one) => one.id), ["grey:tick"], "practice can't work without it either");
  assert.deepEqual(coachWants(asking({ greyAdvice: "" })).map((one) => one.id), ["wake"]);
  assert.match(read("hands.html"), /Help with a grey \(night-vision\) camera/, "the words name the tick as it's labelled");
  assert.match(read("hands.html"), /<summary>More options<\/summary>/);
  const coach = createCoach();
  let shown = null;
  let now = 0;
  for (; now <= 2000; now += 100) shown = coach.next(asking({ problem: gone }), now);
  assert.equal(shown?.tone, "problem");
  const from = now;
  for (; now <= from + tipSettleMs + 100; now += 100) shown = coach.next(asking({ problem: gone, greyAdvice: "tick" }), now);
  assert.equal(shown?.id, "grey:tick", "it cuts in over the missing hand");
  for (; now <= from + tipSettleMs + tipCapMs + 200; now += 100) shown = coach.next(asking({ problem: gone, greyAdvice: "tick" }), now);
  assert.equal(shown?.tone, "problem", "says its piece, then the problem comes back");
  for (; now <= from + tipSettleMs + tipCapMs + tipRestMs - 500; now += 500) shown = coach.next(asking({ problem: gone, greyAdvice: "tick" }), now);
  assert.equal(shown?.tone, "problem", "and it rests");
  for (; now <= from + tipSettleMs + tipCapMs + tipRestMs + 1000; now += 100) shown = coach.next(asking({ problem: gone, greyAdvice: "tick" }), now);
  assert.equal(shown?.id, "grey:tick", "before it may say it again");
  const page = read("hands.js");
  assert.match(page, /greyAdvice: source === "" \? greyWatch\.advice\(greyTick\.checked, now\) : ""/, "only for a camera, never a sensor or a recording");
  assert.equal(page.split("greyTick.checked =").length, 2, "the tick is only ever set from what was remembered: the page never ticks it");
  assert.match(page, /greyTick\.checked = stored\(greyStore\) === "yes";/);
});

test("the coach's line sits above or below the hand, never over it, and a hand near the picture's edge is noticed", () => {
  const at = (/** @type {number} */ low, /** @type {number} */ high) => ({ points: /** @type {[number, number, number][]} */ ([[0.5, low, 0], [0.5, high, 0]]) });
  assert.equal(coachPlace([]), "bottom");
  assert.equal(coachPlace([at(0.3, 0.6)]), "bottom");
  assert.equal(coachPlace([at(0.4, 0.9)]), "top", "a hand low in the picture puts the line at the top");
  assert.equal(coachPlace([at(0.05, 0.85)]), "bottom", "a hand filling the picture: whichever side has more room");
  assert.equal(coachPlace([at(0.15, 0.95)]), "top");
  assert.equal(coachPlace([at(0.2, 0.5), at(0.5, 0.95)]), "top", "both hands count");
  assert.equal(nearEdge([[0.5, 0.5, 0], [0.6, 0.6, 0]]), false);
  assert.equal(nearEdge([[0.5, 0.5, 0], [0.98, 0.6, 0]]), true);
  assert.equal(nearEdge([[0.5, 0.02, 0]]), true);
  assert.equal(edgeShare, 0.04);
  const html = read("hands.html");
  const stage = html.slice(html.indexOf('<div id="hn-stage"'), html.indexOf('<div class="hn-readout">'));
  assert.match(stage, /<p id="hn-coach" class="hn-coach" aria-live="polite" hidden><\/p>/);
  const css = read("hands.css");
  assert.match(css, /\.hn-coach\.is-top \{\n  top: 12px;\n  bottom: auto;\n\}/);
});

test("the mini wall maps the engine's spot onto a 16:9 box, keeps the light inside it, and names what the light would do", () => {
  assert.deepEqual(wallSpot(0, 0, 480, 270), { x: 240, y: 135 });
  const inset = 480 * wallInset;
  assert.deepEqual(wallSpot(-1, -1, 480, 270), { x: inset, y: inset }, "the top left corner of the wall");
  const corner = wallSpot(1, 1, 480, 270);
  assert.ok(Math.abs(corner.x - (480 - inset)) < 1e-9 && Math.abs(corner.y - (270 - inset)) < 1e-9);
  assert.deepEqual(wallSpot(5, -9, 480, 270), wallSpot(1, -1, 480, 270), "never off the wall");
  assert.ok(inset > 480 * wallRing, "the whole light shows even at the edge");
  assert.equal(wallWords(state(), false), "asleep, nothing moves");
  assert.equal(wallWords(state({ mode: "waking", waking: 0.3 }), false), "waking up");
  assert.equal(wallWords(state({ mode: "aim", awake: true }), false), "pointing");
  assert.equal(wallWords(state({ mode: "pinch", awake: true }), false), "pinching");
  assert.equal(wallWords(state({ mode: "grab", awake: true }), false), "holding");
  assert.equal(wallWords(state({ mode: "stretch", awake: true }), false), "stretching with both hands");
  assert.equal(wallWords(state({ mode: "aim", awake: true }), true), "tapped");
  assert.equal(wallWords(state(), true), "asleep, nothing moves", "nothing is tapped while it sleeps");
  let trail = addTrail([], { x: 0, y: 0 });
  trail = addTrail(trail, { x: 0, y: 0 });
  assert.equal(trail.length, 1, "standing still adds nothing");
  for (let n = 0; n < 40; n += 1) trail = addTrail(trail, { x: n / 40, y: 0 });
  assert.equal(trail.length, trailMost);
  /** @type {string[]} */
  const calls = [];
  const pen = /** @type {import("./hands-draw.js").Pen} */ ({ fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", shadowBlur: 0, shadowColor: "", globalAlpha: 1, clearRect: () => calls.push("clear"), fillRect: () => calls.push("fillRect"), beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => calls.push(`arc(${Math.round(x)},${Math.round(y)},${Math.round(r)})`), stroke: () => {}, fill: () => {} });
  drawWall(pen, 480, 270, { state: state(), trail: [], flash: 0 });
  assert.deepEqual(calls, ["clear", "fillRect"], "asleep, an empty wall");
  calls.length = 0;
  drawWall(pen, 480, 270, { state: state({ mode: "aim", awake: true, x: 1, y: -1 }), trail: [], flash: 0 });
  const ringAim = calls.find((call) => call.startsWith(`arc(${Math.round(480 - inset)},${Math.round(inset)},`));
  calls.length = 0;
  drawWall(pen, 480, 270, { state: state({ mode: "pinch", awake: true, x: 1, y: -1 }), trail: [], flash: 0 });
  const ringPinch = calls.find((call) => call.startsWith(`arc(${Math.round(480 - inset)},${Math.round(inset)},`));
  assert.ok(ringAim !== undefined && ringPinch !== undefined);
  assert.ok(Number(ringPinch.split(",")[2].slice(0, -1)) < Number(ringAim.split(",")[2].slice(0, -1)), "the ring tightens on a pinch, as it does on the wall");
  const script = read("hands.js");
  assert.match(script, /if \(pen !== null\) drawWall\(pen, wallCanvas\.width, wallCanvas\.height, \{ state, trail, flash: since < flashMs \? since \/ flashMs : 0 \}\);/, "drawn from the engine's own state, nothing extra sent");
  assert.doesNotMatch(script.slice(script.indexOf("function showWall"), script.indexOf("function drawGlyph")), /sender|post|fetch/);
});

test("the page's words are at least 12 px, its buttons 44 px, and it lays out in one column on a phone", () => {
  const css = read("hands.css");
  for (const [, size] of css.matchAll(/font-size: ([0-9.]+)rem/g)) assert.ok(Number(size) >= 0.75, `${size}rem is at least 12 px`);
  assert.doesNotMatch(css, /font-size: \d+px/);
  assert.match(css, /@media \(min-width: 760px\) \{\n  \.hn-main \{\n    grid-template-columns: minmax\(0, 1fr\) minmax\(17rem, 22rem\);/);
  assert.match(css, /\.hn-main \{\n  display: grid;\n  grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(css, /\.hn-status\.is-on \{\n  position: sticky;/, "the camera-on line stays in view while it's on");
  const html = read("hands.html");
  for (const id of ["hn-coach", "hn-wall", "hn-wall-words", "hn-progress", "hn-done-mark", "hn-meter", "hn-meter-fill", "hn-meter-mark", "hn-checks", "hn-meter-label", "hn-next", "hn-learned"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
});

test("while the engine has paused because he's talking with his hand, the coach says so ahead of any tip, after a moment, without flickering", () => {
  const awake = { mode: "aim", awake: true };
  const wants = coachWants(asking({ ...awake, paused: true, slow: true, edge: true }));
  assert.deepEqual(wants.map((one) => one.id), ["edge", "paused", "slow", "idle"]);
  assert.deepEqual(wants.map((one) => one.rank), [1, 2, 2, 3], "a problem or a hand at the edge still comes first, and a tip after");
  assert.equal(wants[1].words, "Paused: hold your palm up still to carry on.");
  assert.equal(wants[1].tone, "nudge");
  assert.deepEqual(coachWants(asking({ ...awake, practising: true, paused: true })).map((one) => one.id), ["paused"], "practice needs to know too");
  assert.deepEqual(coachWants(asking({ ...awake, paused: false })).map((one) => one.id), ["idle"]);

  const coach = createCoach();
  let now = 0;
  let shown = null;
  for (; now <= 1000; now += 100) shown = coach.next(asking(awake), now);
  assert.equal(shown?.id, "idle");
  const from = now;
  for (; now < from + pausedSettleMs; now += 100) shown = coach.next(asking({ ...awake, paused: true }), now);
  assert.equal(shown?.id, "idle", "a pause that is over in a moment never shows");
  for (; now <= from + pausedSettleMs + 100; now += 100) shown = coach.next(asking({ ...awake, paused: true }), now);
  assert.equal(shown?.id, "paused", "then it cuts in over the tip");
  for (; now <= from + 5000; now += 100) {
    shown = coach.next(asking({ ...awake, paused: now % 300 !== 0 }), now);
    assert.equal(shown?.id, "paused", `a pause that drops out for a frame doesn't flicker (${now})`);
  }
  for (; now <= from + 5000 + coachGraceMs + 100; now += 100) shown = coach.next(asking({ ...awake, busy: true }), now);
  assert.equal(shown, null, "once he carries on the line goes");

  const brief = createCoach();
  for (now = 0; now <= 3000; now += 100) {
    shown = brief.next(asking({ ...awake, busy: true, paused: now % 1000 < pausedSettleMs - 200 }), now);
    assert.equal(shown, null, `pauses that keep ending before they settle stay quiet (${now})`);
  }
  const dark = "Too dark to see your hand. Turn a light on, or face the light.";
  const outranked = createCoach();
  for (now = 0; now <= 1000; now += 100) shown = outranked.next(asking({ ...awake, paused: true }), now);
  assert.equal(shown?.id, "paused");
  for (; now <= 1000 + problemSettleMs + 100; now += 100) shown = outranked.next(asking({ ...awake, paused: true, problem: dark }), now);
  assert.equal(shown?.tone, "problem", "a problem still cuts in");
});

test("a grab or pinch the engine didn't count gets one brief soft hint saying why, at most once every 20 seconds", () => {
  assert.equal(refusedWords({ ms: 0, move: "grab", why: "unsettled" }), "Hold still a moment before you grab.");
  assert.equal(refusedWords({ ms: 0, move: "pinch", why: "unsettled" }), "Hold still a moment before you pinch.");
  assert.equal(refusedWords({ ms: 0, move: "grab", why: "not-facing" }), "Turn your palm to the wall before you grab.");
  assert.equal(refusedWords({ ms: 0, move: "pinch", why: "not-facing" }), "Turn your palm to the wall before you pinch.");
  assert.equal(refusedRestMs, 20_000);
  assert.ok(refusedSettleMs < refusedShowMs && refusedShowMs <= 3_000);
  const awake = { mode: "aim", awake: true };
  const hinted = coachWants(asking({ ...awake, refused: { ms: 100, move: "grab", why: "unsettled" } }));
  assert.deepEqual(hinted.map((one) => [one.id, one.tone, one.rank]), [["refused", "tip", 2], ["idle", "tip", 3]], "a soft tip, but ahead of the usual one");
  assert.deepEqual(coachWants(asking({ ...awake, refused: { ms: refusedShowMs, move: "grab", why: "unsettled" } })).map((one) => one.id), ["idle"], "only just after it happened");
  assert.deepEqual(coachWants(asking({ ...awake, paused: true, refused: { ms: 100, move: "grab", why: "unsettled" } })).map((one) => one.id), ["paused", "idle"], "while paused, the pause is the reason");

  const coach = createCoach();
  /** @type {import("./hands-page.js").CoachLine | null} */
  let shown = null;
  /** @type {{ at: number, words: string }[]} */
  const hints = [];
  let refusedAt = -Infinity;
  for (let now = 0; now <= 60_000; now += 100) {
    if (now % 5_000 === 2_000) refusedAt = now;
    shown = coach.next(asking({ ...awake, busy: true, refused: refusedAt === -Infinity ? null : { ms: now - refusedAt, move: "grab", why: "unsettled" } }), now);
    if (shown?.id === "refused" && (hints.length === 0 || now - hints[hints.length - 1].at > refusedShowMs)) hints.push({ at: now, words: shown.words });
    if (shown?.id === "refused") assert.ok(now - refusedAt < refusedShowMs, `brief (${now})`);
  }
  assert.deepEqual(hints.map((one) => one.at - ((one.at - refusedSettleMs) % 100)), [2_000 + refusedSettleMs, 22_000 + refusedSettleMs, 42_000 + refusedSettleMs], "a refusal every five seconds is hinted at once every twenty, a moment after it happens");
  assert.equal(hints[0].words, "Hold still a moment before you grab.");

  const over = createCoach();
  let now = 0;
  for (; now <= 1000; now += 100) shown = over.next(asking(awake), now);
  assert.equal(shown?.id, "idle");
  const at = now;
  for (; now <= at + refusedSettleMs + 100; now += 100) shown = over.next(asking({ ...awake, refused: { ms: now - at, move: "pinch", why: "not-facing" } }), now);
  assert.equal(shown?.words, "Turn your palm to the wall before you pinch.", "it cuts in over the usual tip");
});

test("the mini wall shows a pause: the light dimmed with a pause mark, the words say the light still follows, and the wall is told too", () => {
  const awake = state({ mode: "aim", awake: true, x: 0.2, y: -0.3 });
  assert.equal(wallWords(awake, false, true), pausedWallWords);
  assert.equal(`On the wall: ${pausedWallWords}`, "On the wall: paused, the light still follows");
  assert.equal(wallWords(awake, false, false), "pointing");
  assert.equal(wallWords(awake, true, true), "tapped");
  assert.equal(wallWords(state(), false, true), "asleep, nothing moves", "asleep is never paused");
  /** @type {string[]} */
  const calls = [];
  let alpha = 1;
  const pen = /** @type {import("./hands-draw.js").Pen} */ ({ fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", shadowBlur: 0, shadowColor: "", set globalAlpha(value) { alpha = value; }, get globalAlpha() { return alpha; }, clearRect: () => calls.push("clear"), fillRect: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => calls.push(`bar(${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)})`), beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => calls.push(`arc(${Math.round(x)},${Math.round(y)},${Math.round(r)})@${alpha}`), stroke: () => {}, fill: () => calls.push("fill") });
  drawPaused(pen, 480, 270, state());
  drawPaused(pen, 480, 270, state({ mode: "grab", awake: true }));
  assert.deepEqual(calls, [], "nothing while asleep or holding");
  drawPaused(pen, 480, 270, awake);
  const spot = wallSpot(0.2, -0.3, 480, 270);
  const radius = 480 * wallRing;
  assert.equal(calls[0], `arc(${Math.round(spot.x)},${Math.round(spot.y)},${Math.round(radius * 1.8)})@0.6`, "a shade over the light dims it");
  assert.equal(calls[1], "fill");
  const bars = calls.filter((call) => call.startsWith("bar("));
  assert.equal(bars.length, 2, "two bars: a pause mark");
  for (const bar of bars) {
    const [x, y, w, h] = bar.slice(4, -1).split(",").map(Number);
    assert.ok(Math.abs(x + w / 2 - spot.x) < radius && Math.abs(y + h / 2 - spot.y) < 1 && h > w, bar);
  }
  assert.equal(alpha, 1);
  const script = read("hands.js");
  assert.match(script, /if \(pen !== null && paused\) drawPaused\(pen, wallCanvas\.width, wallCanvas\.height, state\);/);
  assert.match(script, /const listening = engine\.listening\(\);\n  paused = listening\.paused;/, "the pause comes from the engine on this device");
  assert.match(script, /sender\?\.take\(signals\.take\(events, frame\.t, listening\.paused\), state\.awake\);/, "and the wall hears of it only as the sender's pause and resume");
});

test("the picture of the wall leaves its words room beside it, however big the text", () => {
  assert.match(readFileSync(new URL("./hands.css", import.meta.url), "utf8"), /\.hn-wall-words \{[^}]*overflow-wrap: anywhere;/);
  assert.match(readFileSync(new URL("./hands.css", import.meta.url), "utf8"), /\.hn-wall-box \{\n  display: grid;\n  grid-template-columns: minmax\(0, min\(11rem, 55%\)\) minmax\(0, 1fr\);/);
});
