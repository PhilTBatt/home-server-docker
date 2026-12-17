// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { behindMostMs, chooseFileWords, createGate, createReplay, doorAddress, doorHost, doorPort, doorStats, doorWords, emptyEveryMs, framesMost, handShare, isDoor, lateShownWithinMs, latenessOf, loopGapMs, messageMost, readMessage, readRecording, recordingAspect, recordingChoice, recordingLabel, recordingMark, recordingMostBytes, recordingMostFrames, recordingName, recordingSource, recordingTooBig, rateSlackShare, refusedMany, retryFirstMs, retryMostMs, retryMs, saveMostFrames, sensorBlockedWords, sensorChoice, sensorLabel, sourceChoices, statusRecording, statusSensor, unreadableWords, writeRecording } from "./hands-door.js";
import { readHandFrame } from "./hands-format.js";
import { noHandAfterMs, problemFor } from "./hands-page.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");

/**
 * @param {number} t
 * @param {number} [hands]
 * @returns {import("./hands-format.js").HandFrame}
 */
function frame(t, hands = 1) {
  return { v: 1, t, source: "test", aspect: 16 / 9, hands: Array.from({ length: hands }, (_, at) => ({ side: at === 0 ? /** @type {const} */ ("right") : /** @type {const} */ ("left"), sure: 0.9, points: Array.from({ length: 21 }, (_, n) => /** @type {[number, number, number]} */ ([0.25 + at * 0.4 + n * 0.005, 0.5 - n * 0.01, 0 - n * 0.001])) })) };
}

test("the sensor's door is one address on this laptop and nowhere else", () => {
  assert.equal(doorAddress, "ws://127.0.0.1:8787");
  assert.equal(doorAddress, `ws://${doorHost}:${doorPort}`);
  assert.equal(doorHost, "127.0.0.1");
});

test("a message from the sensor is one strict hand frame as JSON text, and anything else is refused with a plain reason", () => {
  const good = frame(1234.5, 2);
  assert.deepEqual(readMessage(JSON.stringify(good)), good);
  assert.ok(JSON.stringify(good).length < 3072, "two hands fit in 3 KB");
  assert.deepEqual(readMessage(new ArrayBuffer(8)), { refused: "The sensor must send text: one hand frame as JSON in each message" });
  assert.deepEqual(readMessage(null), { refused: "The sensor must send text: one hand frame as JSON in each message" });
  assert.deepEqual(readMessage("{"), { refused: "That message isn't JSON" });
  assert.deepEqual(readMessage("[]"), { refused: "A hand frame needs exactly v, t, source, aspect and hands" });
  assert.deepEqual(readMessage(JSON.stringify({ ...good, picture: "x" })), { refused: "A hand frame needs exactly v, t, source, aspect and hands" }, "nothing extra rides along");
  assert.deepEqual(readMessage(JSON.stringify({ ...good, v: 2 })), { refused: "This reads hand frames of version 1 only" });
  assert.equal(messageMost, 8192);
  const fat = JSON.stringify({ ...good, source: "x".repeat(messageMost) });
  assert.deepEqual(readMessage(fat), { refused: "A hand frame is under 3 KB, and this message is over 8 KB" }, "refused by its size before it's even read");
  assert.deepEqual(readMessage(" ".repeat(messageMost + 1)), { refused: "A hand frame is under 3 KB, and this message is over 8 KB" });
});

test("frames beyond 120 a second are dropped and counted, and the count starts again as the second moves on", () => {
  const gate = createGate();
  const text = JSON.stringify(frame(1));
  let kept = 0;
  for (let n = 0; n < 300; n += 1) if ("frame" in gate.take(text, 1000 + n)) kept += 1;
  assert.equal(kept, framesMost);
  assert.equal(framesMost, 120);
  assert.deepEqual(gate.counts(), { taken: 120, refused: 0, dropped: 180, row: 0, first: "" });
  assert.ok("frame" in gate.take(text, 2001), "a second later there's room again");
  const steady = createGate();
  for (let n = 0; n < 600; n += 1) steady.take(text, n * (1000 / 60));
  assert.equal(steady.counts().dropped, 0, "sixty a second all get through");
});

test("a refused frame is counted and dropped, and only after many in a row does the page say the sensor can't be read, with the first reason", () => {
  const gate = createGate();
  const good = JSON.stringify(frame(1));
  assert.deepEqual(gate.take("{", 0), { refused: "That message isn't JSON" });
  assert.equal(gate.unreadable(), false, "one bad frame is just dropped");
  for (let n = 1; n < refusedMany - 1; n += 1) gate.take("[]", n * 20);
  assert.equal(gate.unreadable(), false);
  gate.take("[]", 5000);
  assert.equal(gate.unreadable(), true);
  assert.deepEqual(gate.counts(), { taken: 0, refused: refusedMany, dropped: 0, row: refusedMany, first: "That message isn't JSON" });
  assert.equal(doorWords({ phase: "unreadable", reason: gate.counts().first }), "The sensor is sending something this page can't read: That message isn't JSON.");
  assert.ok("frame" in gate.take(good, 6000));
  assert.equal(gate.unreadable(), false, "one good frame and it's readable again");
  assert.deepEqual(gate.counts(), { taken: 1, refused: refusedMany, dropped: 0, row: 0, first: "" });
  gate.take("[]", 6100);
  assert.equal(gate.counts().first, "A hand frame needs exactly v, t, source, aspect and hands", "the reason is the first of the newest run");
  gate.reset();
  assert.deepEqual(gate.counts(), { taken: 0, refused: 0, dropped: 0, row: 0, first: "" });
  assert.equal(refusedMany, 30);
});

test("it tries the sensor again politely: half a second, then twice as long each time, never more often than every five seconds", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 50].map(retryMs), [500, 1000, 2000, 4000, 5000, 5000, 5000]);
  assert.equal(retryMs(0), retryFirstMs);
  assert.equal(retryMs(1e9), retryMostMs);
});

test("the words for each state of the door are plain", () => {
  assert.equal(doorWords({ phase: "connecting" }), "Looking for a sensor program on this laptop...");
  assert.equal(doorWords({ phase: "waiting" }), "Connected to the sensor program. Waiting for its first hand frame...");
  assert.equal(doorWords({ phase: "retrying", retryMs: 4000 }), "No sensor program is answering on this laptop (ws://127.0.0.1:8787). Trying again in 4 seconds.");
  assert.equal(doorWords({ phase: "retrying", retryMs: 500 }), "No sensor program is answering on this laptop (ws://127.0.0.1:8787). Trying again in 1 second.");
  assert.equal(doorWords({ phase: "live" }), "");
  assert.equal(doorWords({ phase: "unreadable" }), `${unreadableWords}: no reason given.`);
  assert.equal(statusSensor, "The camera is off. A sensor program on this laptop is sending hands: they stay on this laptop, and only your moves go to the hub.");
  assert.equal(statusRecording, "The camera is off. This is a recording being replayed, not a live hand.");
  assert.equal(recordingMark, "A recording, not live");
  assert.equal(chooseFileWords, "Choose a recording file first, then press Start.");
});

test("lateness is shown only when the sensor stamps its frames with this laptop's clock", () => {
  assert.equal(latenessOf(1_000_000, 1_000_007), 7);
  assert.equal(latenessOf(1_000_007, 1_000_000), 0, "a hair ahead is no lateness");
  assert.equal(latenessOf(5_000, 1_765_000_000_000), null, "a clock of its own can't be compared");
  assert.equal(latenessOf(1_000_000, 1_000_000 + lateShownWithinMs + 1), null);
  assert.equal(latenessOf(Number.NaN, 5), null);
  assert.equal(doorStats({ rate: 29.6, late: 3.4, span: 0.141, refused: 0, dropped: 0 }), "30 frames a second · 3 ms late · hand 14% of the picture's height");
  assert.equal(doorStats({ rate: 1, late: null, span: 0, refused: 2, dropped: 5 }), "1 frame a second · lateness unknown (the sensor's clock isn't this laptop's) · no hand · 2 refused · 5 dropped for coming too fast");
  assert.equal(doorStats({ rate: 30, late: null, span: 0.2, refused: 0, dropped: 0, recording: true }), "30 frames a second · hand 20% of the picture's height", "a recording has no lateness to speak of");
});

test("the sensor and a recording are listed beside the cameras", () => {
  assert.deepEqual(sourceChoices([]), [{ id: "", label: "This device's usual camera" }, { id: "door:sensor", label: "Sensor on this laptop" }, { id: "door:recording", label: "A recording" }]);
  assert.deepEqual(sourceChoices([{ id: "abc", label: "Front camera" }, { id: "def", label: "Back camera" }]).map((one) => one.label), ["Front camera", "Back camera", sensorLabel, recordingLabel]);
  assert.equal(isDoor(sensorChoice), true);
  assert.equal(isDoor(recordingChoice), true);
  assert.equal(isDoor(""), false);
  assert.equal(isDoor("abc"), false);
  const page = read("./hands.html");
  for (const choice of sourceChoices([])) assert.ok(page.includes(`<option value="${choice.id}">${choice.label}</option>`), choice.label);
  assert.match(page, /<label id="hn-file-row" class="hn-pick" for="hn-file" hidden>Recording file\n\s+<input id="hn-file" type="file" accept="\.txt,text\/plain">/);
  assert.match(read("./hands.css"), /\.hn-pick\[hidden\],\n\.hn-tick\[hidden\],\n\.hn-row\[hidden\] \{\n  display: none;\n\}/);
});

test("a recording is text, one packed frame a line under its picture's shape, and reads back as it was written", () => {
  const frames = [frame(0, 0), frame(33.4, 1), frame(66.7, 2)];
  const text = writeRecording(frames);
  assert.equal(text.split("\n")[0], "aspect 1.7778");
  assert.equal(text.split("\n").length, 5);
  assert.ok(text.endsWith("\n"));
  const back = readRecording(text);
  assert.ok(!("refused" in back));
  assert.deepEqual(back.frames.map((one) => [one.t, one.hands.length, one.source, one.aspect]), [[0, 0, recordingSource, 1.7778], [33, 1, recordingSource, 1.7778], [67, 2, recordingSource, 1.7778]]);
  for (const one of back.frames) assert.ok(!("refused" in readHandFrame(one)));
  assert.ok(Math.abs(back.frames[2].hands[1].points[20][0] - frames[2].hands[1].points[20][0]) <= 0.00026, "points keep to a two-thousandth of the picture");
  assert.equal(writeRecording(back.frames), text.replace("\n33;", "\n33;"), "and writes back the same");
  const bare = readRecording(text.split("\n").slice(1).join("\r\n"));
  assert.ok(!("refused" in bare));
  assert.equal(bare.aspect, recordingAspect, "with no first line it's taken as a wide picture");
  assert.equal(writeRecording([frame(0)], 4 / 3).split("\n")[0], "aspect 1.3333");
});

test("a recording that's too big, empty, out of order or not one at all is refused with the line that's wrong", () => {
  assert.deepEqual(readRecording(""), { refused: "That file has no hand frames in it." });
  assert.deepEqual(readRecording("aspect 1.5\n\n"), { refused: "That file has no hand frames in it." });
  assert.deepEqual(readRecording("hello"), { refused: "Line 1 isn't a hand frame: A packed hand frame starts with its time." });
  assert.deepEqual(readRecording("aspect 1.7778\n0\n33;rAAA"), { refused: "Line 3 isn't a hand frame: A packed hand is l or r, then its sure, then 21 points." });
  assert.deepEqual(readRecording("0\n33\n33"), { refused: "Line 3: the times must go forwards." });
  assert.deepEqual(readRecording("0\naspect 2\n5"), { refused: "Line 2 isn't a hand frame: A packed hand frame starts with its time." }, "the shape line only counts at the top");
  assert.deepEqual(readRecording("aspect 9\n0"), { refused: "Line 2 isn't a hand frame: The aspect must be a number from 0.2 to 5." });
  assert.deepEqual(readRecording("x".repeat(recordingMostBytes + 1)), { refused: recordingTooBig });
  assert.equal(recordingTooBig, "That file is too big to be a hand recording (2 MB at most).");
  const long = Array.from({ length: recordingMostFrames + 1 }, (_, n) => String(n)).join("\n");
  assert.deepEqual(readRecording(long), { refused: "That recording is too long (20000 frames at most)." });
  assert.ok(!("refused" in readRecording(long.split("\n").slice(0, recordingMostFrames).join("\n"))));
  assert.equal(saveMostFrames, 3600);
  assert.equal(recordingName, "hands-recording.txt");
});

test("a replay plays the frames at their recorded timing on the clock it's given, then a pause of empty frames, then round again", () => {
  const frames = [frame(1000), frame(1040), frame(1100)];
  const replay = createReplay(frames);
  assert.equal(replay.lengthMs, 100);
  assert.equal(replay.periodMs, 100 + loopGapMs);
  assert.deepEqual(replay.due(50_000).map((one) => [one.t, one.hands.length]), [[50_000, 1]], "the first frame goes out as it starts");
  assert.deepEqual(replay.due(50_039), []);
  assert.deepEqual(replay.due(50_100).map((one) => one.t), [50_040, 50_100], "each keeps its gap from the one before");
  /** @type {import("./hands-format.js").HandFrame[]} */
  const pause = [];
  for (let now = 50_150; now < 50_100 + loopGapMs; now += 50) pause.push(...replay.due(now));
  assert.equal(pause.length, loopGapMs / emptyEveryMs - 1);
  assert.ok(pause.every((one) => one.hands.length === 0 && !("refused" in readHandFrame(one))), "empty frames in the pause, so the engine sees the hand go");
  assert.deepEqual(pause.slice(0, 2).map((one) => one.t), [50_200, 50_300]);
  const again = [...replay.due(50_100 + loopGapMs), ...replay.due(50_100 + loopGapMs + 100)];
  assert.deepEqual(again.map((one) => [one.t, one.hands.length]), [[51_600, 1], [51_640, 1], [51_700, 1]], "the second time round carries on the same clock, so time never runs backwards");
  const all = [...createReplay(frames).due(0), ...(() => {
    const one = createReplay(frames);
    /** @type {import("./hands-format.js").HandFrame[]} */
    const out = [];
    for (let now = 0; now < 10_000; now += 7) out.push(...one.due(now));
    return out;
  })()];
  for (let at = 2; at < all.length; at += 1) assert.ok(all[at].t > all[at - 1].t, "times only ever rise");
  assert.deepEqual(createReplay([]).due(5), []);
  replay.reset();
  assert.deepEqual(replay.due(9).map((one) => one.t), [9]);
});

test("a replay that fell behind picks up from now instead of flooding, and can be slowed to so many frames a second", () => {
  const frames = Array.from({ length: 300 }, (_, n) => frame(n * (1000 / 30)));
  const replay = createReplay(frames);
  replay.due(0);
  const late = replay.due(60_000);
  assert.ok(late.length <= 2, "a tab that was asleep for a minute doesn't get a minute of frames at once");
  assert.equal(behindMostMs, 1000);
  const slow = createReplay(frames, { perSecond: 7 });
  /** @type {number[]} */
  const times = [];
  for (let now = 0; now <= 9_950; now += 5) for (const one of slow.due(now)) if (one.hands.length > 0) times.push(one.t);
  assert.ok(times.length >= 60 && times.length <= 70, `${times.length} frames in ten seconds at seven a second`);
  for (let at = 1; at < times.length; at += 1) assert.ok(times[at] - times[at - 1] >= (1000 / 7) * (1 - rateSlackShare) - 0.001);
});

test("a replay asked for so many frames a second gives that many, even when the recording's times are rounded to whole milliseconds", () => {
  const frames = Array.from({ length: 900 }, (_, n) => frame(Math.round(n * (1000 / 30))));
  /**
   * @param {number | undefined} perSecond
   * @returns {number}
   */
  const count = (perSecond) => {
    const replay = createReplay(frames, { perSecond });
    let shown = 0;
    for (let now = 0; now < 10_000; now += 4) for (const one of replay.due(now)) if (one.hands.length > 0) shown += 1;
    return shown;
  };
  assert.equal(count(undefined), 300, "all of a 30 a second recording, as recorded");
  assert.equal(count(30), 300, "30 a second asked of a 30 a second recording drops nothing");
  const near = count(29);
  assert.ok(near >= 285 && near <= 292, `29 a second gives about 290 in ten seconds, not half: ${near}`);
  assert.equal(count(15), 150, "15 a second gives every other frame");
  assert.ok(rateSlackShare > 0 && rateSlackShare < 0.5);
});

test("the page opens the one socket to the sensor and nothing else, feeds every source to the same engine, and stops the socket on Stop", () => {
  const page = read("./hands.js");
  assert.equal(page.split("WebSocket").length, 4, "the word appears three times: two types and the one that opens it");
  assert.equal(page.split("new WebSocket(doorAddress)").length, 2);
  assert.doesNotMatch(page, /\.send\(/, "the page never sends anything to the sensor");
  assert.match(page, /const taken = gate\.take\(event\.data, performance\.now\(\)\);\n    if \("frame" in taken\) \{/, "every frame goes through the strict reader first");
  assert.equal(page.split("engine.push(").length, 2, "one engine, one way in, whatever the source");
  assert.match(page, /function stop\(words\) \{[\s\S]*?if \(door !== null\) door\.close\(\);\n  door = null;/);
  assert.match(page, /socket\.addEventListener\("close", \(\) => \{\n    if \(run !== mine\) return;\n    door = null;\n    letGo\(\);\n    failures \+= 1;\n    phase = "retrying";\n    doorTimer = window\.setTimeout\(/, "a lost sensor puts everything down and is tried again after a wait");
  assert.match(page, /if \("frame" in taken\) \{\n      failures = 0;/, "the wait only starts over once a real frame has come");
  assert.match(page, /stateLine\.textContent = source === recordingChoice \? `\$\{recordingMark\} · \$\{stateWords\(state\)\}` : stateWords\(state\);/, "a recording says so on the picture all the time it plays");
  assert.match(page, /const read = file\.size > recordingMostBytes \? \{ refused: recordingTooBig \} : readRecording\(/, "a file that's too big isn't even read");
  assert.match(page, /event\.blockedURI\.startsWith\("ws:"\)\) stop\(sensorBlockedWords\)/, "if Caddy hasn't caught up with the switch the browser blocks the socket, and the page says how to fix it");
  assert.match(page, /socket = new WebSocket\(doorAddress\);\n  \} catch \{\n    return stop\(sensorBlockedWords\);/);
});

test("saving a recording keeps points and never a picture, only when asked, and hands it to the browser's own download", () => {
  const page = read("./hands.js");
  assert.equal(page.split("createObjectURL").length, 2);
  assert.match(page, /const address = URL\.createObjectURL\(new Blob\(\[writeRecording\(frames\)\], \{ type: "text\/plain" \}\)\);\n  const link = document\.createElement\("a"\);\n  link\.href = address;\n  link\.download = recordingName;/);
  assert.equal(page.split("new Blob(").length, 2, "the only thing ever made into a file is the text of the hand frames");
  assert.match(page, /saveButton\.addEventListener\("click", \(\) => \{\n  if \(saved !== null\) return finishSave\(\);\n  if \(!running \|\| source === recordingChoice\) return;\n  saved = \[\];/, "nothing is kept until the button is pressed");
  assert.equal(page.split("saved = [];").length, 2);
  assert.match(page, /if \(saved\.length >= saveMostFrames\) finishSave\(\);/, "and it stops by itself after two minutes' worth");
  assert.doesNotMatch(page.slice(page.indexOf("function finishSave"), page.indexOf("function sizeStage")), /fetch|postJson|sender/, "a recording is never sent to the hub");
  assert.ok(read("./hands.html").includes('<span id="hn-save-about" class="small">A recording holds the 21 points of each hand, never a picture. Your browser saves it to this device, and it is never sent to the hub.</span>'));
});

test("the door's script has no comments, builds no page from text and sends nothing itself", () => {
  const source = read("./hands-door.js");
  assert.deepEqual(source.split("\n").filter((line) => /^\s*\/\/(?! @ts-check)|\/\*(?!\*)/.test(line)), []);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|fetch\(|WebSocket|localStorage|console\./);
});

test("with the switch off neither the sensor nor a recording can start: no picker, no socket, nothing sent", () => {
  const page = read("./hands.js");
  assert.match(page, /async function startDoor\(chosen\) \{\n  if \(running \|\| startButton\.disabled \|\| !handsOn\) return;/, "the door's own start refuses too, before a file is read or a socket opened");
  assert.ok(page.indexOf("!handsOn) return;\n  /** @type {ReturnType<typeof createReplay> | null} */") > 0);
  assert.deepEqual([...page.matchAll(/(?<!function )\bconnect\(mine\)/g)].length, 2, "the socket is opened only by a door that has started, and by its own retry");
  assert.match(page, /if \(replay === null\) return connect\(mine\);/);
  assert.match(page, /say\(words \?\? \(handsOn \? readyWords : offWords\)\);\n\}/, "and a Stop with nothing started doesn't invite him to press Start");
  assert.equal(sensorBlockedWords, "The hub says hand control is on, but this page isn't allowed to reach the sensor program: restart Caddy so it picks up HANDS=on (docker compose up -d).");
});

test("the camera's own ticks are hidden while the sensor or a recording is the source, and the words name the right one", () => {
  const page = read("./hands.js");
  assert.match(page, /function showPicks\(\) \{\n  fileRow\.hidden = cameraPick\.value !== recordingChoice;\n  pictureRow\.hidden = isDoor\(cameraPick\.value\);\n  greyRow\.hidden = isDoor\(cameraPick\.value\);\n\}/);
  assert.equal(page.split("showPicks();").length, 4, "on opening, on a new list of cameras, and on every change of source");
  assert.doesNotMatch(page.replace(/function showPicks\(\) \{[^}]*\}/, ""), /fileRow\.hidden =/);
  const html = read("./hands.html");
  assert.match(html, /<label id="hn-picture-row" class="hn-tick" for="hn-picture"><input id="hn-picture" type="checkbox"> Show the picture<\/label>/);
  assert.match(html, /<label id="hn-grey-row" class="hn-tick" for="hn-grey"><input id="hn-grey" type="checkbox"> Help with a grey \(night-vision\) camera<\/label>/);
  assert.match(read("./hands.css"), /\.hn-pick\[hidden\],\n\.hn-tick\[hidden\],\n\.hn-row\[hidden\] \{\n  display: none;\n\}/, "a tick-box or a row hides for real, though each is laid out as a flex row");
  assert.match(page, /saveButton\.hidden = !running \|\| source === recordingChoice;\n  saveRow\.hidden = saveButton\.hidden;/, "the words about saving show only beside the button they explain");
  assert.match(read("./hands.html"), /<p id="hn-save-row" class="hn-row" hidden>\n\s*<button id="hn-save" type="button" hidden>/);
  const gone = { dark: false, seen: { hands: 0, span: 0, cut: false }, pixels: 0, sinceHandMs: noHandAfterMs };
  assert.equal(problemFor(gone), "No hand in view. Hold your hand up where the camera can see it.");
  assert.equal(problemFor({ ...gone, by: "camera" }), "No hand in view. Hold your hand up where the camera can see it.");
  assert.equal(problemFor({ ...gone, by: "sensor" }), "No hand in view. Hold your hand up where the sensor can see it.");
  assert.equal(problemFor({ ...gone, by: "recording" }), "No hand in view: the recording has none just now.");
  assert.match(page, /sinceHandMs: now - lastHand, by: source === recordingChoice \? "recording" : "sensor" \}\)/);
});

test("a camera run that breaks in any way stops and says so, and a recording loaded after Stop never starts", () => {
  const page = read("./hands.js");
  assert.match(page, /loop\(mine\)\.catch\(\(\) => \{\n    if \(run === mine\) stop\(trackerStoppedWords\);\n  \}\);/);
  assert.doesNotMatch(page, /void loop\(/);
  assert.match(page, /const asked = run;\n    const read = [^\n]*\n    startButton\.disabled = false;\n    if \(run !== asked\) return;/);
});

test("the numbers line sizes the hand by its palm too, so a pinch or a fist doesn't shrink it", async () => {
  const { handPoints, handShapes } = await import("./hands-sim.js");
  /**
   * @param {Float64Array} shape
   * @returns {import("./hands-format.js").HandFrame}
   */
  const framed = (shape) => {
    const points = new Float64Array(63);
    handPoints(shape, 1, points);
    /** @type {[number, number, number][]} */
    const seen = [];
    for (let n = 0; n < 21; n += 1) seen.push([0.5 + points[n * 3] / 1.78, 0.6 - points[n * 3 + 1], 0]);
    return { v: 1, t: 0, source: "kinect", aspect: 16 / 9, hands: [{ side: "right", sure: 1, points: seen }] };
  };
  const open = handShare(framed(handShapes.open), "right");
  assert.ok(open > 0.15 && open < 0.25, `open ${open}`);
  for (const shape of [handShapes.fist, handShapes.pinch]) assert.ok(handShare(framed(shape), "right") >= open * 0.8, `closed ${handShare(framed(shape), "right")} against open ${open}`);
  assert.equal(handShare({ v: 1, t: 0, source: "kinect", aspect: 16 / 9, hands: [] }, null), 0);
  const page = readFileSync(new URL("./hands.js", import.meta.url), "utf8");
  assert.match(page, /span: doorShare/);
});
