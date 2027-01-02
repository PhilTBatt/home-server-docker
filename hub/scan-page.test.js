// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { pages } from "./sections.js";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("scan.html");
const css = read("scan.css");
const sums = ["apart.ts", "carve.ts", "find.ts", "hull.ts", "mat.ts", "place.ts", "point.ts", "scan.ts", "skin.ts", "sums.ts", "top.ts", "types.ts"];
const inScan = readdirSync(new URL("src/scan/", here)).filter((name) => name.endsWith(".ts"));
const own = ["src/scan.tsx", "src/scan-worker.tsx", ...inScan.filter((name) => !sums.includes(name)).map((name) => `src/scan/${name}`), ...readdirSync(new URL("src/scan/ui/", here)).map((name) => `src/scan/ui/${name}`)];
const every = [...own, ...inScan.filter((name) => sums.includes(name)).map((name) => `src/scan/${name}`)];
const text = (/** @type {string} */ name) => read(name);

/** @param {string} contents */
async function bundled(contents) {
  const built = await build({ stdin: { contents, resolveDir: new URL("./src/scan/", here).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here.pathname, external: ["three", "three/*"] });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}
const P = await bundled('export * from "./link.ts"; export * from "./words.ts"; export * from "./guide.ts"; export * from "./ui/start-panel.tsx"; export * from "./ui/film-panel.tsx"; export * from "./ui/make-panel.tsx"; export { noLight } from "./light-flow.ts"; export { ModelPanel } from "./ui/model-side.tsx"; export { emptyFilm } from "./ui/filming.ts";');

/** @param {any} node @returns {string} */
function wordsIn(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(wordsIn).join("");
  if (typeof node.type === "function") return wordsIn(node.type(node.props));
  return wordsIn(node.props?.children);
}
/** @param {any} node @param {string} type @returns {any[]} */
function find(node, type) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((one) => find(one, type));
  if (typeof node.type === "function") return find(node.type(node.props), type);
  return [...(node.type === type ? [node] : []), ...find(node.props?.children, type)];
}
const buttons = (/** @type {any} */ node) => find(node, "button").map((one) => `${wordsIn(one)}${one.props.disabled === true ? " (off)" : ""}`);
const nothing = () => undefined;
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

test("the page loads only the hub's own files, with no inline script or style, and has a way back if it isn't built", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:|<!--/i);
  assert.deepEqual([...html.matchAll(/<script\b([^>]*)>/g)].map(([, one]) => one.trim()), ['type="module" src="dist/scan.js"']);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.match(html, /<a href="\/#workshop\/models">Back to the app<\/a>/);
  for (const [, id] of text("src/scan.tsx").matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(text("src/scan.tsx"), /\ndropSecondTaps\(document\);\n[^]*render\(/);
  for (const name of own) assert.doesNotMatch(text(name), /(^|[^:"'`\\])\/\/(?!\/)|\/\*|console\.|https?:\/\/(?!schemas\.microsoft)|dangerouslySetInnerHTML|innerHTML|\sstyle=/m, name);
});

test("the only way in is the link on Your models, beside Make a part: no tile and nothing on the map", () => {
  assert.equal(read("index.html").split("scan.html").length, 2);
  assert.match(read("index.html"), /<button id="modellib-design" type="button">Make a part<\/button>\n\s*<a id="modellib-scan" class="button-link" href="scan\.html\?from=app">Scan a thing<\/a>/);
  assert.deepEqual([...text("src/scan/ui/top-bar.tsx").matchAll(/href="([^"]+)"/g)].map(([, to]) => to), ["/#workshop/models"], "and back goes there");
  assert.equal(pages.some((one) => one.file === "scan.html"), false);
});

test("every class of its own starts sc-, has a style, and what he taps is at least 44 px tall", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  for (const [, selector] of rules) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^sc-/);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "scan.css")) assert.doesNotMatch(read(name), /\.sc-/, name);
  const styles = css + read("benchcam.css") + read("circuits.css");
  const used = new Set(own.flatMap((name) => [...text(name).matchAll(/class=(?:"([^"]+)"|\{`([^`]+)`\})/g)].flatMap(([, plain, made]) => (plain ?? made.replace(/\$\{[^}]*\}/g, " ")).split(/\s+/))).filter((name) => /^[a-z]+-[a-z-]*[a-z]$/.test(name)));
  assert.ok(used.size > 20);
  for (const name of used) assert.ok(styles.includes(`.${name}`), `${name} has a style`);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(read("style.css").includes(`${variable}:`), variable);
  for (const selector of ["sc-cameras select", "sc-line input", "sc-name input"]) assert.ok(Number(new RegExp(`\\.${selector} \\{[^}]*min-height: (\\d+)px`).exec(css)?.[1]) >= 44, selector);
  assert.match(css, /\.sc-stage\[hidden\],\n\.sc-canvas\[hidden\],\n\.sc-panel\[hidden\] \{\n  display: none;/);
  const still = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[^]*?\n\}\n/, "");
  assert.doesNotMatch(still, /animation|transition/, "nothing moves for someone who's asked for less");
  for (const name of own) for (const [tag] of text(name).matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="button"/, name);
});

test("no picture is ever sent or kept: save.ts sends only the finished model, and the light's flow only where to shine", () => {
  const maybe = /toDataURL|toBlob|convertToBlob|MediaRecorder|captureStream|sendBeacon|XMLHttpRequest|EventSource|WebSocket|RTCPeerConnection|indexedDB|caches\.|showSaveFilePicker|createObjectURL|new Blob|FormData|ImageCapture|sessionStorage|eval\(|new Function|importScripts/;
  assert.deepEqual(every.filter((name) => maybe.test(text(name))), [], "nothing makes a picture file or opens another way out");
  assert.deepEqual(every.filter((name) => /\bfetch\b/.test(text(name))), ["src/scan/save.ts"]);
  const save = text("src/scan/save.ts");
  assert.doesNotMatch(save, /getImageData|ImageBitmap|[Cc]amera|Shot|Picture\b(?! =)/, "and it never touches one");
  assert.deepEqual([...save.matchAll(/^import [^\n]*from "([^"]+)";$/gm)].map(([, from]) => from), ["../forge/export.js", "../model-viewer.js", "../model/viewer3d.js", "./scan.js"]);
  assert.deepEqual([...save.matchAll(/await send\(([^,]+), \{[^\n]*body: (\w+)/g)].map(([, to, body]) => [to, body]), [["uploadPath", "body"]]);
  assert.deepEqual(every.filter((name) => /createLightHub|hub\.show\(/.test(text(name))), ["src/scan/light-flow.ts", "src/scan/ui/scan-page.tsx"]);
  assert.deepEqual([...text("src/scan/light-flow.ts").matchAll(/hub\.(\w+)\(([^)]*)\)/g)].map(([, way, what]) => `${way} ${what}`), ["show wanted", "shown told.seq", "shown up"]);
  assert.match(save, /const body = as === "colour" \? colourFile\(made, name\) : printFile\(made, name\);/);
  assert.deepEqual([...new Set(every.flatMap((name) => [...text(name).matchAll(/["`](\/api\/[a-z/-]*)/g)].map(([, path]) => path)))], ["/api/model-library/upload"]);
  assert.deepEqual(every.filter((name) => /saveScan\(|sendPicture\(/.test(text(name)) && name !== "src/scan/save.ts"), ["src/scan/ui/model-side.tsx"]);
  assert.match(text("src/scan/ui/model-side.tsx"), /sendPicture\(viewer\.current, out\.id\)/, "the one picture that goes is the model's own");
  for (const name of every) for (const [, key] of text(name).matchAll(/remember\((\w+),/g)) assert.ok(["key", "lineKey", "cameraKey"].includes(key), key);
  assert.deepEqual(every.filter((name) => /localStorage\.setItem/.test(text(name))), ["src/scan/ui/scan-page.tsx"]);
});

test("the camera opens only from Start, a pick of camera or more pictures, at its widest, and closes on stop, a hidden page or leaving", () => {
  assert.deepEqual(every.filter((name) => /getUserMedia/.test(text(name))), [], "the bench camera's own opener is the only one");
  const page = text("src/scan/ui/scan-page.tsx");
  assert.equal(page.split("openCamera(").length, 2);
  assert.equal(page.split("void open(").length, 5);
  assert.match(page, /onChange=\{\(event\) => \{\n\s*remember\(cameraKey, event\.currentTarget\.value\);\n\s*void open\(event\.currentTarget\.value, stage === "light"\);/);
  assert.match(page, /const more = \(\) => \{\n[^}]*void open\(remembered\(cameraKey, ""\)\);\n  \};/);
  assert.match(page, /onStart=\{\(\) => void open\(/);
  assert.match(page, /onMore=\{more\}/);
  assert.match(page, /const point = \(\) => \{\n[^}]*void open\(remembered\(cameraKey, ""\), true\);\n  \};/);
  assert.match(page, /const lineUp = async \(\) => \{\n[^]*?await lamp\.lineUp\(made\.made\)\)\) return;\n    shut\(\);/, "and it's off again once the light's lined up");
  assert.match(page, /await opened\.camera\.setZoom\(Math\.min\(opened\.camera\.zoom\.most, Math\.max\(1, opened\.camera\.zoom\.least\)\)\);/);
  assert.match(page, /function shut\(\) \{\n    opening\.current \+= 1;\n    camera\.current\?\.close\(\);/);
  assert.match(page, /if \(document\.hidden && \(camera\.current !== null \|\| busy\)\) stop\(hiddenWords\);/);
  assert.match(page, /addEventListener\("visibilitychange", hidden\)/);
  assert.match(page, /addEventListener\("pagehide", left\)/);
  assert.match(page, /if \(camera\.current !== null\) stop\(hiddenWords\);\n      else \{\n        shut\(\);\n        lamp\.stop\(null\);/, "leaving puts the light out too");
  assert.match(page, /const make = async \(\) => \{\n[^]*?shut\(\);[^]*?link\.make\(/, "and it's off while the sums run");
  assert.match(page, /return \(\) => \{\n      window\.removeEventListener\("pagehide", left\);\n      stop\(null\);\n      link\.close\(\);/);
});

test("the mat prints on its own, at its real size, with no address of its own", () => {
  assert.match(css, /@page \{\n  size: 297mm 210mm;\n  margin: 0;\n\}/);
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /\.sc-body \.sc-page \{\n    display: none;/);
  assert.match(print, /\.sc-sheet \{\n    display: block;\n    width: 297mm;/);
  assert.match(css.slice(0, css.indexOf("@media print")), /\.sc-sheet \{\n  display: none;/);
  assert.match(text("src/scan/ui/scan-page.tsx"), /new DOMParser\(\)\.parseFromString\(matSvg\(\), "image\/svg\+xml"\)/);
});

test("the start says what's needed, and the line that can't be right stops it", () => {
  const start = (/** @type {any} */ over) => P.StartPanel({ taken: 0, line: "200", lineOk: true, opening: false, trouble: null, onLine: nothing, onPrint: nothing, onStart: nothing, onMake: nothing, onAgain: nothing, onModel: null, ...over });
  assert.deepEqual(buttons(start({ taken: 16, onModel: nothing })).at(-1), "Back to the model", "a model he backed out of is still there");
  assert.deepEqual(buttons(start({})), ["Print the mat", "Start"]);
  assert.match(wordsIn(start({})), /turn the mat instead.*never leave this device/);
  assert.deepEqual(buttons(start({ line: "20", lineOk: false })), ["Print the mat", "Start (off)"]);
  assert.ok(wordsIn(start({ lineOk: false })).includes(P.lineBadWords));
  assert.deepEqual(buttons(start({ opening: true })), ["Print the mat", "Starting... (off)"]);
  assert.ok(wordsIn(start({ trouble: P.hiddenWords })).includes(P.hiddenWords));
  assert.deepEqual(buttons(start({ taken: 5 })), ["Carry on", "Make it (off)", "Start again"]);
  assert.deepEqual(buttons(start({ taken: 16 })), ["Carry on", "Make it", "Start again"]);
});

test("Make it comes up once there are enough, and says how many is plenty", () => {
  const film = (/** @type {any} */ over) => P.FilmPanel({ view: { ...P.emptyFilm, hint: "round", ...over }, onMake: nothing });
  assert.deepEqual([buttons(film({ taken: 15 })), buttons(film({ taken: 16 }))], [[], ["Make it"]]);
  assert.match(wordsIn(film({ taken: 16 })), /Carry on round16 pictures\. You can make it now/);
  const have = P.covered([{ round: 1, up: 20 }, { round: 100, up: 50 }]);
  const drawn = film({ taken: 2, have, where: { round: 1, up: 20 } });
  assert.equal(find(drawn, "path").filter((one) => one.props.class.includes("sc-place-full")).length, 2);
  assert.equal(find(drawn, "path").length, P.all);
  assert.equal(find(drawn, "circle").length, 1);
  assert.equal(find(film({}), "circle").length, 0, "no dot while it can't see the mat");
});

test("the bar goes up through all five steps and never back, and every step and reason has words", () => {
  const order = ["places", "outline", "shape", "tops", "skin"];
  const along = order.flatMap((step) => [0, 0.5, 1].map((share) => P.along({ step, share })));
  assert.deepEqual(along, [...along].sort((a, b) => a - b));
  assert.deepEqual([along[0], along.at(-1)], [0, 1]);
  const types = text("src/scan/link.ts");
  assert.match(types, /import type \{ Made, Step, Where, Why \} from "\.\/scan\.js";/);
  for (const step of order) assert.ok(P.steps[step].length > 5, step);
  for (const why of ["few", "mat", "nothing", "big", "tall"]) assert.ok(P.whys[why].length > 5, why);
  assert.deepEqual(buttons(P.MakePanel({ progress: { step: "shape", share: 0.2 }, onCancel: nothing })), ["Cancel"]);
});

test("the model has its size, its two ways to save, and asks before it's cleared", () => {
  const panel = (/** @type {any} */ over) => P.ModelPanel({ made: { size: { wide: 82, deep: 54, high: 17 }, used: 30, of: 32 }, name: "Scan 1 Jan 16:20", saving: null, saved: null, sure: false, light: P.noLight, onLight: nothing, onDark: nothing, onName: nothing, onSave: nothing, onMore: nothing, onAgain: nothing, ...over });
  assert.deepEqual(buttons(panel({})), ["Save it in colour", "Save it to print", "Take more pictures", "Start again", "Point a light at it"]);
  assert.match(wordsIn(panel({})), /82 wide, 54 deep, 17 mm high/);
  assert.deepEqual(buttons(panel({ saving: "print" })), ["Save it in colour (off)", "Saving... (off)", "Take more pictures (off)", "Start again (off)", "Point a light at it (off)"]);
  const links = (/** @type {any} */ node) => find(node, "a").map((one) => one.props.href);
  assert.deepEqual(links(panel({ saved: { ok: true, id: "x" } })), ["/#workshop/models"]);
  assert.deepEqual(links(panel({ saved: { ok: false, words: "No.", login: true } })), ["/#home"]);
  assert.deepEqual(links(panel({ saved: { ok: false, words: "No.", login: false } })), []);
  assert.equal(buttons(panel({ sure: true })).at(-2), "Yes, clear it");
  assert.match(text("src/scan/ui/model-side.tsx"), /sure \|\| saved\?\.ok === true \? onAgain\(\) : setSure\(true\)/);
});

function linkRig() {
  /** @type {any[]} */
  const workers = [];
  let broke = 0;
  const ports = { port1: { side: 1 }, port2: { side: 2 } };
  const link = P.createLink(() => void (broke += 1), () => {
    const worker = { sent: /** @type {any[]} */ ([]), ended: false, postMessage: (/** @type {any} */ message, /** @type {any[]} */ moved) => void worker.sent.push([message, moved]), terminate: () => void (worker.ended = true), onmessage: /** @type {any} */ (null), onerror: /** @type {any} */ (null) };
    workers.push(worker);
    return worker;
  }, () => ports);
  return { link, workers, broke: () => broke };
}
const bitmap = () => ({ width: 1, height: 1, close: nothing });

test("looks and keeps go to one worker with the picture handed over, and each answer finds its own ask", async () => {
  const rig = linkRig();
  const one = bitmap();
  const look = rig.link.look(one);
  const keep = rig.link.keep(bitmap(), 2);
  assert.equal(rig.workers.length, 1);
  const [worker] = rig.workers;
  assert.deepEqual(worker.sent.map((/** @type {any} */ [message]) => [message.kind, message.id, message.camera]), [["look", 1, undefined], ["keep", 2, 2]]);
  assert.equal(worker.sent[0][1][0], one, "moved, not copied");
  worker.onmessage({ data: { kind: "kept", id: 2, where: { round: 5 } } });
  worker.onmessage({ data: { kind: "looked", id: 1, where: null } });
  assert.deepEqual([await look, await keep], [null, { id: 2, where: { round: 5 } }]);
  rig.link.drop(2);
  assert.deepEqual(worker.sent.at(-1)[0], { kind: "drop", id: 2 });
});

test("making runs in a worker of its own, so a cancel stops it at once and the pictures are still there", async () => {
  const rig = linkRig();
  void rig.link.look(bitmap());
  /** @type {any[]} */
  const told = [];
  const first = rig.link.make(199, (/** @type {any[]} */ ...one) => told.push(one));
  const [keeper, maker] = rig.workers;
  assert.deepEqual([keeper.sent.at(-1)[0].kind, keeper.sent.at(-1)[0].line, maker.sent[0][0].kind], ["lend", 199, "borrow"]);
  maker.onmessage({ data: { kind: "step", step: "shape", share: 0.5 } });
  rig.link.cancel();
  assert.deepEqual(await first, { ok: false, why: "cancelled" });
  assert.deepEqual([keeper.ended, maker.ended, told], [false, true, [["shape", 0.5]]]);
  const second = rig.link.make(200, nothing);
  const again = rig.workers[2];
  again.onmessage({ data: { kind: "made", made: { used: 3 } } });
  assert.deepEqual([await second, again.ended, keeper.ended], [{ ok: true, made: { used: 3 } }, true, false]);
  const third = rig.link.make(200, nothing);
  rig.workers[3].onmessage({ data: { kind: "failed", why: "big" } });
  assert.deepEqual(await third, { ok: false, why: "big" });
  const fourth = rig.link.make(200, nothing);
  rig.workers[4].onerror({});
  assert.deepEqual([await fourth, rig.broke(), keeper.ended], [{ ok: false, why: "broke" }, 0, false], "a fall there loses no pictures");
  const fifth = rig.link.make(200, nothing);
  keeper.onmessage({ data: { kind: "short" } });
  assert.deepEqual(await fifth, { ok: false, why: "broke" });
});

test("if the worker with the pictures falls over, the page is told once and nothing is left waiting", async () => {
  const rig = linkRig();
  const look = rig.link.look(bitmap());
  rig.workers[0].onerror({});
  assert.deepEqual([await look, rig.broke(), rig.workers[0].ended], [null, 1, true]);
  void rig.link.look(bitmap());
  assert.equal(rig.workers.length, 2, "and the next look starts a new one");
  rig.link.close();
  assert.deepEqual([rig.workers[1].ended, rig.broke()], [true, 1]);
});

test("the worker keeps what it can see the mat in, lends it all to the one that makes, and gives the model back", async () => {
  const stub = 'export const lookAt = (p) => globalThis.scanStub.look(p); export const makeScan = (...all) => globalThis.scanStub.make(...all);';
  const built = await build({ entryPoints: [new URL("src/scan-worker.tsx", here).pathname], bundle: true, format: "iife", write: false, logLevel: "silent", absWorkingDir: here.pathname, plugins: [{ name: "stub", setup: (on) => {
    on.onResolve({ filter: /\/scan\.js$/ }, () => ({ path: "stub", namespace: "stub" }));
    on.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: stub }));
  } }] });
  const world = /** @type {any} */ (globalThis);
  /** @type {any[]} */
  const looks = [];
  /** @type {any[]} */
  const makes = [];
  world.scanStub = {
    look: (/** @type {any} */ picture) => {
      looks.push([picture.width, picture.height]);
      if (picture.data[0] === 9) throw new Error("odd");
      return picture.data[0] === 0 ? null : { round: picture.data[0] };
    },
    make: (/** @type {any} */ shots, /** @type {number} */ line, /** @type {any} */ tell) => {
      makes.push([shots.map((/** @type {any} */ shot) => [shot.camera, shot.picture.width, shot.picture.data[0]]), line]);
      tell("shape", 0.5);
      return shots.length < 2 ? { why: "few" } : { positions: new Float32Array(3), indices: new Uint32Array(3), parts: [] };
    },
  };
  const was = { canvas: world.OffscreenCanvas, post: world.postMessage, add: world.addEventListener };
  world.OffscreenCanvas = class {
    constructor() {
      /** @type {any} */
      this.drawn = null;
    }
    getContext() {
      return { drawImage: (/** @type {any} */ one) => (this.drawn = one), getImageData: () => ({ data: Uint8ClampedArray.of(this.drawn.mark) }) };
    }
  };
  const start = () => {
    /** @type {any[]} */
    const out = [];
    /** @type {any} */
    let hear = null;
    world.postMessage = (/** @type {any} */ message, /** @type {any} */ moved) => out.push([message, moved]);
    world.addEventListener = (/** @type {string} */ _kind, /** @type {any} */ work) => (hear = work);
    new Function(built.outputFiles[0].text)();
    const post = world.postMessage;
    return { out, send: (/** @type {any} */ data) => {
      world.postMessage = post;
      hear({ data });
    } };
  };
  try {
    const keeper = start();
    let closed = 0;
    const picture = (/** @type {number} */ mark) => ({ width: 1920, height: 1080, mark, close: () => void (closed += 1) });
    keeper.send({ kind: "look", id: 1, bitmap: { ...picture(5), width: 640, height: 360 } });
    for (const [id, mark] of [[2, 6], [3, 0], [4, 7], [5, 8], [6, 9]]) keeper.send({ kind: "keep", id, camera: id % 2, bitmap: picture(mark) });
    keeper.send({ kind: "drop", id: 4 });
    assert.deepEqual(keeper.out.map(([message]) => [message.kind, message.id, message.where?.round ?? null]), [["looked", 1, 5], ["kept", 2, 6], ["kept", 3, null], ["kept", 4, 7], ["kept", 5, 8], ["kept", 6, null]]);
    assert.deepEqual([closed, looks.every(([width, height]) => width === 640 && height === 360)], [6, true], "looked at small, and every picture let go of");
    const maker = start();
    /** @type {any} */
    const port = { postMessage: (/** @type {any} */ data) => lent.push(data), onmessage: null };
    /** @type {any[]} */
    const lent = [];
    maker.send({ kind: "borrow", port });
    keeper.send({ kind: "lend", line: 199, port });
    for (const data of lent) port.onmessage({ data });
    assert.deepEqual(makes, [[[[0, 1920, 6], [1, 1920, 8]], 199]], "only the two it could see and that weren't dropped, full size");
    keeper.send({ kind: "make", line: 200 });
    assert.equal(makes.length, 2, "and it can still make them itself");
    const made = [...maker.out, ...keeper.out].filter(([message]) => message.kind === "made");
    assert.ok(made.length >= 1 && made.every(([, moved]) => moved.length === 2));
    keeper.send({ kind: "clear" });
    keeper.send({ kind: "make", line: 200 });
    assert.deepEqual(keeper.out.at(-1)[0], { kind: "failed", why: "few" });
  } finally {
    Object.assign(world, { OffscreenCanvas: was.canvas, postMessage: was.post, addEventListener: was.add });
    delete world.scanStub;
  }
  await settle();
});

test("the worker is a file of its own beside the page's, and the site's rules let nothing else in", () => {
  assert.match(text("src/scan/link.ts"), /new Worker\(new URL\("\.\/scan-worker\.js", import\.meta\.url\), \{ type: "module" \}\)/);
  assert.deepEqual(every.filter((name) => /WebAssembly|\.wasm/.test(text(name))), []);
  assert.doesNotMatch(read("../caddy/Caddyfile"), /permissions-policy|scan/i, "the page needs nothing of its own there");
});
