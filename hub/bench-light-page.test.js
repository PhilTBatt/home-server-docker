// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { settled, sectionsOn } from "./sections.js";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("bench-light.html");
const css = read("bench-light.css");
const own = ["src/bench-light.tsx", ...["api.ts", "camera-flow.ts", "paint.ts", "screen-loop.ts"].map((name) => `src/benchlight/${name}`), ...readdirSync(new URL("src/benchlight/ui/", here)).map((name) => `src/benchlight/ui/${name}`)];

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function bundled(contents) {
  const built = await build({ stdin: { contents, resolveDir: new URL("./src/benchlight/", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here.pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}
const P = await bundled('export * from "./api.ts"; export * from "./camera-flow.ts"; export * from "./paint.ts"; export * from "./screen-loop.ts"; export * from "./ui/flow-panel.tsx"; export { LightWords, readyWords, goneWords } from "./ui/light-side.tsx"; export { Choice, roleIn } from "./ui/light-page.tsx";');

/**
 * @param {any} node
 * @returns {string}
 */
function wordsIn(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(wordsIn).join("");
  if (typeof node.type === "function") return wordsIn(node.type(node.props));
  return wordsIn(node.props?.children);
}
/**
 * @param {any} node
 * @returns {string[]}
 */
function buttons(node) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (typeof node.type === "function") return buttons(node.type(node.props));
  return node.type === "button" ? [wordsIn(node)] : buttons(node.props?.children);
}

const settle = async () => {
  for (let i = 0; i < 60; i += 1) await Promise.resolve();
};
const spot = { width: 1920, height: 1080, nth: 1 };

test("the page loads only the hub's own files, with no inline script or style, and has a way back if it isn't built", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:|<!--/i);
  assert.deepEqual([...html.matchAll(/<script\b([^>]*)>/g)].map(([, one]) => one.trim()), ['type="module" src="dist/bench-light.js"']);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.match(html, /<a href="\/#workshop">Back to the app<\/a>/);
  for (const [, id] of read("src/bench-light.tsx").matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(read("src/bench-light.tsx"), /\ndropSecondTaps\(document\);\n[^]*render\(/);
  for (const name of own) assert.doesNotMatch(read(name), /(^|[^:"'`\\])\/\/(?!\/)|\/\*|console\.|https?:\/\//m, name);
});

test("every class of its own starts bl-, has a style, and what he taps is at least 44 px tall", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  for (const [, selector] of rules) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^bl-/);
  const styles = css + read("benchcam.css") + read("circuits.css");
  const used = new Set(own.flatMap((name) => [...read(name).matchAll(/class=(?:"([^"]+)"|\{`([^`]+)`\})/g)].flatMap(([, plain, made]) => (plain ?? made.replace(/\$\{[^}]*\}/g, " ")).split(/\s+/))).filter((name) => /^[a-z]+-[a-z-]*[a-z]$/.test(name)));
  for (const name of used) assert.ok(styles.includes(`.${name}`), `${name} has a style`);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(read("style.css").includes(`${variable}:`), variable);
  for (const [, height] of css.matchAll(/min-height: (\d+)px/g)) assert.ok(Number(height) >= 44);
  for (const name of own) for (const [tag] of read(name).matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="button"/, name);
});

test("its tile is there only while the bench camera is on, and a link to it otherwise lands on the Workshop", () => {
  const ids = (/** @type {any} */ on) => sectionsOn(on).map((one) => one.id);
  assert.deepEqual([ids({}).includes("benchlight"), ids({ benchCamera: false }).includes("benchlight"), ids({ benchCamera: true }).includes("benchlight")], [false, false, true]);
  assert.equal(ids({ benchCamera: true }).indexOf("benchlight"), ids({ benchCamera: true }).indexOf("benchcam") + 1);
  assert.deepEqual(settled({ page: "benchlight", view: null }, {}), { page: "workshop", view: null });
});

test("the phone's asks go to the hub in the shape it wants, and odd answers and refusals become words", async () => {
  /** @type {any[]} */
  const asks = [];
  /** @type {any} */
  let answer = { status: 200, json: { seq: 7, screen: spot } };
  const hub = P.createLightHub(async (/** @type {any[]} */ ...one) => {
    asks.push(one);
    return answer;
  });
  assert.deepEqual(await hub.show({ kind: "dark" }), { ok: true, seq: 7, screen: spot });
  assert.deepEqual(asks.at(-1), ["POST", "/api/benchlight/show", { show: { kind: "dark" } }]);
  answer = { status: 200, json: { shown: true, screen: null } };
  assert.deepEqual(await hub.shown(7), { ok: true, shown: true, screen: null });
  assert.deepEqual(asks.at(-1), ["POST", "/api/benchlight/shown", { seq: 7 }]);
  answer = { status: 200, json: { shown: "yes", screen: { width: "1", height: 2 } } };
  assert.deepEqual(await hub.shown(7), { ok: true, shown: false, screen: null });
  answer = { status: 200, json: { seq: "7" } };
  assert.equal((await hub.show({ kind: "dark" })).ok, false);
  answer = null;
  assert.deepEqual(await hub.show({ kind: "dark" }), { ok: false, words: P.cantReachWords, login: false });
  answer = { status: 401, json: {} };
  assert.deepEqual(await hub.show({ kind: "dark" }), { ok: false, words: P.loggedOutWords, login: true });
  answer = { status: 409, json: { error: "Guest mode's on" } };
  assert.equal((await hub.show({ kind: "dark" })).words, "Guest mode's on.");
  answer = { status: 404, json: { error: "x" } };
  assert.equal((await hub.show({ kind: "dark" })).words, P.lightOffWords);
});

test("a screen draws only what's in the agreed shape", () => {
  const three = [{ x: 0, y: 0 }, { x: 1.5, y: -0.5 }, { x: 0.2, y: 1 }];
  for (const good of [{ kind: "ready" }, { kind: "dark" }, { kind: "dot", x: 0, y: 1, r: 0.2 }, { kind: "ring", points: three }]) assert.deepEqual(P.readShow(good), good);
  for (const bad of [null, "dark", { kind: "word" }, { kind: "dot", x: 1.1, y: 0, r: 0.1 }, { kind: "dot", x: 0, y: 0, r: 0.3 }, { kind: "dot", x: NaN, y: 0, r: 0.1 }, { kind: "ring", points: three.slice(1) }, { kind: "ring", points: [...three, { x: 2, y: 0 }] }, { kind: "ring", points: Array(65).fill(three[0]) }]) assert.equal(P.readShow(bad), null);
});

test("the screen's long poll posts its id, size and what it has painted, and stops when told", async (t) => {
  /** @type {any[]} */
  const asks = [];
  /** @type {any} */
  let answer = { ok: true, status: 200, json: async () => ({ seq: 4, show: { kind: "dark" } }) };
  t.mock.method(globalThis, "fetch", async (/** @type {string} */ path, /** @type {any} */ init) => {
    asks.push([path, init.method, JSON.parse(init.body), init.signal]);
    if (answer === null) throw new Error("gone");
    return answer;
  });
  const stop = new AbortController();
  assert.deepEqual(await P.askScreen("abcd1234", spot, 3, stop.signal), { kind: "show", seq: 4, show: { kind: "dark" } });
  assert.deepEqual(asks[0].slice(0, 3), ["/api/benchlight/screen", "POST", { id: "abcd1234", width: 1920, height: 1080, seen: 3 }]);
  answer = { ok: true, status: 200, json: async () => ({ gone: true }) };
  assert.deepEqual(await P.askScreen("abcd1234", spot, 3, stop.signal), { kind: "gone" });
  answer = null;
  stop.abort();
  assert.equal((await P.askScreen("abcd1234", spot, 3, stop.signal)).kind, "trouble");
  assert.equal(asks.at(-1)[3].aborted, true);
});

/** @param {any[]} answers */
function screenRig(answers) {
  /** @type {any[]} */
  const asks = [];
  /** @type {any[]} */
  const painted = [];
  /** @type {(() => void)[]} */
  const paints = [];
  /** @type {number[]} */
  const waits = [];
  let ids = 0;
  const loop = P.createScreenLoop({
    ask: async (/** @type {string} */ id, /** @type {any} */ size, /** @type {number} */ seen) => {
      asks.push({ id, size, seen });
      return answers.length > 0 ? answers.shift() : new Promise(() => undefined);
    },
    size: () => spot,
    newId: () => `screen-${(ids += 1)}`,
    paint: (/** @type {any} */ state) => {
      painted.push(state);
      return new Promise((done) => paints.push(() => done(undefined)));
    },
    wait: async (/** @type {number} */ ms) => void waits.push(ms),
  });
  const paint = async () => {
    paints.shift()?.();
    await settle();
  };
  return { loop, asks, painted, waits, paint };
}

test("the screen says it has painted a light only once it's on the glass", async () => {
  const dot = { kind: "dot", x: 0.5, y: 0.5, r: 0.02 };
  const rig = screenRig([{ kind: "show", seq: 41, show: dot }]);
  rig.loop.start();
  await settle();
  assert.deepEqual([rig.asks.length, rig.painted], [0, [{ kind: "showing", show: { kind: "ready" } }]]);
  await rig.paint();
  assert.deepEqual(rig.painted.at(-1), { kind: "showing", show: dot });
  assert.deepEqual(rig.asks.map((one) => one.seen), [0], "nothing's said while the paint is still waiting");
  await rig.paint();
  assert.deepEqual(rig.asks.map((one) => one.seen), [0, 41]);
  assert.match(read("src/benchlight/ui/light-side.tsx"), /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => done\(\)\)\)/, "two frames");
});

test("losing the hub takes the light down for words, waits longer each time, and asks afresh", async () => {
  const lost = { kind: "trouble", words: "Can't reach the hub.", login: false };
  const rig = screenRig([{ kind: "show", seq: 5, show: { kind: "dot", x: 0, y: 0, r: 0.1 } }, lost, lost, lost]);
  rig.loop.start();
  await settle();
  for (let i = 0; i < 6; i += 1) await rig.paint();
  assert.deepEqual(rig.painted.map((one) => (one.kind === "showing" ? one.show.kind : one.kind)), ["ready", "dot", "lost", "lost", "lost"]);
  assert.deepEqual(rig.asks.map((one) => one.seen), [0, 5, 0, 0, 0]);
  assert.deepEqual(rig.waits, [1000, 2000, 4000]);
  assert.equal(P.waitAfter(30), P.mostWaitMs);
});

test("a screen that's been taken over stops asking, and taking it back or a new size starts with a new id", async () => {
  const rig = screenRig([{ kind: "gone" }]);
  rig.loop.start();
  await settle();
  await rig.paint();
  await rig.paint();
  assert.deepEqual([rig.painted.at(-1), rig.asks.length], [{ kind: "gone" }, 1]);
  rig.loop.start();
  await settle();
  await rig.paint();
  assert.deepEqual(rig.asks.map((one) => [one.id, one.seen]), [["screen-1", 0], ["screen-2", 0]]);
  assert.match(read("src/benchlight/ui/light-side.tsx"), /addEventListener\("resize", resized\)/);
  rig.loop.stop();
});

test("a dot is a round white one sized by the screen's height, a ring is a closed green line, and dark is only black", () => {
  const drawn = (/** @type {any} */ show) => {
    /** @type {any[]} */
    const calls = [];
    const pen = new Proxy({}, { get: (_, name) => (/** @type {any[]} */ ...given) => calls.push([name, ...given]), set: (_, name, value) => calls.push([name, value]) > 0 });
    P.paintShow(pen, 2000, 1000, show);
    return calls;
  };
  const black = [["fillStyle", "#000000"], ["fillRect", 0, 0, 2000, 1000]];
  assert.deepEqual([drawn({ kind: "dark" }), drawn({ kind: "ready" })], [black, black]);
  assert.deepEqual(drawn({ kind: "dot", x: 0.5, y: 0.25, r: 0.02 }).slice(2), [["fillStyle", "#ffffff"], ["beginPath"], ["arc", 1000, 250, 20, 0, 2 * Math.PI], ["fill"]]);
  const ring = drawn({ kind: "ring", points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] });
  assert.deepEqual(ring.filter(([name]) => ["lineWidth", "strokeStyle", "moveTo", "lineTo", "closePath", "stroke"].includes(name)), [["strokeStyle", P.ringColour], ["lineWidth", 8], ["moveTo", 0, 0], ["lineTo", 2000, 0], ["lineTo", 2000, 1000], ["closePath"], ["stroke"]]);
  const small = drawn({ kind: "ring", points: [{ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.5 }, { x: 0.505, y: 0.51 }] });
  assert.deepEqual(small.find(([name]) => name === "lineWidth"), ["lineWidth", 2], "a small ring is thinner, so the hole still shows in its middle");
});

test("no word or button is on the light's screen while it's dark or lit", () => {
  const nothing = () => undefined;
  const words = (/** @type {any} */ state) => P.LightWords({ state, full: false, onFull: nothing, onTake: nothing, onLeave: nothing });
  for (const kind of ["dark", "dot", "ring"]) assert.equal(words({ kind: "showing", show: { kind } }), null);
  assert.ok(wordsIn(words({ kind: "showing", show: { kind: "ready" } })).includes(P.readyWords));
  assert.deepEqual(buttons(words({ kind: "gone" })), ["Use this screen instead", "Full screen", "Back"]);
  assert.match(wordsIn(words({ kind: "lost", words: "Can't reach the hub.", login: false })), /Can't reach the hub\. Still trying\./);
});

test("it opens on the choice of camera or light", () => {
  assert.deepEqual(buttons(P.Choice({ onPick: () => undefined })), ["This is the cameraYour phone", "This is the lightA laptop screen, or a projector"]);
  assert.deepEqual([P.roleIn(""), P.roleIn("#light"), P.roleIn("#camera"), P.roleIn("#else")], [null, "light", "camera", null]);
});

const foundAt = (/** @type {number} */ x) => ({ board: "half", h: [10, 0, x, 0, 10, 100, 0, 0, 1], pitch: 10, missing: ["a1"] });

/** @param {Record<string, any>} [over] */
function flowRig(over = {}) {
  const state = {
    screen: /** @type {any} */ (spot),
    painted: true,
    picture: /** @type {any} */ ({ grey: new Uint8Array(1), width: 1280, height: 720 }),
    found: /** @type {any} */ (foundAt(100)),
    follow: /** @type {any} */ (foundAt(100)),
    bench: /** @type {any} */ ({ ok: true, bench: "bench" }),
    board: /** @type {any} */ ({ ok: true, light: "light" }),
    check: /** @type {any} */ ({ ok: true, off: 0.2 }),
    hold: /** @type {Promise<void> | null} */ (null),
    ...over,
  };
  /** @type {any[]} */
  const shows = [];
  /** @type {any[]} */
  const finds = [];
  /** @type {number[]} */
  const settles = [];
  let left = 0;
  /** @type {number[]} */
  const asked = [];
  const flow = P.createCameraFlow({
    hub: {
      show: async (/** @type {any} */ show) => {
        shows.push(show);
        if (state.hold !== null) await state.hold;
        return { ok: true, seq: shows.length, screen: state.screen };
      },
      shown: async (/** @type {number} */ seq) => {
        asked.push(seq);
        return state.refused ?? { ok: true, shown: state.painted, screen: state.screen };
      },
    },
    sums: {
      lineUpBench: async (/** @type {any} */ deps) => {
        deps.tell(1, 9);
        await deps.show({ kind: "dot", x: 0, y: 0, r: 0.1 });
        await deps.picture();
        return state.bench;
      },
      lineUpBoard: async () => state.board,
      checkHole: async () => state.check,
      benchDot: (/** @type {any} */ _bench, /** @type {any} */ _screen, /** @type {any} */ at) => (at.x > 1000 ? null : { kind: "dot", x: at.x / 1280, y: 0.5, r: 0.01 }),
      holeRing: (/** @type {any} */ _light, /** @type {any} */ _screen, /** @type {any} */ _found, /** @type {string} */ hole) => ({ kind: "ring", hole }),
    },
    why: { few: "Too few dots." },
    find: (/** @type {any} */ _picture, /** @type {any} */ taps, /** @type {string} */ board) => {
      finds.push([taps, board]);
      return state.found;
    },
    follow: () => state.follow,
    picture: async (/** @type {number} */ ms) => {
      settles.push(ms);
      return state.picture;
    },
    breathe: async () => undefined,
    leaveReady: () => void (left += 1),
    random: () => 0,
    changed: () => undefined,
  });
  const toHole = async () => {
    flow.live();
    await settle();
    await flow.lineUp();
    await flow.corners();
    for (const at of [1, 2, 3, 4]) await flow.touch({ x: at, y: at });
    await flow.lineBoard();
  };
  return { flow, state, shows, asked, finds, settles, left: () => left, toHole };
}

test("the way through: line up, tap for a dot, four corners named by the board, then holes and a score out of ten", async () => {
  const rig = flowRig();
  rig.flow.live();
  await settle();
  assert.deepEqual([rig.flow.view().step, rig.flow.view().screen, rig.shows], ["line", spot, [{ kind: "ready" }]]);
  await rig.flow.lineUp();
  assert.deepEqual([rig.flow.view().step, rig.shows.at(-1)], ["tap", { kind: "dark" }]);
  await rig.flow.touch({ x: 640, y: 9 });
  assert.deepEqual([rig.shows.at(-1), rig.flow.view().lit], [{ kind: "dot", x: 0.5, y: 0.5, r: 0.01 }, { x: 640, y: 9 }]);
  await rig.flow.touch({ x: 1200, y: 9 });
  assert.deepEqual([rig.flow.view().trouble, rig.flow.view().lit], [P.outsideWords, null]);
  await rig.flow.corners();
  rig.flow.pickBoard("full");
  for (const at of [1, 2, 3, 4]) await rig.flow.touch({ x: at, y: at });
  assert.deepEqual(rig.finds, [[{ j1: { x: 1, y: 1 }, j63: { x: 2, y: 2 }, a63: { x: 3, y: 3 }, a1: { x: 4, y: 4 } }, "full"]]);
  assert.equal(rig.flow.view().step, "confirm");
  await rig.flow.lineBoard();
  assert.equal(rig.flow.view().step, "hole");
  await rig.flow.next();
  assert.deepEqual([rig.flow.view().hole, rig.flow.view().off, rig.shows.at(-1)], ["a2", 0.2, { kind: "ring", hole: "a2" }], "a1 is missing, so it's never asked for");
  for (let i = 0; i < 10; i += 1) await rig.flow.judge(i !== 3);
  const { score } = rig.flow.view();
  assert.equal(new Set(score.map((/** @type {any} */ one) => one.hole)).size, 10, "no hole twice");
  assert.deepEqual(rig.shows.at(-1), { kind: "dark" });
  assert.match(P.scoreText(score), /^Bench light: 9 out of 10 on the right hole\. a2 yes \(camera: 0\.2 out\), /);
  await rig.flow.judge(true);
  assert.equal(rig.flow.view().score.length, 10);
});

test("no screen, a light that never shows and a line-up that fails each say so and leave a way to try again", async () => {
  const act = { again: () => undefined, onStart: () => undefined };
  const none = flowRig({ screen: null });
  none.flow.live();
  await settle();
  await none.flow.lineUp();
  assert.equal(none.flow.view().trouble, P.noScreenWords);
  const unseen = flowRig({ painted: false, bench: { ok: false, why: "few" } });
  unseen.flow.live();
  await settle();
  await unseen.flow.lineUp();
  assert.equal(unseen.flow.view().trouble, P.notShownWords, "the real reason, not the one that follows from it");
  const few = flowRig({ bench: { ok: false, why: "few" } });
  few.flow.live();
  await settle();
  await few.flow.lineUp();
  assert.deepEqual([few.flow.view().trouble, few.flow.view().step, few.flow.view().busy, few.shows.at(-1)], ["Too few dots.", "line", null, { kind: "dark" }]);
  assert.deepEqual(buttons(P.FlowPanel({ view: few.flow.view(), copied: "", act })), ["Try again"]);
});

test("a new size of screen, a new size of picture or a new zoom forgets the line-up", async () => {
  const screen = flowRig();
  await screen.toHole();
  screen.state.screen = { width: 1280, height: 720 };
  await screen.flow.next();
  assert.deepEqual([screen.flow.view().step, screen.flow.view().trouble], ["line", P.newSizeWords]);
  const picture = flowRig();
  await picture.toHole();
  picture.state.picture = { ...picture.state.picture, width: 720, height: 1280 };
  await picture.flow.next();
  assert.deepEqual([picture.flow.view().step, picture.flow.view().trouble], ["line", P.pictureWords]);
  const zoom = flowRig();
  await zoom.toHole();
  zoom.flow.reframed();
  assert.deepEqual([zoom.flow.view().step, zoom.flow.view().found], ["line", null]);
});

test("a board that's slid is used where it is now, but one the light no longer lands on asks to line up again", async () => {
  const rig = flowRig();
  await rig.toHole();
  rig.state.follow = foundAt(160);
  await rig.flow.next();
  assert.deepEqual([rig.flow.view().found, rig.flow.view().trouble], [foundAt(160), null]);
  rig.state.follow = foundAt(220);
  rig.state.check = { ok: true, off: 4 };
  await rig.flow.judge(true);
  assert.equal(rig.flow.view().trouble, P.movedWords);
  rig.state.follow = null;
  await rig.flow.judge(false);
  assert.deepEqual([rig.flow.view().trouble, rig.flow.view().hole], [P.lostBoardWords, null]);
});

test("stopping puts the screen back to ready, even when a light was on its way", async () => {
  const rig = flowRig();
  rig.flow.live();
  await settle();
  await rig.flow.lineUp();
  let go = () => undefined;
  rig.state.hold = new Promise((done) => (go = /** @type {any} */ (done)));
  const dot = rig.flow.touch({ x: 640, y: 9 });
  await settle();
  rig.flow.stop("Off.");
  assert.deepEqual([rig.left(), rig.flow.view().step, rig.flow.view().trouble], [1, "start", "Off."]);
  go();
  await dot;
  assert.deepEqual([rig.left(), rig.flow.view().step], [2, "start"], "once more after the late one, so the light can't be left on");
  const page = read("src/benchlight/ui/camera-side.tsx");
  assert.match(page, /addEventListener\("visibilitychange", hidden\)/);
  assert.match(page, /addEventListener\("pagehide", left\)/);
});

test("a screen that's slow to show each dot gets longer the next time, once a line-up has failed", async () => {
  const rig = flowRig({ bench: { ok: false, why: "few" } });
  rig.flow.live();
  await settle();
  await rig.flow.lineUp();
  assert.ok(P.settleMs >= 400 && rig.settles.every((one) => one === P.settleMs), "a phone and a projector lag about 0.3 s between them");
  rig.settles.length = 0;
  rig.state.bench = { ok: true, bench: "bench" };
  await rig.flow.lineUp();
  assert.deepEqual([...new Set(rig.settles)], [P.slowSettleMs]);
  assert.ok(P.slowSettleMs > P.settleMs);
});

test("a hole's ring goes up once, after the camera has checked it", async () => {
  const rig = flowRig();
  await rig.toHole();
  rig.shows.length = 0;
  await rig.flow.next();
  assert.deepEqual(rig.shows, [{ kind: "dark" }, { kind: "ring", hole: "a2" }]);
});

test("a second pass says it's checking more places, so the bar going back doesn't look like a fault", () => {
  const words = (/** @type {boolean} */ again) => wordsIn(P.FlowPanel({ view: { ...P.emptyFlow, step: "line", busy: "bench", progress: { done: 1, of: 54, again } }, copied: "", act: {} }));
  assert.match(words(true), /Checking more places/);
  assert.doesNotMatch(words(false), /Checking more places/);
  const source = read("src/benchlight/camera-flow.ts");
  assert.match(source, /again: was !== null && \(was\.again \|\| done < was\.done\)/);
});

test("someone with only a laptop screen is told tapping is the whole test, and that a real board needs a projector", () => {
  const tap = P.FlowPanel({ view: { ...P.emptyFlow, step: "tap" }, copied: "", act: {} });
  assert.ok(wordsIn(tap).includes(P.laptopWords));
  assert.match(P.laptopWords, /laptop screen, that's the whole test.*real board needs a projector/);
  assert.deepEqual(buttons(tap), ["I have a projector: try a real board", "Line it up again"]);
  assert.match(wordsIn(P.FlowPanel({ view: P.emptyFlow, copied: "", act: {} })), /Laptop: point it at the whole screen\. Projector: /);
});

test("nothing the hub sends stops the page using the camera", () => {
  assert.doesNotMatch(read("../caddy/Caddyfile"), /permissions-policy|bench-light/i);
});

test("waiting on the line-up step only asks if a screen is there, so it never puts out another phone's light", async () => {
  const rig = flowRig();
  rig.flow.live();
  await settle();
  await rig.flow.look();
  await rig.flow.look();
  assert.deepEqual([rig.shows, rig.asked], [[{ kind: "ready" }], [0, 0]]);
});

test("another screen of the same size taking over forgets the line-up", async () => {
  const rig = flowRig();
  await rig.toHole();
  rig.state.screen = { ...spot, nth: 2 };
  await rig.flow.next();
  assert.deepEqual([rig.flow.view().step, rig.flow.view().trouble], ["line", P.newSizeWords]);
});

test("a phone that's turned forgets the line-up, but a turn before there is one changes nothing", async () => {
  const rig = flowRig({ bench: { ok: false, why: "few" } });
  rig.flow.live();
  await settle();
  await rig.flow.lineUp();
  rig.flow.reframed();
  assert.equal(rig.flow.view().trouble, "Too few dots.");
  rig.state.bench = { ok: true, bench: "bench" };
  await rig.flow.lineUp();
  rig.flow.reframed();
  assert.deepEqual([rig.flow.view().step, rig.flow.view().trouble], ["line", P.pictureWords]);
  assert.match(read("src/benchlight/ui/camera-side.tsx"), /videoHeight \}\);\n {6}flow\.reframed\(\);/);
});

test("a light that's up is kept up while it's looked at, and one that's gone out is never asked about", async () => {
  const rig = flowRig();
  await rig.toHole();
  await rig.flow.next();
  const before = rig.shows.length;
  await rig.flow.hold();
  assert.deepEqual([rig.asked.at(-1), rig.shows.length, rig.flow.view().hole], [before, before, "a2"]);
  rig.state.painted = false;
  await rig.flow.hold();
  assert.deepEqual([rig.flow.view().hole, rig.flow.view().trouble], [null, P.wentOutWords]);
});

test("a board that can't be found again asks about no hole", async () => {
  const rig = flowRig();
  await rig.toHole();
  await rig.flow.next();
  rig.state.follow = null;
  await rig.flow.showAgain();
  assert.deepEqual([rig.flow.view().hole, rig.flow.view().trouble], [null, P.lostBoardWords]);
});

test("a hub that's back stops being called out of reach, and a login that's run out isn't asked with again", async () => {
  const rig = flowRig();
  rig.flow.live();
  await settle();
  rig.state.refused = { ok: false, words: "Can't reach the hub.", login: false };
  await rig.flow.look();
  assert.equal(rig.flow.view().trouble, "Can't reach the hub.");
  rig.state.refused = undefined;
  await rig.flow.look();
  assert.equal(rig.flow.view().trouble, null);
  rig.state.refused = { ok: false, words: "Log in.", login: true };
  await rig.flow.look();
  const count = rig.asked.length;
  await rig.flow.look();
  assert.equal(rig.asked.length, count);
});

test("a screen whose login has run out stops asking", async () => {
  let asks = 0;
  const loop = P.createScreenLoop({ ask: async () => ((asks += 1), { kind: "trouble", words: "Log in.", login: true }), size: () => spot, newId: () => "screen-one", paint: async () => undefined, wait: async () => undefined });
  loop.start();
  await settle();
  await settle();
  assert.equal(asks, 1);
  loop.stop();
});
