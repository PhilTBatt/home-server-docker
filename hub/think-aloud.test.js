// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, mock, test } from "node:test";
import { openPage, replied } from "./page-rig.js";
import { againIn, answerMostMs, cantSendWords, clockWords, countWords, createCutter, createThinkAloud, dropMs, keptWords, loggedOutNote, lookMs, loudness, offlineNote, pieceLeastMs, pieceMostMs, readLook, sendForMs, shutWords, sleepWords, slowLookMs, sortMostMs, thinkMostMs, thinkView } from "./think-aloud.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const rate = 16_000;
const id = "00000000000000a1";
const key = "ab".repeat(16);

/**
 * @param {number} ms
 * @param {number} level
 */
function sound(ms, level) {
  return Float32Array.from({ length: Math.round((rate * ms) / 1000) }, (_one, index) => (index % 2 === 0 ? level : -level));
}

const settle = async () => {
  for (let turn = 0; turn < 20; turn++) await new Promise((done) => setImmediate(done));
};

/** @param {Partial<import("./think-aloud.js").Thought>} [more] */
const thoughtOf = (more = {}) => ({ id, startedAt: "2026-12-18T09:00:00.000Z", until: "2026-12-18T10:00:00.000Z", seconds: 0, live: true, next: 1, waiting: 0, pieces: [], version: 0, sorted: null, ...more });

/**
 * @param {{ hub?: (ask: { method: string, path: string, headers: Record<string, string>, body: unknown }) => unknown, lock?: boolean, refuse?: string }} [options]
 */
function rig(options = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.parse("2026-12-18T09:00:00.000Z") });
  /** @type {{ method: string, path: string, headers: Record<string, string>, body: unknown }[]} */
  const asks = [];
  /** @type {import("./think-aloud.js").ThinkView | null} */
  let view = null;
  /** @type {string[]} */
  const said = [];
  /** @type {string[]} */
  const followed = [];
  /** @type {string[]} */
  const mic = [];
  let full = false;
  let open = false;
  /** @type {(sound: Float32Array) => void} */
  let hear = () => {};
  let ended = () => {};
  const hub = { thinks: true, canSend: true, shut: /** @type {"guest" | "locked" | null} */ (null), held: false, thought: /** @type {any} */ (null), sorting: false, up: true, hidden: false, words: /** @type {Record<number, string>} */ ({}), lose: /** @type {number[]} */ ([]), slow: false };
  const answer = (/** @type {any} */ one) => {
    if (!hub.up) throw new TypeError("fetch failed");
    const own = options.hub?.(one);
    if (own !== undefined) return own;
    if (one.method === "GET") return replied(200, { thinks: hub.thinks, canSend: hub.canSend, shut: hub.shut, held: hub.thought !== null, thought: hub.shut === "guest" ? null : hub.thought, sorting: hub.sorting });
    if (hub.shut !== null) return replied(409, { error: "Guest mode", shut: hub.shut });
    if (one.method === "DELETE") return (hub.thought = null), replied(200, { done: true });
    if (one.path === "/api/talk/think") {
      if (one.body.carryOn !== undefined) return hub.thought === null ? replied(404, { error: "That thinking has gone" }) : replied(200, { id, key, next: hub.thought.pieces.length + 1, seconds: hub.thought.seconds });
      if (hub.thought !== null) return replied(409, { error: "You're already thinking out loud" });
      hub.thought = thoughtOf();
      return replied(201, { id, key, next: 1, seconds: 0 });
    }
    const piece = /pieces\/(\d+)$/.exec(one.path);
    if (hub.thought === null) return replied(404, { error: "That thinking has gone" });
    if (piece !== null) {
      const n = Number(piece[1]);
      const state = hub.slow ? "waiting" : hub.lose.includes(n) ? "lost" : "heard";
      hub.thought.pieces.push({ n, state, words: state === "heard" ? (hub.words[n] ?? `words ${n}`) : "" });
      hub.thought.waiting = hub.thought.pieces.filter((/** @type {any} */ each) => each.state === "waiting").length;
      hub.thought.next = n + 1;
      hub.thought.seconds += one.body.byteLength / 32_000;
      return replied(202, { done: true });
    }
    if (one.path.endsWith("/sort")) return replied(202, { id: "00000000000000e1" });
    if (one.path.endsWith("/send")) return (hub.thought = null), replied(200, { saved: "2026-12-18-the-shed.md" });
    return replied(404, { error: "nothing here" });
  };
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: async (/** @type {string} */ path, /** @type {RequestInit} */ init = {}) => {
      const one = { method: init.method ?? "GET", path, headers: /** @type {Record<string, string>} */ (init.headers ?? {}), body: typeof init.body === "string" ? JSON.parse(init.body) : init.body };
      asks.push(one);
      return answer(one);
    },
  });
  const think = createThinkAloud({
    draw: (next, whole, opens) => void ((view = next), (full = whole), (open = opens)),
    follow: (entry, words) => void followed.push(`${entry} ${words}`),
    clear: () => {},
    say: (words) => void said.push(words),
    microphone: async (onSound, onEnded) => {
      if (options.refuse !== undefined) throw new Error(options.refuse);
      mic.push("open");
      hear = onSound;
      ended = onEnded;
      return { rate, stop: () => void mic.push("stop"), wake: () => void mic.push("wake") };
    },
    keepAwake: async () => (options.lock === false ? null : (mic.push("awake"), { release: () => void mic.push("asleep") })),
    now: () => Date.now(),
    hidden: () => hub.hidden,
  });
  const pass = async (/** @type {number} */ ms) => {
    for (let left = ms; left > 0; left -= 500) {
      mock.timers.tick(Math.min(left, 500));
      await settle();
    }
  };
  return {
    think,
    hub,
    asks,
    said,
    followed,
    mic,
    pass,
    full: () => full,
    open: () => open,
    view: () => /** @type {import("./think-aloud.js").ThinkView} */ (view),
    none: () => view === null,
    labels: () => (view?.buttons ?? []).map((/** @type {any} */ one) => one.label),
    posted: (/** @type {string} */ end) => asks.filter((one) => one.method === "POST" && one.path.endsWith(end)),
    ended: () => ended(),
    async talk(/** @type {number} */ seconds) {
      for (let left = seconds; left > 0; left -= 0.5) {
        hear(sound(Math.min(left, 0.5) * 1000, 0.2));
        await pass(Math.min(left, 0.5) * 1000);
      }
    },
    async tap(/** @type {import("./think-aloud.js").Act} */ act) {
      think.act(act);
      await settle();
    },
  };
}

afterEach(() => mock.timers.reset());

test("what he says is cut where he pauses, between 15 and 25 seconds, and none of it is dropped", () => {
  const cutter = createCutter(rate);
  let cuts = 0;
  for (let ms = 0; ms < pieceLeastMs - 1000; ms += 100) assert.equal(cutter.add(sound(100, ms % 2000 === 0 ? 0.0001 : 0.2)), null, "a pause before 15 seconds isn't a cut");
  for (let ms = 0; ms < 2000; ms += 100) assert.equal(cutter.add(sound(100, 0.2)), null);
  /** @type {Float32Array[] | null} */
  let piece = null;
  for (let ms = 0; ms < 400; ms += 50) piece ??= cutter.add(sound(50, 0.0005));
  assert.ok(piece !== null, "a breath after 15 seconds is");
  let held = 0;
  for (let ms = 0; ms < pieceMostMs; ms += 100) {
    const cut = cutter.add(sound(100, 0.2));
    if (cut !== null) cuts += 1;
    else held = ms;
  }
  assert.equal(cuts, 1, "and with no pause at all it's cut at 25 seconds");
  assert.ok(held >= pieceLeastMs);
  assert.ok(pieceMostMs < 30_000, "which the hub takes");
  assert.ok(cutter.rest() === null || cutter.ms() > 0);
  assert.equal(Math.round(loudness(sound(10, 0.2)) * 100), 20);
  assert.equal(loudness(new Float32Array(0)), 0);
});

test("he talks, each piece is sent as it's cut, and the sheet says how long, which have landed and what's kept", async () => {
  const one = rig();
  one.think.start();
  await settle();
  assert.deepEqual(one.mic, ["open", "awake"]);
  assert.deepEqual([one.view().time, one.labels(), one.full()], ["0:00 of 10:00", ["Stop and sort it", "Throw it away"], true]);
  assert.equal(one.view().safe, keptWords);
  one.hub.slow = true;
  await one.talk(26);
  assert.deepEqual(one.posted("/pieces/1").map((each) => [each.headers["talk-think-key"], /** @type {Int16Array} */ (each.body).length]), [[key, 25 * rate]]);
  await one.pass(2000);
  assert.deepEqual([one.view().time, one.view().counts, one.view().pieces], ["0:26 of 10:00", "0 of 1 piece heard. 1 on the hub, waiting for Jarvis.", ["waiting"]]);
  one.hub.slow = false;
  one.hub.thought.pieces[0] = { n: 1, state: "heard", words: "the shed needs painting" };
  one.hub.thought.waiting = 0;
  await one.talk(26);
  await one.pass(2000);
  assert.equal(one.view().counts, "2 of 2 pieces heard.");
  assert.equal(one.view().words, "words 2");
  assert.equal(one.posted("/sort").length, 0);
  await one.tap("stop");
  await one.pass(2500);
  assert.deepEqual(one.mic, ["open", "awake", "stop", "asleep"]);
  assert.deepEqual(one.posted("/sort").map((each) => each.body), [{ pieces: 3 }], "the last bit, after the last cut, goes too");
  assert.deepEqual(one.followed, ["00000000000000e1 Waiting for Jarvis to pick it up..."]);
  assert.equal(one.view().buttons.length, 0);
});

/** @param {ReturnType<typeof rig>} one */
async function ramble(one, seconds = 10) {
  one.think.start();
  await settle();
  await one.talk(seconds);
  await one.tap("stop");
  await one.pass(2500);
}

test("his question can be answered by talking or left out, the headlines are read back, and only Send it sends", async () => {
  const one = rig();
  await ramble(one);
  Object.assign(one.hub.thought, { version: 1, sorted: { question: "Who, and by when?", headlines: "From 10 seconds: 1 to-do." } });
  one.think.told({ id: "00000000000000ff", state: "answered", text: "another" });
  await settle();
  assert.deepEqual(one.labels(), [], "someone else's answer changes nothing");
  one.think.told({ id: "00000000000000e1", state: "answered", text: "One bit first. Who, and by when?" });
  await settle();
  assert.deepEqual([one.view().line, one.labels()], ["Who, and by when?", ["Answer it", "Leave it out"]]);
  await one.tap("answer");
  assert.deepEqual([one.view().line, one.labels()], ["Who, and by when?", ["That's my answer"]]);
  await one.talk(3);
  await one.tap("done");
  await one.pass(2500);
  assert.deepEqual(one.posted("/sort").map((each) => each.body), [{ pieces: 1 }, { pieces: 2 }]);
  Object.assign(one.hub.thought, { version: 2, sorted: { question: null, headlines: "From 10 seconds: 1 to-do." } });
  one.think.told({ id: "00000000000000e1", state: "answered", text: "From 10 seconds: 1 to-do." });
  await settle();
  assert.deepEqual([one.view().words, one.labels()], ["From 10 seconds: 1 to-do.", ["Send it", "Throw it away"]]);
  assert.equal(one.posted("/send").length, 0);
  await one.tap("send");
  assert.deepEqual(one.posted("/send").map((each) => [each.body, each.headers["talk-think-key"]]), [[{ version: 2 }, key]]);
  assert.deepEqual([one.view().line, one.labels(), one.think.stage()], ["Sent to the brain's inbox.", [], "sent"]);
  one.think.close();
  assert.equal(one.none(), true);
});

test("holding the talk button answers his question, and letting go ends the answer; leaving it out says so to the hub", async () => {
  const one = rig();
  await ramble(one);
  Object.assign(one.hub.thought, { version: 1, sorted: { question: "Which one?", headlines: "One idea." } });
  one.think.told({ id: "00000000000000e1", state: "answered", text: "x" });
  await settle();
  assert.equal(one.think.hold(), true);
  await settle();
  await one.talk(2);
  assert.equal(one.think.letGo(), true);
  await one.pass(2500);
  assert.equal(one.posted("/sort").length, 2);
  one.think.told({ id: "00000000000000e1", state: "failed", text: "Claude couldn't be reached." });
  await settle();
  assert.deepEqual([one.view().note, one.labels()], ["Claude couldn't be reached.", ["Try again", "Throw it away"]]);
  await one.tap("again");
  await settle();
  assert.equal(one.posted("/sort").length, 3);
  one.think.told({ id: "00000000000000e1", state: "answered", text: "x" });
  await settle();
  await one.tap("leave");
  assert.deepEqual(one.posted("/sort").at(-1)?.body, { pieces: 2, leave: true });
  const quick = rig();
  await ramble(quick);
  Object.assign(quick.hub.thought, { version: 1, sorted: { question: "Which one?", headlines: "One idea." } });
  quick.think.told({ id: "00000000000000e1", state: "answered", text: "x" });
  await settle();
  quick.think.hold();
  quick.think.letGo();
  await settle();
  assert.equal(quick.mic.at(-2), "stop", "let go before the microphone opened, so it isn't left listening");
});

test("a dropped signal loses nothing while it's short, and one piece is said as lost when it isn't, with the rest still sorted", async () => {
  const one = rig();
  one.think.start();
  await settle();
  one.hub.up = false;
  await one.talk(26);
  assert.equal(one.view().note, offlineNote);
  assert.match(one.view().counts, /1 still being sent/);
  one.hub.up = true;
  await one.pass(6000);
  assert.deepEqual([one.hub.thought.pieces.length, one.view().note], [1, ""], "sent once it's back");
  one.hub.up = false;
  await one.talk(25);
  await one.pass(sendForMs + 6000);
  one.hub.up = true;
  await one.talk(26);
  await one.pass(6000);
  assert.match(one.view().counts, /Piece 2 was lost\./);
  assert.deepEqual(one.hub.thought.pieces.map((/** @type {any} */ each) => each.n), [1, 3]);
  await one.tap("stop");
  await one.pass(6000);
  assert.equal(one.posted("/sort").length, 1);
  assert.equal(againIn(1), 1000);
  assert.equal(againIn(50), 5000);
});

test("ten minutes is the end of it: the microphone stops by itself and it's sorted", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(thinkMostMs / 1000 + 2);
  await one.pass(3000);
  assert.ok(one.mic.includes("stop"));
  assert.equal(one.posted("/sort").length, 1);
  assert.equal(Math.round(one.hub.thought.seconds) <= 602, true);
  assert.ok(one.hub.thought.pieces.length === 24 || one.hub.thought.pieces.length === 25);
  assert.equal(answerMostMs, 120_000);
});

test("an empty ramble says so, and throwing it away takes two taps", async () => {
  const one = rig({ hub: (ask) => (ask.path.endsWith("/sort") ? replied(409, { error: "Jarvis didn't hear any words, so there's nothing to sort" }) : undefined) });
  await ramble(one, 2);
  assert.deepEqual([one.view().note, one.labels()], ["Jarvis didn't hear any words, so there's nothing to sort.", ["Carry on", "Sort it", "Throw it away"]]);
  await one.tap("drop");
  assert.ok(one.labels().includes("Tap again to throw it away"));
  assert.notEqual(one.hub.thought, null);
  await one.pass(dropMs + 500);
  assert.ok(one.labels().includes("Throw it away"), "one tap alone does nothing");
  await one.tap("drop");
  await one.tap("drop");
  assert.deepEqual([one.hub.thought, one.none(), one.said.at(-1)], [null, true, "Thrown away: nothing was kept."]);
});

test("throwing it away while he's talking stops the microphone and sends no more", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(5);
  await one.tap("drop");
  await one.tap("drop");
  assert.deepEqual(one.mic.slice(-2), ["stop", "asleep"]);
  assert.equal(one.asks.some((each) => each.path.includes("/pieces/")), false);
  await one.pass(30_000);
  assert.equal(one.none(), true);
});

for (const shut of /** @type {const} */ (["guest", "locked"])) {
  test(`${shut === "guest" ? "guest mode" : "lockdown"} halfway through stops the microphone and says what's kept, and it's there to carry on with after`, async () => {
    const one = rig();
    one.think.start();
    await settle();
    await one.talk(26);
    await one.pass(2500);
    one.hub.shut = shut;
    await one.talk(3);
    await one.pass(2500);
    assert.deepEqual(one.mic.slice(-2).sort(), ["asleep", "stop"]);
    assert.equal(one.view().line, shutWords[shut]);
    assert.equal(one.view().words, "");
    assert.deepEqual(one.labels(), shut === "guest" ? [] : ["Throw it away"]);
    one.hub.shut = null;
    await one.pass(slowLookMs + 1000);
    assert.match(one.view().line, /of you thinking out loud is here, kept until \d\d:\d\d\.$/);
    assert.deepEqual(one.labels(), ["Carry on", "Sort it", "Throw it away"]);
    await one.tap("carry");
    assert.equal(one.mic.filter((each) => each === "open").length, 2);
  });
}

test("a page opened again finds what was heard, and another phone's is said as that; carrying on there stops the first", async () => {
  const one = rig();
  one.hub.thought = thoughtOf({ seconds: 185, live: false, next: 9, pieces: [{ n: 1, state: "heard", words: "the shed" }] });
  one.think.found();
  await settle();
  assert.deepEqual([one.view().line.startsWith("3:05 of you thinking out loud is here"), one.view().words, one.labels(), one.full()], [true, "the shed", ["Carry on", "Sort it", "Throw it away"], false]);
  await one.tap("carry");
  await one.talk(2);
  assert.equal(one.view().time, "3:07 of 10:00", "the clock carries on too");
  const other = rig();
  other.hub.thought = thoughtOf({ seconds: 30, live: true });
  other.think.found();
  await settle();
  assert.equal(other.none(), true, "nothing pops up on one phone because he's talking into another");
  other.think.start();
  await settle();
  assert.deepEqual([other.view().line, other.labels()], ["You're thinking out loud on another phone: 0:30 so far.", ["Carry on here", "Throw it away"]]);
  const first = rig({ hub: (ask) => (ask.path.includes("/pieces/") ? replied(409, { error: "That was carried on from another phone, so this one has stopped" }) : undefined) });
  first.think.start();
  await settle();
  await first.talk(26);
  assert.deepEqual([first.view().note, first.labels(), first.mic.slice(-2).includes("stop")], ["That was carried on from another phone, so this one has stopped.", [], true]);
});

test("a Send it whose answer never came is asked about again and said as sent, never as lost, and a hub that's forgotten it says so", async () => {
  for (const kept of [true, false]) {
    let lost = true;
    const one = rig({ hub: (ask) => {
      if (!ask.path.endsWith("/send")) return undefined;
      if (!lost) return kept ? replied(200, { saved: "2026-12-18-the-shed.md" }) : replied(404, { error: "That thinking has gone: it was sent, thrown away, forgotten after an hour, or the hub restarted" });
      lost = false;
      one.hub.thought = null;
      throw new TypeError("fetch failed");
    } });
    await ramble(one);
    Object.assign(one.hub.thought, { version: 1, sorted: { question: null, headlines: "From 10 seconds: 1 to-do." } });
    one.think.told({ id: "00000000000000e1", state: "answered", text: "From 10 seconds: 1 to-do." });
    await settle();
    await one.tap("send");
    assert.deepEqual([one.think.stage(), one.view().note], ["ready", "Couldn't reach the API."]);
    await one.pass(20_000);
    assert.deepEqual(one.posted("/send").map((each) => each.body), [{ version: 1 }, { version: 1 }]);
    if (kept) assert.deepEqual([one.think.stage(), one.view().line], ["sent", "Sent to the brain's inbox."]);
    else assert.match(one.view().note, /^That thinking has gone: it was sent/);
  }
});

test("when the hub restarts it says what's gone, and the last of what he heard stays on the page", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(26);
  await one.pass(2500);
  one.hub.thought = null;
  await one.talk(3);
  assert.equal(one.think.stage(), "gone");
  assert.match(one.view().note, /^The hub restarted, or it was thrown away/);
  assert.equal(one.view().words, "words 1");
  assert.ok(one.mic.includes("stop"));
});

test("a piece that's only just landed counts as not heard yet, so it isn't sorted until the hub says it has been", async () => {
  const one = rig();
  one.think.start();
  await settle();
  one.hub.slow = true;
  await one.talk(5);
  one.think.act("stop");
  await one.pass(5000);
  assert.deepEqual([one.posted("/pieces/1").length, one.posted("/sort").length], [1, 0]);
  Object.assign(one.hub.thought.pieces[0], { state: "heard", words: "there" });
  one.hub.thought.waiting = 0;
  await one.pass(2500);
  assert.equal(one.posted("/sort").length, 1);
});

test("while Jarvis is away he can keep talking, and the end waits for him instead of sorting half of it", async () => {
  const one = rig();
  one.think.start();
  await settle();
  one.hub.slow = true;
  one.hub.thinks = false;
  await one.talk(26);
  await one.tap("stop");
  await one.pass(10_000);
  assert.equal(one.posted("/sort").length, 0);
  assert.match(one.view().line, /^Jarvis isn't running just now\./);
  for (const piece of one.hub.thought.pieces) Object.assign(piece, { state: "heard", words: "late" });
  Object.assign(one.hub, { thinks: true });
  one.hub.thought.waiting = 0;
  await one.pass(2500);
  assert.equal(one.posted("/sort").length, 1);
});

test("the screen's kept on, taken again when the page comes back, and a page that was away says how long", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(3);
  one.hub.hidden = true;
  one.think.seen();
  await settle();
  assert.equal(one.posted("/pieces/1").length, 1, "what he'd said goes as the page is put away");
  await one.pass(20_000);
  one.hub.hidden = false;
  one.think.seen();
  await settle();
  assert.deepEqual(one.mic, ["open", "awake", "wake", "awake"]);
  assert.match(one.view().note, /^The page was away for 2[01] seconds/);
  const without = rig({ lock: false });
  without.think.start();
  await settle();
  assert.ok(without.view().safe.startsWith(sleepWords));
});

test("a microphone that isn't allowed, or one that's taken away, is said, and nothing's left open", async () => {
  const refused = rig({ refuse: "The microphone isn't allowed." });
  refused.think.start();
  await settle();
  assert.deepEqual([refused.view().note, refused.asks.length], ["The microphone isn't allowed.", 0], "and the hub isn't asked for one");
  const taken = rig();
  taken.think.start();
  await settle();
  await taken.talk(4);
  taken.ended();
  await taken.pass(2500);
  assert.equal(taken.posted("/sort").length, 1);
  const away = rig({ hub: (ask) => (ask.path === "/api/talk/think" && ask.method === "POST" ? replied(503, { error: "Jarvis isn't running on the server" }) : undefined) });
  away.think.start();
  await settle();
  assert.deepEqual([away.view().note, away.mic], ["Jarvis isn't running on the server.", ["open", "stop"]]);
});

test("closing the sheet while he's talking stops listening and keeps what's landed; asking something else puts it to one side", async () => {
  const one = rig();
  one.think.start();
  await settle();
  assert.equal(one.think.hold(), true, "the talk button does nothing else while he's thinking out loud");
  assert.equal(one.think.letGo(), false);
  await one.talk(4);
  assert.equal(one.open(), true);
  one.think.close();
  await settle();
  assert.ok(one.mic.includes("stop"));
  assert.equal(one.posted("/pieces/1").length, 1);
  assert.deepEqual(one.labels(), ["Carry on", "Sort it", "Throw it away"]);
  const looks = one.asks.length;
  await one.pass(3 * slowLookMs);
  one.think.found();
  await settle();
  assert.deepEqual([one.open(), one.asks.length], [false, looks], "a closed sheet stays closed, and the hub isn't asked for it");
  assert.equal(one.think.hold(), false);
  assert.equal(one.open(), true);
  assert.match(one.view().line, /^Your thinking out loud is still here, kept until/);
  assert.deepEqual([one.labels(), one.full()], [["Back to it", "Throw it away"], false]);
  await one.tap("back");
  assert.deepEqual(one.labels(), ["Carry on", "Sort it", "Throw it away"]);
});

test("a login that runs out while he's talking stops the microphone, asks the hub for nothing until he's back in, and then sends what he'd said", async () => {
  let gone = false;
  const one = rig({ hub: () => (gone ? replied(401, { error: "Unauthorized" }) : undefined) });
  one.think.start();
  await settle();
  await one.talk(20);
  gone = true;
  const before = one.asks.length;
  one.think.away();
  await settle();
  assert.equal(one.asks.length, before, "what he's just said waits, since a dead login can't send it");
  assert.equal(one.mic.at(-2), "stop", "nothing listens on the login page");
  assert.deepEqual([one.view().note, one.labels()], [loggedOutNote, ["Carry on", "Sort it", "Throw it away"]]);
  const asked = one.asks.length;
  await one.pass(3 * slowLookMs + sendForMs);
  assert.equal(one.asks.length, asked, "each ask with a dead login is one the hub counts against him");
  gone = false;
  one.think.back();
  await one.pass(3_000);
  assert.equal(one.hub.thought.pieces.length, 1);
  assert.deepEqual(one.view().pieces, ["heard"], "what he'd said since the last piece isn't lost, however long he took");
  await one.tap("carry");
  assert.equal(one.view().line, "Listening. Say whatever comes: a pause is fine.");

  const caught = rig({ hub: (ask) => (gone && ask.method === "POST" ? replied(401, { error: "Unauthorized" }) : undefined) });
  caught.think.start();
  await settle();
  gone = true;
  await caught.talk(26);
  assert.doesNotMatch(caught.view().counts, /lost/, "a piece refused for the login is still to be sent, not lost");

  const opening = rig();
  opening.think.start();
  opening.think.away();
  await settle();
  assert.deepEqual([opening.none(), opening.mic.at(-1) === "open"], [true, false], "one still opening is let go");
  opening.think.back();
  await settle();
  assert.equal(opening.asks.length, 0, "with nothing going there's nothing to ask for");
});

test("a login that runs out with a piece on its way, or waiting for the signal, asks nothing more, and the piece still goes once he's back in", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  let away = true;
  const slow = rig({ hub: (ask) => (away && ask.path.endsWith("/pieces/1") ? /** @type {any} */ (new Promise((_done, refuse) => void waiting.push(refuse))) : undefined) });
  slow.think.start();
  await settle();
  await slow.talk(26);
  assert.equal(waiting.length, 1);
  slow.think.away();
  await slow.pass(sendForMs + 1000);
  waiting[0](new TypeError("fetch failed"));
  await slow.pass(10_000);
  assert.equal(slow.posted("/pieces/1").length, 1);
  assert.doesNotMatch(slow.view().counts, /lost/, "it isn't lost for a request that ended while he was logged out");
  slow.think.back();
  await settle();
  waiting[1](new TypeError("fetch failed"));
  away = false;
  await slow.pass(slowLookMs + 5_000);
  assert.deepEqual(slow.view().pieces, ["heard", "heard"], "nor for a first try that fails as he comes back");

  const dipped = rig({ hub: (ask) => (ask.path.endsWith("/pieces/1") ? /** @type {any} */ (Promise.reject(new TypeError("fetch failed"))) : undefined) });
  dipped.think.start();
  await settle();
  await dipped.talk(25.5);
  const tries = dipped.posted("/pieces/1").length;
  assert.ok(tries > 0);
  dipped.think.away();
  await dipped.pass(30_000);
  assert.equal(dipped.posted("/pieces/1").length, tries);
});

test("a login that runs out as he carries on lets the microphone go before it's heard anything, and says nothing about listening", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(4);
  one.think.close();
  await one.pass(2_000);
  await one.tap("back");
  one.think.away();
  assert.equal(one.view().note, "", "it wasn't listening");
  one.think.back();
  await settle();
  one.mic.length = 0;
  one.think.act("carry");
  one.think.away();
  await one.pass(5_000);
  assert.deepEqual(one.mic, ["open", "stop"]);
  assert.deepEqual([one.think.stage(), one.view().note], ["kept", ""]);
});

test("closing the sheet while he's sorting, or before the microphone opens, never leaves the talk button dead or listening", async () => {
  const one = rig();
  await ramble(one);
  assert.equal(one.think.stage(), "sorting");
  one.think.close();
  Object.assign(one.hub.thought, { version: 1, sorted: { question: "Which one?", headlines: "One idea." } });
  assert.equal(one.think.hold(), false, "an ordinary question still goes as one");
  await one.tap("back");
  await one.tap("again");
  assert.equal(one.think.stage(), "sorting");
  const early = rig();
  early.think.start();
  early.think.close();
  await settle();
  assert.deepEqual([early.mic, early.none(), early.asks.length], [["open", "stop"], true, 0]);
  const asked = rig();
  await ramble(asked);
  Object.assign(asked.hub.thought, { version: 1, sorted: { question: "Which one?", headlines: "One idea." } });
  asked.think.told({ id: "00000000000000e1", state: "answered", text: "x" });
  await settle();
  asked.think.close();
  assert.equal(asked.think.hold(), false, "with his question out of sight, what's said next isn't taken as the answer");
});

test("closing as the hub's being asked, or as a carried-on one opens the microphone, ends both there", async () => {
  const one = rig();
  one.hub.thought = thoughtOf({ seconds: 60, live: true, version: 1, sorted: { question: null, headlines: "One idea." } });
  one.think.found();
  await settle();
  assert.deepEqual([one.view().words, one.labels()], ["One idea.", ["Send it", "Throw it away"]], "one that's sorted is there at once, however lately it was touched");
  mock.timers.tick(slowLookMs);
  one.think.close();
  await settle();
  const looks = one.asks.length;
  await one.pass(3 * slowLookMs);
  assert.equal(one.asks.length, looks);
  const kept = rig();
  kept.hub.thought = thoughtOf({ seconds: 60, live: false });
  kept.think.found();
  await settle();
  kept.think.act("carry");
  kept.think.close();
  await settle();
  assert.deepEqual(kept.mic, ["open", "stop"], "it isn't left listening behind a closed sheet");
  assert.equal(kept.think.stage(), "kept");
});

test("a sorting nobody hears back about is looked up after four minutes instead of waiting for ever", async () => {
  const one = rig();
  await ramble(one);
  Object.assign(one.hub.thought, { version: 1, sorted: { question: null, headlines: "One idea." } });
  await one.pass(sortMostMs - 5000);
  assert.equal(one.think.stage(), "sorting");
  await one.pass(6000);
  assert.deepEqual([one.think.stage(), one.view().words], ["ready", "One idea."]);
});

test("opened again while he's sorting it, the page says that and never offers Sort it, then shows what he made of it", async () => {
  const busy = "Jarvis is sorting it into ideas, decisions and to-dos.";
  const reloaded = rig();
  reloaded.hub.thought = thoughtOf({ seconds: 185, live: true, version: 1, pieces: [{ n: 1, state: "heard", words: "the shed" }] });
  reloaded.hub.sorting = true;
  reloaded.think.found();
  await settle();
  assert.deepEqual([reloaded.view().line, reloaded.labels(), reloaded.open()], [busy, [], true]);
  await reloaded.pass(3 * lookMs);
  assert.deepEqual([reloaded.view().line, reloaded.labels()], [busy, []]);
  reloaded.hub.shut = "guest";
  await reloaded.pass(lookMs + 500);
  const looks = reloaded.asks.length;
  await reloaded.pass(slowLookMs - 1000);
  assert.deepEqual([reloaded.view().line, reloaded.asks.length], [shutWords.guest, looks], "and it isn't asked every two seconds for as long as guests stay");
  reloaded.hub.shut = null;
  await reloaded.pass(2000);
  assert.equal(reloaded.view().line, busy);
  reloaded.hub.sorting = false;
  Object.assign(reloaded.hub.thought, { sorted: { question: null, headlines: "One idea." } });
  await reloaded.pass(lookMs + 500);
  assert.deepEqual([reloaded.view().words, reloaded.labels(), reloaded.posted("/sort").length], ["One idea.", ["Send it", "Throw it away"], 0]);
  const reading = rig();
  reading.hub.thought = thoughtOf({ seconds: 60, live: true, version: 2, sorted: { question: null, headlines: "One idea." } });
  reading.hub.sorting = true;
  reading.think.found();
  await settle();
  assert.deepEqual(reading.labels(), ["Send it", "Throw it away"], "one that's only being read back is ready already");
  const closed = rig();
  await ramble(closed);
  closed.hub.sorting = true;
  closed.think.close();
  assert.equal(closed.think.hold(), false);
  await closed.tap("back");
  assert.deepEqual([closed.view().line, closed.labels()], [busy, []]);
  closed.hub.sorting = false;
  await closed.pass(lookMs + 500);
  assert.deepEqual(closed.labels(), ["Carry on", "Sort it", "Throw it away"], "one that came to nothing can be sorted again");
  const lost = rig({ hub: (ask) => (ask.path.endsWith("/sort") ? replied(502, { error: "Bad gateway" }) : undefined) });
  await ramble(lost);
  assert.deepEqual(lost.labels(), ["Try again", "Throw it away"]);
  lost.hub.sorting = true;
  await lost.tap("again");
  assert.deepEqual([lost.view().line, lost.posted("/sort").length], [busy, 1], "a tap that got there after all isn't sent twice");
});

test("what he said as guests arrived is sent once they've gone, and Sort it waits for it", async () => {
  const one = rig();
  one.think.start();
  await settle();
  await one.talk(10);
  one.hub.shut = "guest";
  one.think.guests(true);
  await one.pass(3000);
  const held = one.posted("/pieces/1").length;
  one.hub.shut = null;
  one.think.guests(false);
  await one.pass(1000);
  assert.ok(one.posted("/pieces/1").length > held, "sent again by itself");
  assert.equal(one.hub.thought.pieces.length, 1);
  await one.tap("sort");
  await one.pass(2000);
  assert.equal(one.posted("/sort").length, 1);
});

test("opened again after being closed while Jarvis sorted it, it shows what he made of it without another tap", async () => {
  const one = rig();
  await ramble(one);
  one.hub.sorting = true;
  one.think.close();
  one.hub.sorting = false;
  Object.assign(one.hub.thought, { version: 1, sorted: { question: null, headlines: "One idea." } });
  one.think.start();
  await settle();
  assert.deepEqual([one.view().words, one.labels()], ["One idea.", ["Send it", "Throw it away"]]);
});

test("guest mode hides his words on the sheet the moment the page knows, and they're back the moment it's over", async () => {
  const one = rig();
  one.hub.thought = thoughtOf({ seconds: 60, live: true, version: 1, sorted: { question: null, headlines: "One idea." } });
  one.think.found();
  await settle();
  assert.equal(one.view().words, "One idea.");
  const before = globalThis.fetch;
  /** @type {() => void} */
  let land = () => {};
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => {
    const reply = await before(path, init);
    await new Promise((done) => (land = () => done(undefined)));
    return reply;
  });
  mock.timers.tick(slowLookMs);
  await settle();
  globalThis.fetch = before;
  one.hub.shut = "guest";
  const asked = one.asks.length;
  one.think.guests(true);
  assert.deepEqual([one.view().line, one.view().words, one.labels()], [shutWords.guest, "", []], "before the hub has said another word");
  await settle();
  assert.equal(one.asks.length, asked + 1, "and it's asked straight away");
  land();
  await settle();
  assert.equal(one.view().words, "", "a look that set off before guests came never brings them back");
  one.hub.shut = null;
  one.think.guests(false);
  await settle();
  assert.deepEqual([one.view().words, one.labels()], ["One idea.", ["Send it", "Throw it away"]]);
  const talking = rig();
  talking.think.start();
  await settle();
  await talking.talk(3);
  talking.hub.shut = "guest";
  talking.think.guests(true);
  assert.deepEqual([talking.mic.slice(-2), talking.view().line], [["stop", "asleep"], shutWords.guest]);
  await settle();
  assert.equal(talking.view().line, shutWords.guest);
  const gone = rig();
  gone.think.start();
  await settle();
  await gone.talk(26);
  await gone.pass(lookMs + 500);
  gone.hub.thought = null;
  await gone.pass(lookMs + 500);
  const left = gone.view().words;
  assert.deepEqual([gone.think.stage(), left], ["gone", "words 1"]);
  gone.think.guests(true);
  await settle();
  assert.equal(gone.view().words, "", "nor the last of one the hub has lost");
  gone.think.guests(false);
  assert.equal(gone.view().words, left);
});

test("guests coming and going while he's sorting loses nothing: why he couldn't is still said, and one nobody hears back about is still looked up", async () => {
  const failed = rig();
  await ramble(failed);
  failed.hub.sorting = true;
  for (const on of [true, false]) {
    failed.think.guests(on);
    await settle();
  }
  assert.equal(failed.think.stage(), "sorting");
  failed.think.told({ id: "00000000000000e1", state: "failed", text: "I couldn't reach Claude to sort that." });
  assert.deepEqual([failed.view().note, failed.labels()], ["I couldn't reach Claude to sort that.", ["Try again", "Throw it away"]]);
  const silent = rig();
  await ramble(silent);
  silent.hub.sorting = true;
  for (const on of [true, false]) {
    silent.think.guests(on);
    await settle();
  }
  const looks = silent.asks.length;
  await silent.pass(5 * lookMs);
  assert.equal(silent.asks.length, looks, "his answer is being followed already, so the hub isn't asked about it twice over");
  silent.hub.sorting = false;
  Object.assign(silent.hub.thought, { version: 1, sorted: { question: null, headlines: "One idea." } });
  await silent.pass(sortMostMs);
  assert.deepEqual([silent.think.stage(), silent.view().words], ["ready", "One idea."]);
});

test("with note uploads off there's no Send it, and it says why", () => {
  const shown = { stage: /** @type {const} */ ("ready"), parked: false, ms: 0, answerMs: 0, pieces: [], question: null, headlines: "One idea.", canSend: false, elsewhere: false, jarvis: true, shut: null, note: "", awake: true, dropping: false, busy: false, until: "10:00" };
  const view = thinkView(shown);
  assert.deepEqual([view?.words, view?.note, view?.buttons.map((one) => one.label)], ["One idea.", cantSendWords, ["Throw it away"]]);
  assert.equal(cantSendWords, "It can't be sent to the brain from here.");
  assert.equal(thinkView({ ...shown, stage: "off" }), null);
  assert.equal(clockWords(605_000), "10:05");
  assert.equal(countWords([{ n: 1, state: "lost", words: "" }, { n: 2, state: "lost", words: "" }, { n: 3, state: "heard", words: "x" }]), "1 of 3 pieces heard. Pieces 1 and 2 were lost.");
  assert.match(countWords(Array.from({ length: 6 }, (_one, index) => ({ n: index + 1, state: /** @type {const} */ ("lost"), words: "" }))), /6 pieces were lost\./);
});

test("the hub's reply is read strictly, so a broken one never draws", () => {
  const good = { thinks: true, canSend: true, shut: null, held: true, thought: thoughtOf({ pieces: [{ n: 1, state: "heard", words: "x" }], sorted: { question: null, headlines: "h" } }), sorting: true };
  assert.deepEqual(readLook(good), good);
  assert.equal(readLook({ ...good, sorting: undefined })?.sorting, false);
  for (const bad of [null, { ...good, thinks: 1 }, { ...good, shut: "maybe" }, { ...good, thought: {} }, { ...good, thought: { ...good.thought, pieces: [{ n: 1, state: "odd", words: "" }] } }, { ...good, thought: { ...good.thought, sorted: { question: 3, headlines: "" } } }, { ...good, thought: { ...good.thought, until: 4 } }]) assert.equal(readLook(bad), null);
});

test("on the page: the button waits for a Jarvis who takes it, sits in the talk sheet, and what was kept opens the sheet by itself", async () => {
  const sheet = html.slice(html.indexOf('<section id="talk-sheet"'), html.indexOf('<section id="now-playing"'));
  assert.match(sheet, /<button id="talk-think" type="button" hidden><svg [^>]*>.*?<\/svg><span>Think out loud<\/span><\/button>/);
  const without = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true } } });
  assert.equal(without.byId("talk-think").hidden, true);
  assert.equal(without.asked("/api/talk/think"), 0);
  const page = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, thinks: true } } });
  assert.deepEqual([page.byId("talk-think").hidden, page.shown("talk-sheet"), page.shown("think")], [false, false, false]);
  const kept = await openPage({ features: { talk: true }, replies: { "/api/talk/status": { jarvis: true, thinks: true, thinking: true }, "/api/talk/think": { thinks: true, canSend: true, shut: null, held: true, thought: thoughtOf({ seconds: 65, live: false, pieces: [{ n: 1, state: "heard", words: "<b>the shed</b>" }] }) } } });
  assert.deepEqual([kept.shown("talk-sheet"), kept.shown("think"), kept.byId("talk-think").hidden], [true, true, true]);
  assert.equal(kept.text("think-words"), "<b>the shed</b>", "his words go in as text");
  assert.deepEqual(kept.byId("think-buttons").children.map((/** @type {any} */ one) => one.textContent), ["Carry on", "Sort it", "Throw it away"]);
  kept.replies["DELETE /api/talk/think/00000000000000a1"] = { done: true };
  const drop = () => kept.byId("think-buttons").children[2];
  await kept.click(drop());
  await kept.click(drop());
  assert.deepEqual([kept.shown("think"), kept.text("talk-status"), kept.byId("talk-think").hidden], [false, "Thrown away: nothing was kept.", false]);
});
