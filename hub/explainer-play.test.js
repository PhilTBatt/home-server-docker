// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundledText } from "./forge-rig.js";

const { createPlayer, samePlace, stillOf, pacer, steps, slowMs, quickMs, createSound, trackOf, voiceOf, createKeeper, createHub, docOf } = await bundledText('export * from "./src/explainer/play.ts"; export { pacer, steps, slowMs, quickMs } from "./src/explainer/screen.ts"; export { createSound, trackOf, voiceOf } from "./src/explainer/voice-player.ts"; export { createKeeper, docOf } from "./src/explainer/keeper.ts"; export { createHub } from "./src/explainer/api.ts";');

/** @param {[string, number, number][]} moments */
function film(moments = [["one", 4, 3], ["two", 6, 5], ["three", 3, 2.5]]) {
  let from = 0;
  const beats = moments.map(([id, seconds, still], at) => {
    const beat = { at, from, seconds, still, speaks: 0.4, moment: { id, title: `Example ${id}`, say: `Words for ${id}.` } };
    from += seconds;
    return beat;
  });
  return { beats, total: from };
}

function handClock() {
  let now = 1000;
  let next = 1;
  /** @type {Map<number, (at: number) => void>} */
  const frames = new Map();
  /** @type {Map<number, { work: () => void, at: number }>} */
  const waits = new Map();
  const clock = {
    now: () => now,
    frame: (/** @type {(at: number) => void} */ work) => (frames.set(next, work), next++),
    drop: (/** @type {number} */ id) => void frames.delete(id),
    wait: (/** @type {() => void} */ work, /** @type {number} */ ms) => (waits.set(next, { work, at: now + ms }), next++),
    forget: (/** @type {number} */ id) => void waits.delete(id),
  };
  /** @param {number} ms */
  const frame = (ms) => {
    now += ms;
    const due = [...frames.values()];
    frames.clear();
    for (const work of due) work(now);
  };
  /** @param {number} ms */
  const pass = (ms) => {
    const end = now + ms;
    for (;;) {
      const first = [...waits].filter(([, one]) => one.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (first === undefined) break;
      waits.delete(first[0]);
      now = first[1].at;
      first[1].work();
    }
    now = end;
  };
  return { clock, frame, pass, frames, waits };
}

/** @param {{ still?: boolean, film?: any }} [how] */
function playing(how = {}) {
  const hand = handClock();
  /** @type {{ t: number, playing: boolean, gap: number }[]} */
  const drawn = [];
  /** @type {(number | null)[]} */
  const sounds = [];
  /** @type {any[]} */
  const told = [];
  const player = createPlayer(how.film ?? film(), { draw: (/** @type {number} */ t, /** @type {boolean} */ on, /** @type {number} */ gap) => drawn.push({ t, playing: on, gap }), sound: (/** @type {number | null} */ from) => sounds.push(from), told: (/** @type {any} */ state) => told.push(state) }, how.still === true, hand.clock);
  return { ...hand, player, drawn, sounds, told, last: () => told[told.length - 1], picture: () => drawn[drawn.length - 1] };
}
const near = (/** @type {number} */ got, /** @type {number} */ wanted, words = "") => assert.ok(Math.abs(got - wanted) < 1e-6, `${words} ${got}, not ${wanted}`);

test("the film goes by the clock, not by how many pictures were drawn, and says which moment it's in", () => {
  const { player, frame, last, picture, sounds, frames } = playing();
  player.seek(0);
  assert.deepEqual([frames.size, last().playing], [0, false], "nothing runs until it's asked to play");
  player.play();
  frame(16);
  frame(484);
  near(last().t, 0.5);
  assert.deepEqual([picture().playing, picture().gap], [true, 484]);
  frame(3400);
  assert.deepEqual([last().moment, last().playing, last().ended], [0, true, false]);
  frame(200);
  assert.equal(last().moment, 1);
  near(player.now().t, 4.1);
  assert.deepEqual(sounds, [null, 0], "the sound is started once, and keeps its own time from there");
  player.play();
  assert.equal(frames.size, 1, "asked twice, it plays once");
});

test("a picture whose time is stamped just before the tap that started it never slips back into the moment before", () => {
  const { player, frame, last } = playing();
  player.go(1);
  player.play();
  frame(-6);
  assert.equal(last().moment, 1);
  near(last().t, 4);
});

test("one step on its own stops at its end with its settled picture, stays in it, and playing goes on as before after", () => {
  for (const still of [false, true]) {
    const { player, frame, pass, last, told, drawn } = playing({ still });
    const on = () => (still ? pass(1000) : frame(100));
    player.go(1);
    const { t } = last();
    let furthest = t;
    player.playStep();
    assert.equal(player.now().playing, true);
    for (let turn = 0; turn < 300 && player.now().playing; turn += 1) {
      on();
      furthest = Math.max(furthest, player.now().t);
    }
    assert.deepEqual([player.now().playing, player.now().moment, player.now().t], [false, 1, t], still ? "still" : "moving");
    assert.ok(still || furthest > t + 1, "it moved all the way through the step first");
    assert.ok(drawn.at(-1) !== undefined && (still || (drawn.at(-1)?.t ?? 0) > t), "and rests on how the step ends up");
    assert.ok(told.every((/** @type {any} */ one) => one.moment <= 1), "the next step is never said to have begun");
    assert.equal(drawn.at(-1)?.playing, false);
    player.play();
    for (let turn = 0; turn < 900 && player.now().playing; turn += 1) on();
    assert.ok(player.now().moment > 1, "Play goes to the end");
  }
});

test("pausing stops the clock, the sound and the drawing where they are, and playing carries on from there", () => {
  const { player, frame, last, sounds, frames, picture } = playing();
  player.play();
  frame(1500);
  player.pause();
  assert.deepEqual([frames.size, last().playing, sounds.at(-1), picture().playing], [0, false, null, false]);
  near(picture().t, 1.5);
  frame(60_000);
  near(player.now().t, 1.5, "a long pause isn't counted");
  player.play();
  near(Number(sounds.at(-1)), 1.5);
  frame(1000);
  near(last().t, 2.5);
  const before = sounds.length;
  player.pause();
  player.pause();
  assert.equal(sounds.length, before + 1, "pausing again says nothing");
});

test("dragging moves it there, still paused if it was paused and still playing if it was playing, and never off either end", () => {
  const { player, frame, last, sounds, picture } = playing();
  player.seek(5);
  assert.deepEqual([last().playing, last().moment, picture().playing, sounds.at(-1)], [false, 1, false, null]);
  player.seek(99);
  assert.deepEqual([last().t, last().ended, last().moment], [13, true, 2]);
  player.seek(-3);
  assert.equal(last().t, 0);
  player.play();
  frame(100);
  player.seek(9.99);
  assert.deepEqual([last().playing, sounds.slice(-2)], [true, [null, 9.99]], "the words that were playing stop, and the right ones start");
  frame(20);
  near(last().t, 10.01);
  assert.equal(last().moment, 2);
});

test("a step forwards while it's paused shows how that moment ends up, and Play still starts it from its beginning", () => {
  const { player, frame, last, sounds, picture } = playing();
  player.step(1);
  assert.deepEqual([last().moment, last().playing, player.now().t], [1, false, 4]);
  near(picture().t, 9, "the settled picture");
  player.play();
  assert.equal(sounds.at(-1), 4);
  frame(100);
  near(last().t, 4.1);
  player.pause();
  player.go(2);
  assert.deepEqual([player.now().t, picture().t], [10, 12.5]);
});

test("a step while it's playing plays the next moment from its beginning, and one back goes to the start of this moment first", () => {
  const { player, frame, last, picture } = playing();
  player.play();
  frame(200);
  player.step(1);
  assert.deepEqual([last().moment, last().playing, picture().t], [1, true, 4], "no settled picture flashes up on the way");
  frame(2000);
  player.step(-1);
  assert.deepEqual([last().moment, last().t], [1, 4], "well into a moment, back is its own start");
  frame(1000);
  player.step(-1);
  assert.deepEqual([last().moment, last().t], [0, 0], "and just after its start, it's the one before");
  player.step(-1);
  assert.deepEqual([last().moment, last().t], [0, 0]);
  player.go(2);
  player.step(1);
  assert.deepEqual([last().moment, last().t], [2, 10], "there's nothing after the last");
});

test("at the end it stops by itself on the last picture, and Play starts the film again", () => {
  const { player, frame, last, sounds, picture, frames } = playing();
  player.seek(12.9);
  player.play();
  frame(500);
  assert.deepEqual([last().t, last().playing, last().ended, sounds.at(-1), picture().t, picture().playing, frames.size], [13, false, true, null, 13, false, 0]);
  player.play();
  assert.deepEqual([last().t, last().playing, last().ended, sounds.at(-1)], [0, true, false, 0]);
});

test("with movement turned down it's still pictures, each up for as long as its words take, then the next", () => {
  const { player, pass, last, sounds, drawn, frames } = playing({ still: true });
  assert.equal(player.now().t, 3, "it opens on a settled picture");
  player.play();
  assert.deepEqual([frames.size, sounds.at(-1)], [0, 0], "no moving pictures, and the words from the moment's start");
  pass(3999);
  assert.equal(last().moment, 0);
  pass(1);
  assert.deepEqual([last().moment, last().playing, drawn.at(-1)?.t, sounds.at(-1)], [1, true, 9, 4]);
  pass(6000);
  assert.deepEqual([last().moment, drawn.at(-1)?.t], [2, 12.5]);
  pass(2999);
  assert.equal(last().playing, true, "the last one gets its time too");
  pass(1);
  assert.deepEqual([last().playing, last().ended, sounds.at(-1)], [false, true, null]);
  player.play();
  assert.deepEqual([last().moment, last().playing, last().ended], [0, true, false], "and Play starts it again");
});

test("with movement turned down, pausing stops the steps, a step waits to be read, and Play on the last one reads that one out", () => {
  const { player, pass, last, sounds, waits, picture } = playing({ still: true });
  player.play();
  pass(1000);
  player.pause();
  assert.deepEqual([waits.size, last().playing], [0, false]);
  pass(60_000);
  assert.equal(last().moment, 0);
  player.step(1);
  player.step(1);
  assert.deepEqual([last().moment, last().playing, picture().t, waits.size], [2, false, 12.5, 0]);
  player.play();
  assert.deepEqual([last().moment, sounds.at(-1)], [2, 10], "it isn't sent back to the beginning");
  player.seek(4.5);
  assert.deepEqual([last().moment, picture().t, last().playing], [1, 9, true], "a drag lands on a whole step");
  assert.equal(waits.size, 1);
});

test("once it's closed nothing it had started goes on", () => {
  for (const still of [false, true]) {
    const { player, frames, waits, sounds, told } = playing({ still });
    player.play();
    const before = told.length;
    player.close();
    assert.deepEqual([frames.size, waits.size, sounds.at(-1), told.length], [0, 0, null, before]);
  }
});

test("when the film's lengths or order change, it stays in the moment it was in", () => {
  const was = film();
  const longer = film([["one", 9, 8], ["two", 7, 6], ["three", 3, 2.5]]);
  assert.deepEqual(samePlace(was, { t: 6, moment: 1 }, longer), { t: 11, moment: 1, start: false }, "two seconds into the second, before and after");
  assert.deepEqual(samePlace(was, { t: 4, moment: 1 }, longer), { t: 9, moment: 1, start: true });
  const swapped = film([["two", 6, 5], ["one", 4, 3], ["three", 3, 2.5]]);
  assert.deepEqual(samePlace(was, { t: 4, moment: 1 }, swapped), { t: 0, moment: 0, start: true }, "it follows a moment that's moved");
  const shorter = samePlace(was, { t: 9.5, moment: 1 }, film([["one", 4, 3], ["two", 2, 1], ["three", 3, 2.5]]));
  assert.equal(shorter.moment, 1);
  assert.ok(shorter.t < 6, "never over into the next one");
  assert.deepEqual(samePlace(was, { t: 10, moment: 2 }, film([["one", 4, 3], ["two", 6, 5]])), { t: 4, moment: 1, start: true }, "one that's gone leaves the nearest");
  assert.deepEqual(samePlace(was, { t: 13, moment: 2 }, longer), { t: 19, moment: 2, start: false }, "and the end is still the end");
  assert.equal(stillOf(was, 9), 0);
});

test("the picture gets simpler when frames are slow, by two when they're very slow, and never under the simplest", () => {
  const run = (/** @type {any} */ pace, /** @type {number} */ ms, times = 24) => Array.from({ length: times }, () => pace.note(ms)).some(Boolean);
  const pace = pacer(4);
  assert.equal(run(pace, slowMs + 4, 23), false, "one slow frame, or a few, isn't enough");
  assert.equal(pace.step(), 4);
  assert.equal(run(pace, slowMs + 4, 1), true);
  assert.equal(pace.step(), 3);
  run(pace, slowMs * 3);
  assert.equal(pace.step(), 1);
  run(pace, slowMs * 3);
  run(pace, slowMs * 3);
  assert.equal(pace.step(), 0);
  assert.deepEqual([pacer(99).step(), pacer(-5).step()], [steps.length - 1, 0]);
  const jumpy = pacer(3);
  for (let k = 0; k < 48; k += 1) jumpy.note(k % 5 === 0 ? 90 : 16);
  assert.equal(jumpy.step(), 3, "a hitch now and then changes nothing");
  assert.equal(run(pacer(3), 2000, 100), false, "a page that was asleep isn't a slow one");
});

test("the picture gets better only after a good while of quick frames, and never goes back to one that was too slow", () => {
  const some = (/** @type {any} */ pace, /** @type {number} */ ms, /** @type {number} */ groups) => {
    for (let k = 0; k < 24 * groups; k += 1) pace.note(ms);
  };
  const pace = pacer(1);
  some(pace, quickMs - 1, 5);
  assert.equal(pace.step(), 1);
  some(pace, quickMs - 1, 1);
  assert.equal(pace.step(), 2);
  some(pace, quickMs - 1, 5);
  some(pace, quickMs + 2, 1);
  some(pace, quickMs - 1, 5);
  assert.equal(pace.step(), 2, "a middling patch starts the wait again");
  some(pace, quickMs - 1, 1);
  assert.equal(pace.step(), 3);
  some(pace, slowMs + 2, 1);
  assert.equal(pace.step(), 2);
  some(pace, quickMs - 1, 60);
  assert.equal(pace.step(), 2, "the one that was too slow isn't tried again");
});

/** @param {Record<string, number>} lengths */
const clipsOf = (lengths, rate = 100) => Object.fromEntries(Object.entries(lengths).map(([id, duration], k) => [id, { duration, id, getChannelData: () => new Float32Array(Math.round(duration * rate)).fill((k + 1) / 4) }]));

/** @param {{ suspended?: boolean }} [how] */
function speaker(how = {}) {
  /** @type {{ clip: string, at: number, from: number, stopped: boolean }[]} */
  const started = [];
  /** @type {(() => void)[]} */
  const waking = [];
  let made = 0;
  let closed = 0;
  const context = {
    currentTime: 50,
    state: how.suspended === true ? "suspended" : "running",
    destination: {},
    resume: () => new Promise((done) => waking.push(() => ((context.state = "running"), done(undefined)))),
    createGain: () => ({ connect() {} }),
    createBufferSource: () => {
      /** @type {any} */
      const one = { clip: "", at: 0, from: 0, stopped: false };
      return { set buffer(/** @type {any} */ clip) { one.clip = clip.id; }, connect() {}, start(/** @type {number} */ at, /** @type {number} */ from) { Object.assign(one, { at, from }); started.push(one); }, stop() { if (one.stopped) throw new Error("already"); one.stopped = true; } };
    },
    close: async () => void (closed += 1),
  };
  return { sound: createSound(() => ((made += 1), context)), started, waking, going: () => started.filter((one) => !one.stopped).map((one) => one.clip), made: () => made, closed: () => closed };
}
const round = (/** @type {number} */ value) => Math.round(value * 1000) / 1000;

test("each line of the voice starts at its own moment, whether the film starts at the beginning or in the middle of one", async () => {
  const { sound, started, going } = speaker();
  const clips = clipsOf({ one: 3, two: 5, three: 2 });
  await sound.play(film(), clips, 0, true);
  assert.deepEqual(started.map((one) => [one.clip, round(one.at - 50.03), one.from]), [["one", 0.4, 0], ["two", 4.4, 0], ["three", 10.4, 0]]);
  started.length = 0;
  await sound.play(film(), clips, 5.4, true);
  assert.deepEqual(started.map((one) => [one.clip, round(one.at - 50.03), round(one.from)]), [["two", 0, 1], ["three", 5, 0]], "a second into its words, and the one that's over isn't played");
  started.length = 0;
  await sound.play(film(), { three: clips.three }, 0, true);
  assert.deepEqual(going(), ["three"], "a moment with no clip is just quiet");
});

test("the voice stops when it's told to, when it's started somewhere else, and stays off when it's off", async () => {
  const { sound, started, going, made, closed } = speaker();
  const clips = clipsOf({ one: 3, two: 5, three: 2 });
  await sound.play(film(), clips, 0, false);
  await sound.play(film(), {}, 0, true);
  assert.equal(made(), 0, "nothing's opened for a film with nothing to play");
  await sound.play(film(), clips, 0, true);
  sound.stop();
  sound.stop();
  assert.deepEqual(going(), []);
  await sound.play(film(), clips, 0, true);
  await sound.play(film(), clips, 10, true);
  assert.deepEqual(going(), ["three"], "never two at once");
  await sound.play(film(), clips, 0, false);
  assert.deepEqual(going(), [], "turned off while it's speaking");
  assert.equal(made(), 1);
  assert.ok(started.length > 0);
  sound.close();
  assert.equal(closed(), 1);
});

test("a phone that's slow to wake its speaker never speaks after a pause, or in two places at once", async () => {
  const clips = clipsOf({ one: 3, two: 5, three: 2 });
  const paused = speaker({ suspended: true });
  const first = paused.sound.play(film(), clips, 0, true);
  paused.sound.stop();
  for (const wake of paused.waking) wake();
  await first;
  assert.deepEqual(paused.started, []);
  const moved = speaker({ suspended: true });
  const both = [moved.sound.play(film(), clips, 0, true), moved.sound.play(film(), clips, 10, true)];
  for (const wake of moved.waking) wake();
  await Promise.all(both);
  assert.deepEqual(moved.going(), ["three"]);
});

test("a video's sound has each line at the very sample its moment starts speaking, and nothing in between", () => {
  const rate = 100;
  const clips = clipsOf({ one: 3, two: 5, three: 9 }, rate);
  const track = trackOf(film(), clips, rate);
  assert.equal(track.length, 1300, "as long as the film, whatever the last line does");
  assert.deepEqual([39, 40, 339, 340, 439, 440, 939, 940, 1039, 1040, 1299].map((at) => track[at]), [0, 0.25, 0.25, 0, 0, 0.5, 0.5, 0, 0, 0.75, 0.75]);
  assert.equal(trackOf(film(), {}, rate), null, "a film with no voice has no sound at all");
  assert.deepEqual(voiceOf(clipsOf({ one: 3.14159 })), { one: 3.14 });
});

const words = (/** @type {string} */ name) => ({ v: 1, name });
/** @param {{ doc?: any, replies?: any[] }} [how] */
function keeping(how = {}) {
  const hand = handClock();
  /** @type {any[]} */
  const sent = [];
  /** @type {((reply: any) => void)[]} */
  const waiting = [];
  /** @type {[any, any][]} */
  const told = [];
  const reply = () => new Promise((done) => (how.replies === undefined ? waiting.push(done) : done(how.replies.shift())));
  const hub = { add: (/** @type {any} */ film, /** @type {string} */ key) => (sent.push({ add: film.name, key }), reply()), save: (/** @type {string} */ id, /** @type {number} */ rev, /** @type {any} */ film) => (sent.push({ id, rev, save: film.name }), reply()) };
  const keeper = createKeeper(hub, how.doc ?? docOf({ id: "0000000a", rev: 3, name: "First", explanation: {} }, words("First")), (/** @type {any} */ doc, /** @type {any} */ status) => told.push([doc, status]), { wait: hand.clock.wait, forget: hand.clock.forget });
  const settled = async () => {
    for (let k = 0; k < 12; k += 1) await undefined;
  };
  return { ...hand, keeper, sent, told, settled, answer: async (/** @type {any} */ given) => (waiting.shift()?.(given), settled()), kind: () => keeper.status().kind };
}
const landed = (/** @type {number} */ rev, id = "0000000a") => ({ ok: true, value: { id, name: "", rev, explanation: null } });
const away = { ok: false, why: "offline", words: "The hub can't be reached just now." };

test("a change is saved 800 ms after the last one, once, with the rev it was read at", async () => {
  const { keeper, pass, sent, settled, answer, kind } = keeping();
  keeper.start();
  await settled();
  assert.deepEqual([sent, kind()], [[], "saved"], "opening one saves nothing");
  keeper.change(words("Second"));
  assert.equal(kind(), "waiting");
  pass(500);
  keeper.change(words("Third"));
  pass(799);
  await settled();
  assert.deepEqual(sent, []);
  pass(1);
  await settled();
  assert.deepEqual([sent, kind()], [[{ id: "0000000a", rev: 3, save: "Third" }], "saving"]);
  await answer(landed(4));
  assert.deepEqual([kind(), keeper.doc().rev], ["saved", 4]);
});

test("a change made while the last one is being sent waits its turn, and isn't lost", async () => {
  const { keeper, pass, sent, settled, answer, kind } = keeping();
  keeper.change(words("Second"));
  pass(800);
  await settled();
  keeper.change(words("Third"));
  pass(800);
  await settled();
  assert.equal(sent.length, 1, "never two at once");
  await answer(landed(4));
  assert.deepEqual(sent.slice(1), [{ id: "0000000a", rev: 4, save: "Third" }], "sent with the new rev");
  await answer(landed(5));
  pass(60_000);
  await settled();
  assert.deepEqual([kind(), sent.length], ["saved", 2]);
});

test("a new film is saved straight away, and what's changed after is saved to the same one", async () => {
  const { keeper, pass, sent, settled, answer, told } = keeping({ doc: { id: null, rev: 0, explanation: words("New") } });
  keeper.start();
  await settled();
  assert.deepEqual(sent.map((one) => one.add), ["New"]);
  assert.match(sent[0].key, /^[0-9a-f]{32}$/);
  await answer(landed(1, "0000000b"));
  assert.equal(told.at(-1)?.[0].id, "0000000b");
  keeper.change(words("Newer"));
  pass(800);
  await settled();
  assert.deepEqual(sent.at(-1), { id: "0000000b", rev: 1, save: "Newer" });
});

test("with the hub away it tries again after 2, 5, 15 and then every 30 seconds, and says why it isn't saved", async () => {
  const { keeper, pass, sent, settled, kind } = keeping({ replies: [away, away, away, away, away, landed(4)] });
  keeper.change(words("Second"));
  pass(800);
  await settled();
  assert.deepEqual([kind(), keeper.status().words, keeper.why()], ["failing", away.words, "offline"]);
  for (const [ms, count] of [[1999, 1], [1, 2], [4999, 2], [1, 3], [14_999, 3], [1, 4], [29_999, 4], [1, 5], [30_000, 6]]) {
    pass(ms);
    await settled();
    assert.equal(sent.length, count, `after ${ms} more`);
  }
  assert.deepEqual([kind(), keeper.why()], ["saved", null]);
});

test("a new film whose answer got lost is sent again with the same key, so the hub never has it twice", async () => {
  const { keeper, pass, sent, settled } = keeping({ doc: { id: null, rev: 0, explanation: words("New") }, replies: [away, landed(1, "0000000b")] });
  keeper.start();
  await settled();
  pass(2000);
  await settled();
  assert.deepEqual([sent.length, sent[0].key === sent[1].key, keeper.doc().id], [2, true, "0000000b"]);
});

test("when the hub answers a new film's first save with a copy that's older than what's here, what's here is saved after it", async () => {
  const { keeper, pass, sent, settled, kind } = keeping({ doc: { id: null, rev: 0, explanation: words("First") }, replies: [away, away, landed(2, "0000000b"), landed(3, "0000000b")] });
  keeper.start();
  await settled();
  keeper.change(words("Second"));
  pass(2000);
  await settled();
  keeper.change(words("Third"));
  pass(5000);
  await settled();
  assert.equal(sent.length, 3);
  assert.notEqual(kind(), "saved", "the hub kept Second, so this isn't saved yet");
  pass(800);
  await settled();
  assert.deepEqual([sent.at(-1).rev, sent.at(-1).save, kind()], [2, "Third", "saved"]);
});

test("a save the hub kept but whose answer got lost isn't taken for somebody else's change", async () => {
  const stale = { ok: false, why: "stale", words: "It was changed.", current: { rev: 4, explanation: words("Second") } };
  const { keeper, pass, sent, settled, kind } = keeping({ replies: [away, stale, landed(5)] });
  keeper.change(words("Second"));
  pass(800);
  await settled();
  keeper.change(words("Third"));
  pass(800);
  await settled();
  assert.deepEqual(sent.map((one) => [one.rev, one.save]), [[3, "Second"], [3, "Third"], [4, "Third"]]);
  assert.equal(kind(), "saved");
});

test("a film changed on another screen says so, isn't sent over it again and again, and can be kept as a new one", async () => {
  const stale = { ok: false, why: "stale", words: "That explanation has changed since it was read", current: { rev: 9, explanation: words("Theirs") } };
  const { keeper, pass, sent, settled, kind } = keeping({ replies: [stale, landed(1, "0000000c")] });
  keeper.change(words("Mine"));
  pass(800);
  await settled();
  assert.deepEqual([kind(), keeper.status().words, keeper.why()], ["failing", stale.words, "stale"]);
  pass(600_000);
  await settled();
  assert.equal(sent.length, 1);
  await keeper.copyInstead();
  assert.deepEqual([sent[1].add, keeper.doc().id, keeper.doc().rev, kind()], ["Mine", "0000000c", 1, "saved"]);
});

test("settling saves what's waiting now and says whether it worked, and once stopped nothing more is sent", async () => {
  const good = keeping({ replies: [landed(4)] });
  good.keeper.change(words("Second"));
  assert.equal(await good.keeper.settle(), true);
  good.pass(5000);
  await good.settled();
  assert.equal(good.sent.length, 1);
  assert.equal(await good.keeper.settle(), true, "with nothing waiting it's settled already");
  assert.equal(good.sent.length, 1);
  const bad = keeping({ replies: [away] });
  bad.keeper.change(words("Second"));
  assert.equal(await bad.keeper.settle(), false);
  bad.keeper.stop();
  bad.pass(600_000);
  await bad.settled();
  assert.equal(bad.sent.length, 1);
});

test("the hub's answers are read strictly, and each kind of no has its own words", async () => {
  /** @type {any[]} */
  const asked = [];
  let reply = /** @type {any} */ (null);
  const hub = createHub(async (/** @type {any[]} */ ...all) => (asked.push(all), reply), async () => null);
  const why = async (/** @type {any} */ given, /** @type {() => Promise<any>} */ ask) => {
    reply = given;
    const got = await ask();
    return got.ok ? got.value : got.why;
  };
  const list = () => hub.list();
  assert.deepEqual(await why({ status: 200, json: { guest: false, explanations: [{ id: "0000000a", name: "Example", rev: 2, changed: "x", moments: 4 }, { id: "../x", name: "Bad", rev: 1 }, null] } }, list), { guest: false, explanations: [{ id: "0000000a", name: "Example", rev: 2, changed: "x", moments: 4 }] });
  assert.deepEqual(await Promise.all([null, { status: 401, json: null }, { status: 404, json: null }, { status: 409, json: { error: "no" } }, { status: 423, json: { error: "locked" } }, { status: 502, json: null }, { status: 200, json: [] }].map((one) => ({ one })).map(async ({ one }) => {
    const mine = createHub(async () => one, async () => null);
    const got = await mine.list();
    return got.ok ? "ok" : got.why;
  })), ["offline", "login", "gone", "guest", "locked", "offline", "odd"]);
  assert.equal(await why({ status: 409, json: { error: "At most 30", full: true } }, () => hub.add({}, "x")), "full");
  assert.equal(await why({ status: 400, json: { error: "wrong" } }, list), "refused");
  assert.equal(await why({ status: 409, json: { error: "changed", current: { rev: 7, explanation: {} } } }, () => hub.save("0000000a", 3, {})), "stale");
  assert.deepEqual(asked.at(-1), ["PUT", "/api/explainer/0000000a", { rev: 3, explanation: {} }, undefined]);
  const kept = await why({ status: 201, json: { id: "0000000b", name: "Example", rev: 1, changed: "x", moments: 4 } }, () => hub.add({}, "0123456789abcdef0123456789abcdef"));
  assert.deepEqual([kept.id, kept.rev, asked.at(-1)], ["0000000b", 1, ["POST", "/api/explainer", { explanation: {} }, "0123456789abcdef0123456789abcdef"]]);
  assert.deepEqual(await why({ status: 200, json: { lines: { one: { clip: "a".repeat(32), ms: 900 }, two: null, three: { clip: "../x", ms: 1 } }, waiting: 2, jarvis: "something" } }, () => hub.said("lock")), { lines: { one: { clip: "a".repeat(32), ms: 900 }, two: null, three: null }, waiting: 2, jarvis: "away" });
});
