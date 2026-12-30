// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { browserTalkSound, cantAnswerHere, freshTalk, gaveUp, holdArmMs, holdSlidePx, micFailed, micRefused, micWords, noAnswer, notChecked, notReached, notSent, readTalkView, saidUpTo, sentencesOf, startCastTalk, talkAddress, talkGiveUpMs, talkKeptMs, talkLeastMs, talkLookMs, talkMarginMs, talkMostMs, talkOffered, talkOver, talkPollMs, talkRate, talkReadMs, talkStep } from "./wall-cast-talk.js";
import { captionFor, poseFor } from "./wall-logic.js";

const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const own = readFileSync(new URL("./wall-cast-talk.js", import.meta.url), "utf8");
const desk = readFileSync(new URL("../api/src/modules/talk/desk.ts", import.meta.url), "utf8");

/** @type {import("./wall-logic.js").JarvisView} */
const waiting = { seq: 4, running: true, activity: "waiting", muted: false, heard: null, said: null, saidAgeMs: null };
const id = "00000000000000a1";

/**
 * @param {number} status
 * @param {unknown} body
 * @returns {Response}
 */
function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/**
 * @param {Partial<import("./wall-cast-talk.js").TalkView>} more
 * @returns {import("./wall-cast-talk.js").TalkView}
 */
function view(more) {
  return { id, state: "waiting", heard: null, text: null, question: null, asks: 0, voiceComing: false, voice: false, voices: 0, ...more };
}

/**
 * @param {{ on?: boolean, offered?: boolean, record?: () => Promise<import("./wall-cast-talk.js").Recording>, samples?: number, play?: () => Promise<void>, post?: () => Response, views?: import("./wall-cast-talk.js").TalkView[], button?: boolean, lookFails?: boolean, look?: () => Response | Promise<Response> }} [options]
 */
function rig(options = {}) {
  let now = 1_000_000;
  /** @type {{ at: number, run: () => void }[]} */
  let timers = [];
  /** @type {string[]} */
  const did = [];
  /** @type {{ address: string, init: RequestInit | undefined }[]} */
  const asks = [];
  const views = [...(options.views ?? [])];
  let changes = 0;
  const flush = async () => {
    for (let turn = 0; turn < 30; turn++) await Promise.resolve();
  };
  const talk = startCastTalk({
    offered: () => options.offered ?? true,
    on: () => options.on ?? true,
    sound: {
      async wake() {
        did.push("wake");
      },
      record:
        options.record ??
        (async () => {
          did.push("record");
          return {
            stop() {
              did.push("stop");
              return new Int16Array(options.samples ?? 16_000);
            },
            drop() {
              did.push("drop");
            },
          };
        }),
      async play(wav) {
        did.push(`play ${new Uint8Array(wav)[0]}`);
        await options.play?.();
      },
      hush() {
        did.push("hush");
      },
    },
    ask: async (address, init) => {
      asks.push({ address, init });
      if (address === talkAddress) return options.post?.() ?? json(202, { id });
      if (address === `${talkAddress}/${id}`) {
        if (options.lookFails === true) throw new Error("offline");
        if (options.look !== undefined) return options.look();
        return json(200, views.length > 1 ? views.shift() : views[0]);
      }
      if (address.endsWith("/answer")) return json(200, { ok: true });
      const part = Number(new URL(address, "https://hub.home").searchParams.get("part"));
      return new Response(new Uint8Array([part]), { status: 200 });
    },
    later: (run, ms) => {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => void (timers = timers.filter((one) => one !== timer));
    },
    now: () => now,
    changed: () => void changes++,
    buzz: () => void did.push("buzz"),
    button: () => options.button === true,
  });
  /**
   * @param {number} ms
   */
  const pass = async (ms) => {
    const until = now + ms;
    await flush();
    for (;;) {
      const due = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0];
      if (due === undefined) break;
      timers = timers.filter((timer) => timer !== due);
      now = Math.max(now, due.at);
      due.run();
      await flush();
    }
    now = until;
    await flush();
  };
  const hold = async (/** @type {number} */ ms) => {
    talk.down({ x: 100, y: 100 });
    await pass(holdArmMs);
    await pass(ms);
  };
  return { talk, did, asks, pass, hold, options, changes: () => changes, now: () => now, posts: () => asks.filter((ask) => ask.address === talkAddress) };
}

test("hold to talk is offered only on the cast=1 page, with WALL_CAST on and the picture saying castTalk true", () => {
  assert.equal(talkOffered("?cast=1", { cast: true, castTalk: true }), true);
  assert.equal(talkOffered("", { cast: true, castTalk: true }), false, "a wall opened any other way never offers it");
  assert.equal(talkOffered("?touch=1", { cast: true, castTalk: true }), false);
  assert.equal(talkOffered("?cast=1", { cast: true }), false, "off by default, and for a screen with only the wall's cookie");
  assert.equal(talkOffered("?cast=1", { castTalk: true }), false, "needs WALL_CAST");
  for (const picture of [null, "castTalk", { cast: true, castTalk: "true" }, { cast: true, castTalk: 1 }]) assert.equal(talkOffered("?cast=1", picture), false, JSON.stringify(picture));
});

test("with nothing held and nothing asked, the wall draws exactly what the hub told it", () => {
  assert.equal(talkOver(waiting, 500, freshTalk(), 9_000), null);
  assert.equal(talkOver(waiting, 500, null, 9_000), null);
  assert.equal(talkOver(null, 0, { ...freshTalk(), hold: "recording" }, 9_000), null);
  assert.equal(talkOver(waiting, 0, { ...freshTalk(), hold: "arming" }, 9_000), null, "a finger just down changes nothing yet");
  assert.equal(talkOver(waiting, 0, { ...freshTalk(), hold: "opening" }, 9_000), null, "nor does waiting for the microphone");
});

test("while recording Jarvis shows listening and no words, and never claims to run when he isn't", () => {
  const over = talkOver({ ...waiting, said: "Earlier words.", saidAgeMs: 100 }, 0, { ...freshTalk(), hold: "recording" }, 9_000);
  assert.deepEqual(over, { ...waiting, activity: "listening", heard: null, said: null, saidAgeMs: null });
  assert.equal(poseFor({ jarvis: over, connected: true, mode: null, phase: "daytime" }), "listening");
  assert.equal(captionFor(over, 0, "#fff"), null);
  const off = talkOver({ ...waiting, running: false }, 0, { ...freshTalk(), hold: "recording" }, 9_000);
  assert.equal(poseFor({ jarvis: off, connected: true, mode: null, phase: "daytime" }), "off");
});

test("what he heard shows as You said, his answer as Jarvis, with the wall's own caption rules and ages", () => {
  const now = 50_000;
  const sent = talkOver(waiting, 0, { ...freshTalk(), asking: "waiting" }, now);
  assert.equal(sent?.activity, "thinking");
  assert.equal(talkOver({ ...waiting, activity: "looking" }, 0, { ...freshTalk(), asking: "waiting" }, now)?.activity, "looking", "what the hub says he's doing wins over thinking");
  const heard = talkOver(waiting, 0, { ...freshTalk(), asking: "waiting", heard: "what time is it", heardAt: now - 1_000 }, now);
  assert.deepEqual(captionFor(heard, 0, "#abc"), { who: "you", text: "what time is it", colour: "#abc" });
  const said = talkOver(waiting, 0, { ...freshTalk(), asking: "answered", heard: "what time is it", heardAt: now - 3_000, said: "It's ten past four.", saidAt: now - 200, speaking: true }, now);
  assert.equal(said?.activity, "speaking");
  assert.deepEqual(captionFor(said, 0, "#abc"), { who: "him", text: "It's ten past four.", colour: "#abc" });
  const hubHeard = talkOver({ ...waiting, heard: { text: "from the room", voice: "other", slot: 1, ageMs: 2_000 } }, 700, { ...freshTalk(), asking: "sending" }, now);
  assert.equal(hubHeard?.heard?.ageMs, 2_700, "what the hub heard keeps its age");
  const old = { ...freshTalk(), asking: /** @type {const} */ ("answered"), heard: "what time is it", heardAt: now - talkKeptMs - 5_000, said: "It's ten past four.", saidAt: now - talkKeptMs };
  assert.equal(talkOver(waiting, 0, old, now), null, "and once it's old, the wall is the hub's again");
  assert.notEqual(talkOver(waiting, 0, { ...old, speaking: true }, now), null, "but not while his voice is still playing");
});

test("an answer is cut into sentences so the caption follows his voice a piece at a time", () => {
  assert.deepEqual(sentencesOf("One.  Two?\nThree! Four"), ["One.", "Two?", "Three!", "Four"]);
  assert.deepEqual(sentencesOf("  "), []);
  assert.equal(saidUpTo("One. Two. Three.", 1), "One.");
  assert.equal(saidUpTo("One. Two. Three.", 2), "One. Two.");
  assert.equal(saidUpTo("One. Two. Three.", 9), "One. Two. Three.");
  assert.equal(saidUpTo("One. Two.", 0), "One.");
});

test("a talk view is read strictly, like the phone page reads it", () => {
  assert.notEqual(readTalkView(view({})), null);
  assert.notEqual(readTalkView({ ...view({}), voices: undefined }), null);
  for (const bad of [null, [], { ...view({}), id: 5 }, { ...view({}), state: "done" }, { ...view({}), heard: 1 }, { ...view({}), asks: "1" }, { ...view({}), voice: "yes" }, { ...view({}), voiceComing: 1 }, { ...view({}), voices: -1 }, { ...view({}), voices: 1.5 }]) assert.equal(readTalkView(bad), null, JSON.stringify(bad));
});

test("a tap or a short touch records nothing and sends nothing", async () => {
  const { talk, did, asks, pass } = rig();
  talk.down({ x: 10, y: 10 });
  await pass(holdArmMs - 1);
  assert.equal(holdArmMs, 600, "long enough that a resting finger or a slow tap isn't a hold");
  assert.equal(talk.shown().hold, "arming");
  talk.up();
  await pass(5_000);
  assert.deepEqual(did, []);
  assert.deepEqual(asks, []);
  assert.deepEqual(talk.shown(), freshTalk());
});

test("where hold to talk isn't on (not offered, not full screen, a panel up) a hold does nothing at all", async () => {
  const { talk, did, asks, hold, changes } = rig({ on: false, offered: false });
  await hold(2_000);
  talk.up();
  talk.wake();
  assert.deepEqual(did, []);
  assert.deepEqual(asks, []);
  assert.equal(changes(), 0);
  assert.deepEqual(talk.shown(), freshTalk());
});

test("the Start tap wakes the sound and asks for the microphone only where hold to talk is offered", async () => {
  const offered = rig({ on: false });
  offered.talk.wake();
  await offered.pass(0);
  assert.deepEqual(offered.did, ["wake"]);
});

test("a hold records after the least hold, and letting go sends it as the phone's talk button does", async () => {
  const { talk, did, posts, hold, pass } = rig({ views: [view({})] });
  await hold(0);
  assert.deepEqual(did, ["record", "hush", "buzz"]);
  assert.equal(talk.shown().hold, "recording");
  await pass(1_500);
  talk.up();
  await pass(0);
  assert.equal(talk.shown().hold, null);
  assert.equal(talk.shown().asking, "waiting");
  assert.equal(posts().length, 1);
  const init = posts()[0].init;
  assert.equal(init?.method, "POST");
  assert.deepEqual(init?.headers, { "Content-Type": "application/octet-stream" });
  assert.equal(/** @type {ArrayBuffer} */ (init?.body).byteLength, 32_000);
  assert.equal(talkAddress, "/api/talk", "the same origin's API, so the login cookie and the origin check both hold");
});

test("a finger that slides away, a second finger, or the page losing focus drops the recording unsent", async () => {
  for (const leave of [(/** @type {import("./wall-cast-talk.js").CastTalk} */ talk) => talk.move({ x: 100 + holdSlidePx + 1, y: 100 }), (/** @type {import("./wall-cast-talk.js").CastTalk} */ talk) => talk.down({ x: 300, y: 300 }), (/** @type {import("./wall-cast-talk.js").CastTalk} */ talk) => talk.cancel()]) {
    const { talk, did, asks, hold, pass } = rig();
    await hold(1_000);
    leave(talk);
    talk.up();
    await pass(60_000);
    assert.deepEqual(did, ["record", "hush", "buzz", "drop"]);
    assert.deepEqual(asks, []);
    assert.equal(talk.shown().hold, null);
    assert.equal(talk.shown().asking, "idle");
  }
  const near = rig({ views: [view({})] });
  await near.hold(1_000);
  near.talk.move({ x: 100 + holdSlidePx - 1, y: 100 });
  assert.equal(near.talk.shown().hold, "recording", "a small wobble keeps it");
  const early = rig();
  early.talk.down({ x: 0, y: 0 });
  early.talk.move({ x: 0, y: holdSlidePx + 1 });
  await early.pass(5_000);
  assert.deepEqual(early.did, [], "a swipe never starts the microphone");
});

test("letting go while the microphone is still opening drops it", async () => {
  /** @type {(recording: import("./wall-cast-talk.js").Recording) => void} */
  let open = () => {};
  /** @type {string[]} */
  const mic = [];
  const { talk, asks, pass } = rig({ record: () => new Promise((resolve) => (open = resolve)) });
  talk.down({ x: 1, y: 1 });
  await pass(holdArmMs);
  assert.equal(talk.shown().hold, "opening");
  talk.up();
  open({ stop: () => (mic.push("stop"), null), drop: () => void mic.push("drop") });
  await pass(1_000);
  assert.deepEqual(mic, ["drop"]);
  assert.deepEqual(asks, []);
  assert.equal(talk.shown().hold, null);
});

test("a recording too short to hear, or with no sound in it, isn't sent", async () => {
  const short = rig();
  await short.hold(talkLeastMs - 1);
  short.talk.up();
  await short.pass(1_000);
  assert.deepEqual(short.asks, []);
  assert.equal(short.talk.shown().asking, "idle");
  const empty = rig({ samples: 0 });
  await empty.hold(2_000);
  empty.talk.up();
  await empty.pass(1_000);
  assert.deepEqual(empty.asks, []);
});

test("a hold is cut and sent just short of the longest recording the talk desk takes", async () => {
  const most = Number(/export const mostTalkSeconds = (\d+);/.exec(desk)?.[1]);
  assert.equal(talkMostMs, most * 1000, "the same limit as the API's desk");
  assert.equal(talkRate, Number(/export const talkRate = ([\d_]+);/.exec(desk)?.[1].replace(/_/g, "")));
  const { talk, posts, hold, pass } = rig({ views: [view({})] });
  await hold(talkMostMs - talkMarginMs - 1);
  assert.equal(posts().length, 0);
  await pass(1);
  assert.equal(posts().length, 1);
  assert.equal(talk.shown().hold, null);
  talk.up();
  await pass(0);
  assert.equal(posts().length, 1, "letting go afterwards sends nothing more");
});

test("what he heard, then the answer and its voice a piece at a time, show and play in order", async () => {
  const answer = "It's ten past four. The next train is at five. Anything else?";
  const { talk, did, hold, pass, asks } = rig({ views: [view({}), view({ state: "taken" }), view({ state: "heard", heard: "what time is it" }), view({ state: "answered", heard: "what time is it", text: answer, voiceComing: true, voice: true, voices: 2 }), view({ state: "answered", heard: "what time is it", text: answer, voiceComing: false, voice: true, voices: 3 })] });
  await hold(2_000);
  talk.up();
  await pass(talkPollMs * 2);
  assert.equal(talk.shown().heard, "what time is it");
  assert.equal(talk.shown().said, null);
  await pass(talkPollMs * 3);
  assert.deepEqual(did.filter((line) => line.startsWith("play")), ["play 0", "play 1", "play 2"]);
  assert.equal(talk.shown().said, answer);
  assert.equal(talk.shown().speaking, false);
  assert.equal(talk.shown().asking, "answered");
  const looks = asks.filter((ask) => ask.address === `${talkAddress}/${id}`).length;
  await pass(60_000);
  assert.equal(asks.filter((ask) => ask.address === `${talkAddress}/${id}`).length, looks, "and it stops asking once the answer is whole");
});

test("the caption follows the piece that's playing", async () => {
  /** @type {(() => void)[]} */
  const ends = [];
  const answer = "One. Two. Three.";
  const { talk, hold, pass } = rig({ views: [view({ state: "answered", text: answer, voice: true, voices: 3 })], play: () => new Promise((resolve) => void ends.push(resolve)) });
  await hold(2_000);
  talk.up();
  await pass(0);
  assert.equal(talk.shown().said, "One.");
  assert.equal(talk.shown().speaking, true);
  ends[0]();
  await pass(0);
  assert.equal(talk.shown().said, "One. Two.");
  ends[1]();
  await pass(0);
  assert.equal(talk.shown().said, answer);
  assert.equal(talk.shown().speaking, true);
  ends[2]();
  await pass(0);
  assert.equal(talk.shown().said, answer);
  assert.equal(talk.shown().speaking, false);
});

test("an answer with no voice is shown a sentence at a time", async () => {
  const { talk, did, hold, pass } = rig({ views: [view({ state: "answered", text: "One. Two. Three.", voice: false, voices: 0 })] });
  await hold(2_000);
  talk.up();
  await pass(0);
  assert.equal(talk.shown().said, "One.");
  await pass(talkReadMs);
  assert.equal(talk.shown().said, "One. Two.");
  await pass(talkReadMs);
  assert.equal(talk.shown().said, "One. Two. Three.");
  assert.equal(did.some((line) => line.startsWith("play")), false);
});

test("what goes wrong is said in the phone page's words, as Jarvis's caption", async () => {
  const refused = rig({ post: () => json(503, { error: "Jarvis isn't running on the server" }) });
  await refused.hold(2_000);
  refused.talk.up();
  await refused.pass(0);
  assert.equal(refused.talk.shown().said, "Couldn't send it: Jarvis isn't running on the server.");
  assert.equal(refused.talk.shown().asking, "failed");
  const bare = rig({ post: () => new Response("", { status: 401 }) });
  await bare.hold(2_000);
  bare.talk.up();
  await bare.pass(0);
  assert.equal(bare.talk.shown().said, notSent("the API replied 401"));
  const offline = rig({ post: () => { throw new Error("offline"); } });
  await offline.hold(2_000);
  offline.talk.up();
  await offline.pass(0);
  assert.equal(offline.talk.shown().said, notReached);
  const lost = rig({ lookFails: true });
  await lost.hold(2_000);
  lost.talk.up();
  await lost.pass(30_000);
  assert.equal(lost.talk.shown().asking, "waiting", "a gap in the network isn't an answer: it keeps looking");
  const looks = () => lost.asks.filter((ask) => ask.address === `${talkAddress}/${id}`).length;
  const early = looks();
  await lost.pass(30_000);
  assert.ok(looks() - early <= 4, `looked ${looks() - early} times in 30 seconds`);
  await lost.pass(talkGiveUpMs);
  assert.equal(lost.talk.shown().said, gaveUp);
  const back = rig({ lookFails: true, views: [view({ state: "failed", text: "I didn't hear anything." })] });
  await back.hold(2_000);
  back.talk.up();
  await back.pass(5_000);
  back.options.lookFails = false;
  await back.pass(10_000);
  assert.equal(back.talk.shown().said, "I didn't hear anything.", "after the gap the answer still comes");
  const gone = rig({ look: () => json(404, { error: "no such recording" }) });
  await gone.hold(2_000);
  gone.talk.up();
  await gone.pass(0);
  assert.equal(gone.talk.shown().said, notChecked, "a question the hub doesn't know is given up on at once");
  const failed = rig({ views: [view({ state: "failed", text: "I didn't hear anything in that recording." })] });
  await failed.hold(2_000);
  failed.talk.up();
  await failed.pass(0);
  assert.equal(failed.talk.shown().said, "I didn't hear anything in that recording.");
  const wordless = rig({ views: [view({ state: "failed" })] });
  await wordless.hold(2_000);
  wordless.talk.up();
  await wordless.pass(0);
  assert.equal(wordless.talk.shown().said, noAnswer);
  const slow = rig({ views: [view({ state: "taken" })] });
  await slow.hold(2_000);
  slow.talk.up();
  await slow.pass(talkGiveUpMs + talkPollMs * 2);
  assert.equal(slow.talk.shown().said, gaveUp);
  const denied = rig({ record: () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" })) });
  await denied.hold(0);
  assert.equal(denied.talk.shown().said, micRefused);
  assert.equal(denied.talk.shown().hold, null);
  assert.equal(micWords(new Error("busy")), micFailed);
});

test("a yes or no he needs is shown with where to answer it, since the cast wall has no buttons", async () => {
  const { talk, hold, pass } = rig({ views: [view({ state: "asking", heard: "turn it off", question: "Turn the projector off?", asks: 1 })] });
  await hold(2_000);
  talk.up();
  await pass(talkPollMs);
  assert.equal(talk.shown().said, `Turn the projector off? ${cantAnswerHere}`);
});

test("with a controller on the phone a question on the short list is answered from it, once, for that question, and one that isn't on it only with a no", async () => {
  const asking = (/** @type {object} */ more) => view({ state: "asking", heard: "lights on", question: "Turn the lights on?", asks: 1, ...more });
  const { talk, hold, pass, asks } = rig({ button: true, views: [asking({ button: true })] });
  await hold(2_000);
  talk.up();
  await pass(talkPollMs);
  assert.deepEqual([talk.shown().said, talk.shown().question], ["Turn the lights on?", { id, asks: 1, can: true }]);
  assert.equal((await talk.answer(true)).status, 200);
  assert.deepEqual(asks.filter((ask) => ask.address === `${talkAddress}/${id}/answer`).map((ask) => ask.init?.body), ['{"yes":true,"asks":1}']);
  assert.equal(talk.shown().question, null);
  assert.equal((await talk.answer(true)).status, 409, "the same press again answers nothing");
  const door = rig({ button: true, views: [asking({ question: "Unlock the door?" })] });
  await door.hold(2_000);
  door.talk.up();
  await door.pass(talkPollMs);
  assert.deepEqual([door.talk.shown().said, door.talk.shown().question?.can], [`Unlock the door? ${cantAnswerHere}`, false]);
  assert.equal((await door.talk.answer(true)).status, 409);
  assert.equal(door.asks.some((ask) => ask.address.endsWith("/answer")), false);
  assert.equal((await door.talk.answer(false)).status, 200);
});

test("a controller's trigger opens the microphone at once with no shake, lets go to send, and says no when talking isn't on", async () => {
  const { talk, did, pass, asks } = rig({ views: [view({ state: "taken" })] });
  assert.equal(talk.hold(), true);
  await pass(0);
  assert.equal(talk.shown().hold, "recording");
  assert.equal(did.includes("buzz"), false);
  assert.equal(talk.hold(), false, "one at a time");
  await pass(1_000);
  talk.up();
  await pass(0);
  assert.equal(asks.filter((ask) => ask.address === talkAddress).length, 1);
  talk.quiet();
  assert.deepEqual([talk.shown().asking, did.at(-1)], ["idle", "hush"]);
  assert.equal(rig({ on: false }).talk.hold(), false);
});

test("a new hold hushes the last answer and stops following it", async () => {
  const { talk, did, hold, pass, asks } = rig({ views: [view({ state: "taken" })] });
  await hold(2_000);
  talk.up();
  await pass(talkPollMs * 2);
  await hold(1_000);
  assert.equal(did.filter((line) => line === "hush").length, 2);
  assert.equal(talk.shown().heard, null);
  assert.equal(talk.shown().asking, "idle");
  const looks = asks.length;
  await pass(talkPollMs * 5);
  assert.equal(asks.length, looks, "the old question isn't polled while he's recording a new one");
});

test("a hold let go as the microphone opens leaves the question before it alone: he's still followed, and never left thinking", async () => {
  let told = view({ state: "taken" });
  /** @type {() => void} */
  let open = () => {};
  let slow = false;
  const one = { stop: () => new Int16Array(16_000), drop: () => {} };
  const { talk, did, hold, pass } = rig({ look: () => json(200, told), record: () => (slow ? new Promise((resolve) => (open = () => resolve(one))) : Promise.resolve(one)) });
  await hold(2_000);
  talk.up();
  await pass(talkPollMs * 2);
  assert.equal(talk.shown().asking, "waiting");
  const hushed = did.filter((line) => line === "hush").length;
  slow = true;
  await hold(100);
  assert.equal(talk.shown().hold, "opening");
  talk.up();
  open();
  await pass(talkPollMs);
  assert.equal(did.filter((line) => line === "hush").length, hushed, "his voice isn't cut off by a hold that came to nothing");
  told = view({ state: "answered", text: "Nine degrees." });
  await pass(talkPollMs * 3);
  assert.deepEqual([talk.shown().hold, talk.shown().asking, talk.shown().said], [null, "answered", "Nine degrees."]);
});

test("a look that hangs is given up on after 10 seconds and tried again, so he isn't left thinking", async () => {
  let looks = 0;
  const { talk, hold, pass, asks } = rig({ look: () => (++looks === 1 ? new Promise(() => {}) : json(200, view({ state: "answered", text: "Nine degrees." }))) });
  await hold(2_000);
  talk.up();
  await pass(talkLookMs - 1);
  assert.deepEqual([looks, talk.shown().asking], [1, "waiting"]);
  const signal = asks.at(-1)?.init?.signal;
  assert.equal(signal?.aborted, false);
  await pass(10_000);
  assert.equal(signal?.aborted, true, "and the hung one is stopped");
  assert.deepEqual([looks, talk.shown().asking, talk.shown().said], [2, "answered", "Nine degrees."]);
});

test("the wall page wires it only through the cast page's own switches, and draws nothing new", () => {
  assert.match(wall, /offered: \(\) => talkOffered\(location\.search, state\.picture\) && talkSupported\(\)/);
  assert.match(wall, /on: \(\) => talkOffered\(location\.search, state\.picture\) && talkSupported\(\) && document\.fullscreenElement !== null && login\.hidden === true && setup\.hidden === true/);
  assert.match(wall, /byId\("wcast-start"\)\.addEventListener\("click", \(\) => castTalk\.wake\(\)\);\nbyId\("wcast-start"\)\.addEventListener\("click", \(\) => void beginCast\(\)\);/, "the Start tap is the gesture that wakes the sound and asks for the microphone, before full screen is asked for");
  assert.match(wall, /if \(document\.fullscreenElement === null\) castTalk\.cancel\(\);/);
  assert.match(wall, /if \(document\.hidden\) castTalk\.cancel\(\);/);
  assert.match(wall, /window\.addEventListener\("blur", \(\) => castTalk\.cancel\(\)\);/);
  assert.match(wall, /window\.addEventListener\("pointercancel", \(\) => castTalk\.cancel\(\)\);/);
  assert.match(wall, /state\.jarvis = over \?\? told\.jarvis;\n  state\.jarvisAt = over === null \? told\.at : now;/);
  assert.match(wall, /castTalkStep\.hidden = true;/);
  assert.match(wall, /const talks = talkOffered\(location\.search, picture\) && talkSupported\(\);\n  if \(castTalkStep\.hidden === talks\) castTalkStep\.hidden = !talks;\n  document\.body\.classList\.toggle\("wcast-talk", talks && document\.fullscreenElement !== null\);/);
  assert.doesNotMatch(html, /talk/i, "no button, sheet or other element is added to the wall");
  assert.match(wall, /function offerSetup\(\) \{\n  if \(touching \|\| !setup\.hidden \|\| !login\.hidden\) return;\n  if \(!usesCorners\(profileNow\(\)\)\) return;\n  if \(document\.body\.classList\.contains\("wcast-talk"\)\) return;/, "a finger on the cast wall doesn't bring up the Fit to the wall button for the TV to show");
  assert.match(css, /body\.wcast-talk \{\n  touch-action: none;\n  user-select: none;/);
  assert.equal(talkStep, "Hold a finger anywhere on the wall to talk to Jarvis, and let go to send it.");
});

test("the recording goes only by fetch to the hub's own API: no form, beacon, socket or outside address", () => {
  assert.doesNotMatch(own, /sendBeacon|<form|WebSocket|EventSource|https?:\/\/|innerHTML/);
  assert.doesNotMatch(own, /refused\(/, "a refused post is never taken as the wall's own login ending");
  assert.match(own, /deps\.ask\(talkAddress, \{ method: "POST", headers: \{ "Content-Type": "application\/octet-stream" \}, body: pcm\.buffer \}\)/);
});

/**
 * @param {{ breaks?: "source" | "node" | "gain" | "connect" }} options
 */
function standInBrowser(options = {}) {
  /** @type {{ stopped: number }[]} */
  const tracks = [];
  /** @type {{ port: { onmessage: ((event: { data: Float32Array }) => void) | null } }[]} */
  const nodes = [];
  let opened = 0;
  let disconnected = 0;
  const part = (/** @type {boolean} */ breaks) => ({
    connect() {
      if (breaks) throw new Error("no connection");
    },
    disconnect() {
      disconnected++;
    },
  });
  const kept = { navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"), AudioContext: Object.getOwnPropertyDescriptor(globalThis, "AudioContext"), AudioWorkletNode: Object.getOwnPropertyDescriptor(globalThis, "AudioWorkletNode") };
  class Context {
    sampleRate = 16_000;
    destination = {};
    audioWorklet = { addModule: async () => {} };
    async resume() {}
    createMediaStreamSource() {
      if (options.breaks === "source") throw new Error("no source");
      return part(options.breaks === "connect");
    }
    createGain() {
      if (options.breaks === "gain") throw new Error("no gain");
      return { ...part(false), gain: { value: 1 } };
    }
  }
  class Node {
    told = /** @type {string[]} */ ([]);
    port = { onmessage: /** @type {((event: { data: Float32Array }) => void) | null} */ (null), postMessage: (/** @type {string} */ said) => void this.told.push(said) };
    constructor() {
      if (options.breaks === "node") throw new Error("no worklet");
      nodes.push(this);
    }
    connect() {}
    disconnect() {
      disconnected++;
    }
  }
  const mediaDevices = {
    async getUserMedia() {
      opened++;
      const mine = [{ stopped: 0 }, { stopped: 0 }];
      tracks.push(...mine);
      return { getTracks: () => mine.map((track) => ({ stop: () => void track.stopped++ })) };
    },
  };
  Object.defineProperty(globalThis, "navigator", { value: { mediaDevices }, configurable: true, writable: true });
  Object.defineProperty(globalThis, "AudioContext", { value: Context, configurable: true, writable: true });
  Object.defineProperty(globalThis, "AudioWorkletNode", { value: Node, configurable: true, writable: true });
  const restore = () => {
    for (const [name, was] of Object.entries(kept)) {
      if (was === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, was);
    }
  };
  return { tracks, nodes, opened: () => opened, disconnected: () => disconnected, restore };
}

test("the browser's own recorder stops every microphone track when a recording is sent and when it's dropped", async () => {
  const browser = standInBrowser();
  try {
    const sound = browserTalkSound();
    const sent = await sound.record();
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [0, 0], "the microphone stays open while it records");
    browser.nodes[0].port.onmessage?.({ data: new Float32Array(1_600).fill(0.5) });
    const pcm = sent.stop();
    assert.equal(pcm?.length, 1_600);
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1]);
    assert.equal(browser.nodes[0].port.onmessage, null);
    assert.equal(browser.disconnected(), 3);
    const dropped = await sound.record();
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1, 0, 0]);
    dropped.drop();
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1, 1, 1]);
    const silent = await sound.record();
    assert.equal(silent.stop(), null, "a recording with no sound in it is nothing to send");
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1, 1, 1, 1, 1]);
    assert.equal(browser.opened(), 3);
    assert.deepEqual(browser.nodes.map((node) => node.told), [["stop"], ["stop"], ["stop"]], "each recorder is told to end, not left running");
  } finally {
    browser.restore();
  }
});

test("if the browser can't set the recorder up once the microphone is open, every track is stopped and the error is passed on", async () => {
  for (const breaks of /** @type {const} */ (["source", "node", "gain", "connect"])) {
    const browser = standInBrowser({ breaks });
    try {
      await assert.rejects(browserTalkSound().record(), /^Error: no (source|worklet|gain|connection)$/, breaks);
      assert.equal(browser.opened(), 1, breaks);
      assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1], breaks);
    } finally {
      browser.restore();
    }
  }
});

test("the Start tap's microphone check closes the microphone again straight away", async () => {
  const browser = standInBrowser();
  try {
    const sound = browserTalkSound();
    await sound.wake();
    assert.deepEqual(browser.tracks.map((track) => track.stopped), [1, 1]);
    await sound.wake();
    assert.equal(browser.opened(), 1, "and asks only once");
  } finally {
    browser.restore();
  }
});

test("a sentence still being decoded when he's hushed never starts, and the next one plays", async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  /** @type {(() => void)[]} */
  const decoded = [];
  /** @type {{ stopped: boolean }[]} */
  const started = [];
  class Context {
    destination = {};
    audioWorklet = { addModule: async () => {} };
    async resume() {}
    decodeAudioData() {
      return new Promise((resolve) => void decoded.push(() => resolve({})));
    }
    createBufferSource() {
      /** @type {(() => void)[]} */
      const ends = [];
      const one = { stopped: false, buffer: null, connect() {}, addEventListener: (/** @type {string} */ _name, /** @type {() => void} */ end) => void ends.push(end), start: () => void started.push(one), stop: () => {
        one.stopped = true;
        for (const end of ends) end();
      } };
      return one;
    }
  }
  Object.defineProperty(globalThis, "AudioContext", { value: Context, configurable: true, writable: true });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  try {
    const sound = browserTalkSound();
    const first = sound.play(new ArrayBuffer(2));
    await settle();
    sound.hush();
    decoded[0]();
    await settle();
    assert.equal(started.length, 0, "hushed before it was ready");
    await first;
    const second = sound.play(new ArrayBuffer(2));
    await settle();
    decoded[1]();
    await settle();
    assert.equal(started.length, 1);
    sound.hush();
    await second;
    assert.equal(started[0].stopped, true);
  } finally {
    if (was === undefined) Reflect.deleteProperty(globalThis, "AudioContext");
    else Object.defineProperty(globalThis, "AudioContext", was);
  }
});
