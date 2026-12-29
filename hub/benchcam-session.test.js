// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function bundled(contents) {
  const folder = new URL("./src/benchcam/", import.meta.url).pathname;
  const built = await build({ stdin: { contents, resolveDir: folder, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const S = await bundled('export * from "./session.ts"; export * from "./page-words.ts"; export { lookingCloser, lookOff, thatsIt } from "./words.ts";');

const found = { board: "half", h: [30, 0, 100, 0, 30, 100, 0, 0, 1], lens: { h: [30, 0, 100, 0, 30, 100, 0, 0, 1], k: 0, x: 960, y: 540 }, rails: { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } }, railsSeen: { top: true, bottom: true }, missing: [], holes: 300, pitch: 30, light: true, sure: true };
/** @param {Record<string, unknown>} [over] */
const step = (over = {}) => ({ key: 1, id: "w1", step: 2, of: 9, title: "One LED", say: "Red wire from tp3 to a5.", done: "Both ends are in.", kind: "wire", need: null, mark: { holes: ["tp3", "a5"], wire: { from: "tp3", to: "a5", colour: "red" }, part: null }, board: "half", ...over });
/** @param {Record<string, unknown>} [over] */
const reply = (over = {}) => ({ session: "s", step: step(), waiting: false, ask: null, looks: { on: true, usedToday: 0, most: 60, thisBuild: 0 }, line: null, jarvis: { here: true, muted: null }, wanted: false, circuit: "m", ...over });

function machine() {
  let state = S.newSession;
  /** @type {any[]} */
  let effects = [];
  const send = (/** @type {any} */ event) => {
    const next = S.advance(state, event);
    state = next.state;
    effects = next.effects;
    return effects.map((one) => one.do);
  };
  return { send, state: () => state, effects: () => effects };
}

function running(now = 1_000) {
  const m = machine();
  m.send({ on: "opened", plan: { title: "One LED", step: 1, of: 9 }, board: "half" });
  m.send({ on: "start", now });
  m.send({ on: "live", now });
  m.send({ on: "posted", now, sent: S.emptyOutbox, reply: reply() });
  return m;
}

function watching(now = 1_000) {
  const m = running(now);
  for (const [x, y] of [[100, 190], [970, 190], [970, 520], [100, 520]]) m.send({ on: "tap", now, at: { x, y } });
  m.send({ on: "seen", now, found, by: "taps", trouble: null, moving: false });
  m.send({ on: "agree", now });
  return m;
}

const ticked = { kind: "ticked" };
const unsure = { kind: "unsure", why: "faint" };

test("nothing starts the camera but Start: not opening the page, not a build being open, not an answer from the hub", () => {
  const m = machine();
  assert.deepEqual(m.send({ on: "opened", plan: { title: "One LED", step: 3, of: 9 }, board: "half" }), []);
  assert.equal(m.state().phase, "ready");
  assert.deepEqual(m.send({ on: "posted", now: 1, sent: S.emptyOutbox, reply: reply() }), []);
  assert.deepEqual(m.send({ on: "live", now: 1 }), [], "a camera that wasn't asked for changes nothing");
  assert.equal(m.state().phase, "ready");
  assert.deepEqual(m.send({ on: "start", now: 1 }), ["open"]);
  assert.deepEqual(m.send({ on: "start", now: 2 }), [], "a second tap while it starts does nothing");
  const empty = machine();
  empty.send({ on: "opened", plan: null, board: null });
  assert.equal(empty.state().phase, "empty");
  assert.deepEqual(empty.send({ on: "start", now: 1 }), [], "with nothing open there's nothing to start");
});

test("it asks for the four corner holes by name, one at a time, then shows what it found and waits for That's it", () => {
  const m = running();
  assert.deepEqual(S.cornersOf("half"), ["j1", "j30", "a30", "a1"]);
  assert.deepEqual(S.cornersOf("full"), ["j1", "j63", "a63", "a1"]);
  assert.equal(S.screenOf(m.state()), "taps");
  for (let tap = 1; tap <= 3; tap += 1) assert.deepEqual(m.send({ on: "tap", now: 2_000, at: { x: tap, y: tap } }), []);
  m.send({ on: "untap" });
  assert.equal(m.state().taps.length, 2);
  m.send({ on: "tap", now: 2_000, at: { x: 3, y: 3 } });
  assert.deepEqual(m.send({ on: "tap", now: 2_000, at: { x: 4, y: 4 } }), ["fit"]);
  assert.deepEqual([m.effects()[0].board, m.effects()[0].taps.length, S.screenOf(m.state())], ["half", 4, "fitting"]);
  assert.deepEqual(m.send({ on: "tap", now: 2_000, at: { x: 5, y: 5 } }), [], "a fifth tap is nothing");
  m.send({ on: "seen", now: 2_100, found, by: "taps", trouble: null, moving: false });
  assert.equal(S.screenOf(m.state()), "confirm");
  assert.equal(m.state().camera, "finding", "he isn't watching the board until it's been agreed");
  assert.deepEqual(m.send({ on: "agree", now: 2_200 }), ["step", "post"]);
  assert.deepEqual([S.screenOf(m.state()), m.state().camera], ["step", "on"]);
});

test("Try again, another board, or taps that don't fit start the corners over, with the reason said", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "again", now: 3_000 }), ["unfit", "post"]);
  assert.deepEqual([S.screenOf(m.state()), m.state().found, m.state().taps.length], ["taps", null, 0]);
  m.send({ on: "tap", now: 3_000, at: { x: 1, y: 1 } });
  assert.deepEqual(m.send({ on: "board", board: "full" }), ["unfit"]);
  assert.deepEqual([m.state().board, m.state().taps.length], ["full", 0]);
  m.send({ on: "posted", now: 3_100, sent: S.emptyOutbox, reply: reply() });
  assert.equal(m.state().board, "full", "the board he chose stays, whatever the circuit is drawn on");
  for (let tap = 0; tap < 4; tap += 1) m.send({ on: "tap", now: 3_200, at: { x: tap, y: 1 } });
  m.send({ on: "unfit", trouble: "dark", now: 3_300 });
  assert.equal(m.state().taps.length, 0);
  assert.match(m.state().said.words, /^I couldn't fit the holes to those four taps\. It's too dark/);
});

test("a tray with printed marks needs no taps, only That's it", () => {
  const m = running();
  m.send({ on: "seen", now: 1_100, found: { ...found, board: "full" }, by: "marks", trouble: null, moving: false });
  assert.deepEqual([S.screenOf(m.state()), m.state().board], ["confirm", "full"], "the marks say which board it is");
});

test("a board that's lost is found again by itself, and after eight seconds it asks for the corners, but never while a hand is over it", () => {
  const m = watching(1_000);
  const lost = (/** @type {number} */ now, trouble = "no-board") => m.send({ on: "seen", now, found: null, by: "follow", trouble, moving: false });
  lost(2_000);
  assert.equal(m.state().camera, "on", "one missed picture is nothing");
  lost(2_000 + S.lostAfterMs);
  assert.equal(m.state().camera, "lost");
  m.send({ on: "seen", now: 4_000, found, by: "follow", trouble: null, moving: false });
  assert.deepEqual([m.state().camera, m.state().lostAt], ["on", null]);
  lost(5_000, "hand");
  lost(5_000 + 60_000, "hand");
  assert.deepEqual([m.state().camera, S.screenOf(m.state())], ["on", "step"], "a hand isn't a lost board");
  m.send({ on: "seen", now: 70_000, found, by: "follow", trouble: null, moving: false });
  lost(71_000);
  assert.deepEqual(lost(71_000 + S.tapAgainAfterMs), ["post"]);
  assert.deepEqual([S.screenOf(m.state()), m.state().camera, m.state().said.words], ["taps", "lost", S.againWords]);
  assert.deepEqual(m.send({ on: "seen", now: 90_000, found, by: "follow", trouble: null, moving: false }), ["post"]);
  assert.deepEqual([S.screenOf(m.state()), m.state().camera], ["step", "on"], "found by itself while it was asking");
});

test("after the camera's been off, the board it remembers has to be agreed again", () => {
  const m = watching();
  m.send({ on: "stop", words: S.hiddenWords });
  m.send({ on: "start", now: 9_000 });
  m.send({ on: "live", now: 9_000 });
  m.send({ on: "posted", now: 9_050, sent: S.emptyOutbox, reply: reply() });
  m.send({ on: "seen", now: 9_100, found, by: "follow", trouble: null, moving: false });
  assert.equal(S.screenOf(m.state()), "confirm");
  for (const now of [9_200, 9_200 + S.lostAfterMs]) m.send({ on: "seen", now, found: null, by: "follow", trouble: "no-board", moving: false });
  assert.equal(S.screenOf(m.state()), "taps");
  m.send({ on: "seen", now: 12_000, found, by: "follow", trouble: null, moving: false });
  assert.equal(S.screenOf(m.state()), "confirm", "and never taken as agreed because it turned up later");
});

test("a tick is heard, said and sent at once with the step's own key, and a late one for another step is dropped", () => {
  const m = watching();
  m.send({ on: "posted", now: 1_500, sent: S.emptyOutbox, reply: reply({ step: step({ key: 7 }) }) });
  assert.deepEqual(m.send({ on: "verdict", now: 2_000, id: "w1", verdict: ticked, words: "That's it." }), ["sound", "post"]);
  assert.deepEqual(m.state().outbox.verdict, { key: 7, verdict: ticked }, "the key now, since saying the step again counts it up");
  const sent = m.state().outbox;
  assert.deepEqual(m.send({ on: "posted", now: 2_100, sent, reply: reply({ step: step({ key: 8, id: "w2", mark: { holes: ["a9", "j9"], wire: null, part: "r1" } }) }) }), ["step"]);
  assert.equal(m.effects()[0].carried, true, "the picture that ticked is what the next step starts from");
  assert.equal(m.state().outbox.verdict, null, "and it's sent once");
  assert.equal(m.state().said.tone, "good", "That's it stays up while the next step arrives");
  assert.deepEqual(m.send({ on: "verdict", now: 2_200, id: "w1", verdict: ticked, words: "That's it." }), []);
  assert.equal(m.state().outbox.verdict, null);
});

test("That's it goes again after four seconds, as it does on the TV, so it never sits beside a step it wasn't about", () => {
  const m = watching();
  m.send({ on: "verdict", now: 2_000, id: "w1", verdict: ticked, words: "That's it." });
  m.send({ on: "clock", now: 60_000 });
  assert.equal(m.state().said.words, "That's it.", "still on the step it's about, while he's asked to wait");
  m.send({ on: "verdict", now: 61_000, id: "w1", verdict: ticked, words: "That's it." });
  m.send({ on: "posted", now: 61_100, sent: m.state().outbox, reply: reply({ step: step({ key: 8, id: "w2", mark: { holes: ["a9", "j9"], wire: null, part: "r1" } }) }) });
  m.send({ on: "clock", now: 61_000 + S.tickShownMs - 1 });
  assert.equal(m.state().said.words, "That's it.");
  m.send({ on: "clock", now: 61_000 + S.tickShownMs });
  assert.equal(m.state().said, null);
});

test("a hole joined to the right one, or something else that's moved, is said at once and never paid for with a look", () => {
  for (const why of ["joined", "shifted"]) {
    const m = watching();
    for (const now of [10_000, 13_000, 16_000]) assert.deepEqual(m.send({ on: "verdict", now, id: "w1", verdict: { kind: "unsure", why }, words: "Said." }), ["post"], `${why} at ${now}`);
    assert.deepEqual([m.state().said.words, m.state().said.tone, m.state().looked], ["Said.", why === "joined" ? "plain" : "unsure", false]);
  }
});

test("a pair of rails he can't see is sent as not seen, never as a place", () => {
  const seen = { ...found, rails: { top: { x: 0.2, y: -0.3 }, bottom: { x: 0, y: 0 } }, railsSeen: { top: true, bottom: false } };
  assert.deepEqual(S.railsOf(seen), { top: { x: 0.2, y: -0.3 }, bottom: null });
  assert.deepEqual(S.postOf({ ...watching().state(), agreed: true, found: seen }, "s").rails, { top: { x: 0.2, y: -0.3 }, bottom: null });
});

test("being told the step again isn't a new step, and a changed one is", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "posted", now: 1_500, sent: S.emptyOutbox, reply: reply({ step: step({ key: 2, say: "Said again." }) }) }), []);
  assert.deepEqual(m.send({ on: "posted", now: 1_500, sent: S.emptyOutbox, reply: reply({ step: step({ key: 3, id: "w3" }) }) }), ["step"]);
  assert.equal(m.effects()[0].carried, false);
});

test("unsure twice, two seconds apart, gets one closer look by itself, and only when looks are on and left", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "verdict", now: 10_000, id: "w1", verdict: unsure, words: "Can't tell." }), ["post"]);
  assert.deepEqual(m.send({ on: "verdict", now: 10_900, id: "w1", verdict: unsure, words: "Can't tell." }), ["post"], "too soon to be a second opinion");
  assert.deepEqual(m.send({ on: "verdict", now: 13_000, id: "w1", verdict: unsure, words: "Can't tell." }), ["post", "look"]);
  assert.deepEqual([m.effects()[1].by, m.effects()[1].ask, m.effects()[1].key], ["itself", "step", 1]);
  assert.equal(m.state().said.words, S.lookingCloser);
  m.send({ on: "posted", now: 15_000, sent: S.emptyOutbox, reply: reply({ line: { n: 4, say: "It's in 14, it wants 15." } }) });
  assert.deepEqual([m.state().lookingSince, m.state().said.words], [null, "It's in 14, it wants 15."], "his answer ends the look and is shown");
  assert.equal(m.state().lookedOver, true);
  m.send({ on: "verdict", now: 20_000, id: "w1", verdict: unsure, words: "Can't tell." });
  assert.deepEqual(m.send({ on: "verdict", now: 25_000, id: "w1", verdict: unsure, words: "Can't tell." }), ["post"], "one a step by itself");
  for (const looks of [{ on: false, usedToday: 0, most: 60, thisBuild: 0 }, { on: true, usedToday: 60, most: 60, thisBuild: 3 }]) {
    const other = watching();
    other.send({ on: "posted", now: 1_500, sent: S.emptyOutbox, reply: reply({ looks }) });
    other.send({ on: "verdict", now: 10_000, id: "w1", verdict: unsure, words: "" });
    assert.deepEqual(other.send({ on: "verdict", now: 13_000, id: "w1", verdict: unsure, words: "" }), ["post"]);
  }
});

test("once it's looked by itself at a step it never does again there, however often he can't tell, and the next step gets its own", () => {
  const m = watching();
  const tell = (/** @type {number} */ now, id = "w1") => m.send({ on: "verdict", now, id, verdict: unsure, words: "Can't tell." });
  tell(10_000);
  assert.deepEqual(tell(13_000), ["post", "look"]);
  m.send({ on: "looked", now: 14_000, ok: false, words: "", cannot: null });
  for (const now of [17_000, 20_000, 23_000]) assert.deepEqual(tell(now), ["post"], `at ${now}, after a look that failed`);
  m.send({ on: "posted", now: 24_000, sent: S.emptyOutbox, reply: reply({ line: { n: 4, say: "I still can't tell." } }) });
  for (const now of [27_000, 30_000, 33_000]) assert.deepEqual(tell(now), ["post"], `at ${now}, after an answer`);
  m.send({ on: "posted", now: 34_000, sent: S.emptyOutbox, reply: reply({ step: step({ key: 2, id: "w2" }) }) });
  assert.deepEqual(tell(37_000, "w2"), ["post"]);
  assert.deepEqual(tell(40_000, "w2"), ["post", "look"]);
});

test("asked by voice with no board in view, the hub is told so at once, and Claude is never told an ask's own code was said", () => {
  const m = watching();
  m.send({ on: "posted", now: 2_000, sent: S.emptyOutbox, reply: reply({ ask: { id: "b64f0438f1feba10", ask: "step" }, looks: { on: true, usedToday: 0, most: 60, thisBuild: 0 } }) });
  const looked = m.effects().find((one) => one.do === "look");
  assert.deepEqual([looked.ask, looked.request], ["step", null]);
  assert.deepEqual(m.send({ on: "looked", now: 3_600, ok: false, words: "no board", cannot: "no-board" }), ["post"]);
  assert.deepEqual(m.state().outbox.answer, { ask: "b64f0438f1feba10", pointed: null, cannot: "no-board" });
  assert.equal(m.state().lookingSince, null);
});

test("Take a closer look asks for one, says so, and with looks off says that instead", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "look", now: 2_000, ask: "step" }), ["look"]);
  assert.equal(m.effects()[0].by, "asked");
  assert.deepEqual(m.send({ on: "look", now: 2_100, ask: "step" }), [], "one at a time");
  m.send({ on: "looked", now: 2_200, ok: false, words: "I've used up today's closer looks.", cannot: null });
  assert.deepEqual([m.state().lookingSince, m.state().said.words], [null, "I've used up today's closer looks."]);
  m.send({ on: "look", now: 3_000, ask: "step" });
  m.send({ on: "clock", now: 3_000 + S.lookWaitMs });
  assert.deepEqual([m.state().lookingSince, m.state().said.words], [null, S.lookFailedWords], "and never waits for ever");
  const off = watching();
  off.send({ on: "posted", now: 1_500, sent: S.emptyOutbox, reply: reply({ looks: { on: false, usedToday: 0, most: 60, thisBuild: 0 } }) });
  assert.deepEqual(off.send({ on: "look", now: 2_000, ask: "step" }), []);
  assert.equal(off.state().said.words, S.lookOff);
});

test("Jarvis can ask the phone where the finger is or for a look, each once, and it says so when it can't", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "posted", now: 2_000, sent: S.emptyOutbox, reply: reply({ ask: { id: "q1", ask: "point" } }) }), ["point"]);
  assert.deepEqual(m.send({ on: "posted", now: 2_100, sent: S.emptyOutbox, reply: reply({ ask: { id: "q1", ask: "point" } }) }), [], "asked once however often it's repeated");
  assert.deepEqual(m.send({ on: "pointed", now: 2_200, ask: "q1", pointed: { holes: ["a12"], sure: true }, cannot: null, words: "That's column 12.", right: false }), ["post"]);
  assert.deepEqual(m.state().outbox.answer, { ask: "q1", pointed: { holes: ["a12"], sure: true }, cannot: null });
  assert.deepEqual(m.send({ on: "posted", now: 2_300, sent: m.state().outbox, reply: reply({ ask: { id: "q2", ask: "board" } }) }), ["look"]);
  assert.equal(m.effects()[0].request, null);
  const blind = running();
  assert.deepEqual(blind.send({ on: "posted", now: 2_000, sent: S.emptyOutbox, reply: reply({ ask: { id: "q3", ask: "board" } }) }), ["post"]);
  assert.deepEqual(blind.state().outbox.answer, { ask: "q3", pointed: null, cannot: "no-board" });
});

test("Is it this one? answered here goes nowhere: only a question from Jarvis is answered to the hub", () => {
  const m = watching();
  assert.deepEqual(m.send({ on: "point", now: 2_000 }), ["point"]);
  assert.deepEqual(m.send({ on: "pointed", now: 2_100, ask: null, pointed: { holes: ["a5"], sure: true }, cannot: null, words: "Yes, that's a5.", right: true }), []);
  assert.deepEqual([m.state().outbox.answer, m.state().said.tone], [null, "good"]);
});

test("what he says out loud is shown too, unless it's only the step again", () => {
  const m = watching();
  const hear = (/** @type {number} */ n, /** @type {string} */ say) => m.send({ on: "posted", now: 5_000 + n, sent: S.emptyOutbox, reply: reply({ line: { n, say } }) });
  hear(1, "The camera's on. Red wire from tp3 to a5.");
  assert.equal(m.state().said, null);
  hear(2, "That matches the drawing, as far as I can see.");
  assert.deepEqual([m.state().said.words, m.state().said.tone], ["That matches the drawing, as far as I can see.", "plain"]);
  hear(3, "Stop, take the power off. Plus and minus look swapped.");
  assert.equal(m.state().said.tone, "wrong");
  m.send({ on: "verdict", now: 6_000, id: "w1", verdict: ticked, words: S.thatsIt });
  hear(4, "That's it. Say next step when you're ready.");
  assert.equal(m.state().said.tone, "good", "a tick keeps its own words");
});

test("going back over the power step shows on the phone what he says first: take the power out", () => {
  const m = watching();
  const back = step({ key: 9, id: "look", kind: "look", say: "Still no power. Look over the whole board.", mark: null, need: null });
  m.send({ on: "posted", now: 5_000, sent: S.emptyOutbox, reply: reply({ step: back, line: { n: 7, say: "If the power's in, take it out first. Still no power. Look over the whole board." } }) });
  assert.deepEqual([m.state().step.id, m.state().said?.words], ["look", "If the power's in, take it out first."]);
  const wire = step({ key: 10 });
  m.send({ on: "posted", now: 6_000, sent: S.emptyOutbox, reply: reply({ step: wire, line: { n: 8, say: `Take the power out first. ${wire.say}` } }) });
  assert.equal(m.state().said?.words, "Take the power out first.");
  assert.deepEqual([`The camera's on. ${wire.say}`, `That's it. ${wire.say}`, wire.say].map((say) => S.firstWords(say, wire)), ["", "", ""], "only what isn't the step, or the tick before it");
});

test("buttons go in the order they were tapped, one a post, and Wait for me shows at once", () => {
  const m = watching();
  m.send({ on: "press", now: 2_000, what: "wait" });
  assert.equal(m.state().waiting, true);
  m.send({ on: "press", now: 2_100, what: "done" });
  const sent = m.state().outbox;
  assert.deepEqual([S.postOf(m.state(), "x").tapped.what, S.outboxEmpty(sent)], ["wait", false]);
  m.send({ on: "posted", now: 2_200, sent, reply: reply({ waiting: true }) });
  assert.equal(S.postOf(m.state(), "x").tapped.what, "done");
  for (let tap = 0; tap < 9; tap += 1) m.send({ on: "press", now: 2_300, what: "done" });
  assert.equal(m.state().outbox.tapped.length, S.mostWaitingTaps, "a drummed button doesn't race ahead");
});

test("a second tap on Done as the step moves on isn't taken for the next step's, and one a moment later is", () => {
  const first = running(9_000);
  assert.deepEqual(first.send({ on: "press", now: 9_001, what: "done" }), ["post"], "the step it opens at hasn't just come up under his finger");
  const m = watching();
  m.send({ on: "press", now: 2_000, what: "done" });
  const sent = m.state().outbox;
  m.send({ on: "posted", now: 2_100, sent, reply: reply({ step: { ...step, step: 3, id: "w2", key: 3 } }) });
  assert.equal(m.state().step.id, "w2");
  assert.deepEqual(m.send({ on: "press", now: 2_100 + S.doneApartMs - 1, what: "done" }), []);
  assert.equal(S.outboxEmpty(m.state().outbox), true);
  m.send({ on: "press", now: 2_100 + S.doneApartMs - 1, what: "back" });
  assert.deepEqual(m.state().outbox.tapped.map((/** @type {any} */ one) => one.what), ["back"], "only Done waits");
  m.send({ on: "press", now: 2_100 + S.doneApartMs, what: "done" });
  assert.deepEqual(m.state().outbox.tapped.at(-1), { key: 3, what: "done" });
});

test("the camera goes off by itself, with the reason: hidden, 20 quiet minutes, another phone, the login, guest mode, a lockdown, the build closed", () => {
  const idle = watching(1_000);
  assert.deepEqual(idle.send({ on: "clock", now: 1_000 + S.idleMs - 1 }), []);
  assert.deepEqual(idle.send({ on: "clock", now: 1_000 + S.idleMs }), ["close"]);
  assert.deepEqual([idle.state().phase, idle.state().camera, idle.state().words], ["stopped", "off", S.idleWords]);
  const busy = watching(1_000);
  busy.send({ on: "seen", now: 1_000 + S.idleMs - 5, found, by: "follow", trouble: null, moving: true });
  assert.deepEqual(busy.send({ on: "clock", now: 1_000 + S.idleMs }), [], "hands moving over the board is something happening");
  const refusals = [
    [{ status: 401, words: S.loginWords, taken: false, ended: null }, S.loginWords],
    [{ status: 423, words: "The hub's locked down.", taken: false, ended: null }, "The hub's locked down."],
    [{ status: 409, words: "The hub's in guest mode.", taken: false, ended: null }, "The hub's in guest mode."],
    [{ status: 404, words: "Another phone has the bench now.", taken: false, ended: "taken" }, S.takenWords],
    [{ status: 404, words: "Guest mode's on, so the camera's off.", taken: false, ended: "guest" }, "Guest mode's on, so the camera's off."],
  ];
  for (const [answer, words] of refusals) {
    const m = watching();
    assert.deepEqual(m.send({ on: "refused", now: 2_000, sent: S.emptyOutbox, .../** @type {any} */ (answer) }), ["close"], String(words));
    assert.deepEqual([m.state().phase, m.state().words, m.state().camera], ["stopped", words, "off"]);
  }
  const closed = watching();
  assert.deepEqual(closed.send({ on: "posted", now: 2_000, sent: S.emptyOutbox, reply: reply({ step: null }) }), ["close"]);
  assert.equal(closed.state().words, S.closedWords);
  const starting = machine();
  starting.send({ on: "opened", plan: { title: "x", step: 1, of: 2 }, board: null });
  starting.send({ on: "start", now: 1 });
  assert.deepEqual(starting.send({ on: "stop", words: S.hiddenWords }), ["close"], "one that's still starting is stopped too");
});

test("with the hub away it says so and keeps watching for a minute, then turns the camera off; a restarted hub is joined again", () => {
  const m = watching(1_000);
  const away = (/** @type {number} */ now) => m.send({ on: "refused", now, status: 0, sent: S.emptyOutbox, words: "", taken: false, ended: null });
  assert.deepEqual(away(2_000), []);
  assert.equal(m.state().phase, "running");
  away(6_000);
  assert.equal(m.state().said.words, S.offlineWords);
  m.send({ on: "posted", now: 7_000, sent: S.emptyOutbox, reply: reply() });
  assert.deepEqual([m.state().said, m.state().awayAt], [null, null]);
  away(10_000);
  assert.deepEqual(away(10_000 + S.awayMs), ["close"]);
  assert.equal(m.state().words, S.awayWords);
  const again = watching();
  const gone = { on: "refused", now: 2_000, status: 404, sent: S.emptyOutbox, words: "The bench camera isn't on.", taken: false, ended: "none" };
  for (let count = 0; count < S.mostRestarts; count += 1) assert.deepEqual(again.send(gone), ["restart"]);
  assert.deepEqual(again.send(gone), ["close"], "but not for ever");
  const stuck = watching();
  stuck.send(gone);
  assert.deepEqual([stuck.state().awayAt, stuck.send({ on: "clock", now: 2_000 + S.awayMs })], [2_000, ["close"]], "a restart that never gets there is a hub that's away, so the camera goes off after a minute too");
});

test("the last step done asks once about a photo for the log, with the camera still on, and it goes off either way", () => {
  const finish = () => {
    const m = watching();
    m.send({ on: "posted", now: 2_000, sent: S.emptyOutbox, reply: reply({ step: step({ id: "expect", kind: "words", step: 9, mark: null }) }) });
    assert.deepEqual(m.send({ on: "posted", now: 3_000, sent: S.emptyOutbox, reply: reply({ step: null }) }), ["step"]);
    assert.deepEqual([S.screenOf(m.state()), m.state().phase], ["photo", "running"]);
    return m;
  };
  const no = finish();
  assert.deepEqual(no.send({ on: "photo", now: 3_500, yes: false }), ["close"]);
  assert.equal(no.state().words, S.finishedWords);
  const yes = finish();
  assert.deepEqual(yes.send({ on: "photo", now: 3_500, yes: true }), ["photo"]);
  assert.deepEqual(yes.send({ on: "photo", now: 3_600, yes: true }), [], "one photo");
  assert.deepEqual(yes.send({ on: "photographed", ok: true }), ["close"]);
  assert.equal(yes.state().words, S.photoDoneWords);
  const failed = finish();
  failed.send({ on: "photo", now: 3_500, yes: true });
  failed.send({ on: "photographed", ok: false });
  assert.equal(failed.state().words, S.photoFailedWords);
  const quiet = finish();
  assert.deepEqual(quiet.send({ on: "clock", now: 3_000 + S.photoWaitMs }), ["close"], "no answer in a minute is no");
  const late = finish();
  late.send({ on: "photo", now: 3_000 + S.photoWaitMs - 5_000, yes: true });
  assert.deepEqual(late.send({ on: "clock", now: 3_000 + S.photoWaitMs + 1_000 }), [], "a photo that's on its way isn't cut off by the minute");
  assert.deepEqual(late.send({ on: "photographed", ok: false }), ["close"]);
  assert.equal(late.state().words, S.photoFailedWords);
  const next = finish();
  next.send({ on: "posted", now: 4_000, sent: S.emptyOutbox, reply: reply({ step: step({ title: "Two LEDs" }) }) });
  assert.equal(S.screenOf(next.state()), "step", "another build started by voice carries straight on");
});

test("a step with no board needs no corners, and carries on watching", () => {
  const m = machine();
  m.send({ on: "opened", plan: { title: "Lamp", step: 1, of: 3 }, board: null });
  m.send({ on: "start", now: 1 });
  m.send({ on: "live", now: 1 });
  m.send({ on: "posted", now: 1, sent: S.emptyOutbox, reply: reply({ step: step({ id: "p1", kind: "piece", board: null, mark: null }) }) });
  assert.equal(S.screenOf(m.state()), "step");
  m.send({ on: "seen", now: 2, found: null, by: "marks", trouble: "no-board", moving: false });
  assert.deepEqual([m.state().camera, m.state().trouble], ["on", null]);
  assert.equal(S.canLook(m.state()), true);
});
