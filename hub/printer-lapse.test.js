// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { endRecording, lapseCount, noVideoWords, videoName, videoSize, videoTypeOf, videoTypes, videoWidthMost } from "./printer-lapse.js";

const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
const player = readFileSync(new URL("./printer-lapse.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

test("a video is offered only where the browser can record a canvas, and otherwise the phone says so in a plain line", () => {
  class Canvas {
    captureStream() {}
  }
  const recorder = (/** @type {string[]} */ can) => Object.assign(function Recorder() {}, { isTypeSupported: (/** @type {string} */ type) => can.includes(type) });
  assert.equal(videoTypeOf({ MediaRecorder: recorder(["video/webm", "video/mp4"]), HTMLCanvasElement: Canvas }), "video/webm");
  assert.equal(videoTypeOf({ MediaRecorder: recorder(["video/mp4"]), HTMLCanvasElement: Canvas }), "video/mp4");
  assert.equal(videoTypeOf({ MediaRecorder: recorder(videoTypes), HTMLCanvasElement: Canvas }), videoTypes[0]);
  assert.equal(videoTypeOf({ MediaRecorder: recorder([]), HTMLCanvasElement: Canvas }), null);
  assert.equal(videoTypeOf({ HTMLCanvasElement: Canvas }), null);
  assert.equal(videoTypeOf({ MediaRecorder: recorder(videoTypes), HTMLCanvasElement: class {} }), null);
  assert.equal(videoTypeOf({ MediaRecorder: recorder(videoTypes) }), null);
  assert.match(noVideoWords, /^This browser can't make a video/);
  assert.match(player, /if \(type === null\) \{\n    line\.textContent = noVideoWords;\n    return;\n  \}/);
});

test("the file is named after the print's id, sized for a phone, and counted in plain words", () => {
  assert.deepEqual([videoName("0123456789ab", "video/webm;codecs=vp9"), videoName("0123456789ab", "video/mp4")], ["timelapse-0123456789ab.webm", "timelapse-0123456789ab.mp4"]);
  assert.deepEqual([videoSize(1920, 1080), videoSize(640, 480), videoSize(0, 0), videoSize(1281, 721)], [{ width: videoWidthMost, height: 720 }, { width: 640, height: 480 }, { width: 640, height: 360 }, { width: 1280, height: 720 }]);
  assert.deepEqual([lapseCount(0, 5), lapseCount(4, 5), lapseCount(9, 5)], ["Picture 1 of 5", "Picture 5 of 5", "Picture 5 of 5"]);
});

test("the video is made on the phone and saved by the phone: nothing is ever sent back to the hub", () => {
  assert.equal(player.match(/fetch\(/g)?.length, 1, "the one request is the list of pictures");
  assert.match(player, /fetch\(`\/api\/printer\/lapses\/\$\{id\}`\)/);
  assert.doesNotMatch(player, /method:|POST|PUT|FormData|sendBeacon|XMLHttpRequest|WebSocket|innerHTML|getUserMedia|getDisplayMedia|[Aa]udio/);
  assert.match(player, /canvas\.captureStream\(lapse\.fps\)/);
  assert.match(player, /new MediaRecorder\(stream, \{ mimeType: type \}\)/);
  assert.match(player, /link\.download = videoName\(lapse\.id, type\);/);
  assert.match(player, /if \(mine !== asked \|\| !isLapse\(lapse\) \|\| lapse\.id !== id\) return;/);
});

test("the timelapse sits in the past print's sheet with a scrubber, play and save, opened with the sheet and stopped when it closes", () => {
  assert.match(card, /cardSheets\?\.open\(\/\*\* @type \{HTMLDialogElement\} \*\/ \(part\("printer-past-sheet"\)\), from\);\n  void openLapse\(view\.id, holder\);/);
  assert.match(player, /part\("printer-past-sheet"\)\.addEventListener\("close", closeLapse\);/);
  assert.match(player, /loop: false/);
  const sheet = /<dialog id="printer-past-sheet"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? "";
  for (const id of ["printer-lapse", "printer-lapse-scrub", "printer-lapse-count", "printer-lapse-play", "printer-lapse-save", "printer-lapse-line"]) assert.ok(sheet.includes(`id="${id}"`) && player.includes(`part("${id}")`), id);
  assert.match(sheet, /<div id="printer-lapse" class="printer-lapse" hidden>/);
  assert.match(sheet, /<input id="printer-lapse-scrub" class="printer-lapse-scrub" type="range"/);
  assert.match(style, /\n\.printer-lapse\[hidden\] \{\n  display: none;\n\}/);
  const rule = /\n\.printer-lapse-scrub \{\n([^}]*)\}/.exec(style)?.[1] ?? "";
  assert.match(rule, /min-height: 44px;/);
});

test("however saving ends, the recorder is stopped and the canvas's stream let go: closing the sheet half-way leaves nothing running", () => {
  const saving = player.slice(player.indexOf("async function saveVideo()"));
  assert.match(saving, /\} finally \{\n    endRecording\(recording, filming\);/);
  assert.match(saving, /if \(shown !== lapse\) throw new Error\("closed"\);/);
  const made = (/** @type {string} */ state) => {
    const seen = { stops: 0, tracks: 0 };
    const recorder = { state, stop: () => void (seen.stops += 1) };
    const stream = { getTracks: () => [{ stop: () => void (seen.tracks += 1) }, { stop: () => void (seen.tracks += 1) }] };
    return { seen, recorder, stream };
  };
  const running = made("recording");
  endRecording(running.recorder, running.stream);
  assert.deepEqual(running.seen, { stops: 1, tracks: 2 });
  const finished = made("inactive");
  endRecording(finished.recorder, finished.stream);
  assert.deepEqual(finished.seen, { stops: 0, tracks: 2 }, "a recorder that already stopped isn't stopped twice");
  const broken = made("paused");
  broken.recorder.stop = () => {
    throw new Error("InvalidStateError");
  };
  assert.doesNotThrow(() => endRecording(broken.recorder, broken.stream));
  assert.equal(broken.seen.tracks, 2);
  assert.doesNotThrow(() => endRecording(null, null));
});
