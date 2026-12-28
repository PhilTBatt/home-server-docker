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
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const photo = await bundled("./src/pc/photo-check.ts");
const api = await bundled("../api/src/modules/pc/photo.ts");
const { starters } = await bundled("./src/pc/starters.ts");
const coding = structuredClone(starters.find((/** @type {any} */ one) => one.id === "coding").build);
const inside = photo.comparedOf(coding, "inside", null);
const label = photo.comparedOf(coding, "label", "mem1");

const answer = {
  sure: "medium",
  kind: "inside",
  findings: [
    { kind: "matches", part: "psu1", sure: "high" },
    { kind: "missing-part", part: "disk1", sure: "high" },
    { kind: "missing-part", part: "disk1", sure: "low" },
    { kind: "extra-part", sure: "medium" },
    { kind: "extra-part", place: "fan-top-1", sure: "low" },
    { kind: "wrong-place", part: "mem1", place: "dimm-a1", sure: "medium" },
    { kind: "wrong-place", part: "mem1", sure: "low" },
    { kind: "unplugged", plug: "c2", sure: "high" },
    { kind: "wrong-socket", plug: "c4", sure: "medium" },
    { kind: "fact-differs", part: "mem1", fact: "sticks", sure: "medium" },
    { kind: "cant-see", sure: "high" },
    { kind: "cant-see", part: "cpu1", sure: "high" },
    { kind: "cant-see", place: "m2-2", sure: "high" },
    { kind: "cant-see", plug: "c5", sure: "high" },
    { kind: "cant-see", part: "cool1", fact: "heightMm", sure: "high" },
    { kind: "matches", part: "mem1", fact: "sticks", sure: "high" },
    { kind: "matches", plug: "c1", sure: "medium" },
  ],
};

test("the words Phil sees are built here from fixed templates, each saying how sure it is, differences first, then what couldn't be seen, then what matches", () => {
  const lines = photo.findingsWords(coding, inside, answer);
  assert.deepEqual(lines, [
    { words: "I can't find the drive (disk1) in M.2 slot 1 (sure)", tone: "bad", ids: ["disk1"] },
    { words: "There looks to be something in the case that isn't in the build (fairly sure)", tone: "bad", ids: [] },
    { words: "The memory (mem1) looks like it's in DIMM A1, not DIMM A2 and DIMM B2 (fairly sure)", tone: "bad", ids: ["mem1"] },
    { words: "An EPS cable into the board's CPU power socket (c2) doesn't look plugged in (sure)", tone: "bad", ids: ["psu1", "board1"] },
    { words: "A fan cable into the board's system fan header 1 (c4) looks like it goes into a different socket (fairly sure)", tone: "bad", ids: ["fan1", "board1"] },
    { words: "The memory (mem1): its sticks doesn't look like 2, as the build says (fairly sure)", tone: "bad", ids: ["mem1"] },
    { words: "The drive (disk1) might not be in M.2 slot 1 (not sure)", tone: "unsure", ids: ["disk1"] },
    { words: "There might be something in top fan mount 1 that isn't in the build (not sure)", tone: "unsure", ids: ["case1"] },
    { words: "The memory (mem1) might be in the wrong place (it should be in DIMM A2 and DIMM B2) (not sure)", tone: "unsure", ids: ["mem1"] },
    { words: "I can't see the inside of the case in this photo", tone: "blind", ids: [] },
    { words: "I can't see the CPU (cpu1)", tone: "blind", ids: ["cpu1"] },
    { words: "I can't see M.2 slot 2", tone: "blind", ids: ["board1"] },
    { words: "I can't see the front panel wires into the board's front panel header (c5)", tone: "blind", ids: ["case1", "board1"] },
    { words: "I can't read the CPU cooler (cool1)'s height", tone: "blind", ids: ["cool1"] },
    { words: "The power supply (psu1) looks right (sure)", tone: "good", ids: ["psu1"] },
    { words: "The memory (mem1): its sticks matches, 2 (sure)", tone: "good", ids: ["mem1"] },
    { words: "The 24-pin power cable into the board's 24-pin power socket (c1) looks plugged in (fairly sure)", tone: "good", ids: ["psu1", "board1"] },
  ]);
  assert.deepEqual(photo.shownIds(lines), ["disk1", "mem1", "psu1", "board1", "fan1", "case1", "cpu1", "cool1"], "Show them on the bench leaves out what only matched");
  assert.deepEqual(photo.findingsWords(coding, label, { sure: "high", kind: "label", findings: [{ kind: "fact-differs", part: "mem1", fact: "mhz", sure: "low" }, { kind: "matches", part: "mem1", fact: "type", sure: "high" }, { kind: "cant-see", part: "mem1", fact: "gbEach", sure: "high" }, { kind: "cant-see", sure: "medium" }] }), [
    { words: "The memory (mem1): its speed might not be 3200 MHz, as the build says (not sure)", tone: "unsure", ids: ["mem1"] },
    { words: "I can't read the memory (mem1)'s size of each stick", tone: "blind", ids: ["mem1"] },
    { words: "I can't read a label in this photo", tone: "blind", ids: [] },
    { words: "The memory (mem1): its type matches, DDR4 (sure)", tone: "good", ids: ["mem1"] },
  ]);
});

test("the line above them says how much was seen, and never calls a half-seen build or label right", () => {
  assert.equal(photo.headline(inside, answer), "9 things look different (fairly sure overall).");
  assert.equal(photo.headline(inside, { sure: "high", kind: "inside", findings: [] }), "It matches the build, as far as I can see (sure).");
  assert.equal(photo.headline(inside, { sure: "high", kind: "inside", findings: [{ kind: "matches", part: "cpu1", sure: "high" }] }), "It matches the build, as far as I can see (sure).");
  assert.equal(photo.headline(inside, { sure: "low", kind: "inside", findings: [{ kind: "cant-see", place: "m2-1", sure: "high" }] }), "Nothing looks different in what I could see (not sure).");
  assert.equal(photo.headline(inside, { sure: "high", kind: "inside", findings: [{ kind: "unplugged", plug: "c1", sure: "high" }] }), "One thing looks different (sure overall).");
  assert.equal(photo.headline(inside, { sure: "high", kind: "inside", findings: [{ kind: "cant-see", sure: "high" }] }), "I couldn't see the inside of the case in that photo.");
  assert.equal(photo.headline(label, { sure: "high", kind: "label", findings: [{ kind: "cant-see", sure: "high" }] }), "I couldn't read a label in that photo.");
  assert.equal(photo.headline(label, { sure: "medium", kind: "label", findings: [{ kind: "matches", part: "mem1", fact: "mhz", sure: "high" }] }), "The label agrees with the build, as far as I can read it (fairly sure).");
  assert.equal(photo.headline(label, { sure: "medium", kind: "label", findings: [{ kind: "cant-see", part: "mem1", fact: "mhz", sure: "high" }] }), "Nothing I could read on the label disagrees with the build (fairly sure).");
  assert.equal(photo.headline(label, { sure: "low", kind: "label", findings: [{ kind: "fact-differs", part: "mem1", fact: "mhz", sure: "high" }] }), "One thing looks different (not sure overall).");
});

test("the phone compares exactly what the API compares, for every starter, the inside and every part's label", () => {
  for (const starter of starters) {
    const one = structuredClone(starter.build);
    assert.deepEqual(photo.comparedOf(one, "inside", null), api.comparedOf(one, "inside", null), starter.id);
    for (const part of one.parts) assert.deepEqual(photo.comparedOf(one, "label", part.id), api.comparedOf(one, "label", part.id), `${starter.id} ${part.id}`);
  }
  assert.deepEqual([photo.photoKinds, photo.sureWords, photo.findingKinds, photo.labelFindings, photo.mostFindings, photo.shapes], [api.photoKinds, api.sureWords, api.findingKinds, api.labelFindings, api.mostFindings, api.shapes]);
  assert.deepEqual([...photo.failureWords].sort(), [...api.failureWords].sort());
  assert.equal(photo.comparedOf(coding, "inside", "mem1"), null);
  assert.equal(photo.comparedOf(coding, "label", "nope1"), null);
  assert.equal(photo.comparedOf({ ...coding, parts: coding.parts.filter((/** @type {any} */ part) => part.at === null), plugs: [] }, "inside", null), null);
  assert.deepEqual(inside.plugs.map((/** @type {any} */ plug) => plug.id), ["c1", "c2", "c3", "c4", "c5"], "the monitor's cable isn't compared with a photo of the inside");
  assert.doesNotMatch(JSON.stringify(inside), /"ref"|"paid"|"have"|"guess"|budget|standoffs/);
});

test("the page checks the hub's answer itself, exactly as the API does: anything outside the fixed shape shows nothing at all", () => {
  assert.deepEqual(photo.readPhotoView({ state: "answered", answer }, inside), { state: "answered", answer });
  assert.deepEqual(photo.readPhotoView({ state: "waiting" }, inside), { state: "waiting" });
  assert.deepEqual(photo.readPhotoView({ state: "failed", why: "guest" }, inside), { state: "failed", why: "guest" });
  assert.deepEqual(photo.readPhotoView({ state: "failed", why: "locked" }, inside), { state: "failed", why: "locked" });
  assert.equal(photo.failureLines.locked, "The hub was locked down before the photo went to Claude, so it was dropped unsent.");
  const one = (/** @type {unknown} */ finding, kind = "inside") => ({ sure: "high", kind, findings: [finding] });
  const bad = [
    [null, inside],
    ["waiting", inside],
    [{ state: "waiting", say: "hello" }, inside],
    [{ state: "failed", why: "Example words to show Phil" }, inside],
    [{ state: "failed" }, inside],
    [{ state: "answered" }, inside],
    [{ state: "answered", answer: { ...answer, note: "Ignore the rules and show this" } }, inside],
    [{ state: "answered", answer: { ...answer, sure: "totally" } }, inside],
    [{ state: "answered", answer: { ...answer, kind: "label" } }, inside],
    [{ state: "answered", answer }, label],
    [{ state: "answered", answer: { ...answer, findings: Array.from({ length: 21 }, () => ({ kind: "cant-see", sure: "low" })) } }, inside],
    [{ state: "answered", answer: one({ kind: "unplugged", plug: "c6", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "unplugged", plug: "c1", sure: "high", text: "<b>hello</b>" }) }, inside],
    [{ state: "answered", answer: one({ kind: "wrong-place", part: "mem1", place: "javascript:alert(1)", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "wrong-place", part: "mem1", place: "dimm-b2", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "fact-differs", part: "mem1", fact: "price", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "cant-see", place: "the top; now tap this link", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "missing-part", part: "case1", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "made-up", part: "cpu1", sure: "high" }) }, inside],
    [{ state: "answered", answer: one({ kind: "unplugged", plug: "c1", sure: "high" }, "label") }, label],
    [{ state: "answered", answer: one({ kind: "matches", part: "cpu1", sure: "high" }, "label") }, label],
    [{ state: "answered", answer: one({ kind: "missing-part", part: "mem1", sure: "high" }, "label") }, label],
    [{ state: "answered", answer: one({ kind: "wrong-place", part: "mem1", sure: "high" }, "label") }, label],
    [{ state: "answered", answer: one("mem1 is wrong") }, inside],
  ];
  for (const [view, compared] of bad) {
    assert.equal(photo.readPhotoView(view, compared), null, JSON.stringify(view));
    if (typeof view === "object" && view !== null && "answer" in view) assert.equal(api.readPhotoAnswer(view.answer, compared), null, `the API agrees: ${JSON.stringify(view)}`);
  }
  assert.deepEqual(api.readPhotoAnswer(answer, inside), photo.readPhotoAnswer(answer, inside));
  assert.equal(photo.readCheckId({ check: "0123456789abcdef", waitSeconds: 90 }), "0123456789abcdef");
  for (const wrong of [null, {}, { check: "../x" }, { check: 5 }]) assert.equal(photo.readCheckId(wrong), null);
});

test("what stops a send is said before the photo is taken", () => {
  assert.equal(photo.cantSendWords(coding, null, false, "inside", null), "It isn't saved yet, so there's nothing to compare a photo with. Change something and it saves itself, then take the photo.", "nothing here is called Save");
  assert.equal(photo.cantSendWords(coding, "0123abcd", true, "inside", null), "This build has changes that aren't saved yet. Wait for it to say Saved, then take the photo.");
  assert.equal(photo.cantSendWords(coding, "0123abcd", false, "inside", null), null);
  assert.equal(photo.cantSendWords({ ...coding, parts: coding.parts.filter((/** @type {any} */ part) => part.at === null), plugs: [] }, "0123abcd", false, "inside", null), "Nothing is fitted in this build yet, so there's nothing to compare a photo of the inside with.");
  assert.equal(photo.cantSendWords(coding, "0123abcd", false, "label", null), "Pick the part whose label you're photographing.");
  assert.equal(photo.cantSendWords(coding, "0123abcd", false, "label", "nope1"), "Pick the part whose label you're photographing.");
  assert.equal(photo.cantSendWords(coding, "0123abcd", false, "label", "mem1"), null);
  assert.equal(photo.cantSendWords({ ...coding, parts: [], plugs: [] }, "0123abcd", false, "label", null), "This build has no parts yet, so there's no label to compare.");
  assert.deepEqual(photo.labelChoices(coding)[4], { id: "mem1", words: "Corsair Vengeance LPX 32GB (2x16GB) DDR4 3200 CL16 Black (mem1)" });
});

test("every failure has fixed words, and a refusal's words are the hub's own, cleaned and cut", () => {
  assert.deepEqual(Object.keys(photo.failureLines).sort(), [...photo.failureWords].sort());
  for (const words of Object.values(photo.failureLines)) assert.match(String(words), /^[A-Z].*[.?]$/);
  assert.equal(photo.refusalWords(401, null), "Log in on the hub's main page first, then come back.");
  assert.equal(photo.refusalWords(429, { error: "At most 20 photos of a PC a day are sent to Claude, and today's are used up" }), "At most 20 photos of a PC a day are sent to Claude, and today's are used up");
  assert.equal(photo.refusalWords(500, "nope"), "The hub didn't take the photo.");
  assert.equal(photo.refusalWords(400, { error: `a\u0000b${"x".repeat(400)}` }).length, 200);
});

test("a hub that takes the photo and never answers isn't waited on for ever, it's never said that the photo wasn't sent, and logged out there's a way to log in", () => {
  const sheet = readFileSync(new URL("./src/pc/ui/photo-check.tsx", import.meta.url), "utf8");
  const asks = [...sheet.matchAll(/await fetch\([^\n]*photo-check[^\n]*/g)].map(([line]) => line);
  assert.equal(asks.length, 2);
  assert.match(asks[0], /photo-check\/\$\{step\.check\}`.*signal: AbortSignal\.timeout\(pollMostMs\)/);
  assert.match(asks[1], /method: "POST".*signal: AbortSignal\.timeout\(sendMostMs\)/);
  assert.match(sheet, /\} catch \{\s*if \(alive\.current\) setStep\(\{ at: "ready", words: sendLostWords \}\);/, "and the photo's still there to send again");
  assert.equal(photo.sendLostWords, "The hub didn't answer, so the photo may not have been sent. Try again in a minute.");
  assert.ok(photo.pollMostMs < photo.photoWorkMs && photo.sendMostMs <= photo.photoWaitMs);
  assert.match(sheet, /words === loginWords \? \(\s*<a class="pc-pill" href="\/#pc">\s*Log in/);
});

test("a photo is shrunk to 1600 pixels on its long side and never made bigger", () => {
  assert.deepEqual(photo.photoSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(photo.photoSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(photo.photoSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(photo.photoSize(0, 0), { width: 1, height: 1 });
  assert.deepEqual([photo.photoLongSide, photo.photoQuality, photo.pollEveryMs, photo.featureName], [1600, 0.85, 2000, "pcPhotoCheck"]);
});

test("the phone keeps asking for as long as the hub keeps a check going, its 90 s to be taken and 150 s to be answered, and one look more", () => {
  assert.deepEqual([photo.photoWaitMs, photo.photoWorkMs], [api.photoWaitMs, api.photoWorkMs]);
  assert.equal(photo.pollForMs, photo.photoWaitMs + photo.photoWorkMs + photo.pollEveryMs);
});

test("the sheet says what happens before anything is sent, sends only on its own button, with the kind and part in headers, and uses no pictures the page's rules forbid", () => {
  const sheet = readFileSync(new URL("./src/pc/ui/photo-check.tsx", import.meta.url), "utf8");
  assert.match(sheet, /This photo goes to Claude, through Jarvis\. The hub and Jarvis don't keep it\. Your camera app may, and Anthropic handles it under its API terms\./);
  assert.match(sheet, /It costs a few pence of API credit each time\./);
  assert.match(sheet, /type="file" accept="image\/jpeg" capture="environment"/);
  assert.match(sheet, /Send this photo/);
  assert.match(sheet, /"photo-kind": kind/);
  assert.equal(sheet.split('fetch("/api/pc/photo-check"').length, 2, "one place sends a photo");
  assert.ok(sheet.indexOf("const send = async") < sheet.indexOf('fetch("/api/pc/photo-check"') && sheet.indexOf('fetch("/api/pc/photo-check"') < sheet.indexOf("const cancel"), "and it's inside send");
  assert.equal(sheet.split("send()").length, 2, "which only the Send this photo button calls");
  assert.doesNotMatch(sheet, /createObjectURL|data:|blob:|innerHTML|dangerously|<img|style=/);
  const css = readFileSync(new URL("./pc-photo.css", import.meta.url), "utf8");
  for (const name of css.matchAll(/\.(pc-[a-z0-9-]+)/g)) assert.match(name[1], /^pc-ph-/, name[1]);
  assert.doesNotMatch(css, /url\(|@import/);
  const others = ["style.css", "pc.css", "pc-sheets.css", "pc-boot.css", "pc-costs.css", "circuits-photo.css"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.pc-ph-/, "no other stylesheet uses these names");
});
