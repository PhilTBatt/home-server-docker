// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { clipAddress, clipEnded, followVoice, freshVoice, heardNews, mostClipMs, readVoiceNews, voiceBackoff, voiceBackoffMostMs, voiceNextAddress, voiceOffGapMs, voiceOn } from "./wall-voice.js";

const fromTheApi = { seq: 1, clip: { ms: 1000 } };
const nothingYet = { seq: 0, clip: null };

test("the API's real answers are taken, and anything odd is refused", () => {
  assert.deepEqual(readVoiceNews(fromTheApi), fromTheApi);
  assert.deepEqual(readVoiceNews(nothingYet), nothingYet);
  assert.deepEqual(readVoiceNews({ seq: 7, clip: null }), { seq: 7, clip: null }, "an old clip, gone");
  for (const wrong of [null, [], "1", { seq: 1 }, { seq: -1, clip: null }, { seq: 1.5, clip: null }, { seq: "1", clip: null }, { seq: 1, clip: { ms: -1 } }, { seq: 1, clip: { ms: mostClipMs + 1 } }, { seq: 1, clip: { ms: 10, src: "https://example.org/x.wav" } }, { seq: 0, clip: { ms: 10 } }, { seq: 1, clip: { ms: 10 }, url: "/x" }, { seq: 1, clip: [] }]) assert.equal(readVoiceNews(wrong), null, JSON.stringify(wrong));
});

test("the wall asks only while the picture says voice, at its own addresses", () => {
  assert.equal(voiceOn({ voice: true }), true);
  for (const picture of [null, {}, { voice: "true" }, { voice: false }]) assert.equal(voiceOn(picture), false);
  assert.equal(voiceNextAddress(-1), "/api/wall/voice/next?after=-1");
  assert.equal(clipAddress(12), "/api/wall/voice/clip?seq=12");
});

test("the first answer only says where things stand, a newer clip plays, one that comes while playing waits, and only the newest waits", () => {
  let { state, play } = heardNews(freshVoice(), fromTheApi);
  assert.equal(play, null, "a clip already there when the wall starts isn't played late");
  ({ state, play } = heardNews(state, { seq: 2, clip: { ms: 800 } }));
  assert.deepEqual([play, state.playing], [2, 2]);
  ({ state, play } = heardNews(state, { seq: 3, clip: { ms: 800 } }));
  assert.deepEqual([play, state.waiting], [null, 3]);
  ({ state, play } = heardNews(state, { seq: 4, clip: { ms: 800 } }));
  assert.deepEqual([play, state.waiting], [null, 4]);
  ({ state, play } = clipEnded(state));
  assert.deepEqual([play, state.playing, state.waiting], [4, 4, null]);
  ({ state, play } = clipEnded(state));
  assert.deepEqual([play, state.playing], [null, null]);
  ({ state, play } = heardNews(state, { seq: 5, clip: null }));
  assert.deepEqual([play, state.seq], [null, 5], "a clip that's gone isn't asked for");
});

test("backing off doubles up to its most", () => {
  assert.deepEqual([1, 2, 3, 10].map(voiceBackoff), [2000, 4000, 8000, voiceBackoffMostMs]);
});

/**
 * @param {unknown[]} answers
 * @param {{ on?: () => boolean, blocked?: boolean }} [options]
 */
function fakeWall(answers, options = {}) {
  const stop = new AbortController();
  /** @type {number[]} */
  const asked = [];
  /** @type {number[]} */
  const paused = [];
  /** @type {string[]} */
  const played = [];
  /** @type {import("./wall-voice.js").ClipPlayer[]} */
  const players = [];
  const deps = {
    signal: stop.signal,
    on: options.on ?? (() => true),
    /** @param {number} after */
    ask: async (after) => {
      asked.push(after);
      const next = answers.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("stopped");
      }
      if (next instanceof Error) throw next;
      if (typeof next === "number") return new Response("{}", { status: next });
      return new Response(JSON.stringify(next), { status: 200, headers: { "content-type": "application/json" } });
    },
    /** @param {Response} response */
    refused: (response) => response.status === 401,
    /** @param {number} ms */
    pause: async (ms) => {
      paused.push(ms);
      if (paused.length > 20) stop.abort();
    },
    player: () => {
      /** @type {import("./wall-voice.js").ClipPlayer} */
      const one = {
        src: "",
        onended: null,
        onerror: null,
        play: async () => {
          if (options.blocked === true) throw new Error("NotAllowedError");
          played.push(one.src);
        },
        pause: () => {},
      };
      players.push(one);
      return one;
    },
  };
  return { deps, asked, paused, played, players };
}

test("following the hub: it long-polls with the last seq, plays each newer clip with one audio element, and keeps going", async () => {
  const wall = fakeWall([nothingYet, fromTheApi, { seq: 2, clip: { ms: 500 } }]);
  const done = followVoice(wall.deps);
  const state = await done;
  assert.deepEqual(wall.asked, [-1, 0, 1, 2]);
  assert.deepEqual(wall.played, ["/api/wall/voice/clip?seq=1"]);
  assert.equal(wall.players.length, 1);
  assert.equal(state.waiting, null, "stopping drops anything waiting");
});

test("when the clip ends the waiting one plays next", async () => {
  const wall = fakeWall([nothingYet, fromTheApi, { seq: 2, clip: { ms: 500 } }]);
  wall.deps.ask = (() => {
    const inner = wall.deps.ask;
    return async (/** @type {number} */ after) => {
      const response = await inner(after);
      if (after === 1) wall.players[0].onended?.(new Event("ended"));
      return response;
    };
  })();
  await followVoice(wall.deps);
  assert.deepEqual(wall.played, ["/api/wall/voice/clip?seq=1", "/api/wall/voice/clip?seq=2"]);
});

test("off, refused, odd and blocked: it waits, stops, backs off, and moves on", async () => {
  let on = false;
  const off = fakeWall([nothingYet], { on: () => (on = !on) === false });
  await followVoice(off.deps);
  assert.ok(off.paused.includes(voiceOffGapMs));
  const loggedOut = fakeWall([401, nothingYet]);
  await followVoice(loggedOut.deps);
  assert.deepEqual(loggedOut.asked, [-1], "a refused token ends it, and the wall shows its login");
  const odd = fakeWall([{ seq: "x" }, 502, new Error("network"), 404, nothingYet]);
  await followVoice(odd.deps);
  assert.deepEqual(odd.paused.slice(0, 4), [2000, 4000, 8000, voiceOffGapMs]);
  const blocked = fakeWall([nothingYet, fromTheApi], { blocked: true });
  const state = await followVoice(blocked.deps);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual([blocked.played.length, state.blocked, state.playing], [0, 1, null], "autoplay refused: nothing plays, it's counted, and the next clip can still try");
});

test("a newer seq with no clip is Jarvis saying stop: what's playing stops and nothing waiting plays", () => {
  let { state, play, stop } = heardNews(freshVoice(), nothingYet);
  assert.equal(stop, false, "the first answer stops nothing");
  ({ state } = heardNews(state, { seq: 1, clip: { ms: 800 } }));
  ({ state } = heardNews(state, { seq: 2, clip: { ms: 800 } }));
  assert.deepEqual([state.playing, state.waiting], [1, 2]);
  ({ state, play, stop } = heardNews(state, { seq: 3, clip: null }));
  assert.deepEqual([play, stop, state.playing, state.waiting, state.seq], [null, true, null, null, 3]);
  ({ state, play } = clipEnded(state));
  assert.equal(play, null, "the one that was waiting never plays");
  assert.equal(heardNews(state, { seq: 3, clip: null }).stop, false, "the same seq again is just a wait that ran out");
});

test("following the hub, a stop pauses the audio element at once", async () => {
  /** @type {string[]} */
  const did = [];
  const wall = fakeWall([nothingYet, fromTheApi, { seq: 2, clip: null }]);
  const make = wall.deps.player;
  wall.deps.player = () => {
    const one = make();
    one.pause = () => void did.push(`pause ${one.src}`);
    return one;
  };
  const ask = wall.deps.ask;
  wall.deps.ask = async (/** @type {number} */ after) => {
    did.push(`ask ${after}`);
    return ask(after);
  };
  await followVoice(wall.deps);
  assert.deepEqual(did.slice(0, 5), ["ask -1", "ask 0", "ask 1", "pause /api/wall/voice/clip?seq=1", "ask 2"]);
});

test("the wall has one static audio tag, which Fully Kiosk's Autoplay Audio needs, and wall.js follows his voice with it", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.equal([...html.matchAll(/<audio\b[^>]*>/g)].map((match) => match[0]).join(), '<audio id="jarvis-voice" preload="none">');
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /void followVoice\(\{ signal: running\.signal, on: \(\) => voiceOn\(state\.picture\)/);
  assert.match(wall, /byId\("jarvis-voice"\)/);
});

test("a clip that can't load ends once, though the browser says so twice, so the one after it is never cut off", async () => {
  const wall = fakeWall([nothingYet, fromTheApi, { seq: 2, clip: { ms: 500 } }, { seq: 3, clip: { ms: 500 } }]);
  const make = wall.deps.player;
  /** @type {string[]} */
  const loaded = [];
  /** @type {(error: Error) => void} */
  let refuse = () => {};
  wall.deps.player = () => {
    const one = make();
    one.play = () => {
      loaded.push(one.src);
      return loaded.length === 1 ? new Promise((_, reject) => void (refuse = reject)) : Promise.resolve();
    };
    return one;
  };
  const ask = wall.deps.ask;
  wall.deps.ask = async (/** @type {number} */ after) => {
    if (after === 2) {
      wall.players[0].onerror?.("error");
      refuse(new Error("NotSupportedError"));
      await new Promise((resolve) => setImmediate(resolve));
    }
    return ask(after);
  };
  await followVoice(wall.deps);
  assert.deepEqual(loaded, ["/api/wall/voice/clip?seq=1", "/api/wall/voice/clip?seq=2"], "the third waits for the second to end");
});
