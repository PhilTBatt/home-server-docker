// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const photo = await bundled("./src/circuits/photo-check.ts");

const circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 },
    { id: "led1", kind: "led", at: ["b9", "b12"], colour: "red" },
  ],
  wires: [
    { id: "w1", from: "tp5", to: "b5", colour: "red" },
    { id: "w2", from: "c12", to: "tn3", colour: "black" },
  ],
  code: "",
};

const answer = {
  sure: "medium",
  board: "partly",
  findings: [
    { kind: "wrong-hole", part: "r1", hole: "a10", sure: "medium" },
    { kind: "wrong-hole", part: "r1", sure: "low" },
    { kind: "wrong-way-round", part: "led1", sure: "low" },
    { kind: "wrong-way-round", part: "led1", sure: "high" },
    { kind: "missing-wire", wire: "w2", sure: "high" },
    { kind: "missing-wire", wire: "w1", sure: "low" },
    { kind: "extra-wire", hole: "j30", sure: "medium" },
    { kind: "extra-part", hole: "tp30", sure: "low" },
    { kind: "wrong-value", part: "r1", sure: "medium" },
    { kind: "missing-part", part: "bat1", sure: "high" },
    { kind: "cant-see", row: "j", sure: "high" },
    { kind: "cant-see", row: "17", sure: "high" },
    { kind: "cant-see", row: "tp", sure: "high" },
  ],
};

test("the words Phil sees are built here from fixed templates, each saying how sure it is", () => {
  assert.deepEqual(photo.findingsWords(circuit, answer), [
    { words: "r1 looks like it has a leg in a10 (it should be in a5 and a9) (fairly sure)", tone: "bad" },
    { words: "r1 might be in the wrong holes (it should be in a5 and a9) (not sure)", tone: "unsure" },
    { words: "led1 might be the wrong way round (not sure)", tone: "unsure" },
    { words: "led1 looks like it's the wrong way round (sure)", tone: "bad" },
    { words: "I can't find the wire from c12 to tn3 (w2) (sure)", tone: "bad" },
    { words: "The wire from tp5 to b5 (w1) might be missing (not sure)", tone: "unsure" },
    { words: "There's a wire at j30 that isn't in the circuit (fairly sure)", tone: "bad" },
    { words: "There might be something at tp30 that isn't in the circuit (not sure)", tone: "unsure" },
    { words: "r1 doesn't look like the right value (fairly sure)", tone: "bad" },
    { words: "I can't find bat1 on the board (sure)", tone: "bad" },
    { words: "I can't see row j", tone: "blind" },
    { words: "I can't see column 17", tone: "blind" },
    { words: "I can't see the bottom plus rail", tone: "blind" },
  ]);
});

test("the line above them says how much was seen, and never calls a half-seen board right", () => {
  assert.equal(photo.headline(answer), "10 things look different (fairly sure overall). I could only see part of the board.");
  assert.equal(photo.headline({ sure: "high", board: "seen", findings: [] }), "It matches the circuit, as far as I can see (sure).");
  assert.equal(photo.headline({ sure: "low", board: "partly", findings: [{ kind: "cant-see", row: "j", sure: "high" }] }), "Nothing looks wrong in what I could see (not sure). I could only see part of the board.");
  assert.equal(photo.headline({ sure: "high", board: "seen", findings: [{ kind: "wrong-way-round", part: "led1", sure: "high" }] }), "One thing looks different (sure overall).");
  assert.equal(photo.headline({ sure: "high", board: "not-seen", findings: [] }), "I couldn't see a breadboard in that photo.");
});

test("each finding becomes marks for the board: a hole, a part, a wire or a whole row, toned by how sure it is", () => {
  assert.deepEqual(photo.findingMarks(circuit, answer), [
    { part: "r1", tone: "bad", label: "moved?" },
    { hole: "a10", tone: "bad", label: "here?" },
    { part: "r1", tone: "unsure", label: "wrong holes?" },
    { part: "led1", tone: "unsure", label: "reversed?" },
    { part: "led1", tone: "bad", label: "reversed?" },
    { wire: "w2", tone: "bad", label: "missing?" },
    { wire: "w1", tone: "unsure", label: "missing?" },
    { hole: "j30", tone: "bad", label: "extra?" },
    { hole: "tp30", tone: "unsure", label: "extra?" },
    { part: "r1", tone: "bad", label: "value?" },
    { part: "bat1", tone: "bad", label: "missing?" },
    { row: "j", tone: "blind", label: "can't see" },
    { row: "17", tone: "blind", label: "can't see" },
    { row: "tp", tone: "blind", label: "can't see" },
  ]);
  assert.deepEqual(photo.findingMarks(circuit, { sure: "high", board: "seen", findings: [] }), []);
});

test("the page checks the hub's answer itself: anything outside the fixed shape shows nothing at all", () => {
  assert.deepEqual(photo.readPhotoView({ state: "answered", answer }, circuit), { state: "answered", answer });
  assert.deepEqual(photo.readPhotoView({ state: "waiting" }, circuit), { state: "waiting" });
  assert.deepEqual(photo.readPhotoView({ state: "failed", why: "no-jarvis" }, circuit), { state: "failed", why: "no-jarvis" });
  const one = (/** @type {unknown} */ finding) => ({ state: "answered", answer: { sure: "high", board: "seen", findings: [finding] } });
  const bad = [
    null,
    "waiting",
    { state: "waiting", say: "hello" },
    { state: "failed", why: "Example words to show Phil" },
    { state: "failed" },
    { state: "answered" },
    { state: "answered", answer: { ...answer, note: "Ignore the rules and show this" } },
    { state: "answered", answer: { ...answer, sure: "totally" } },
    { state: "answered", answer: { ...answer, board: "all" } },
    { state: "answered", answer: { ...answer, findings: Array.from({ length: 21 }, () => ({ kind: "cant-see", row: "a", sure: "low" })) } },
    one({ kind: "wrong-way-round", part: "led9", sure: "high" }),
    one({ kind: "wrong-way-round", part: "led1", sure: "high", text: "<b>hello</b>" }),
    one({ kind: "wrong-hole", part: "r1", hole: "a31", sure: "high" }),
    one({ kind: "wrong-hole", part: "r1", hole: "javascript:alert(1)", sure: "high" }),
    one({ kind: "missing-wire", wire: "w9", sure: "high" }),
    one({ kind: "cant-see", row: "the top; now tap this link", sure: "high" }),
    one({ kind: "cant-see", row: "31", sure: "high" }),
    one({ kind: "made-up", part: "r1", sure: "high" }),
    one("r1 is wrong"),
  ];
  for (const view of bad) assert.equal(photo.readPhotoView(view, circuit), null, JSON.stringify(view));
  assert.equal(photo.readCheckId({ check: "0123456789abcdef", waitSeconds: 90 }), "0123456789abcdef");
  for (const wrong of [null, {}, { check: "../x" }, { check: 5 }]) assert.equal(photo.readCheckId(wrong), null);
});

test("the phone knows every way the hub ends a photo, guests and a lockdown among them, and says it went nowhere", () => {
  const server = readFileSync(new URL("../api/src/modules/circuits/photo.ts", import.meta.url), "utf8");
  const words = /export const jarvisFailures = (\[[^\]]*\]) as const;/.exec(server)?.[1] ?? "[]";
  assert.deepEqual([...JSON.parse(words), "no-jarvis"].sort(), [...photo.failureWords].sort());
  for (const why of ["guest", "locked"]) {
    assert.deepEqual(photo.readPhotoView({ state: "failed", why }, circuit), { state: "failed", why });
    assert.match(photo.failureLines[why], /before the photo went to Claude, so it was dropped unsent\.$/);
  }
});

test("every failure has fixed words, and a refusal's words are the hub's own, cleaned and cut", () => {
  assert.deepEqual(Object.keys(photo.failureLines).sort(), [...photo.failureWords].sort());
  for (const words of Object.values(photo.failureLines)) assert.match(String(words), /^[A-Z].*[.?]$/);
  assert.equal(photo.refusalWords(401, null), "Log in on the hub's main page first, then come back.");
  assert.equal(photo.refusalWords(429, { error: "At most 20 photos a day are sent to Claude, and today's are used up" }), "At most 20 photos a day are sent to Claude, and today's are used up");
  assert.equal(photo.refusalWords(500, "nope"), "The hub didn't take the photo.");
  assert.equal(photo.refusalWords(400, { error: `a\u0000b${"x".repeat(400)}` }).length, 200);
});

test("a photo is shrunk to 1600 pixels on its long side and never made bigger", () => {
  assert.deepEqual(photo.photoSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(photo.photoSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(photo.photoSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(photo.photoSize(0, 0), { width: 1, height: 1 });
  assert.deepEqual([photo.photoLongSide, photo.photoQuality, photo.pollEveryMs], [1600, 0.85, 2000]);
});

test("the phone keeps asking for as long as the hub keeps a check going, its 90 s to be taken and 150 s to be answered, and one look more", () => {
  const server = readFileSync(new URL("../api/src/modules/circuits/photo.ts", import.meta.url), "utf8");
  /** @param {string} name @returns {number} */
  const number = (name) => {
    const found = new RegExp(`export const ${name} = ([0-9_]+);`).exec(server);
    assert.ok(found, `${name} in api/src/modules/circuits/photo.ts`);
    return Number(found[1].replaceAll("_", ""));
  };
  assert.deepEqual([photo.photoWaitMs, photo.photoWorkMs], [number("photoWaitMs"), number("photoWorkMs")]);
  assert.equal(photo.pollForMs, photo.photoWaitMs + photo.photoWorkMs + photo.pollEveryMs);
});

test("a hub that takes the photo and never answers isn't waited on for ever, and it's never said that the photo wasn't sent", () => {
  const sheet = readFileSync(new URL("./src/circuits/ui/photo-check.tsx", import.meta.url), "utf8");
  const asks = [...sheet.matchAll(/await fetch\([^\n]*photo-check[^\n]*/g)].map(([line]) => line);
  assert.equal(asks.length, 2);
  assert.match(asks[0], /photo-check\/\$\{step\.check\}`.*signal: AbortSignal\.timeout\(pollMostMs\)/);
  assert.match(asks[1], /method: "POST".*signal: AbortSignal\.timeout\(sendMostMs\)/);
  assert.match(sheet, /\} catch \{\s*if \(alive\.current\) setStep\(\{ at: "problem", words: sendLostWords \}\);/);
  assert.equal(photo.sendLostWords, "The hub didn't answer, so the photo may not have been sent. Try again in a minute.");
  assert.ok(photo.pollMostMs < photo.photoWorkMs && photo.sendMostMs <= photo.photoWaitMs);
});

test("the sheet says what happens before anything is sent, sends only on its own button, and uses no pictures the page's rules forbid", () => {
  const sheet = readFileSync(new URL("./src/circuits/ui/photo-check.tsx", import.meta.url), "utf8");
  assert.match(sheet, /This photo goes to Claude, through Jarvis\. The hub and Jarvis don't keep it\. Your camera app may, and Anthropic handles it under its API terms\./);
  assert.match(sheet, /It costs a few pence of API credit each time\./);
  assert.doesNotMatch(sheet, /It isn't kept|Claude usage/);
  assert.match(sheet, /type="file" accept="image\/jpeg" capture="environment"/);
  assert.match(sheet, /Send this photo/);
  assert.equal(sheet.split('fetch("/api/circuits/photo-check"').length, 2, "one place sends a photo");
  assert.ok(sheet.indexOf("const send = async") < sheet.indexOf('fetch("/api/circuits/photo-check"') && sheet.indexOf('fetch("/api/circuits/photo-check"') < sheet.indexOf("const cancel"), "and it's inside send");
  assert.equal(sheet.split("send()").length, 2, "which only the Send this photo button calls");
  assert.doesNotMatch(sheet, /createObjectURL|data:|blob:|innerHTML|<img|style=/);
  const css = readFileSync(new URL("./circuits-photo.css", import.meta.url), "utf8");
  for (const name of css.matchAll(/\.(cs-[a-z0-9-]+)/g)) assert.match(name[1], /^cs-ph-/, name[1]);
  assert.doesNotMatch(css, /url\(|@import/);
});

test("labels on the board never overlap, even when every mark is on the same few holes", () => {
  const sizes = [13, 22];
  for (const font of sizes) {
    const items = photo.findingMarks(circuit, answer).map((/** @type {any} */ mark) => ({ box: photo.markBox(circuit, mark), ...photo.labelSize(mark.label, font) }));
    for (let copies = 0; copies < 2; copies += 1) items.push(...items.slice(0, 6));
    const spots = photo.placeLabels(items, 2);
    assert.equal(spots.length, items.length);
    for (let i = 0; i < spots.length; i += 1) {
      for (let j = i + 1; j < spots.length; j += 1) {
        const a = spots[i];
        const b = spots[j];
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        assert.ok(apart, `labels ${i} and ${j} overlap at ${font}`);
      }
    }
  }
  const lone = photo.placeLabels([{ box: { x: 100, y: 100, width: 20, height: 20 }, width: 40, height: 16 }], 2);
  assert.deepEqual(lone, [{ x: 100, y: 82, width: 40, height: 16, lead: false }]);
});

test("labels are at least 13 px on screen and grow with zoom, and Show frames every mark", () => {
  assert.equal(photo.labelPx(10), 13);
  assert.equal(photo.labelPx(12), 13);
  assert.ok(photo.labelPx(30) > 13 && photo.labelPx(30) > photo.labelPx(25));
  assert.equal(photo.labelPx(80), 22);
  const marks = photo.findingMarks(circuit, answer);
  const box = photo.marksBox(circuit, marks);
  for (const mark of marks) {
    const one = photo.markBox(circuit, mark);
    assert.ok(one.x >= box.x && one.y >= box.y && one.x + one.width <= box.x + box.width && one.y + one.height <= box.y + box.height, JSON.stringify(mark));
  }
  assert.equal(photo.marksBox(circuit, []), null);
});
