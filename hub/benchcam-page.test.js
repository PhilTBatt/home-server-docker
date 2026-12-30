// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL("./", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("benchcam.html");
const css = read("benchcam.css");
const shared = read("circuits.css");
const hubCss = read("style.css");
const pageFiles = ["src/benchcam.tsx", "src/benchcam-worker.tsx", ...["api.ts", "back.ts", "by-hand.ts", "camera.ts", "engine.ts", "eyes.ts", "messages.ts", "movement.ts", "page-words.ts", "pieces.ts", "send-frame.ts", "send-look.ts", "send-photo.ts", "session.ts", "sounds.ts", "talk.ts", "view.ts", "watch.ts", "worker-link.ts"].map((name) => `src/benchcam/${name}`), ...readdirSync(new URL("src/benchcam/ui/", here)).filter((name) => name.endsWith(".tsx")).map((name) => `src/benchcam/ui/${name}`)];
const seeing = readdirSync(new URL("src/benchcam/", here)).filter((name) => /\.tsx?$/.test(name)).map((name) => `src/benchcam/${name}`);
const every = [...new Set([...pageFiles, ...seeing])];
const sources = new Map(every.map((name) => [name, read(name)]));
const text = (/** @type {string} */ name) => sources.get(name) ?? "";
const flatCss = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
const rules = [...flatCss.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim().replace(/\s+/g, " ")), body }));
const bodyOf = (/** @type {string} */ selector) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join("\n");

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
async function bundled(contents) {
  const folder = new URL("./src/benchcam/", import.meta.url).pathname;
  const built = await build({ stdin: { contents, resolveDir: folder, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}
const P = await bundled('export * from "./page-words.ts"; export * from "./ui/overlay.tsx"; export * from "./ui/step-panel.tsx"; export * from "./ui/start-panel.tsx"; export * from "./ui/find-panel.tsx"; export * from "./ui/need-picture.tsx"; export * from "./ui/corner-picture.tsx"; export { newSession, emptyOutbox, noLooks } from "./session.ts"; export { emptyTalk } from "./talk.ts"; export { kinds } from "../circuits/model.ts";');

/**
 * @param {any} node
 * @returns {string}
 */
function wordsIn(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(wordsIn).join(" ");
  if (typeof node.type === "function" && !["StepPanel", "HandPanel", "HandBoard", "PieceFold", "TopBar", "TalkAnswer", "TalkButton", "Drawing"].includes(node.type.name)) return wordsIn(node.type(node.props));
  return wordsIn(node.props?.children);
}
/**
 * @param {any} node
 * @param {(node: any) => boolean} wanted
 * @returns {any[]}
 */
function find(node, wanted) {
  if (node === null || node === undefined || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((one) => find(one, wanted));
  const inside = typeof node.type === "function" && !/^(?:Talk|Drawing|PieceFold)/.test(node.type.name) ? find(node.type(node.props), wanted) : find(node.props?.children, wanted);
  return [...(wanted(node) ? [node] : []), ...inside];
}

test("the page has no inline script or style, loads only the hub's own files, and has a way back if it isn't built", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:|<!--/i);
  assert.deepEqual([...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].map(([, attributes, body]) => [attributes.trim(), body.trim()]), [['type="module" src="dist/benchcam.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name), ["style.css", "circuits.css", "circuits-diagram.css", "benchcam.css"], "the hub's look and the studio's, then only what's its own");
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<p id="bc-waiting" class="cs-waiting">If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#workshop">Back to the app<\/a><\/p>/, "the studios' own words");
  const ids = [...text("src/benchcam.tsx").matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
});

test("every class of its own starts bc-, nothing else in the hub uses that, and hidden things stay hidden", () => {
  for (const selector of new Set(rules.flatMap((rule) => rule.selectors))) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^bc-/, selector);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "benchcam.css")) assert.doesNotMatch(read(name), /\.bc-/, name);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`), `${variable} is one of the hub's`);
  assert.doesNotMatch(css, /url\(|@import|expression\(|https?:|\/\*/);
  const used = new Set(pageFiles.flatMap((name) => [...text(name).matchAll(/class=(?:"([^"]+)"|\{`([^`]+)`\})/g)].flatMap(([, plain, made]) => (plain ?? made.replace(/\$\{[^}]*\}/g, " ")).split(/\s+/))).filter((name) => /^[a-z]+-[a-z-]*[a-z]$/.test(name)));
  for (const name of used) {
    const from = name.startsWith("bc-") ? css : shared;
    if (!["bc-body", "bc-corner-ring"].includes(name)) assert.ok(from.includes(`.${name}`), `${name} has a style`);
  }
  assert.match(css, /\.bc-said\[hidden\] \{\n  display: none;\n\}/);
});

test("everything he taps is at least 44 px tall, the main ones more, and it fills a phone either way up with room for its edges", () => {
  for (const [selector, least] of /** @type {[string, number][]} */ ([[".bc-main", 60], [".bc-button", 52], [".bc-stop", 48], [".bc-door", 60], [".bc-zoom", 44], [".bc-camera select", 48], [".bc-prop summary", 44], [".bc-eye", 44]])) {
    const found = [...bodyOf(selector).matchAll(/min-height: (\d+)px;/g)].at(-1);
    assert.ok(found !== undefined && Number(found[1]) >= least, `${selector} is at least ${least} px`);
  }
  for (const [, height] of css.slice(css.indexOf("@media (orientation: landscape)")).matchAll(/\.bc-running \.bc-(?:main|button|stop) \{\n    min-height: (\d+)px;/g)) assert.ok(Number(height) >= 44, `${height} px on its side`);
  assert.match(bodyOf(".bc-page"), /height: 100%;/, "as tall as the page it's in, which can start below the phone's clock, not as the whole screen");
  assert.doesNotMatch(bodyOf(".bc-page"), /\d[sld]?vh/);
  assert.match(bodyOf(".bc-page"), /env\(safe-area-inset-bottom, 0px\)/);
  const side = /@media \(orientation: landscape\) and \(max-height: (\d+)px\) \{\n  \.bc-running \{\n    grid-template-areas: "stage top"/.exec(css);
  assert.ok(side !== null && Number(side[1]) >= 752 && Number(side[1]) < 1000, "a tablet on its side, 1280 by 752, has the board beside the step, and a big screen doesn't");
  assert.match(bodyOf(".bc-stage-aiming"), /touch-action: none;/, "sliding the magnifier doesn't scroll the page");
  assert.match(bodyOf(".bc-stick"), /position: sticky;/, "Done stays on the screen however long the step is");
  for (const [rule] of css.matchAll(/font-size: 0\.\d+rem/g)) assert.ok(Number(rule.slice(11, -3)) >= 0.75, rule);
  assert.ok(Number(/font-size: (\d+)px/.exec(bodyOf(".bc-corner-words text"))?.[1]) * (172 / 232) >= 12, "the little board's letters are the size of any other word, once it's drawn 172 px wide");
  const moving = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[^]*?\n\}\n/, "").replace(/@keyframes[^]*$/, "");
  assert.doesNotMatch(moving, /animation|transition/, "nothing moves for someone who's asked for less");
});

test("every button is a real one with words, and what's said is read out", () => {
  for (const name of pageFiles.filter((one) => one.includes("/ui/"))) {
    for (const [tag] of text(name).matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="button"/, `${name}: ${tag}`);
    for (const [, attributes] of text(name).matchAll(/<button\b((?:[^>]|=>)*)>\s*<[A-Z][A-Za-z]*Icon\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, name);
    assert.doesNotMatch(text(name), /dangerouslySetInnerHTML|innerHTML|\sstyle="/, name);
  }
  const page = text("src/benchcam/ui/bench-page.tsx");
  assert.match(page, /<p class="bc-on" role="status">/, "the camera's mark");
  assert.match(page, /\{running \? \(\s*<div class="bc-mark">/, "is up the whole time it's on");
  assert.match(text("src/benchcam/ui/step-panel.tsx"), /role="status" hidden=\{told === null\}/);
  assert.match(text("src/benchcam/ui/stage.tsx"), /onKeyDown=\{key\}/, "the corner holes can be aimed at with the arrow keys");
});

test("pictures leave the phone in three ways only, each in a file of its own: the flat picture for the TV, a look, and one photo for the log when he taps yes", () => {
  const maybe = /toDataURL|toBlob|convertToBlob|MediaRecorder|captureStream|sendBeacon|XMLHttpRequest|EventSource|WebSocket|RTCPeerConnection|indexedDB|caches\.|showSaveFilePicker|createObjectURL|new Blob|FormData/;
  assert.deepEqual(every.filter((name) => maybe.test(text(name))), ["src/benchcam/send-frame.ts", "src/benchcam/send-photo.ts"], "and nothing else makes a picture file");
  assert.match(text("src/benchcam/send-look.ts"), /import \{ jpegOf, type Picture \} from "\.\/send-frame\.js";/);
  assert.deepEqual(every.filter((name) => /\bfetch\(/.test(text(name))).sort(), ["src/benchcam/api.ts", "src/benchcam/send-frame.ts", "src/benchcam/send-look.ts", "src/benchcam/send-photo.ts", "src/benchcam/ui/bench-page.tsx"], "and only these ask the hub anything");
  assert.equal(text("src/benchcam/ui/photo-panel.tsx").split("onPhoto(true)").length, 2);
  assert.deepEqual(every.filter((name) => /bench\.photo\(/.test(text(name))), ["src/benchcam/ui/bench-page.tsx"]);
  assert.match(text("src/benchcam/session.ts"), /if \(!event\.yes\) return ended\(/, "and no is no");
  assert.match(text("src/benchcam/send-frame.ts"), /framePath = "\/api\/benchcam\/frame"/);
  const header = /sessionHeader = "([a-z-]+)"/.exec(text("src/benchcam/send-frame.ts"))?.[1];
  assert.match(read("../api/src/modules/benchcam/routes.ts"), new RegExp(`sessionHeader = "${header}"`), "the hub reads which session a picture is from where the phone writes it");
  assert.match(text("src/benchcam/send-look.ts"), /lookPath = "\/api\/benchcam\/look"/);
  for (const name of ["src/benchcam/send-frame.ts", "src/benchcam/send-look.ts"]) assert.equal(text(name).split("fetch(").length, 2, `${name} sends to one address`);
  for (const name of ["src/benchcam/api.ts", "src/benchcam/ui/bench-page.tsx"]) assert.doesNotMatch(text(name), /image\/|ArrayBuffer\b.*body|getImageData/, `${name} never touches a picture`);
  const addresses = new Set(every.flatMap((name) => [...text(name).matchAll(/["`](\/api\/[a-z/-]*)/g)].map(([, path]) => path)));
  assert.deepEqual([...addresses].sort(), ["/api/bench", "/api/benchcam", "/api/benchcam/circuit", "/api/benchcam/frame", "/api/benchcam/look", "/api/benchcam/seen", "/api/benchcam/start", "/api/benchcam/stop", "/api/benchcam/wait", "/api/guides", "/api/guides/", "/api/guides/open", "/api/guides/open/move", "/api/system/features", "/api/talk/", "/api/talk/status", "/api/workshop-log"]);
  for (const name of every) {
    assert.doesNotMatch(text(name), /https?:\/\//, `${name} names no other place`);
    assert.doesNotMatch(text(name), /console\.|localStorage\.setItem\((?!key, value\))|sessionStorage|eval\(|new Function|importScripts/, name);
    assert.doesNotMatch(text(name), /(^|[^:"'`\\])\/\/(?!\/)|\/\*/m, `${name} has no comments`);
  }
});

test("the hand tracker's own calls home are stopped before anything loads, and it's only fetched when a finger is asked about", () => {
  const worker = text("src/benchcam-worker.tsx");
  assert.ok(worker.indexOf("guardFetch(scope);") > 0 && worker.indexOf("guardFetch(scope);") < worker.indexOf("createCore({"));
  assert.match(worker, /const scope = globalThis as unknown as Scope;\nguardFetch\(scope\);\nconst refused = watchPolicy\(scope\);/, "the first things it does, as the hand page's worker does");
  assert.doesNotMatch(worker, /@mediapipe/);
  assert.equal(worker.split("createCore({").length, 2);
  assert.match(text("src/benchcam/eyes.ts"), /else if \(message\.kind === "point"\) \{\n\s*pointing = [^\n]*\n\s*void getFinger\(\);/, "asked for in one place");
  assert.equal(text("src/benchcam/eyes.ts").split("getFinger()").length, 3);
});

test("only Start turns the camera on, and only a held button opens the microphone", () => {
  const camera = text("src/benchcam/camera.ts");
  assert.equal(camera.split("getUserMedia(").length, 3, "one place, with one more try without the remembered camera");
  assert.deepEqual(every.filter((name) => /getUserMedia\(/.test(text(name))), ["src/benchcam/camera.ts"]);
  assert.match(camera, /return \{ audio: false, video:/);
  assert.equal(text("src/benchcam/engine.ts").split("void open(").length, 2);
  const page = text("src/benchcam/ui/bench-page.tsx");
  assert.equal(page.split("bench.start(").length, 2);
  assert.match(page, /const start = \(take: boolean\) => \{\n    sounds\.ready\(\);\n    bench\.start\(take\);\n  \};/);
  assert.equal(page.split("onStart={start}").length, 2);
  assert.match(page, /document\.addEventListener\("visibilitychange", hidden\);/);
  assert.match(page, /if \(!document\.hidden\) return hand\.seen\(\);\n\s*talk\.drop\(\);\n\s*bench\.hidden\(\);/, "a locked phone or another app lets go of both");
  assert.match(page, /window\.addEventListener\("pagehide", bench\.hidden\);/);
  assert.deepEqual(every.filter((name) => /talk\??\.start\(/.test(text(name))), ["src/benchcam/ui/talk-button.tsx"]);
  assert.doesNotMatch(text("src/benchcam/talk.ts"), /getUserMedia|unmute/i);
  assert.match(text("src/benchcam/ui/talk-button.tsx"), /onPointerDown=\{down\}[^]*onPointerUp=\{\(\) => talk\.finish\(\)\}[^]*onPointerCancel=\{\(\) => talk\.finish\(\)\}/);
});

const step = { key: 1, id: "r1", step: 2, of: 9, title: "One LED", say: "The 470 ohm resistor goes from tp8 to c8, either way round.", done: "One end is in each.", kind: "part", need: { kind: "resistor", name: "470 ohm resistor", look: "A small bead with a wire at each end. Its bands are yellow, purple, brown, gold.", value: 470, bands: ["yellow", "violet", "brown", "gold"] }, mark: { holes: ["tp8", "c8"], wire: null, part: "r1" }, board: "half" };
/** @param {Record<string, any>} [over] */
const session = (over = {}) => ({ ...P.newSession, phase: "running", step, agreed: true, camera: "on", found: {}, looks: { on: true, usedToday: 3, most: 60, thisBuild: 2 }, ...over });
/** @param {Record<string, any>} [over] @param {Record<string, any>} [props] */
const panel = (over, props = {}) => {
  const shown = { session: session(over), circuit: null, pointing: null, talk: null, talkView: P.emptyTalk, onPress: () => {}, onPoint: () => {}, onLook: () => {}, ...props };
  return stepTree(shown);
};
/** @param {any} props */
function stepTree(props) {
  return P.stepBody(props);
}
const names = (/** @type {any} */ tree) => find(tree, (node) => node.type === "button").map((node) => wordsIn(node).trim());

test("a second tap in the same place on a button that has just come up there is dropped, as on the hub's other pages", () => {
  assert.match(text("src/benchcam.tsx"), /import \{ dropSecondTaps \} from "\.\.\/second-tap\.js";/);
  assert.match(text("src/benchcam.tsx"), /\ndropSecondTaps\(document\);\n[^]*render\(/);
  assert.match(text("src/benchcam/ui/bench-page.tsx"), /const plan = reached\.current \?\? session\.plan;/);
  assert.match(text("src/benchcam/ui/bench-page.tsx"), /createByHand\(\{[^]*?\n        now: \(\) => Date\.now\(\),\n        awake: stayAwake,/, "with a clock that moves, or the second Done would never be let through");
});

test("the step's buttons are the ones he's told about, and only the ones that do something", () => {
  assert.deepEqual(names(panel()), ["Done", "Back", "Say it again", "Is it this one?", "Take a closer look", "Wait for me"]);
  assert.deepEqual(names(panel({ waiting: true })).at(-1), "Carry on");
  assert.deepEqual(names(panel({ looks: P.noLooks })), ["Done", "Back", "Say it again", "Is it this one?", "Wait for me"], "no closer look with looks off");
  assert.deepEqual(names(panel({ step: { ...step, kind: "check", mark: null } })), ["Done", "Back", "Say it again", "Take a closer look", "Wait for me"], "nothing to point at");
  assert.deepEqual(names(panel({ step: { ...step, kind: "look", mark: null } })), ["Look at the whole board", "Back", "Say it again", "Skip this look", "Wait for me"]);
  assert.deepEqual(names(panel({ step: { ...step, kind: "look", mark: null }, looks: P.noLooks }))[0], "Done");
  assert.deepEqual(names(panel({ step: { ...step, kind: "look", mark: null }, lookedOver: true })), ["Done", "Back", "Say it again", "Look at it again", "Wait for me"], "once he's looked, Done is the way on");
  assert.deepEqual(names(panel({ step: { ...step, step: 9 } }))[0], "Done, that's the last step");
  const back = (/** @type {any} */ over) => find(panel(over), (node) => node.type === "button" && wordsIn(node).trim() === "Back")[0].props.disabled;
  assert.deepEqual([back({}), back({ step: { ...step, step: 1 } })], [false, true]);
});

test("the whole board as it's drawn is a tap away wherever he's asked to go over it, and only once the page has it", () => {
  const drawings = (/** @type {string} */ kind, /** @type {any} */ circuit) => find(panel({ step: { ...step, kind, mark: null } }, { circuit }), (node) => node.type?.name === "Drawing").length;
  assert.deepEqual(["look", "check", "wire", "part", "power"].map((kind) => drawings(kind, { parts: [] })), [1, 1, 0, 0, 0]);
  assert.equal(drawings("look", null), 0);
  const folds = (/** @type {string} */ kind, /** @type {string | null} */ model) => find(panel({ step: { ...step, kind, mark: null } }, { model }), (node) => node.type?.name === "PieceFold").length;
  assert.deepEqual([folds("piece", "0a1b2c3d"), folds("piece", null), folds("wire", "0a1b2c3d")], [1, 0, 0], "and a printed model's step has its own");
  assert.match(text("src/benchcam/ui/bench-page.tsx"), /<StepPanel session=\{session\} slow=\{view\.slow\} model=\{view\.model\} circuit=\{view\.circuit\}/);
});

test("two rings side by side or one over the other never have their names on top of each other, or over a ring, or off the picture", () => {
  const stage = { width: 412, height: 266 };
  for (const [a, b] of [[{ x: 57, y: 346 / 1.5 }, { x: 57, y: 364 / 1.5 }], [{ x: 57, y: 250 }, { x: 57, y: 262 }], [{ x: 390, y: 10 }, { x: 390, y: 22 }], [{ x: 200, y: 100 }, { x: 214, y: 100 }], [{ x: 8, y: 258 }, { x: 24, y: 246 }]]) {
    const rings = [{ hole: "tp3", at: a }, { hole: "tn3", at: b }];
    const [one, two] = P.labelSpots(rings, rings, 9, stage);
    assert.ok(Math.abs(one.x - two.x) >= 62 || Math.abs(one.y - two.y) >= 22, JSON.stringify([a, b, one, two]));
    for (const at of [one, two]) {
      assert.ok(at.x >= 31 && at.x <= stage.width - 31 && at.y >= 11 && at.y <= stage.height - 11, JSON.stringify(at));
      for (const ring of rings) assert.ok(Math.abs(at.x - ring.at.x) >= 31 + 8 || Math.abs(at.y - ring.at.y) >= 11 + 8, `${JSON.stringify(at)} covers ${JSON.stringify(ring)}`);
    }
  }
});

test("the step is one line, then why, what it looks like without saying it twice, and how he knows it's done", () => {
  const words = wordsIn(panel()).replace(/\s+/g, " ");
  assert.match(words, /470 ohm resistor: the bottom plus rail and c8\./);
  assert.match(words, /Done when: One end is in each\./);
  assert.match(words, /A small bead with a wire at each end\./);
  assert.equal(P.looksLike({ say: "Its bands are yellow, purple, brown, gold.", need: step.need }), "A small bead with a wire at each end.");
  assert.equal(P.looksLike({ say: "x", need: null }), "");
  assert.match(words, /2 closer looks used on this build, 57 left today\./);
  assert.match(wordsIn(panel({ jarvis: { here: false, muted: null } })), /Jarvis isn't running, so he can't talk/);
  assert.match(wordsIn(panel({ jarvis: { here: true, muted: true } })), /The room's microphone is muted/);
  assert.match(wordsIn(panel({ looks: { on: true, usedToday: 60, most: 60, thisBuild: 4 } })), /All 60 of today's closer looks are used\./);
  assert.match(wordsIn(panel({ step: null })), /Getting your step/);
});

test("each way it can't start says what to do and gives the button for it", () => {
  /** @param {Record<string, any>} over @param {Record<string, any>} [props] */
  const start = (over, props = {}) => P.StartPanel({ session: { ...P.newSession, ...over }, builds: [], written: [], choices: [], camera: "", stepless: false, claude: true, piece: false, writing: false, onWrite: () => {}, practice: false, kept: null, over: "", onStart: () => {}, onAgain: () => {}, onCamera: () => {}, onHand: () => {}, ...props });
  const alone = P.byHandWords;
  const plan = { title: "One LED", step: 2, of: 9 };
  assert.deepEqual(names(start({ phase: "ready", plan })), ["Start", alone]);
  assert.match(wordsIn(start({ phase: "ready", plan })), /Prop the phone about 30 cm above the board/);
  const first = { ...plan, step: 1 };
  assert.match(wordsIn(start({ phase: "ready", plan: first })), /Get the parts out first, and a multimeter/);
  for (const [why, card] of [["part way through", start({ phase: "ready", plan })], ["the practice has no parts", start({ phase: "ready", plan: first }, { practice: true })], ["nor has a printed model", start({ phase: "ready", plan: first }, { piece: true })]]) assert.doesNotMatch(wordsIn(card), /Get the parts out/, why);
  assert.match(wordsIn(start({ phase: "ready", plan })), /Claude is sent a picture when you ask for one.*the board and a little round it, or everything the camera sees when you ask what a part is/, "before the camera's on, not in a file he'd never read");
  assert.match(wordsIn(start({ phase: "ready", plan }, { piece: true })), /a step\. It's everything the camera sees\./, "a printed model has no board to cut the picture down to");
  assert.doesNotMatch(wordsIn(start({ phase: "ready", plan }, { claude: false })), /Claude/, "and nothing about Claude when no picture can go to him");
  assert.deepEqual(names(start({ phase: "stopped", plan, words: "x", taken: true })), ["Use this phone instead", alone]);
  assert.deepEqual(names(start({ phase: "shut", words: "x" })), ["Try again"]);
  const links = (/** @type {any} */ tree) => find(tree, (node) => node.type === "a").map((node) => node.props.href);
  assert.deepEqual([names(start({ phase: "shut", words: "x", login: true })), links(start({ phase: "shut", words: "x", login: true }))], [[], ["/#home"]]);
  const kept = { id: "drawn-0123abcd", title: "One LED", step: 5, of: 9 };
  const again = start({ phase: "ready", plan: { ...plan, step: 1 } }, { kept });
  assert.deepEqual([links(again)[0], names(again)], ["#resume=drawn-0123abcd", ["Start again from step 1", alone]], "a build he left half way is offered from there first");
  const other = start({ phase: "ready", plan }, { builds: [{ ...kept, id: "drawn-89abcdef", title: "A buzzer" }], written: [{ id: "one", title: "One", steps: 3 }] });
  assert.match(wordsIn(other), /Build something else/, "an open build isn't the only one he can get to");
  assert.deepEqual(links(other), ["#resume=drawn-89abcdef", "circuits.html", "/#workshop/models", "#guide=one"]);
  assert.match(wordsIn(again), /Carry on from step\s+5/);
  assert.deepEqual(names(start({ phase: "stopped", plan, words: "x" }, { kept })), ["Start", alone]);
  const practice = start({ phase: "ready", plan }, { practice: true });
  assert.match(wordsIn(practice), /Start the practice on the laptop first.*looking straight at the laptop/s);
  assert.doesNotMatch(wordsIn(practice), /30 cm|looking straight down|books/, "a laptop's screen isn't looked down at");
  const empty = start({ phase: "empty" }, { builds: [{ id: "starter-one-led", title: "One LED", step: 3, of: 9 }], written: [{ id: "room", title: "The room board", steps: 20 }] });
  assert.deepEqual(links(empty), ["#resume=starter-one-led", "circuits.html", "/#workshop/models", "#guide=room"], "what he left half way, the studio, then the build guides, each opening here");
  let opened = 0;
  const twice = find(start({ phase: "empty" }, { builds: [{ id: "starter-one-led", title: "One LED", step: 3, of: 9 }], written: [{ id: "room", title: "The room board", steps: 20 }], onAgain: () => (opened += 1) }), (node) => node.type === "a" && `${node.props.href}`.startsWith("#"));
  const was = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: { hash: "#guide=room" } });
  for (const link of twice) link.props.onClick({ currentTarget: { getAttribute: () => link.props.href } });
  if (was === undefined) Reflect.deleteProperty(globalThis, "location");
  else Object.defineProperty(globalThis, "location", was);
  assert.equal(opened, 1, "the one the address already names is opened by hand, since the browser does nothing with that tap");
  assert.match(wordsIn(start({ phase: "empty" }, { over: P.handFinishedWords })), /That's it built/, "what's just been finished is said here");
  assert.deepEqual([P.overWords(P.handClosedWords, false), P.overWords("", false)], [P.handClosedWords, ""]);
  assert.deepEqual([P.overWords(P.handClosedWords, true), P.overWords("", true), P.overWords(P.handFinishedWords, true)], [P.guestPutAwayWords, P.guestPutAwayWords, P.handFinishedWords], "with guests here his own build is hidden, not closed");
  const page = readFileSync(new URL("./src/benchcam/ui/bench-page.tsx", import.meta.url), "utf8");
  assert.match(page, /const guestsOnly = session\.phase === "empty" && view\.eye\.kind === "guest";\n[^]{0,60}if \(!guestsOnly\) return;\n[^\n]*void bench\.begin\(null\)\), guestLookMs\);/, "and it's back by itself once they've gone");
  assert.match(page, /const shut = session\.phase === "shut" && !session\.login;\n[^]{0,60}if \(!shut\) return;\n[^\n]*void bench\.begin\(wantedIn\(location\.hash\)\)\), guestLookMs\);/, "and so is one that couldn't open for a lockdown or no signal, but never one that's logged out");
  assert.match(page, /over=\{session\.plan === null \? overWords\(handView\.over\?\.words \?\? "", view\.eye\.kind === "guest"\) : ""\}/);
  assert.match(wordsIn(empty), /Pick something to build/);
  const stepless = (/** @type {Record<string, any>} */ props) => start({ phase: "shut", words: "x" }, { stepless: true, ...props });
  const ask = stepless({ claude: true });
  assert.deepEqual([names(ask), names(stepless({ claude: true, writing: true }))], [["Ask Claude for the steps"], ["Claude's writing the steps..."]]);
  assert.match(wordsIn(ask), /This sends Claude drawings of the pieces/, "said before he taps, not after");
  const off = stepless({ claude: false });
  assert.deepEqual([names(off), links(off)], [[], ["/#workshop/models"]], "with the switch off there's no button that asks Claude");
  assert.match(wordsIn(off), /switched off on the server/);
  const model = start({ phase: "ready", plan }, { piece: true });
  assert.match(wordsIn(model), /Prop your phone so the pieces on your desk are in the picture.*Lean the phone against a mug/s);
  assert.doesNotMatch(wordsIn(model), /board/, "a printed model has no board");
  assert.equal(find(start({ phase: "ready", plan }, { choices: [{ id: "a", label: "Back" }] }), (node) => node.type === "select").length, 0);
  assert.equal(find(start({ phase: "ready", plan }, { choices: [{ id: "a", label: "Back" }, { id: "b", label: "Front" }] }), (node) => node.type === "select").length, 1, "a picker only with more than one camera");
});

test("the corners are named for the board he has, with where each one is", () => {
  const find1 = (/** @type {Record<string, any>} */ over) => P.FindPanel({ session: { ...P.newSession, phase: "running", step, ...over }, onBoard: () => {}, onUntap: () => {}, onAgree: () => {}, onAgain: () => {} });
  assert.match(wordsIn(find1({})), /Tap hole j1/);
  assert.match(wordsIn(find1({ board: "full", taps: [{ x: 1, y: 1 }] })), /Tap hole j63/);
  assert.match(wordsIn(find1({ taps: [{}, {}, {}] })), /Tap hole a1 /);
  assert.deepEqual(names(find1({ found: {} })), ["That's it", "Try again"]);
  assert.ok(names(find1({ taps: [{}] })).includes("Undo") && !names(find1({})).includes("Undo"));
  assert.deepEqual([P.cornerAt("half", 0), P.cornerAt("half", 2)].map(({ x, y }) => [x < 100, y < 46]), [[true, true], [false, false]]);
});

test("the ring's labels say rail for a rail, and the part in his hand is drawn as the studio draws it, bands and all", () => {
  assert.deepEqual(["a5", "tp8", "bn3"].map(P.holeLabel), ["a5", "+ rail", "\u2212 rail"]);
  assert.equal(P.partFor(step.need).value, 470);
  assert.equal(P.partFor({ kind: "led", name: "blue LED", look: "", colour: "blue" }).colour, "blue");
  for (const kind of ["wire", "meter", "piece"]) assert.equal(P.partFor({ kind, name: kind, look: "" }), null, "drawn here, since the studio has none");
  assert.match(text("src/benchcam/ui/need-picture.tsx"), /import \{ PartShape, trayParts, wireHues \} from "\.\.\/\.\.\/circuits\/ui\/part-shapes\.js";/);
  for (const kind of P.kinds) assert.equal(P.partFor({ kind, name: kind, look: "" })?.kind, kind, `${kind} has a picture to pick it up by`);
});

test("words on the page are short, plain and British, and none says a circuit is safe", () => {
  for (const [name, words] of Object.entries(P)) {
    if (typeof words !== "string" || !name.endsWith("Words")) continue;
    assert.ok(words.length <= 200, `${name} is ${words.length} long`);
    assert.doesNotMatch(words, /\bsafe\b|correct|homography|worker|session|API\b|token/i, name);
  }
});

test("the dots and the rings are only ever on holes his board has: rails come in groups of five, and each maker starts them somewhere else", () => {
  const lens = [30, 0, 100, 0, 30, 100, 0, 0, 1];
  const missing = ["tp", "tn", "bp", "bn"].flatMap((row) => Array.from({ length: 63 }, (_, index) => index + 1).filter((column) => column % 6 === 1 || column > 60).map((column) => `${row}${column}`));
  const found = { board: "full", h: lens, lens: { h: lens, k: 0, x: 960, y: 540 }, rails: { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } }, railsSeen: { top: true, bottom: true }, missing, holes: 830, pitch: 30, light: true, sure: true };
  const dots = P.gridHoles(found);
  assert.equal(dots.length, 14 * 63 - missing.length);
  assert.deepEqual(["tp1", "tp6", "bp37", "bp38", "a37", "j63"].map((hole) => dots.includes(hole)), [false, true, false, true, true, true]);
  const [ring] = P.ringed(found, { k: 1, x: 0, y: 0 }, ["bp37"]);
  const [beside] = P.ringed(found, { k: 1, x: 0, y: 0 }, ["bp36"]);
  assert.deepEqual([ring.hole, ring.at], ["bp37", beside.at], "a ring for a rail hole he hasn't got goes on the one next to it");
});
