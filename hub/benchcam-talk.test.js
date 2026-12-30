// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { build } from "esbuild";
import { createHoldTalk, holdWords, talkLeastMs } from "./talk-hold.js";

const built = await build({ entryPoints: [new URL("./src/benchcam/talk.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const T = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const rest = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

/** @param {{ refuse?: string }} [over] */
function microphone(over = {}) {
  const seen = { asked: 0, stopped: 0, posts: /** @type {any[]} */ ([]), port: /** @type {any} */ (null), told: /** @type {string[]} */ ([]) };
  const wire = { connect: () => {}, disconnect: () => {} };
  Object.assign(globalThis, {
    window: { isSecureContext: true },
    AudioWorkletNode: class {
      constructor() {
        this.port = { onmessage: null, postMessage: (/** @type {string} */ said) => seen.told.push(said) };
        seen.port = this.port;
      }
      connect() {}
      disconnect() {}
    },
    fetch: async (/** @type {string} */ path, /** @type {any} */ init) => {
      seen.posts.push([path, init.method, init.body.byteLength, init.headers]);
      return { status: 202, json: async () => ({ id: "t1" }) };
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => {
          seen.asked += 1;
          if (over.refuse !== undefined) throw Object.assign(new Error("no"), { name: over.refuse });
          return { getTracks: () => [{ stop: () => (seen.stopped += 1) }] };
        },
      },
    },
  });
  const context = () => /** @type {any} */ ({ sampleRate: 16_000, audioWorklet: { addModule: async () => {} }, createMediaStreamSource: () => wire, createGain: () => ({ ...wire, gain: { value: 1 } }), destination: {} });
  return { seen, context };
}

/** @param {any} mic @param {Record<string, any>} [over] */
function parts(mic, over = {}) {
  /** @type {string[]} */
  const said = [];
  /** @type {string[]} */
  const sent = [];
  /** @type {boolean[]} */
  const lit = [];
  const hold = createHoldTalk({ context: mic.context, asleep: () => false, lookAgain: () => {}, open: (words) => said.push(words), say: (words) => said.push(words), recording: (on) => lit.push(on), extra: async () => ({ headers: { "talk-pointing": "x" } }), sent: (id) => sent.push(id), unsent: () => {}, ...over });
  return { hold, said, sent, lit };
}

test("held, it records; let go, it sends once and lets the microphone go", async () => {
  const mic = microphone();
  const { hold, said, sent, lit } = parts(mic);
  const real = performance.now;
  let now = 1_000;
  performance.now = () => now;
  try {
    await hold.start();
    assert.deepEqual([mic.seen.asked, said.at(-1), lit.at(-1)], [1, holdWords.listening, true]);
    mic.seen.port.onmessage({ data: new Float32Array(1_600) });
    now += talkLeastMs + 1;
    await hold.finish();
  } finally {
    performance.now = real;
  }
  assert.deepEqual([sent, mic.seen.stopped, lit.at(-1)], [["t1"], 1, false]);
  assert.deepEqual(mic.seen.told, ["stop"], "its recorder is told to end, not left running");
  assert.deepEqual(mic.seen.posts.map(([path, method, size]) => [path, method, size]), [["/api/talk", "POST", 3_200]]);
  assert.equal(mic.seen.posts[0][3]["talk-pointing"], "x");
});

test("the recorder's own code sends its sound while it's wanted and lets the browser drop it once it's told to stop", () => {
  /** @type {any} */
  let Recorder = null;
  const heard = /** @type {number[]} */ ([]);
  class AudioWorkletProcessor {
    port = { onmessage: /** @type {any} */ (null), postMessage: (/** @type {Float32Array} */ sound) => heard.push(sound.length) };
  }
  vm.runInNewContext(readFileSync(new URL("./talk-worklet.js", import.meta.url), "utf8"), { AudioWorkletProcessor, registerProcessor: (/** @type {string} */ name, /** @type {any} */ made) => name === "talk-recorder" && (Recorder = made) });
  const one = new Recorder();
  assert.deepEqual([one.process([[]]), one.process([[new Float32Array(128)]]), heard], [true, true, [128]], "nothing coming in yet doesn't end it");
  one.port.onmessage({ data: "stop" });
  assert.equal(one.process([[]]), false);
});

test("a second hold started while the first is still being sent keeps what it's pointing at", async () => {
  const mic = microphone();
  const real = performance.now;
  let now = 1_000;
  performance.now = () => now;
  const pointed = /** @type {(string | null)[]} */ ([]);
  /** @type {((extra: any) => void)[]} */
  const waiting = [];
  const { hold, sent } = parts(mic, { extra: (/** @type {string | null} */ at) => new Promise((done) => (pointed.push(at), waiting.push(done))) });
  const say = async (/** @type {string} */ at) => {
    await hold.start(at);
    mic.seen.port.onmessage({ data: new Float32Array(1_600) });
    now += talkLeastMs + 1;
  };
  try {
    await say("lamp");
    const first = hold.finish();
    await say("printer");
    waiting[0]({ headers: {} });
    await first;
    const second = hold.finish();
    waiting[1]({ headers: {} });
    await second;
  } finally {
    performance.now = real;
  }
  assert.deepEqual([pointed, sent.length], [["lamp", "printer"], 2]);
});

test("a brush of the button, one let go before the microphone's ready, and one dropped send nothing and keep nothing open", async () => {
  const quick = microphone();
  const first = parts(quick);
  await first.hold.start();
  await first.hold.finish();
  assert.deepEqual([first.said.at(-1), quick.seen.posts.length, quick.seen.stopped], [holdWords.short, 0, 1]);
  const early = microphone();
  const second = parts(early);
  const starting = second.hold.start();
  void second.hold.finish();
  await starting;
  assert.equal(early.seen.posts.length, 0);
  assert.equal(early.seen.asked - early.seen.stopped, 0, "whatever was opened was let go");
  const gone = microphone();
  const third = parts(gone);
  await third.hold.start();
  third.hold.drop();
  assert.deepEqual([gone.seen.stopped, third.hold.holding(), gone.seen.posts.length], [1, false, 0]);
});

test("a recording refused because the login ran out says that, and to say it again", async () => {
  const mic = microphone();
  const { hold, said, sent } = parts(mic);
  globalThis.fetch = /** @type {any} */ (async () => ({ status: 401, json: async () => ({ error: "Unauthorized" }) }));
  await hold.start();
  mic.seen.port.onmessage({ data: new Float32Array(16_000).fill(0.2) });
  await new Promise((done) => setTimeout(done, talkLeastMs + 20));
  await hold.finish();
  assert.deepEqual([said.at(-1), sent], [holdWords.loggedOut, []]);
});

test("with Jarvis away, no secure page or the microphone refused it never records, and says why", async () => {
  const mic = microphone();
  const away = parts(mic, { asleep: () => true });
  await away.hold.start();
  assert.deepEqual([away.said, mic.seen.asked], [[holdWords.asleep], 0]);
  const refused = microphone({ refuse: "NotAllowedError" });
  const no = parts(refused);
  await no.hold.start();
  assert.equal(no.said.at(-1), holdWords.refused);
  assert.equal(no.hold.holding(), false);
  const plain = microphone();
  /** @type {any} */ (globalThis).window.isSecureContext = false;
  const bare = parts(plain);
  await bare.hold.start();
  assert.deepEqual([bare.said, plain.seen.asked], [[holdWords.insecure], 0]);
});

/** @param {(() => any) | null} [sounds] */
function follower(sounds = null) {
  const mic = microphone();
  /** @type {any[]} */
  const views = [];
  /** @type {any[]} */
  const asked = [];
  /** @type {(() => void)[]} */
  const waiting = [];
  /** @type {(() => void)[]} */
  const again = [];
  const answers = { status: { status: 200, json: { jarvis: true } }, talk: /** @type {any} */ (null), now: 0 };
  const talk = T.createBenchTalk({
    ask: async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
      asked.push([method, path, body]);
      return path === "/api/talk/status" ? answers.status : method === "POST" ? { status: 200, json: null } : answers.talk;
    },
    sound: async (/** @type {string} */ path) => (asked.push(["GET", path]), sounds === null ? null : sounds()),
    context: () => mic.context(),
    later: (/** @type {() => void} */ work, /** @type {number} */ ms) => ((ms === T.soundAgainMs ? again : waiting).push(work), () => {}),
    now: () => answers.now,
    changed: (/** @type {any} */ view) => views.push(view),
  });
  return { talk, views, asked, waiting, again, answers, mic };
}

test("the end of a spoken answer is still said when it lands while an earlier piece is on its way, and a piece that didn't come is asked for again", async () => {
  /** @type {((sound: any) => void)[]} */
  const landing = [];
  const one = follower(() => new Promise((done) => landing.push(done)));
  let played = 0;
  const context = one.mic.context();
  Object.assign(context, { currentTime: 0, decodeAudioData: async () => ({ duration: 1 }), createBufferSource: () => ({ connect: () => {}, start: () => (played += 1), stop: () => {} }) });
  one.mic.context = () => context;
  const real = performance.now;
  let now = 0;
  performance.now = () => now;
  try {
    one.talk.start();
    await rest();
    one.mic.seen.port.onmessage({ data: new Float32Array(1_600) });
    now = 1_000;
    one.talk.finish();
    await rest();
  } finally {
    performance.now = real;
  }
  const next = async (/** @type {any} */ reply) => {
    one.answers.talk = { status: 200, json: { id: "t1", voice: false, voiceComing: false, asks: 0, heard: null, text: "Done.", question: null, state: "answered", ...reply } };
    one.waiting.pop()?.();
    await rest();
  };
  await next({ voices: 1, voiceComing: true });
  await next({ voices: 3 });
  landing[0](new ArrayBuffer(1));
  await rest();
  landing[1](null);
  await rest();
  assert.deepEqual([played, one.again.length], [1, 1]);
  one.again[0]();
  await rest();
  landing[2](new ArrayBuffer(1));
  await rest();
  landing[3](new ArrayBuffer(1));
  await rest();
  assert.equal(played, 3);
  assert.deepEqual(one.asked.filter((ask) => ask[1].includes("voice")).map((ask) => ask[1].slice(-1)), ["0", "1", "1", "2"]);
});

test("his answer comes back to the bench: what he heard, what he says, a yes or no he needs, and his voice", async () => {
  const { talk, asked, waiting, answers, mic } = follower();
  await talk.status();
  assert.equal(talk.view().asleep, false);
  const real = performance.now;
  let now = 0;
  performance.now = () => now;
  try {
    talk.start();
    await rest();
    mic.seen.port.onmessage({ data: new Float32Array(1_600) });
    now = 1_000;
    talk.finish();
    await rest();
  } finally {
    performance.now = real;
  }
  assert.equal(talk.view().words, T.stateWords.waiting);
  const next = async (/** @type {any} */ reply) => {
    answers.talk = { status: 200, json: { id: "t1", voice: false, voiceComing: false, asks: 0, heard: null, text: null, question: null, ...reply } };
    waiting.pop()?.();
    await rest();
  };
  await next({ state: "asking", heard: "add a resistor", question: "Add it to the list?", asks: 2 });
  assert.deepEqual([talk.view().heard, talk.view().question], ["add a resistor", "Add it to the list?"]);
  await talk.answer(true);
  assert.deepEqual(asked.at(-1), ["POST", "/api/talk/t1/answer", JSON.stringify({ yes: true, asks: 2 })]);
  assert.equal(talk.view().question, "");
  await next({ state: "answered", heard: "add a resistor", text: "Done.", voices: 1, voiceComing: true });
  assert.equal(talk.view().answer, "Done.");
  assert.ok(asked.some((one) => one[1] === "/api/talk/t1/voice?part=0"));
  await next({ state: "answered", heard: "add a resistor", text: "Done.", voices: 1 });
  assert.equal(talk.view().over, true);
  assert.equal(waiting.length, 0, "and it stops looking");
});

test("an odd answer is looked for again, one that's gone is given up on, and leaving the page drops it all", async () => {
  assert.equal(T.readTalk({ state: "dancing", asks: 0 }), null);
  assert.equal(T.readTalk(null), null);
  assert.equal(T.readTalk({ state: "answered", asks: 0, text: `x\u202e${"y".repeat(3_000)}`, voices: 900 }).voices, 60);
  assert.ok(T.readTalk({ state: "answered", asks: 0, text: "y".repeat(3_000) }).text.length <= 1_200);
  const { talk, answers } = follower();
  answers.status = { status: 200, json: { jarvis: false } };
  await talk.status();
  assert.equal(talk.view().asleep, true);
  talk.drop();
  assert.deepEqual([talk.view().words, talk.view().answer, talk.view().recording], ["", "", false]);
});

test("giving up on an answer takes the Yes and No away with it, since neither would do anything", async () => {
  for (const gone of [true, false]) {
    const { talk, waiting, answers, mic } = follower();
    const real = performance.now;
    let now = 0;
    performance.now = () => now;
    try {
      talk.start();
      await rest();
      mic.seen.port.onmessage({ data: new Float32Array(1_600) });
      now = 1_000;
      talk.finish();
      await rest();
      answers.talk = { status: 200, json: { id: "t1", state: "asking", voice: false, voiceComing: false, asks: 1, heard: "add it", text: null, question: "Add it to the list?" } };
      waiting.pop()?.();
      await rest();
      assert.equal(talk.view().question, "Add it to the list?");
      if (gone) answers.talk = { status: 404, json: null };
      else answers.now = T.giveUpMs + 1;
      waiting.pop()?.();
      await rest();
    } finally {
      performance.now = real;
    }
    assert.deepEqual([talk.view().words, talk.view().question, talk.view().over], [T.gaveUpWords, "", true]);
  }
});
