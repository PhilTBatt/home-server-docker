// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const E = await bundled('export * from "./engine.ts"; export * from "./api.ts"; export * from "./page-words.ts"; export { benchCameraAsked, startingZoom, zoomOf } from "./camera.ts"; export { entryFor, sendPhoto } from "./send-photo.ts"; export { arriveBench, cameFromStudio } from "./back.ts"; export { thatsIt } from "./words.ts";');

const step = { key: 1, id: "w1", step: 2, of: 9, title: "One LED", say: "Red wire from tp3 to a5.", done: "Both ends are in.", kind: "wire", need: null, mark: { holes: ["tp3", "a5"], wire: { from: "tp3", to: "a5", colour: "red" }, part: null }, board: "half" };
const reply = { session: "s1", step, waiting: false, ask: null, looks: { on: true, usedToday: 0, most: 60, thisBuild: 0 }, line: null, jarvis: { here: true, muted: null }, wanted: false, circuit: "m1" };
const circuit = { v: 1, board: "half", parts: [], wires: [], code: "" };
const rest = async () => {
  for (let turn = 0; turn < 12; turn += 1) await Promise.resolve();
};

/** @param {Record<string, any>} [over] */
function rig(over = {}) {
  /** @type {any} */
  const seen = { asked: [], sent: [], closed: 0, stopped: 0, released: 0, tracks: 0, timers: new Map(), now: 1_000, lost: null, hear: null, broke: null, posts: [], sounds: 0 };
  const answers = {
    "GET /api/system/features": { status: 200, json: { talk: true, benchCamera: true } },
    "GET /api/benchcam": { status: 200, json: { open: false } },
    "GET /api/guides": { status: 200, json: { open: { guide: "starter-one-led", title: "One LED", step: 2, of: 9, kind: "wire", board: "half" }, builds: [] } },
    "POST /api/benchcam/start": { status: 200, json: { session: "s1" } },
    "POST /api/benchcam/seen": { status: 200, json: reply },
    "POST /api/benchcam/stop": { status: 204, json: null },
    "GET /api/benchcam/circuit": { status: 200, json: { mark: "m1", circuit } },
    ...over.answers,
  };
  const hub = E.createBenchHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    seen.asked.push([method, path, body]);
    if (path === "/api/benchcam/seen") seen.posts.push(body);
    if (path === "/api/benchcam/stop") seen.stopped += 1;
    const answer = answers[/** @type {keyof typeof answers} */ (`${method} ${path}`)] ?? null;
    return typeof answer === "function" ? answer(body) : answer;
  });
  const camera = { width: 1920, height: 1080, zoom: { least: 1, most: 8, step: 0.1, now: 2 }, torch: true, choices: [], using: "back", setZoom: async () => undefined, setTorch: async (/** @type {boolean} */ on) => on, close: () => (seen.closed += 1) };
  const bench = E.createBench({
    hub,
    camera: over.camera ?? (async (/** @type {string} */ _id, /** @type {() => boolean} */ wanted, /** @type {() => void} */ lost) => {
      seen.tracks += 1;
      seen.lost = lost;
      return wanted() ? { ok: true, camera } : null;
    }),
    cant: over.cant ?? (() => ""),
    picture: async () => ({ width: 1920, height: 1080, close: () => undefined }),
    worker: (/** @type {any} */ hear, /** @type {any} */ broke) => {
      seen.hear = hear;
      seen.broke = broke;
      return { send: (/** @type {any} */ message) => seen.sent.push(message), close: () => (seen.workerClosed = true) };
    },
    pieces: over.pieces ?? { open: async () => null, write: async () => null, send: async () => ({ status: 202, words: "" }) },
    photo: over.photo ?? (async () => true),
    sound: () => (seen.sounds += 1),
    awake: async () => ({ release: () => (seen.released += 1) }),
    now: () => seen.now,
    every: (/** @type {() => void} */ work, /** @type {number} */ ms) => {
      seen.timers.set(ms, work);
      return () => seen.timers.delete(ms);
    },
  });
  return { bench, seen, answers };
}

/** @param {any} rigged */
async function started(rigged) {
  await rigged.bench.begin(null);
  rigged.bench.start();
  await rest();
  return rigged;
}
const kinds = (/** @type {any} */ seen) => seen.sent.map((/** @type {any} */ one) => one.kind);

test("opening the page reads and nothing more: no session, no camera, no worker until Start", async () => {
  const { bench, seen } = rig();
  assert.equal(await bench.begin(null), "starter-one-led");
  assert.deepEqual(seen.asked.map((/** @type {any} */ one) => one.slice(0, 2)), [["GET", "/api/system/features"], ["GET", "/api/guides"], ["GET", "/api/benchcam"]]);
  assert.deepEqual([seen.tracks, seen.sent.length, bench.view().session.phase, bench.view().talk], [0, 0, "ready", true]);
});

test("the hub is asked before the camera, so a hub that says no never has the camera on", async () => {
  const guest = rig({ answers: { "POST /api/benchcam/start": { status: 409, json: { error: "The hub's in guest mode, so the bench camera is off until that's over" } } } });
  await started(guest);
  assert.deepEqual([guest.seen.tracks, guest.bench.view().session.phase, guest.bench.view().session.words], [0, "stopped", "The hub's in guest mode, so the bench camera is off until that's over."]);
  assert.equal(guest.bench.view().eye.kind, "guest", "so the page goes on with the steps, and doesn't offer Start again");
  const gone = await started(rig({ answers: { "POST /api/benchcam/start": { status: 404, json: { error: "The bench camera is switched off: set BENCH_CAMERA=on in api/.env", off: true } } } }));
  assert.deepEqual([gone.seen.tracks, gone.bench.view().eye], [0, E.eyeOff]);
  const came = await started(rig());
  came.answers["POST /api/benchcam/seen"] = { status: 409, json: { error: "The hub's in guest mode, so the bench camera is off until that's over" } };
  came.seen.timers.get(E.postEveryMs)();
  await rest();
  assert.deepEqual([came.seen.closed, came.bench.view().session.phase, came.bench.view().eye.kind], [1, "stopped", "guest"], "guests arriving lets go of the camera");
  const other = rig({ answers: { "POST /api/benchcam/start": { status: 409, json: { error: "Another phone has the bench open. Take it over from here?", taken: true } } } });
  await started(other);
  assert.deepEqual([other.bench.view().session.taken, other.bench.view().eye.kind], [true, "there"]);
  other.answers["POST /api/benchcam/start"] = { status: 200, json: { session: "s2" } };
  other.bench.start(true);
  await rest();
  assert.deepEqual(other.seen.asked.filter((/** @type {any} */ one) => one[1] === "/api/benchcam/start").at(-1)[2], { mode: "board", take: true });
  assert.equal(other.bench.view().session.phase, "running");
});

test("Start opens the camera, the worker and the session, and Stop lets go of all three, the screen and the hub", async () => {
  const { bench, seen } = await started(rig());
  assert.deepEqual([bench.view().session.phase, seen.tracks], ["running", 1]);
  assert.equal(kinds(seen)[0], "begin");
  assert.deepEqual([...seen.timers.keys()].sort((left, right) => left - right), [E.pictureEveryMs, E.postEveryMs, 1_000]);
  assert.ok(E.pictureEveryMs >= 100 && E.pictureEveryMs <= 166, "6 to 10 pictures a second");
  bench.stop();
  await rest();
  assert.deepEqual([seen.closed, seen.workerClosed, seen.stopped, seen.released, seen.timers.size, bench.view().camera], [1, true, 1, 1, 0, null]);
  assert.equal(kinds(seen).at(-1), "stop");
  assert.equal(bench.view().session.words, E.stoppedWords);
});

test("Stop, or the page going out of view, while the camera's still being asked for lets it go when it comes", async () => {
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  let wantedNow = null;
  const { bench, seen } = rig({
    camera: (/** @type {string} */ _id, /** @type {() => boolean} */ wanted) => {
      wantedNow = wanted;
      return new Promise((done) => (answer = done));
    },
  });
  await started({ bench, seen });
  assert.equal(bench.view().session.phase, "starting");
  bench.hidden();
  assert.equal(/** @type {any} */ (wantedNow)(), false, "openCamera asks this before it keeps a stream");
  answer(null);
  await rest();
  assert.deepEqual([bench.view().session.phase, bench.view().session.words, seen.sent.length, seen.stopped], ["stopped", E.hiddenWords, 0, 1]);
});

test("a camera refused, in use or missing says what to do, and one that's taken away stops everything", async () => {
  const refused = await started(rig({ camera: async () => ({ ok: false, words: "The camera is busy: close whatever else is using it, then press Start." }) }));
  assert.deepEqual([refused.bench.view().session.words, refused.seen.stopped], ["The camera is busy: close whatever else is using it, then press Start.", 1]);
  const { bench, seen } = await started(rig());
  seen.lost();
  assert.deepEqual([bench.view().session.words, seen.closed], [E.cameraLostWords, 1]);
  const broken = await started(rig());
  broken.seen.broke();
  assert.equal(broken.bench.view().session.words, E.workerWords);
});

test("with no camera to be had, over plain http, in an old browser, with guests here or switched off, the build still opens and it's known why he can't watch", async () => {
  const plain = "The camera needs the secure address: open https://hub.home on this device.";
  const guests = { status: 409, json: { error: "The hub's in guest mode, so the bench camera is off until that's over" } };
  const off = { status: 404, json: { error: "The bench camera is switched off: set BENCH_CAMERA=on in api/.env", off: true } };
  for (const [over, eye] of /** @type {[any, any][]} */ ([
    [{ cant: () => plain }, { kind: "cannot", words: plain }],
    [{ answers: { "GET /api/benchcam": guests } }, { kind: "guest", words: "The hub's in guest mode, so the bench camera is off until that's over." }],
    [{ answers: { "GET /api/benchcam": off } }, { kind: "off", words: E.switchedOffWords }],
    [{ cant: () => plain, answers: { "GET /api/benchcam": off } }, { kind: "off", words: E.switchedOffWords }],
    [{}, { kind: "there", words: "" }],
    [{ answers: { "GET /api/benchcam": null } }, { kind: "there", words: "" }],
  ])) {
    const { bench } = rig(over);
    await bench.begin(null);
    assert.deepEqual([bench.view().session.phase, bench.view().session.plan, bench.view().eye], ["ready", { title: "One LED", step: 2, of: 9 }, eye]);
  }
  for (const json of [{ talk: true }, { talk: true, benchCamera: false }]) {
    const known = rig({ answers: { "GET /api/system/features": { status: 200, json } } });
    await known.bench.begin(null);
    assert.deepEqual([known.bench.view().eye.kind, known.seen.asked.some((/** @type {any} */ one) => one[1].startsWith("/api/benchcam"))], ["off", false], "and nothing's asked of the bench at all: the hub leaves what's off out of its features");
  }
  const silent = rig({ answers: { "GET /api/system/features": null } });
  await silent.bench.begin(null);
  assert.equal(silent.bench.view().eye.kind, "there", "with no word on what's on, the bench is asked");
});

test("pictures are dropped, never queued: the next one waits for the worker's answer, and a worker that hangs is given up on", async () => {
  const { bench, seen } = await started(rig());
  const shoot = seen.timers.get(E.pictureEveryMs);
  for (let turn = 0; turn < 5; turn += 1) {
    shoot();
    await rest();
  }
  assert.equal(kinds(seen).filter((/** @type {string} */ kind) => kind === "picture").length, 1);
  seen.hear({ kind: "seen", now: seen.now, found: null, by: "marks", trouble: "no-board", moving: true, ms: 40 });
  shoot();
  await rest();
  assert.equal(kinds(seen).filter((/** @type {string} */ kind) => kind === "picture").length, 2);
  seen.now += E.pictureMostMs;
  seen.timers.get(1_000)();
  assert.equal(bench.view().session.phase, "stopped");
});

test("stopped while the circuit was on its way, the next start gets it", async () => {
  /** @type {(value: any) => void} */
  let land = () => {};
  const { bench, seen, answers } = await started(rig({ answers: { "GET /api/benchcam/circuit": () => new Promise((done) => (land = done)) } }));
  await rest();
  bench.stop();
  land({ status: 200, json: { mark: "m1", circuit } });
  await rest();
  answers["GET /api/benchcam/circuit"] = { status: 200, json: { mark: "m1", circuit } };
  bench.start();
  await rest();
  assert.deepEqual(seen.sent.filter((/** @type {any} */ one) => one.kind === "circuit").at(-1)?.circuit, circuit);
  assert.deepEqual(bench.view().circuit, circuit);
});

test("the worker gets the step only once the board's agreed, with the circuit, and the hub gets no picture until a TV asks for one", async () => {
  const { bench, seen, answers } = await started(rig());
  await rest();
  assert.deepEqual(seen.sent.filter((/** @type {any} */ one) => one.kind === "step").map((/** @type {any} */ one) => one.step), [null], "told there's no step to check yet");
  assert.deepEqual(seen.sent.filter((/** @type {any} */ one) => one.kind === "circuit").at(-1).circuit, circuit);
  assert.deepEqual(seen.sent.filter((/** @type {any} */ one) => one.kind === "tv").map((/** @type {any} */ one) => one.everyMs), []);
  for (let tap = 0; tap < 4; tap += 1) bench.touch({ x: tap, y: tap });
  const found = { board: "half", h: [30, 0, 0, 0, 30, 0, 0, 0, 1], lens: { h: [30, 0, 0, 0, 30, 0, 0, 0, 1], k: 0, x: 1, y: 1 }, rails: { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } }, railsSeen: { top: true, bottom: true }, missing: [], holes: 300, pitch: 30, light: true, sure: true };
  seen.hear({ kind: "seen", now: seen.now, found, by: "taps", trouble: null, moving: false, ms: 20 });
  bench.agree();
  await rest();
  assert.equal(seen.sent.filter((/** @type {any} */ one) => one.kind === "step").at(-1).step.id, "w1");
  answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, wanted: true } };
  seen.timers.get(E.postEveryMs)();
  await rest();
  assert.equal(seen.sent.at(-1).everyMs, E.shownFrameMs);
  seen.hear({ kind: "verdict", id: "w1", verdict: { kind: "ticked" } });
  await rest();
  assert.equal(seen.sounds, 1);
  assert.deepEqual(seen.posts.filter((/** @type {any} */ post) => post.verdict !== null).map((/** @type {any} */ post) => post.verdict), [{ key: 1, verdict: { kind: "ticked" } }], "sent at once, and once");
  assert.equal(bench.view().session.said.words, E.thatsIt);
});

test("a post is exactly the shape the hub takes, one at a time, and a tap that comes meanwhile goes straight after", async () => {
  const { bench, seen } = await started(rig());
  await rest();
  assert.deepEqual(Object.keys(seen.posts[0]).sort(), ["answer", "board", "camera", "rails", "session", "tapped", "trouble", "verdict"]);
  const before = seen.posts.length;
  bench.press("again");
  bench.press("wait");
  await rest();
  await rest();
  assert.deepEqual(seen.posts.slice(before).map((/** @type {any} */ post) => post.tapped?.what ?? null).filter(Boolean), ["again", "wait"]);
});

test("a tap on the picture names the hole, and a phone that can't follow a finger says to do that", async () => {
  const { bench, seen } = await started(rig());
  for (let tap = 0; tap < 4; tap += 1) bench.touch({ x: tap, y: tap });
  const lens = [30, 0, 0, 0, 30, 0, 0, 0, 1];
  seen.hear({ kind: "seen", now: seen.now, found: { board: "half", h: lens, lens: { h: lens, k: 0, x: 500, y: 500 }, rails: { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } }, railsSeen: { top: true, bottom: true }, missing: [], holes: 300, pitch: 30, light: true, sure: true }, by: "taps", trouble: null, moving: false, ms: 20 });
  bench.agree();
  const asked = seen.posts.length;
  bench.touch({ x: 4 * 30, y: 14 * 30 });
  assert.match(bench.view().session.said.words, /a5/);
  assert.equal(bench.view().session.said.tone, "good");
  bench.touch({ x: 11 * 30, y: 14 * 30 });
  assert.match(bench.view().session.said.words, /column 12, you want column 5/);
  bench.touch({ x: 11.5 * 30, y: 14 * 30 });
  assert.match(bench.view().session.said.words, /could be a1[23] or a1[23]/, "between two holes he says it could be either");
  bench.point();
  assert.equal(bench.view().pointing, E.pointingWords);
  seen.hear({ kind: "tip", ask: null, pointed: null, cannot: "tracker", why: "failed" });
  assert.deepEqual([bench.view().pointing, bench.view().session.said.words], [null, E.trackerFailedWords]);
  assert.ok(seen.posts.slice(asked).every((/** @type {any} */ post) => post.answer === null), "his own question is answered here and never sent");
});

test("a printed model's look is the picture beside its drawing, and one with no steps yet offers to work them out, only on a tap", async () => {
  /** @type {any[]} */
  const drawn = [];
  /** @type {any[]} */
  const sent = [];
  let wrote = 0;
  const pieces = {
    open: async (/** @type {string} */ id) => ({ beside: async (/** @type {any} */ _photo, /** @type {number} */ width, /** @type {number} */ height, /** @type {number} */ at, /** @type {boolean} */ holding) => (drawn.push([id, width, height, at, holding]), { size: 10 }), close: () => drawn.push("closed") }),
    write: async () => ((wrote += 1), null),
    send: async (/** @type {any} */ _jpeg, /** @type {any} */ post) => (sent.push(post.ask), { status: 202, words: "" }),
  };
  const piece = { ...step, id: "p2", step: 2, kind: "piece", mark: null, board: null };
  const { bench, seen } = rig({ pieces, answers: { "GET /api/guides": { status: 200, json: { open: { guide: "model-lamp", title: "Lamp", step: 2, of: 3, kind: "piece", board: null }, builds: [] } }, "POST /api/benchcam/seen": { status: 200, json: { ...reply, step: piece, circuit: null } } } });
  await started({ bench, seen });
  assert.deepEqual(seen.asked.find((/** @type {any} */ one) => one[1] === "/api/benchcam/start")[2], { mode: "piece" });
  bench.look("piece");
  await rest();
  bench.stop();
  assert.deepEqual([drawn, sent], [[["lamp", 1920, 1080, 2, false], "closed"], ["piece"]]);
  assert.ok(!kinds(seen).includes("look"), "and not the board's look");
  const none = { "GET /api/guides": { status: 200, json: { open: null, builds: [] } }, "POST /api/guides/open": { status: 409, json: { error: "This model has no steps yet", why: "no steps" } } };
  const off = rig({ pieces, answers: none });
  await off.bench.begin({ model: "lamp" });
  await off.bench.write();
  assert.deepEqual([off.bench.view().stepless, off.bench.view().claude, wrote], [true, false, 0], "with the photo check's switch off nothing is drawn or sent");
  const bare = rig({ pieces, answers: { ...none, "GET /api/system/features": { status: 200, json: { talk: true, circuitsPhotoCheck: true } } } });
  await bare.bench.begin({ model: "lamp" });
  assert.deepEqual([bare.bench.view().stepless, bare.bench.view().claude, wrote, bare.bench.view().session.words], [true, true, 0, "This model has no steps yet."]);
  bare.answers["POST /api/guides/open"] = { status: 201, json: { open: { guide: "model-lamp", title: "Lamp", step: 1, of: 3, kind: "piece", board: null } } };
  await bare.bench.write();
  assert.deepEqual([wrote, bare.bench.view().stepless, bare.bench.view().session.phase, bare.bench.view().piece], [1, false, "ready", true]);
  assert.equal(bare.bench.view().claude, true, "and with the switch on, the start page still knows to say what Claude is sent");
});

test("a hub that takes a request and never answers is given up on, in every request the bench camera and the circuit studio make", async () => {
  const was = globalThis.fetch;
  /** @type {any[]} */
  const waits = [];
  globalThis.fetch = /** @type {any} */ ((/** @type {string} */ path, /** @type {any} */ init) => new Promise((_done, fail) => (waits.push(path), init.signal.addEventListener("abort", () => fail(init.signal.reason)))));
  try {
    assert.deepEqual([await E.askHub("POST", "/api/benchcam/seen", {}, 20), waits], [null, ["/api/benchcam/seen"]]);
  } finally {
    globalThis.fetch = was;
  }
  for (const name of ["benchcam/api.ts", "benchcam/send-frame.ts", "benchcam/send-look.ts", "benchcam/send-photo.ts", "circuits/api.ts"]) {
    const asks = readFileSync(new URL(`./src/${name}`, import.meta.url), "utf8").split("await fetch(").slice(1);
    assert.ok(asks.length > 0, name);
    for (const ask of asks) assert.match(ask.split("\n")[0], /signal: AbortSignal\.timeout\(/, name);
  }
  assert.ok(E.askMs < 15_000, "sooner than the hub gives the phone up");
});

test("one stuck request doesn't outlive Stop: Start again gets its step", async () => {
  const stuck = () => new Promise(() => undefined);
  const { bench, seen, answers } = await started(rig());
  answers["POST /api/benchcam/seen"] = stuck;
  seen.timers.get(E.postEveryMs)();
  await rest();
  const before = seen.posts.length;
  bench.press("done");
  await rest();
  assert.equal(seen.posts.length, before, "nothing more goes out while one's on its way");
  bench.stop();
  answers["POST /api/benchcam/seen"] = { status: 200, json: reply };
  bench.start();
  await rest();
  seen.timers.get(E.postEveryMs)();
  await rest();
  assert.deepEqual([seen.posts.length > before, bench.view().session.step?.id], [true, "w1"]);
});

test("a hub that's restarted in the middle of a build has the same build opened again where he was, before the camera's told it's on", async () => {
  const gone = { status: 404, json: { error: "The bench camera isn't on.", ended: "none" } };
  const kept = [{ id: "circuit-0a1b2c3d", title: "Another", step: 3, of: 9 }, { id: "starter-one-led", title: "One LED", step: 2, of: 9 }];
  const after = async (/** @type {Record<string, any>} */ more) => {
    const { bench, seen, answers } = await started(rig());
    seen.timers.get(E.postEveryMs)();
    await rest();
    Object.assign(answers, { "POST /api/benchcam/seen": gone, "GET /api/guides": { status: 200, json: { open: null, builds: kept } }, "POST /api/guides/open": { status: 201, json: {} } }, more);
    const from = seen.asked.length;
    seen.timers.get(E.postEveryMs)();
    await rest();
    return { bench, seen, answers, asked: seen.asked.slice(from).map((/** @type {any} */ one) => [one[0], one[1], one[2]?.resume ?? null]) };
  };
  const seenPost = ["POST", "/api/benchcam/seen", null];
  const start = ["POST", "/api/benchcam/start", null];
  const listing = ["GET", "/api/guides", null];
  const one = await after({});
  assert.deepEqual(one.asked, [seenPost, listing, ["POST", "/api/guides/open", "starter-one-led"], start]);
  one.answers["POST /api/benchcam/seen"] = { status: 200, json: reply };
  one.seen.timers.get(E.postEveryMs)();
  await rest();
  assert.deepEqual([one.bench.view().session.phase, one.bench.view().session.step.id, one.seen.closed], ["running", "w1", 0], "the camera never went off");
  const other = { open: { guide: "circuit-0a1b2c3d", title: "Another", step: 1, of: 9, kind: "part", board: "half" }, builds: kept };
  assert.deepEqual((await after({ "GET /api/guides": { status: 200, json: other } })).asked, [seenPost, listing, start], "a build he's opened since is never swapped for the old one");
  assert.deepEqual((await after({ "GET /api/guides": { status: 200, json: { open: null, builds: [kept[0]] } } })).asked, [seenPost, listing, start], "and one that's finished isn't opened again");
  const quiet = await after({ "POST /api/benchcam/seen": { status: 404, json: { error: "x", ended: "quiet" } } });
  assert.deepEqual(quiet.asked, [seenPost, start], "a phone that only dropped off for a bit just joins again");
});

test("a slow way back to the hub starts one session, not one on top of another", async () => {
  const { bench, seen, answers } = await started(rig());
  /** @type {(value: any) => void} */
  let come = () => undefined;
  answers["POST /api/benchcam/seen"] = { status: 404, json: { error: "x", ended: "quiet" } };
  answers["POST /api/benchcam/start"] = () => new Promise((done) => (come = done));
  const starts = () => seen.asked.filter((/** @type {any} */ one) => one[1] === "/api/benchcam/start").length;
  const had = starts();
  for (let turn = 0; turn < 5; turn += 1) {
    seen.timers.get(E.postEveryMs)();
    await rest();
  }
  assert.equal(starts(), had + 1);
  answers["POST /api/benchcam/seen"] = { status: 200, json: reply };
  come({ status: 200, json: { session: "s2" } });
  await rest();
  seen.timers.get(E.postEveryMs)();
  await rest();
  assert.deepEqual([seen.posts.at(-1).session, bench.view().session.phase], ["s2", "running"]);
});

test("a build that's finished isn't still offered as half done, and one closed half way is offered, without the page being opened again", async () => {
  const half = { id: "starter-one-led", title: "One LED", step: 5, of: 9 };
  const rigged = rig();
  rigged.answers["GET /api/guides"].json.builds = /** @type {any} */ ([half]);
  const { bench, seen, answers } = await started(rigged);
  assert.deepEqual(bench.view().builds, [half]);
  answers["GET /api/guides"] = { status: 200, json: { open: /** @type {any} */ (null), builds: [] } };
  answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, step: { ...step, step: 9 } } };
  seen.timers.get(E.postEveryMs)();
  await rest();
  answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, step: null } };
  bench.press("done");
  await rest();
  bench.photo(false);
  await rest();
  assert.deepEqual([bench.view().session.phase, bench.view().session.plan, bench.view().builds], ["stopped", null, []]);
  const closed = await started(rig());
  closed.answers["GET /api/guides"] = { status: 200, json: { open: /** @type {any} */ (null), builds: /** @type {any} */ ([half]) } };
  closed.answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, step: null } };
  closed.seen.timers.get(E.postEveryMs)();
  await rest();
  assert.deepEqual([closed.bench.view().session.words, closed.bench.view().builds], [E.closedWords, [half]]);
  closed.answers["GET /api/guides"] = /** @type {any} */ (null);
  await closed.bench.begin(null);
  assert.deepEqual(closed.bench.view().builds, [half], "a hub that's away takes nothing off the list");
});

test("the photo goes to this build's own new entry in the log and no other", async () => {
  /** @type {any[]} */
  const took = [];
  const { bench, seen, answers } = await started(rig({ photo: async (/** @type {any} */ _picture, /** @type {string} */ guide, /** @type {string} */ title) => (took.push([guide, title]), true) }));
  answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, step: { ...step, id: "expect", kind: "words", step: 9 } } };
  seen.timers.get(E.postEveryMs)();
  await rest();
  answers["POST /api/benchcam/seen"] = { status: 200, json: { ...reply, step: null } };
  seen.now += 1_000;
  bench.press("done");
  await rest();
  assert.deepEqual([took, seen.closed], [[], 0], "asked first");
  bench.photo(true);
  await rest();
  assert.deepEqual([took, seen.closed, bench.view().session.words], [[["starter-one-led", "One LED"]], 1, E.photoDoneWords]);
  const now = Date.parse("2026-12-23T10:00:00Z");
  const entry = { id: "0a1b2c3d4e5f", kind: "build", at: "2026-12-23T09:59:58Z", title: "One LED", guide: "starter-one-led" };
  assert.equal(E.entryFor({ entries: [{ ...entry, id: "111111111111", kind: "print" }, entry] }, "starter-one-led", "One LED", now), entry.id);
  assert.equal(E.entryFor({ entries: [{ ...entry, at: "2026-12-20T09:59:58Z" }] }, "starter-one-led", "One LED", now), null, "never last week's");
  assert.equal(E.entryFor({ entries: [{ ...entry, guide: "room", title: "The room board" }] }, "starter-one-led", "One LED", now), null);
  assert.equal(E.entryFor({ entries: [{ ...entry, id: "../x" }] }, "starter-one-led", "One LED", now), null);
  assert.equal(E.entryFor(null, null, "", now), null);
});

test("a finished build's photo goes with a key of its own, so one the browser sends twice is kept once", async () => {
  const now = Date.parse("2026-12-25T10:00:00.000Z");
  const was = [globalThis.fetch, Reflect.get(globalThis, "OffscreenCanvas")];
  /** @type {(string | null)[]} */
  const keys = [];
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {RequestInit} */ init) => {
    if (init.method === "POST") keys.push(path, new Headers(init.headers).get("save-key"));
    return new Response(JSON.stringify({ entries: [{ id: "0123456789ab", kind: "build", at: new Date(now).toISOString(), title: "One LED", guide: null }] }));
  });
  Reflect.set(globalThis, "OffscreenCanvas", class {
    getContext() {
      return { drawImage: () => undefined };
    }
    async convertToBlob() {
      return new Blob(["photo"]);
    }
  });
  try {
    for (let time = 0; time < 2; time++) assert.equal(await E.sendPhoto({ width: 800, height: 600 }, null, "One LED", now), true);
  } finally {
    Reflect.set(globalThis, "fetch", was[0]);
    Reflect.set(globalThis, "OffscreenCanvas", was[1]);
  }
  assert.deepEqual([keys[0], keys[2]], ["/api/workshop-log/0123456789ab/photos", keys[0]]);
  for (const key of [keys[1], keys[3]]) assert.match(key ?? "", /^[0-9a-f]{32}$/);
  assert.notEqual(keys[1], keys[3]);
});

test("the address says what to build, and only in the shapes the hub has", () => {
  assert.deepEqual(E.wantedIn("#circuit=0a1b2c3d"), { circuit: "0a1b2c3d" });
  assert.deepEqual(E.wantedIn("#starter=one-led"), { starter: "one-led" });
  assert.deepEqual(E.wantedIn("#guide=room"), { guide: "room" });
  assert.deepEqual(E.wantedIn("#model=lamp-2"), { model: "lamp-2" });
  assert.deepEqual(E.wantedIn("#resume"), { resume: true });
  assert.deepEqual(E.wantedIn("#resume=circuit-0a1b2c3d"), { resume: "circuit-0a1b2c3d" });
  for (const odd of ["", "#", "#circuit=zz", "#circuit=0a1b2c3d&x=1", "#starter=../x", "#starter=One", "#other=1", "#guide=", `#guide=${"a".repeat(61)}`]) assert.equal(E.wantedIn(odd), null, odd);
});

test("what's already open isn't started again, something else is, and the hub away, a login gone and a lockdown are each said", async () => {
  const same = rig();
  await same.bench.begin({ starter: "one-led" });
  assert.ok(!same.seen.asked.some((/** @type {any} */ one) => one[0] === "POST"), "a reload carries on at the same step");
  const other = rig({ answers: { "POST /api/guides/open": { status: 201, json: { open: { guide: "circuit-0a1b2c3d", title: "Mine", step: 1, of: 4, kind: "part", board: "full" } } } } });
  await other.bench.begin({ circuit: "0a1b2c3d" });
  assert.deepEqual([other.bench.view().session.plan.title, other.bench.view().session.board], ["Mine", "full"]);
  for (const [answer, words, login] of /** @type {[any, string, boolean][]} */ ([[null, E.unreachableWords, false], [{ status: 401, json: null }, E.loginWords, true], [{ status: 423, json: { error: "The hub's locked down, so no walk-through is open" } }, "The hub's locked down, so no walk-through is open.", false], [{ status: 500, json: "?" }, E.oddWords, false]])) {
    const { bench } = rig({ answers: { "GET /api/guides": answer } });
    await bench.begin(null);
    assert.deepEqual([bench.view().session.phase, bench.view().session.words, bench.view().session.login], ["shut", words, login]);
  }
  const none = rig({ answers: { "GET /api/guides": { status: 200, json: { open: null, builds: [{ id: "circuit-0a1b2c3d", title: "Mine", step: 3, of: 9, at: "x" }, { id: 4 }] } } } });
  await none.bench.begin(null);
  assert.deepEqual([none.bench.view().session.phase, none.bench.view().builds], ["empty", [{ id: "circuit-0a1b2c3d", title: "Mine", step: 3, of: 9 }]]);
});

test("an answer that isn't in the hub's shape is refused whole, and words from outside are cleaned and capped", () => {
  assert.ok(E.readReply(reply));
  for (const odd of [null, {}, { ...reply, step: { ...step, kind: "dance" } }, { ...reply, step: { ...step, step: 12 } }, { ...reply, looks: null }, { ...reply, jarvis: 4 }]) assert.equal(E.readReply(odd), null);
  const long = E.readReply({ ...reply, step: { ...step, title: `Evil\u202e${"x".repeat(200)}` } });
  assert.ok(long.step.title.length <= 80 && !long.step.title.includes("\u202e"));
  assert.deepEqual(E.readMark({ holes: ["a1", "z9", "a64", 4], wire: { from: "a1", to: "b2", colour: "pink" }, part: null }), { holes: ["a1"], wire: null, part: null });
  assert.equal(E.readNeed({ kind: "sword", name: "x", look: "" }), null);
  assert.deepEqual(E.readNeed({ kind: "resistor", name: "470 ohm resistor", look: "", value: 470, bands: ["yellow", "url(x)", "brown"] }).bands, ["yellow", "brown"]);
});

test("the camera's asked for the back one at 1080p with no sound, exactly the one he picked, and starts at two times when it can zoom", () => {
  assert.deepEqual(E.benchCameraAsked(""), { audio: false, video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, facingMode: { ideal: "environment" } } });
  assert.deepEqual(E.benchCameraAsked("abc").video.deviceId, { exact: "abc" });
  assert.equal(E.benchCameraAsked("abc").audio, false);
  assert.equal(E.zoomOf({}, 1), null);
  assert.equal(E.zoomOf({ zoom: { min: 1, max: 1 } }, 1), null, "a camera that can't zoom has no slider");
  const zoom = E.zoomOf({ zoom: { min: 1, max: 20, step: 0.1 } }, 1);
  assert.deepEqual([zoom.most, E.startingZoom(zoom)], [8, 2]);
  assert.equal(E.startingZoom({ least: 0.7, most: 5, step: 0.1, now: 1 }), 2, "with a wide lens too");
  assert.equal(E.startingZoom({ least: 1, most: 1.5, step: 0.1, now: 1 }), 1.5);
});

test("back goes to where he came from", () => {
  /** @type {any[]} */
  const replaced = [];
  const view = (/** @type {string} */ search) => ({ location: { pathname: "/benchcam.html", search, hash: "#circuit=0a1b2c3d" }, history: { state: null, replaceState: (/** @type {any} */ state, /** @type {string} */ _title, /** @type {string} */ address) => replaced.push([state, address]) } });
  E.arriveBench(view("?from=studio"));
  E.arriveBench(view("?from=app"));
  E.arriveBench(view("?from=elsewhere"));
  E.arriveBench(view(""));
  assert.deepEqual(replaced, [[{ app: true, from: "studio" }, "/benchcam.html#circuit=0a1b2c3d"], [{ app: true }, "/benchcam.html#circuit=0a1b2c3d"]]);
  assert.deepEqual([{ app: true, from: "studio" }, { app: true }, null, "studio"].map(E.cameFromStudio), [true, false, false, false]);
});

test("a printed model's drawing that finishes loading after Stop is let go, and one build's drawing is never held against another's", async () => {
  /** @type {any[]} */
  const drawn = [];
  /** @type {((show: any) => void)[]} */
  const loading = [];
  const showOf = (/** @type {string} */ id) => ({ beside: async () => (drawn.push(id), { size: 10 }), close: () => drawn.push(`closed ${id}`) });
  const pieces = { open: (/** @type {string} */ id) => new Promise((done) => loading.push(() => done(showOf(id)))), write: async () => null, send: async () => ({ status: 202, words: "" }) };
  const piece = { ...step, id: "p2", step: 2, kind: "piece", mark: null, board: null };
  const opened = (/** @type {string} */ id) => ({ status: 200, json: { open: { guide: `model-${id}`, title: id, step: 2, of: 3, kind: "piece", board: null }, builds: [] } });
  const { bench, seen, answers } = rig({ pieces, answers: { "GET /api/guides": opened("lamp"), "POST /api/benchcam/seen": { status: 200, json: { ...reply, step: piece, circuit: null } } } });
  await started({ bench, seen });
  bench.look("piece");
  await rest();
  bench.stop();
  loading.shift()?.(null);
  await rest();
  assert.deepEqual(drawn, ["closed lamp"]);
  bench.start();
  await rest();
  bench.look("piece");
  await rest();
  loading.shift()?.(null);
  await rest();
  assert.deepEqual(drawn, ["closed lamp", "lamp"]);
  answers["GET /api/guides"] = opened("vase");
  await bench.begin(null);
  assert.deepEqual(drawn, ["closed lamp", "lamp", "closed lamp"]);
});
