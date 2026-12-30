// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build, transform } from "esbuild";
import { againMs, createPadReader, createSticksGate, createRobotsFrame, fadeMs, framePage, livePath, loadMost, messagesIn, movingMs, padRest, putAwayMs, sticksOf } from "./robots-frame.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const folder = mkdtempSync(join(tmpdir(), "robots-wall-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: 'export * as world from "./src/physics/world.ts"; export * as goals from "./src/robots/goals.ts"; export * as brain from "./src/robots/brain.ts"; export * as evolve from "./src/robots/evolve.ts"; export * as story from "./src/robots/wall/story.ts"; export { starters } from "./src/robots/starters.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
writeFileSync(join(folder, "wall.mjs"), built.outputFiles[0].text);
const { world, goals, brain, evolve, story, starters } = await import(pathToFileURL(join(folder, "wall.mjs")).href);
await world.ready();

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const base = starters.find((/** @type {any} */ one) => one.id === "crawler").robot;

/** @param {string} goal */
function runOf(goal) {
  const settings = { ...evolve.defaults, goal, size: 4, bodies: true };
  const aim = goals.goalOf(goal);
  const tried = (/** @type {any} */ robot) => {
    const sim = world.createSim(robot, aim.scene);
    try {
      return goals.evaluate(sim, brain.driveOf(robot), aim);
    } finally {
      sim.free();
    }
  };
  const run = evolve.generation(evolve.begin(base, settings), base, tried);
  const walks = run.nodes.map((/** @type {any} */ node) => ({ id: node.id, gen: node.gen, until: node.gen, brain: node.genome.brain, body: node.genome.body, said: "", fell: "", out: node.outcome }));
  return { run: "0000000a", going: false, gens: run.gen, from: 0, base, settings, walks };
}

/** @param {any} draw @param {any} walked @param {number} slice */
function recorded(draw, walked, slice) {
  const recorder = story.createRecorder(draw, walked, world.createSim);
  for (;;) {
    const done = recorder.run(slice);
    if (done !== null) return done;
  }
}

test("a robot replayed on the wall does exactly what it did in the run: every goal's bests are walked again a slice at a time and end on the run's own numbers", () => {
  for (const goal of ["far", "step", "push", "turn", "carry"]) {
    const draw = runOf(goal);
    assert.ok(draw.walks.length > 0);
    for (const walked of draw.walks.slice(0, 2)) {
      const done = recorded(draw, walked, 30);
      assert.equal(done.same, true, `${goal} ${walked.id}: ${JSON.stringify([done.got, walked.out])}`);
      assert.deepEqual(recorded(draw, walked, 7).data, done.data, "however it's sliced");
      assert.equal(done.frames, Math.floor(done.data.length / 7 / done.parts));
    }
  }
});

test("one that comes out differently is caught, whichever of its numbers it is", () => {
  const draw = runOf("far");
  const walked = draw.walks[0];
  assert.equal(recorded(draw, { ...walked, out: { ...walked.out, distance: walked.out.distance + 0.01 } }, 60).same, false);
  const was = { ...walked.out, fell: { t: 2.5, way: "forwards", tilt: 90 } };
  assert.equal(story.sameOutcome(was, copy(was)), true);
  for (const change of [{ side: was.side + 0.01 }, { climbed: was.climbed + 1 }, { upright: was.upright - 0.01 }, { reached: was.reached + 0.01 }, { seconds: was.seconds + 1 }, { fell: null }, { fell: { ...was.fell, t: 2.6 } }, { fell: { ...was.fell, way: "back" } }]) assert.equal(story.sameOutcome({ ...was, ...change }, was), false, JSON.stringify(change));
});

test("the pose between two moments of a recording is between them, and past the end it's the last", () => {
  const recording = { every: 4, dt: 1 / 120, frames: 2, parts: 1, seconds: 2 / 30, data: [0, 0, 0, 0, 0, 0, 10000, 100, 50, 0, 0, 7071, 0, 7071], got: { fell: null } };
  /** @type {number[]} */
  const out = [];
  story.poseAt(recording, 1 / 60, out);
  assert.deepEqual([out[0], out[1]].map(Math.round), [50, 25]);
  assert.ok(Math.abs(Math.hypot(out[3], out[4], out[5], out[6]) - 10000) < 1, "still a turn and nothing else");
  assert.ok(Math.abs(out[4] - 3827) < 5, "halfway round a quarter turn");
  story.poseAt(recording, 99, out);
  assert.deepEqual(out.map(Math.round), [100, 50, 0, 0, 7071, 0, 7071]);
  const flipped = { ...recording, data: [...recording.data.slice(0, 10), 0, -7071, 0, -7071] };
  story.poseAt(flipped, 1 / 60, out);
  assert.ok(Math.abs(Math.abs(out[4]) - 3827) < 5, "the short way round");
  assert.equal(story.lengthOf({ ...recording, seconds: 8, got: { fell: { t: 2 } } }), 2 + story.afterFall, "one that falls isn't watched lying there");
});

test("an old run walks from its first best to its last and round again; one that's going walks its newest again until a better one's found, and then that", () => {
  const draw = { from: 0, going: false, walks: ["a", "b", "c"].map((id, at) => ({ id, gen: at * 3, until: at * 3 + 2 })) };
  assert.deepEqual([null, "a", "b", "c", "gone"].map((now) => story.nextTurn(draw, now)), [{ at: 0, again: false }, { at: 1, again: false }, { at: 2, again: false }, { at: 0, again: true }, { at: 0, again: false }]);
  const going = { ...draw, going: true, from: 1 };
  assert.deepEqual([story.nextTurn(going, null), story.nextTurn(going, "c")], [{ at: 1, again: false }, { at: 2, again: true }]);
  const better = { ...going, walks: [...going.walks, { id: "d", gen: 9, until: 9 }] };
  assert.deepEqual(story.nextTurn(better, "c"), { at: 3, again: false });
  assert.deepEqual(story.turnAfter(going, better, "c", { at: 2, again: true }), { at: 3, again: false }, "a better one that arrives while the newest walks again is next");
  const thinned = { ...better, walks: [better.walks[0], better.walks[2], better.walks[3]] };
  assert.deepEqual(story.turnAfter(going, thinned, "b", { at: 2, again: false }), { at: 1, again: false }, "one waiting its turn keeps it wherever it is in the new list");
  const shorter = { ...draw, walks: [draw.walks[0]], from: 0 };
  assert.deepEqual([story.turnAfter(draw, shorter, "b", { at: 2, again: false }), story.placeIn(shorter, "b")], [{ at: 0, again: false }, -1], "and a list without it never leaves a turn past its end");
  assert.deepEqual([story.headingWords(draw.walks[1]), story.underWords(draw.walks[1], false, false, 8), story.underWords(draw.walks[2], true, false, 8), story.underWords(draw.walks[2], true, true, 8), story.underWords(draw.walks[2], true, false, 40)], ["Generation 3", "the best until generation 5", "the best it found", "the best so far", "the best until generation 8"], "one generation asked for isn't called the best it found when it went on to better");
});

test("the page takes only a walk it can read whole", () => {
  const draw = runOf("far");
  assert.equal(story.readWalk(draw)?.walks.length, draw.walks.length);
  for (const bad of [null, {}, { ...draw, base: {} }, { ...draw, settings: { ...draw.settings, goal: "fly" } }, { ...draw, walks: [] }, { ...draw, walks: Array.from({ length: story.mostWalks + 1 }, () => draw.walks[0]) }, { ...draw, going: "yes" }, { ...draw, run: 7 }]) assert.equal(story.readWalk(bad), null);
  assert.equal(story.readWalk({ ...draw, from: 99 })?.from, draw.walks.length - 1);
});

test("the framed page is the hub's own files with nothing inline, has what its script looks up, and does nothing opened by itself", () => {
  const html = read("./robots-wall.html");
  const css = read("./robots-wall.css");
  const script = read("./src/robots-wall.ts");
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  assert.deepEqual([...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(([, attributes, inner]) => [attributes.trim(), inner]), [['src="dist/robots-wall.js" defer', ""]], "a plain script, since a page in a sandbox has no origin of its own to load a module from");
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  const ids = [...script.matchAll(/"(rw-[a-z]+)"/g)].map(([, id]) => id).filter((id) => !["rw-label", "rw-best"].includes(id));
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  for (const [, name] of css.matchAll(/\.([a-zA-Z][\w-]*)/g)) if (!/^\d/.test(name)) assert.match(name, /^(rw-|woff2)/, name);
  for (const [, names] of `${html}${script}`.matchAll(/class(?:Name)?="([^"]+)"/g)) for (const name of names.split(" ")) assert.ok(css.includes(`.${name}`), name);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(script, /if \(window\.parent !== window\)/);
  assert.match(script, /event\.source !== window\.parent \|\| event\.origin !== own/, "it listens to the page that frames it and nobody else");
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|WebSocket|EventSource|localStorage|innerHTML|eval\(/, "it can reach nothing and is handed all it draws");
  const wall = JSON.parse(read("./package.json")).scripts;
  for (const name of ["postbuild", "prewatch"]) assert.match(wall[name], /esbuild src\/robots-wall\.ts --bundle --format=iife /, `${name} builds it`);
});

test("a pad's sticks read the same way whichever screen it's joined to: up is ahead, a stick at rest is nothing, and A counts once a press", () => {
  const button = (/** @type {number} */ value) => ({ pressed: value > 0.5, value });
  const pad = (/** @type {number[]} */ axes, a = 0, lt = 0, rt = 0) => ({ axes, buttons: [button(a), button(0), button(0), button(0), button(0), button(0), button(lt), button(rt)], mapping: "standard", connected: true });
  assert.deepEqual(sticksOf(pad([0.5, -1, 0.25, 0.75], 0, 0.4, 1)), [0.5, 1, 0.25, -0.75, 0.4, 1]);
  assert.deepEqual(sticksOf(pad([padRest / 2, -padRest / 2, 0, 0])), [0, 0, 0, 0, 0, 0]);
  /** @type {any[]} */
  let pads = [];
  const reader = createPadReader(() => pads);
  assert.equal(reader(), null);
  pads = [null, { ...pad([0, 0, 0, 0]), mapping: "" }];
  assert.equal(reader(), null, "one whose buttons could be anything isn't read");
  pads = [null, pad([0, 0, 0, 0], 1)];
  assert.deepEqual([reader()?.a, reader()?.a], [1, 1]);
  pads = [null, pad([0, 0, 0, 0])];
  reader();
  pads = [null, pad([0, 0, 0, 0], 1)];
  assert.equal(reader()?.a, 2);
});

test("the stream's lines are read as they come, in pieces, and a line that isn't one is passed over", () => {
  const first = messagesIn('data: {"pad":"there"}\n\n:\n\ndata: {"s":[0');
  assert.deepEqual([first.messages, first.left], [[{ pad: "there" }], 'data: {"s":[0']);
  assert.deepEqual(messagesIn(`${first.left},1,0,0,0,0],"a":0}\n\ndata: {nope\n\n`), { messages: [{ s: [0, 1, 0, 0, 0, 0], a: 0 }], left: "" });
  assert.equal(messagesIn("x".repeat(100_000)).left, "", "it never holds an endless line");
});

/** @param {{ pads?: any[], replies?: ((address: string, init: any) => Promise<any>) }} [more] */
function holder(more = {}) {
  /** @type {any[]} */
  const frames = [];
  /** @type {any[]} */
  const told = [];
  /** @type {any} */
  let hear = null;
  /** @type {{ run: () => void, at: number, id: number }[]} */
  let timers = [];
  /** @type {(() => void)[]} */
  let drawing = [];
  const clock = { at: 1000 };
  let ids = 0;
  /** @type {any[]} */
  const asked = [];
  let again = 0;
  const doc = {
    createElement: () => {
      const attributes = new Map();
      /** @type {any} */
      const made = { attributes, style: {}, dataset: {}, hidden: false, removed: false, offsetWidth: 1920, contentWindow: { postMessage: (/** @type {any} */ message, /** @type {any} */ to) => told.push([message, to]) }, setAttribute: (/** @type {string} */ name, /** @type {string} */ value) => attributes.set(name, value), getBoundingClientRect: () => ({ width: 1280 }), remove: () => (made.removed = true) };
      frames.push(made);
      return made;
    },
  };
  const parts = {
    doc,
    win: { addEventListener: (/** @type {string} */ _name, /** @type {any} */ heard) => (hear = heard), requestAnimationFrame: (/** @type {any} */ run) => (drawing.push(run), 1), cancelAnimationFrame: () => (drawing = []), devicePixelRatio: 1 },
    before: { before: () => undefined },
    fetch: async (/** @type {string} */ address, /** @type {any} */ init) => {
      asked.push([address, init]);
      if (more.replies !== undefined) return more.replies(address, init);
      return { ok: false, body: null, arrayBuffer: async () => new ArrayBuffer(1) };
    },
    pads: more.pads === undefined ? undefined : () => /** @type {any[]} */ (more.pads),
    now: () => clock.at,
    wait: (/** @type {() => void} */ run, /** @type {number} */ ms) => (timers.push({ run, at: clock.at + ms, id: ++ids }), ids),
    unwait: (/** @type {number} */ id) => (timers = timers.filter((one) => one.id !== id)),
    again: () => (again += 1),
  };
  const held = createRobotsFrame(/** @type {any} */ (parts));
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  const pass = async (/** @type {number} */ ms) => {
    clock.at += ms;
    const due = timers.filter((one) => one.at <= clock.at);
    timers = timers.filter((one) => one.at > clock.at);
    due.forEach((one) => one.run());
    await turn();
  };
  return { held, frames, told, asked, say: (/** @type {any} */ data, /** @type {any} */ source) => hear({ data, source: source ?? frames.at(-1).contentWindow }), pass, turn, draw: () => drawing.splice(0).forEach((run) => run()), again: () => again };
}

const walkDraw = { look: "walk", run: "a" };
const driveDraw = { look: "drive", key: "0000000a" };

test("the robots are drawn in a frame with no origin, no camera, no microphone and no name of its own, made only when they're wanted and put away a while after", async () => {
  const rig = holder();
  assert.equal(rig.frames.length, 0);
  assert.equal(rig.held.show(walkDraw, 1), "loading");
  const [frame] = rig.frames;
  assert.deepEqual([frame.src, frame.attributes.get("sandbox"), frame.attributes.get("aria-hidden"), frame.tabIndex], [framePage, "allow-scripts", "true", -1], "never allow-same-origin: it would be the hub itself");
  for (const name of ["camera", "microphone", "gamepad", "geolocation"]) assert.match(frame.attributes.get("allow"), new RegExp(`${name} 'none'`));
  assert.equal(frame.style.pointerEvents, "none");
  assert.deepEqual([rig.told, frame.style.opacity], [[], "0"], "nothing's sent to a page that isn't up yet");
  rig.say({ kind: "ready" });
  assert.deepEqual(rig.told.map(([message]) => message), [{ kind: "size", scale: 0.67 }, { kind: "show", draw: walkDraw }]);
  assert.deepEqual([rig.held.show(walkDraw, 0.5), frame.style.opacity, rig.told.length, rig.again()], ["ready", "0.5", 2, 1], "the same thing isn't sent again");
  await rig.turn();
  assert.deepEqual(rig.asked.map(([address]) => address), ["fonts/chakra-petch-latin-600-normal.woff2", "fonts/chakra-petch-latin-700-normal.woff2"], "it can't fetch its own, so the wall hands it the hub's");
  rig.held.left();
  assert.match(frame.style.transition, new RegExp(`${fadeMs}ms`));
  await rig.pass(fadeMs + 40);
  assert.deepEqual([frame.hidden, rig.told.at(-1)[0], frame.removed], [true, { kind: "rest" }, false]);
  await rig.pass(putAwayMs);
  assert.equal(frame.removed, true);
  rig.held.show(walkDraw, 1);
  assert.equal(rig.frames.length, 2, "and made afresh next time");
});

test("where the Nunchuk has turned it is posted to the frame once it's up, and once for each new pose", () => {
  const rig = holder();
  rig.held.show(walkDraw, 1);
  rig.held.turn({ yaw: 1, pitch: 0, zoom: 1 }, false);
  assert.deepEqual(rig.told, []);
  rig.say({ kind: "ready" });
  assert.deepEqual(rig.told.at(-1)[0], { kind: "turn", yaw: 1, pitch: 0, zoom: 1, still: false });
  const sent = rig.told.length;
  rig.held.turn({ yaw: 1, pitch: 0, zoom: 1 }, false);
  assert.equal(rig.told.length, sent);
  rig.held.turn({ yaw: 1, pitch: 0, zoom: 1 }, true);
  assert.equal(rig.told.at(-1)[0].still, true, "low power goes straight there");
});

test("a long pause between frames isn't taken for slow drawing", () => {
  const page = readFileSync(new URL("./src/robots-wall.ts", import.meta.url), "utf8");
  assert.match(page, /const real = last === 0 \? 16 : now - last;\s*const gap = Math\.min\(250, real\);/);
  assert.match(page, /judge\(now, real\);/);
  assert.match(page, /if \(gap > 400 \|\| document\.hidden\) judged = /);
});

test("how slow it is getting going never costs the picture its detail: only frames from after it's settled are judged", async () => {
  const page = readFileSync(new URL("./src/robots-wall.ts", import.meta.url), "utf8");
  const from = page.indexOf("function judge(");
  const { code } = await transform(page.slice(from, page.indexOf("\n}\n", from) + 2), { loader: "ts" });
  const [settle] = /** @type {RegExpMatchArray} */ (page.match(/settleMs = [\d_]+/));
  const [most] = /** @type {RegExpMatchArray} */ (page.match(/judgeMs = [\d_]+/));
  const [slow] = /** @type {RegExpMatchArray} */ (page.match(/slowMs = [\d_]+/));
  const left = (/** @type {(at: number) => number} */ gapAt) => new Function("gapAt", `const ${settle}, ${most}, ${slow}, paceMs = 1e9, document = { hidden: false }, started = 0, tell = () => {}; let stage = null, detail = 2, judged = { since: 0, frames: 0 }, paced = { since: 0, frames: 0 }; ${code}; for (let at = 0; at < 6000; ) { const gap = gapAt(at); at += gap; judge(at, gap); } return detail;`)(gapAt);
  assert.equal(left((at) => (at < 2000 ? 200 : 16)), 2);
  assert.equal(left(() => 16), 2);
  assert.ok(left(() => 40) < 2, "one that stays slow still loses some");
});

test("a drive isn't followed until the frame can hear it, so what the hub says first, that no controller's connected, is never lost", async () => {
  const rig = holder({ replies: async (address) => (address === livePath ? { ok: true, body: new ReadableStream({ start: (control) => control.enqueue(new TextEncoder().encode('data: {"pad":"none"}\n\n')) }) } : { ok: false }) });
  rig.held.show(driveDraw, 1);
  await rig.turn();
  assert.equal(rig.asked.length, 0, "it's still loading");
  rig.say({ kind: "ready" });
  await rig.turn();
  await rig.turn();
  const kinds = rig.told.map(([one]) => (one.kind === "live" ? one.message : one.kind));
  assert.deepEqual([kinds.indexOf("show") < kinds.findIndex((one) => one.pad === "none"), kinds.some((one) => one.pad === "none")], [true, true], JSON.stringify(kinds));
});

test("a frame that never gets going is given up on, so the wall draws what it can and says why, and one that's only slow still comes", async () => {
  const rig = holder();
  rig.held.show(walkDraw, 1);
  await rig.pass(loadMost - 1);
  assert.equal(rig.held.state(), "loading");
  await rig.pass(1);
  assert.deepEqual([rig.held.state(), rig.frames[0].hidden, rig.again()], ["cant", true, 1]);
  rig.say({ kind: "ready" });
  assert.deepEqual([rig.held.show(walkDraw, 1), rig.frames[0].hidden], ["ready", false]);
  const quick = holder();
  quick.held.show(walkDraw, 1);
  quick.say({ kind: "ready" });
  await quick.pass(loadMost * 2);
  assert.equal(quick.held.state(), "ready");
});

test("a picture that's fading out never brings its robots back or swaps them in again, and the same one opened again comes back", async () => {
  const rig = holder();
  rig.held.show(walkDraw, 1);
  rig.say({ kind: "ready" });
  const [frame] = rig.frames;
  const shows = () => rig.told.filter(([one]) => one.kind === "show").map(([one]) => one.draw);
  rig.held.left();
  for (const a of [0.8, 0.4, 0.05]) rig.held.show(walkDraw, a);
  await rig.pass(fadeMs + 40);
  rig.held.show(walkDraw, 0.02);
  assert.deepEqual([frame.hidden, shows().length], [true, 1], "the wall's own change is longer than the frame's fade");
  for (const a of [0.01, 0.3, 1]) rig.held.show(walkDraw, a);
  assert.deepEqual([frame.hidden, frame.style.opacity, shows().length], [false, "1", 2]);
  for (const [old, next] of [[0.4, 0.1], [0.2, 0.3], [0.05, 0.6]]) {
    rig.held.show(walkDraw, old);
    rig.held.show(driveDraw, next);
  }
  rig.held.show(driveDraw, 1);
  assert.deepEqual(shows().slice(2), [driveDraw], "one takes over from the other once, however long both are drawn");
  assert.deepEqual([rig.held.driving(), frame.style.opacity], [true, "1"]);
});

test("only the frame's own page is listened to, and a screen that can't draw it says so once and stops asking", () => {
  const rig = holder();
  rig.held.show(walkDraw, 1);
  rig.say({ kind: "ready" }, {});
  assert.equal(rig.held.state(), "loading", "another window's word is nothing");
  rig.say({ kind: "cant", why: "start" });
  assert.deepEqual([rig.held.state(), rig.frames[0].hidden, rig.held.show(walkDraw, 1), rig.frames.length], ["cant", true, "cant", 1]);
  rig.say({ kind: "pace", fps: 41.5, detail: 2 });
  assert.deepEqual(rig.held.pace(), { fps: "41.5", detail: "2" });
});

test("the sticks are followed only while a robot's being driven: a walk opens nothing, leaving cuts it at once, and one that drops is asked for again", async () => {
  const words = new TextEncoder();
  /** @type {any[]} */
  const open = [];
  const rig = holder({
    replies: async (address, init) => {
      if (address !== livePath) return { ok: false };
      const one = { cut: false, /** @type {any} */ send: null };
      open.push(one);
      const body = new ReadableStream({ start: (control) => (one.send = control) });
      init.signal.addEventListener("abort", () => ((one.cut = true), one.send.error(new Error("cut"))));
      return { ok: true, body };
    },
  });
  rig.held.show(walkDraw, 1);
  rig.say({ kind: "ready" });
  await rig.turn();
  assert.deepEqual([rig.asked.some(([address]) => address === livePath), rig.held.driving()], [false, false]);
  rig.held.show(driveDraw, 1);
  await rig.turn();
  assert.deepEqual([open.length, rig.held.driving()], [1, true]);
  assert.deepEqual([rig.asked.at(-1)[0], rig.asked.at(-1)[1].cache], [livePath, "no-store"]);
  open[0].send.enqueue(words.encode('data: {"s":[0,1,0,0,0,0],"a":0}\n\n'));
  await rig.turn();
  assert.deepEqual(rig.told.at(-1), [{ kind: "live", message: { s: [0, 1, 0, 0, 0, 0], a: 0 } }, "*"]);
  open[0].send.close();
  await rig.turn();
  await rig.pass(againMs);
  assert.equal(open.length, 2, "the wall joins again by itself");
  rig.held.left();
  await rig.turn();
  assert.deepEqual([open[1].cut, rig.held.driving()], [true, false], "gone the moment the page is left, not when it's faded");
  await rig.pass(60_000);
  assert.equal(open.length, 2);
});

test("a pad joined to the screen that's showing it drives too, without its sticks leaving the browser, and says no more to the hub than that it's moving", async () => {
  /** @type {any[]} */
  const pads = [null];
  const rig = holder({ pads, replies: async (address, init) => (address.startsWith(livePath) ? { ok: true, body: new ReadableStream({ start: (control) => init.signal.addEventListener("abort", () => control.error(new Error("cut"))) }) } : { ok: false }) });
  rig.held.show(driveDraw, 1);
  rig.say({ kind: "ready" });
  await rig.turn();
  rig.draw();
  assert.equal(rig.told.some(([one]) => one.kind === "live"), false);
  pads[0] = { axes: [0, -1, 0, 0], buttons: [{ pressed: false, value: 0 }], mapping: "standard", connected: true };
  rig.draw();
  assert.deepEqual(rig.told.at(-1)[0], { kind: "live", message: { s: [0, 1, 0, 0, 0, 0], a: 0, own: true } });
  const lives = () => rig.asked.filter(([address]) => address.startsWith(livePath));
  await rig.turn();
  assert.deepEqual(lives().map(([address, init]) => [address, init.body]), [[livePath, undefined], [`${livePath}?moving=yes`, undefined]], "said the moment it moves, and nothing about where the stick is goes anywhere");
  await rig.pass(movingMs - 1);
  rig.draw();
  await rig.pass(1);
  await rig.turn();
  assert.deepEqual(lives().map(([address]) => address), [livePath, `${livePath}?moving=yes`, `${livePath}?moving=yes`]);
  pads[0].axes = [0, 0, 0, 0];
  rig.draw();
  await rig.pass(movingMs);
  await rig.pass(movingMs * 3);
  assert.equal(lives().length, 3, "still, it asks for nothing");
  pads[0].axes = [0, -1, 0, 0];
  rig.draw();
  await rig.turn();
  assert.equal(lives().length, 4, "and moved again after a long rest, it says so again");
});

test("while the wall's menu is open over a drive the robot stands still, and an A that chose something there never reaches it afterwards", () => {
  let busy = false;
  const gate = createSticksGate(() => busy);
  const push = [0, 1, 0, 0, 0, 0];
  const still = [0, 0, 0, 0, 0, 0];
  assert.deepEqual(gate({ pad: "there" }), { pad: "there" });
  assert.deepEqual(gate({ s: push, a: 4 }), { s: push, a: 4 });
  busy = true;
  assert.deepEqual([gate({ s: push, a: 4 }), gate({ s: push, a: 5 }), gate({ s: push, a: 6 })], [{ s: still, a: 4 }, { s: still, a: 4 }, { s: still, a: 4 }]);
  assert.deepEqual(gate({ s: push, a: 9, own: true }), { s: still, a: 9, own: true }, "a pad on this screen is counted by itself");
  busy = false;
  assert.deepEqual([gate({ s: push, a: 6 }), gate({ s: push, a: 7 })], [{ s: push, a: 4 }, { s: push, a: 5 }]);
  assert.deepEqual(gate({ s: push, a: 0 }), { s: push, a: 0 }, "a pad service that started again counts from nothing");
});

test("a pad that's only plugged in isn't said to be moving, and its first press of A still counts", async () => {
  const pads = [{ axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: 0 }], mapping: "standard", connected: true }];
  const rig = holder({ pads, replies: async (address, init) => (address.startsWith(livePath) ? { ok: true, body: new ReadableStream({ start: (control) => init.signal.addEventListener("abort", () => control.error(new Error("cut"))) }) } : { ok: false }) });
  rig.held.show(driveDraw, 1);
  rig.say({ kind: "ready" });
  await rig.turn();
  const lives = () => rig.asked.filter(([address]) => address.startsWith(livePath)).map(([address]) => address);
  const heard = () => rig.told.filter(([one]) => one.kind === "live").map(([one]) => one.message);
  rig.draw();
  rig.draw();
  await rig.turn();
  assert.deepEqual(heard(), [{ s: [0, 0, 0, 0, 0, 0], a: 0, own: true }], "the frame's told once that it's there, and what its presses count from");
  await rig.pass(movingMs);
  assert.deepEqual(lives(), [livePath]);
  pads[0].buttons[0] = { pressed: true, value: 1 };
  rig.draw();
  await rig.turn();
  assert.deepEqual([heard().at(-1).a, lives()], [1, [livePath, `${livePath}?moving=yes`]]);
});

test("a stream that was working and is cut off is joined again in a second, however many times that's happened, and one that never works is asked for less and less", async () => {
  let works = true;
  /** @type {any[]} */
  const open = [];
  const rig = holder({ replies: async (address) => (address === livePath ? { ok: works, body: new ReadableStream({ start: (control) => void open.push(control) }) } : { ok: false }) });
  rig.held.show(driveDraw, 1);
  rig.say({ kind: "ready" });
  await rig.turn();
  for (let drop = 1; drop < 5; drop += 1) {
    assert.equal(open.length, drop);
    open.at(-1).enqueue(new TextEncoder().encode('data: {"pad":"there"}\n\n'));
    await rig.turn();
    open.at(-1).error(new Error("gone"));
    await rig.turn();
    works = drop < 4;
    await rig.pass(againMs);
  }
  assert.equal(open.length, 5);
  await rig.pass(againMs);
  assert.equal(open.length, 5, "the second wait is longer");
  await rig.pass(againMs);
  assert.equal(open.length, 6);
});
