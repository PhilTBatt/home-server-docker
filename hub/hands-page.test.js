// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { bones, drawHand, drawScene, fingertips, followedIndex, inkFor, inks, onCanvas, palmOnCanvas, spotOnCanvas } from "./hands-draw.js";
import { openPose, placed } from "./hands-glyph.js";
import { brightnessOf, cameraChoices, cameraLostWords, cameraStore, cameraWanted, cameraWords, cantStartWords, createRate, darkBelow, eased, farBelowPixels, featureGate, hiddenWords, hubTroubleWords, isPhone, loginWords, noHandAfterMs, offWords, pickedCamera, problemFor, stateWords, statsWords, statusOff, statusOn, trackerStoppedWords, trackerWords, unreachableWords, whyOf } from "./hands-page.js";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const scripts = ["hands.js", "hands-crop.js", "hands-draw.js", "hands-follow.js", "hands-glyph.js", "hands-page.js", "hands-practice.js", "hands-prepare.js", "hands-send.js"];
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
  const fine = { dark: false, seen: { hands: 1, span: 0.2, cut: false }, pixels: 144, sinceHandMs: 0 };
  assert.equal(problemFor(fine), "");
  assert.equal(problemFor({ ...fine, dark: true, seen: { hands: 0, span: 0, cut: false }, pixels: 0 }), "Too dark to see your hand. Turn a light on, or face the light.");
  assert.equal(problemFor({ ...fine, dark: true }), "", "a dark room with the hand plainly followed isn't a problem");
  assert.equal(problemFor({ ...fine, seen: { hands: 1, span: 0.2, cut: true } }), "Your hand is half out of view. Bring it back towards the middle.");
  assert.equal(problemFor({ ...fine, pixels: farBelowPixels - 1 }), "You're too far away to see your fingers clearly. Come closer.");
  assert.equal(problemFor({ ...fine, pixels: farBelowPixels }), "");
  assert.equal(problemFor({ ...fine, seen: { hands: 1, span: 0.01, cut: false } }), "", "a fist's short span isn't far away: it goes by the hand's size in pixels");
  assert.equal(problemFor({ ...fine, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: noHandAfterMs - 1 }), "", "not straight away");
  assert.equal(problemFor({ ...fine, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: noHandAfterMs }), "No hand in view. Hold your hand up where the camera can see it.");
  assert.equal(problemFor({ dark: true, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: 99_999 }), "Too dark to see your hand. Turn a light on, or face the light.", "the darkness comes before no hand: it explains it");
  assert.equal(problemFor({ ...fine, pixels: 0 }), "", "a hand with no size yet isn't called far");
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
  assert.equal(stateWords(state()), "Asleep. Hold up an open palm to wake it.");
  assert.equal(stateWords(state({ mode: "waking", waking: 0.4 })), "Waking: keep your palm up...");
  assert.equal(stateWords(state({ mode: "aim", awake: true })), "Awake: pointing.");
  assert.equal(stateWords(state({ mode: "pinch", awake: true })), "Awake: pinching.");
  assert.equal(stateWords(state({ mode: "grab", awake: true })), "Awake: holding.");
  assert.equal(stateWords(state({ mode: "stretch", awake: true })), "Awake: stretching with both hands.");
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
  assert.match(html, /<a href="\/">Back to the hub<\/a>/);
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
  assert.match(script, /document\.addEventListener\("visibilitychange", \(\) => \{\n  if \(document\.hidden && \(running \|\| startButton\.disabled\)\) stop\(hiddenWords\);\n\}\);/, "hidden stops it and says so");
  assert.doesNotMatch(script, /visibilitychange[^]{0,200}start\(/, "and it never starts again by itself");
  assert.deepEqual(script.match(/(?<![.\w])start\(\)/g), ["start()", "start()"], "only the Start button starts it: the function and its one caller");
  assert.match(script, /if \(run !== mine\) \{\n    for \(const track of next\.getTracks\(\)\) track\.stop\(\);\n    return false;\n  \}/, "a camera that arrives after Stop is released at once");
  assert.match(script, /if \(document\.hidden\) return stop\(hiddenWords\);/);
  assert.ok(script.indexOf("await loaded.startTracker({})") < script.indexOf('await showCamera(stored(cameraStore) ?? "", mine)'), "the tracker is made ready first, so with the switch off the camera never comes on");
  assert.match(script, /status\.textContent = statusOn;/);
  assert.match(script, /status\.textContent = statusOff;/);
  assert.doesNotMatch(script, /autoplay|setTimeout\(start|setInterval\(start/);
});

test("pictures never leave the device: no script of the hand page can send, save or log one", () => {
  for (const name of scripts) assert.ok(readdirSync(here).includes(name), name);
  assert.deepEqual(sources.sort(), ["hands-core.ts", "hands-tracker.tsx", "hands-worker.tsx"]);
  for (const name of [...scripts, ...sources.map((one) => `src/${one}`)]) {
    const text = read(name);
    assert.doesNotMatch(text, /toDataURL|toBlob|convertToBlob|MediaRecorder|captureStream|sendBeacon|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|indexedDB|caches\.|showSaveFilePicker|createObjectURL|console\.|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|importScripts|https?:\/\/(?!hub\.home\b)/, name);
    assert.deepEqual(text.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)|\/\*(?!\*)|^\s*\*\s+[A-Z][a-z]+ /.test(line)), [], `${name} has no comments`);
    if (name !== "hands.js" && name !== "src/hands-core.ts") assert.doesNotMatch(text, /\bfetch\(/, name);
    if (name !== "hands.js") assert.doesNotMatch(text, /localStorage/, name);
  }
  const page = read("hands.js");
  assert.deepEqual([...page.matchAll(/fetch\(([^,)]*)/g)].map(([, asked]) => asked), ["path", '"/api/system/features"'], "two requests: a move or gesture, and the features read");
  assert.match(page, /await fetch\(path, \{ method: "POST", headers: \{ "Content-Type": "application\/json" \}, body: JSON\.stringify\(body\), cache: "no-store" \}\);/);
  assert.match(page, /sender = createSender\(\{ post: postJson,/, "the only thing that posts is the sender, which makes its bodies in hands-send.js");
  assert.equal(page.split("postJson").length, 3);
  assert.doesNotMatch(page, /\bmode: "|credentials:/);
  assert.deepEqual([...page.matchAll(/(?<!function )\bstore\(([a-zA-Z]+),/g)].map(([, key]) => key).sort(), ["cameraStore", "pictureStore", "tuningStore"], "what it remembers: which camera, the tick, the tuning numbers");
  assert.match(page, /function stored\(key\) \{\n  try \{\n    return window\.localStorage\.getItem\(key\);\n  \} catch \{\n    return null;\n  \}\n\}/);
  assert.match(page, /function store\(key, value\) \{\n  try \{/);
  assert.equal(page.split("getImageData(").length, 2, "the page reads pixels once, a 16 by 9 thumbnail, to tell whether the room is dark");
  assert.match(page, /dark = brightnessOf\(pen\.getImageData\(0, 0, sampleWide, sampleHigh\)\.data\) < darkBelow;/, "and keeps one true-or-false from it");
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
  assert.equal(hubTroubleWords, "The hub didn't answer properly. Wait a minute, then reload this page.");
});

test("with the switch off the page stays shut: nothing to press, no camera, nothing sent", () => {
  const script = read("hands.js");
  const begin = script.slice(script.indexOf("async function begin()"), script.indexOf("\n}\n", script.indexOf("async function begin()")));
  assert.match(begin, /const opening = featureGate\(reply === null \? null : \{ status: reply\.status, body \}\);\n  if \(!opening\.open\) return say\(opening\.words\);\n  handsOn = true;\n  sender = createSender\(/, "it reads the switch first and goes no further when it's off");
  assert.ok(begin.indexOf("if (!opening.open) return") < begin.indexOf("all.hidden = false;"), "the controls stay hidden");
  assert.equal(script.split("handsOn = true;").length, 2, "only the hub's answer turns it on");
  assert.match(script, /let handsOn = false;/);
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
