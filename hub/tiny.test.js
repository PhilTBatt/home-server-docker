// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";

const folder = new URL("./tiny/", import.meta.url);
const names = readdirSync(folder).sort();
const read = (/** @type {string} */ name) => readFileSync(new URL(name, folder), "utf8");
const page = read("index.html");
const scripts = names.filter((name) => name.endsWith(".js"));
const sheets = names.filter((name) => name.endsWith(".css"));
const code = scripts.map(read).join("\n");
const styles = sheets.map(read).join("\n");
const holder = readFileSync(new URL("./tiny.html", import.meta.url), "utf8");
const caddy = readFileSync(new URL("../caddy/Caddyfile", import.meta.url), "utf8");

const mostWeightsBytes = 4_194_304;
const mostFileBytes = 1_048_576;
const mostFolderBytes = 6_291_456;
const fontsLicence = "OFL.txt";
const refusedInTheFrame = /allow-(?:same-origin|top-navigation|popups|forms)/;

const storiesFromTheOtherEngine = [
  { story: 1, who: 0, wild: 0, pieces: 149, sha256: "f474a97ee2bf868db94d5c4fb4a54cbe702a278765ac23a241463ffdb9bd0518" },
  { story: 4821, who: 1, wild: 2, pieces: 152, sha256: "17c8c96d7b955c36375e2da340c8419711a85ffe04712e5404c308a309316bef" },
  { story: 65535, who: 3, wild: 4, pieces: 208, sha256: "4d1c28575498a54d934f10daae5c0fb7d147f9c26afef825c01e3705ef143ecd" },
];

/**
 * @param {Buffer} bundle
 * @param {string} label
 */
function modelIn(bundle, label) {
  const whole = (/** @type {number} */ at) => (at + 3) & ~3;
  assert.equal(bundle.toString("latin1", 0, 4), "TNYS");
  for (let at = 12, left = bundle.readUInt32LE(8); left > 0; left -= 1) {
    const name = bundle.toString("latin1", at + 2, at + 2 + bundle[at + 1]);
    const size = at + 2 + bundle[at + 1];
    const start = whole(size + 4);
    const end = start + bundle.readUInt32LE(size);
    if (bundle[at] === 1 && name === label) return new Uint8Array(bundle.subarray(start, end));
    at = whole(end);
  }
  assert.fail(`no ${label} model in the weights`);
}

test("the tiny AI's folder holds its page, its weights and the page's own scripts, styles and fonts, as plain files Caddy serves", () => {
  assert.ok(names.includes("index.html"), "the page");
  assert.ok(names.includes("models.bin"), "the weights, which the page reads beside it");
  const others = names.filter((name) => !["index.html", "models.bin", fontsLicence].includes(name));
  assert.deepEqual(others.filter((name) => !/^[a-z0-9][a-z0-9-]*\.(js|css|woff)$/.test(name)), [], "anything else in it is one of the page's own scripts, style sheets or fonts, named in lowercase, but for the fonts' licence");
  for (const name of names) assert.ok(lstatSync(new URL(name, folder)).isFile(), `${name} is a plain file, never a link or a folder`);
  const hidden = (/\n\t\t\thide ([^\n]+)\n/.exec(caddy)?.[1] ?? "").split(" ");
  assert.ok(hidden.includes("src") && hidden.includes("node_modules"));
  for (const part of ["tiny", ...names]) assert.ok(!hidden.includes(part), `${part} isn't a name the file server hides`);
});

test("its weights and its page stay small enough for a phone, the repo and a batch of patches", () => {
  const sizes = names.map((name) => lstatSync(new URL(name, folder)).size);
  const weights = lstatSync(new URL("models.bin", folder)).size;
  assert.ok(weights > 0 && weights <= mostWeightsBytes, `models.bin is ${weights} bytes`);
  for (const [at, name] of names.entries()) if (name !== "models.bin") assert.ok(sizes[at] > 0 && sizes[at] <= mostFileBytes, `${name} is ${sizes[at]} bytes`);
  assert.ok(sizes.reduce((sum, size) => sum + size, 0) <= mostFolderBytes);
  const attributes = readFileSync(new URL("../.gitattributes", import.meta.url), "utf8").split("\n");
  assert.ok(attributes.includes("*.bin binary"), "git keeps the weights byte for byte, never turning their line ends round");
  for (const name of names.filter((one) => one.endsWith(".woff"))) assert.ok(readFileSync(new URL(name, folder)).subarray(0, 8000).includes(0), `${name} has a zero byte near its start, so git treats it as binary too`);
  assert.match(page + code, /["'`]models\.bin["'`?]/, "the page reads the weights by their name beside it");
});

test("the page keeps to the hub's policy as it is: no script or style written inside it and nothing from anywhere but its own folder", () => {
  const tags = [...page.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)];
  assert.ok(tags.length > 0, "it has a script");
  for (const [, attributes, inside] of tags) {
    assert.match(attributes, /\ssrc="[^"]+"/, "every script is a file of its own");
    assert.equal(inside.trim(), "", "with nothing written inside the tag");
  }
  assert.doesNotMatch(page, /<style\b/i, "styles are in a .css file beside it");
  assert.doesNotMatch(page, /\sstyle\s*=/i, "no style attributes, which the policy refuses");
  assert.doesNotMatch(page, /\son[a-z]+\s*=/i, "no on... handlers, which the policy refuses");
  assert.doesNotMatch(page, /<(iframe|frame|object|embed|base|form|portal)\b|http-equiv/i, "nothing that frames, loads or sends from the page itself");
  const addresses = [...page.matchAll(/\s(?:src|href|srcset|poster|data)\s*=\s*["']([^"']*)["']/gi)].map((one) => one[1]);
  for (const address of addresses) assert.ok(names.includes(address.split(/[?#]/)[0]) || address.startsWith("#"), `${address} is a file in the folder: the credit for what it learned goes in as words, and nothing is loaded from elsewhere`);
  for (const [, inside] of styles.matchAll(/url\(\s*["']?([^"')]*)/gi)) assert.ok(names.includes(inside.split(/[?#]/)[0]), `the style sheets load ${inside} from the folder only, never a data: address, which the policy refuses`);
  assert.doesNotMatch(styles, /@import/i);
});

test("its scripts build no code from text, set no style or handler attributes, and run as plain files under script-src 'self'", () => {
  assert.ok(scripts.length > 0);
  assert.doesNotMatch(code, /\beval\(|new Function\(|setTimeout\(\s*["'`]|setInterval\(\s*["'`]/, "no code from text");
  assert.doesNotMatch(code, /setAttribute\(\s*["'`](style|on[a-z]+)["'`]/i, "styles go through element.style, never the attribute");
  assert.doesNotMatch(code, /\bWebAssembly\b|importScripts\(\s*["'`]https?:|import\(\s*["'`]https?:/, "no WebAssembly and nothing loaded from another site");
  assert.doesNotMatch(code, /javascript:/i);
});

test("it's the real page, not a stand-in: it loads its engine and then its page, reads its weights, plays by itself on the wall and knows the phone's frame", () => {
  assert.deepEqual([...page.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/gi)].map((one) => one[1]), ["engine.js", "page.js"]);
  assert.ok(names.includes("engine.js") && names.includes("page.js"));
  assert.match(read("page.js"), /\bfetch\("models\.bin"/);
  assert.match(read("page.js"), /FROM === "wall"/);
  assert.match(read("page.js"), /FROM === "app"/);
  const fonts = [...styles.matchAll(/url\(\s*["']?([^"')]*\.woff)/gi)].map((one) => one[1]).sort();
  assert.deepEqual(fonts, names.filter((name) => name.endsWith(".woff")), "every font in the folder is one its style sheet uses, and every one it uses is there");
});

test("its fonts travel with their licence: the SIL Open Font License's own words, under both fonts' copyright lines", () => {
  const licence = read(fontsLicence);
  const mapFonts = readFileSync(new URL("./map/fonts/OFL.txt", import.meta.url), "utf8");
  const words = (/** @type {string} */ text) => text.slice(text.indexOf("This Font Software is licensed under the SIL Open Font License, Version 1.1.")).trim();
  assert.match(licence, /^Copyright 2011 The Lora Project Authors \(https:\/\/github\.com\/cyrealtype\/Lora-Cyrillic\), with Reserved Font Name "Lora"\.\nDigitized data copyright 2012-2016, The Mozilla Foundation and Telefonica S\.A\.\n\n/);
  assert.equal(words(licence), words(mapFonts), "word for word the text beside the map's font");
});

test("the engine and the weights in the folder write the very stories the same model's other engine writes, piece for piece", () => {
  const page = /** @type {{ Tiny?: any }} */ (vm.createContext({}));
  vm.runInContext(read("engine.js"), page);
  assert.ok(page.Tiny !== undefined, "engine.js gives the page its engine");
  const model = page.Tiny.load(modelIn(readFileSync(new URL("models.bin", folder)), "done"));
  for (const { story, who, wild, pieces, sha256 } of storiesFromTheOtherEngine) {
    const ids = Array.from(page.Tiny.story(model, story, who, wild), (/** @type {{ tok: number }} */ piece) => piece.tok);
    assert.deepEqual([ids.length, createHash("sha256").update(ids.join(" ")).digest("hex")], [pieces, sha256], `story ${story}`);
  }
});

/**
 * @param {string} tag
 * @returns {any}
 */
function drawnPart(tag) {
  const one = { tag, parentNode: /** @type {any} */ (null), children: /** @type {any[]} */ ([]), attributes: /** @type {Record<string, string>} */ ({}), text: "", hidden: false, innerHTML: "", id: "", className: "", type: "", title: "" };
  return Object.assign(Object.defineProperty(one, "textContent", {
    get: () => one.text,
    set(/** @type {string} */ value) {
      one.text = value;
      for (const child of one.children) child.parentNode = null;
      one.children = [];
    },
  }), {
    dataset: {},
    appendChild(/** @type {any} */ child) {
      child.parentNode = one;
      one.children.push(child);
      return child;
    },
    setAttribute: (/** @type {string} */ name, /** @type {string} */ value) => void (one.attributes[name] = value),
    addEventListener: (/** @type {string} */ name, /** @type {() => void} */ act) => Object.assign(one, { [name]: act }),
    contains: () => false,
    querySelector: (/** @type {string} */ wanted) => one.children.find((child) => wanted === child.tag || (wanted.startsWith(".") && child.className.split(" ").includes(wanted.slice(1)))) ?? null,
  });
}

/** @param {any} api @param {Record<string, any>} drawn */
function stopsOf(api, drawn) {
  const whole = read("page.js");
  const page = /** @type {any} */ (vm.createContext({ document: { activeElement: null, getElementById: (/** @type {string} */ id) => (drawn[id] ??= drawnPart("div")), createElement: drawnPart }, Math, performance }));
  page.window = page;
  vm.runInContext(read("engine.js"), page);
  vm.runInContext(whole.slice(0, whole.lastIndexOf("\n(function () {")), page);
  return page.TinyStops(api);
}

test("why it makes things up: a story that ends soon after the strange word says how far it got, and never that it's still writing", () => {
  const step = (/** @type {number} */ p) => ({ sampled: true, choices: [{ p }] });
  const rec = { forced: [{ index: 20, tok: 3, was: 4 }], steps: Array.from({ length: 26 }, () => step(0.5)), done: false };
  /** @type {Record<string, any>} */
  const drawn = {};
  const stop = stopsOf({ rec: () => rec, chip: String, pct: (/** @type {number} */ p) => `${p * 100}%`, fmt: String, esc: String, S: { wild: 0 }, M: {} }, drawn).find((/** @type {any} */ one) => one.title === "Why it makes things up");
  const words = () => {
    stop.update();
    return drawn.s9o.innerHTML;
  };
  assert.match(words(), /Writing what comes next/);
  rec.done = true;
  assert.match(words(), /moved on 5 pieces[^]*over the 5 after, 50%/);
  assert.doesNotMatch(words(), /Writing what comes next/);
  rec.steps.length = 21;
  assert.match(words(), /The story ended there/);
  rec.steps = Array.from({ length: 60 }, () => step(0.5));
  assert.match(words(), /moved on 15 pieces[^]*over the 15 after/);
});

test("a row of choices keeps its buttons when it's drawn again, so a tap that's half done still counts", () => {
  /** @type {Record<string, any>} */
  const drawn = {};
  const models = ["Start", "End"].map((name) => ({ name }));
  const stop = stopsOf({ models, copyName: (/** @type {any} */ one) => one.name, stepsText: () => "", plain: () => ({ toks: [], plen: 1 }), esc: String, fmt: String, S: {}, M: {} }, drawn).find((/** @type {any} */ one) => one.title.startsWith("How it learned"));
  stop._m = 1;
  drawn.s10m = drawnPart("div");
  drawn.s10m.parentNode = drawnPart("div");
  stop.update();
  const before = [...drawn.s10m.children];
  assert.equal(before.length, 2);
  stop.update();
  assert.ok(before.every((one) => one.parentNode === drawn.s10m), "the same buttons");
  before[0].click();
  assert.deepEqual(drawn.s10m.children.map((/** @type {any} */ one) => one.attributes["aria-checked"]), ["true", "false"]);
});

test("Break it keeps its buttons too while the story's written and the heads are measured, with what's chosen and measured brought up to date", () => {
  const whole = read("page.js");
  /** @type {Record<string, any>} */
  const drawn = {};
  const page = /** @type {any} */ (vm.createContext({ S: { bk: { kind: "head", layer: 0, head: 0 } }, M: { layers: 2, heads: 3 }, BK_KINDS: [{ id: "attn", name: "Attention" }, { id: "head", name: "One head" }], $: (/** @type {string} */ id) => (drawn[id] ??= drawnPart("div")), document: { activeElement: null, createElement: drawnPart }, compare: () => null, ablationOf: () => ({}), setPlaying: () => {}, invalidate: () => {} }));
  vm.runInContext(whole.slice(whole.indexOf("  function segButtons("), whole.indexOf("  function breakTitle(")), page);
  page.buildBreakControls();
  /** @returns {any[][]} */
  const buttons = () => ["bkPart", "bkLayer", "bkHead"].map((id) => drawn[id].children.filter((/** @type {any} */ one) => one.tag === "button"));
  const before = buttons();
  assert.deepEqual(before.map((row) => row.length), [2, 2, 3]);
  page.compare = () => ({ same: 0.75 });
  before[2][1].click();
  page.buildBreakControls();
  assert.ok(buttons().every((row, at) => row.length === before[at].length && row.every((one, i) => one === before[at][i])), "the same buttons");
  assert.deepEqual(before[2].map((one) => [one.attributes["aria-checked"], one.children.map((/** @type {any} */ small) => small.textContent)]), [["false", ["25%"]], ["true", ["25%"]], ["false", ["25%"]]]);
  assert.equal(drawn.bkHead.children.filter((/** @type {any} */ one) => one.className.includes("imp-key")).length, 1, "and one note under them");
  page.S.bk.kind = "attn";
  page.buildBreakControls();
  assert.deepEqual([drawn.bkHead.hidden, before[0].map((one) => one.attributes["aria-checked"])], [true, ["true", "false"]]);
});

test("it can't reach past its own frame: no parent, top, opener or frame element, no cookies, no other storage, and its own keys only in local storage", () => {
  assert.doesNotMatch(code, /\bparent\b|\bframeElement\b|\bopener\b/, "never the page that holds it");
  assert.doesNotMatch(code, /\b(?:window|self|globalThis)\.top\b|(?<![\w$.])top\s*\.\s*(?:location|document|window|frames|postMessage|opener|parent|name|history)\b/, "never the top window");
  assert.doesNotMatch(code, /document\s*\.\s*cookie/, "never the hub's cookies");
  assert.doesNotMatch(code, /\bindexedDB\b|\bcaches\b|\bsessionStorage\b|\bXMLHttpRequest\b/, "no storage but its own keys, and no second way to fetch");
  assert.doesNotMatch(code, /\bfetch\b(?!\(\s*["'`]models\.bin["'`])/, "every fetch is its own weights, by name");
  assert.doesNotMatch(code, /\blocalStorage\b(?!\.(?:getItem|setItem|removeItem)\(\s*["'`]tiny\.)/, "every key it keeps starts tiny., so it never reads, changes or clears the hub's own");
});

test("it sends nothing anywhere: it never reaches the hub's API, registers no worker of its own and never asks for the microphone or a camera", () => {
  assert.doesNotMatch(code, /\/api\//, "the hub's API is never asked");
  assert.doesNotMatch(code, /serviceWorker/, "only the phone page registers a worker");
  assert.doesNotMatch(code, /getUserMedia|mediaDevices|MediaRecorder|captureStream|getDisplayMedia/, "nothing here records");
  assert.doesNotMatch(code, /sendBeacon|new WebSocket|new EventSource/, "and it opens no line out");
});

test("the phone's page for it frames the page with the scripts it needs and nothing more, and its one link goes back to Workshop", () => {
  const frames = [...holder.matchAll(/<iframe\b([^>]*)><\/iframe>/g)].map((one) => one[1]);
  assert.equal(frames.length, 1);
  const attributes = Object.fromEntries([...frames[0].matchAll(/\s([a-z-]+)="([^"]*)"/g)].map((one) => [one[1], one[2]]));
  assert.deepEqual(attributes, { class: "ty-frame", title: "The tiny AI, writing a dinosaur story", sandbox: "allow-scripts", allow: "camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'", referrerpolicy: "no-referrer", src: "tiny/index.html?from=app" });
  assert.deepEqual([...holder.matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1]), ["#workshop"]);
  assert.doesNotMatch(holder, /<script/i, "it runs nothing of its own");
  assert.match(holder, /<link rel="stylesheet" href="style\.css">\n {4}<link rel="stylesheet" href="tiny\.css">/);
});

test("the frame is never given the hub's origin, a way to move the page that holds it, a window or a form", () => {
  const frames = [...holder.matchAll(/<iframe\b[^>]*>/g)].map((one) => one[0]);
  assert.ok(frames.length > 0);
  for (const frame of frames) assert.match(frame, /\ssandbox="allow-scripts"/, "with no allow-same-origin, the page in it has an origin of its own, so the hub's cookies, storage, pages and API replies aren't its to read");
  assert.doesNotMatch(holder, refusedInTheFrame);
});

test("Caddy lets only the hub's own pages frame the folder, and only the phone's page for it and the wall frame the hub's own files", () => {
  assert.match(caddy, /\n\t\t@tiny path \/tiny\/\*\n\t\theader @tiny Content-Security-Policy "frame-ancestors 'none'" "frame-ancestors 'self'"\n\t\theader @tiny X-Frame-Options SAMEORIGIN\n\t\theader @tiny Access-Control-Allow-Origin \*\n/);
  assert.match(caddy, /\n\t\t@tiny_holder path \/tiny\.html \/wall\.html\n\t\theader @tiny_holder Content-Security-Policy "frame-src " "frame-src 'self' "\n/);
});

test("with no signal it says the hub couldn't be reached and what to do, not that a file is in the wrong folder", () => {
  assert.match(read("page.js"), /\}, \(\) => \{ throw new Error\("The hub couldn't be reached\. Check the signal, then reload this page\."\); \}\);/);
});

test("on a phone its story numbers, New story and its four views take a 44 px tap, and no words send you to a side the phone hasn't got", () => {
  const phone = read("page.css").slice(read("page.css").indexOf("@media (max-aspect-ratio: 1/1)"));
  assert.match(phone, /\.wbtn, \.new \{ position: relative; \}/, "each one's tap area is round itself, not the page");
  assert.match(phone, /\.wbtn::after, \.new::after \{ content: ""; position: absolute; [^}]*height: 44px;/);
  assert.match(phone, /\.modes button \{[^}]*min-height: 44px; \}/);
  assert.doesNotMatch(read("index.html"), /on the (?:right|left)/);
});

test("in the app every other button takes a 44 px tap without being drawn bigger, its small print is 12 px or more, and none of it touches the wall", () => {
  const css = read("page.css");
  const mine = css.slice(css.indexOf("@media", css.indexOf(".bk-text:focus-visible")));
  const areas = /\.from-app :is\(([^)]*)\)::after \{\s*content: ""; position: absolute; inset: min\(0px, calc\(\(100% - 44px\) \/ 2\)\);/.exec(mine);
  assert.ok(areas !== null);
  const made = new Set([...`${read("index.html")}${read("page.js")}`.matchAll(/<button[^>]*class="([a-z ]+)"/g)].map((one) => one[1].split(" ")[0]));
  assert.ok(made.has("btn") && made.has("how") && made.has("ibtn"));
  for (const name of [...made, "lname", "head", "seg", "stop-dots"].filter((one) => one !== "choice")) assert.ok(areas[1].includes(`.${name}`) || areas[1].includes(`.${name} button`) || areas[1].includes(`button.${name}`), name);
  assert.match(mine, /\.from-app \.choice \{ min-height: 44px; \}/);
  assert.match(mine, /\.from-app #scrub \{ height: 44px; \}/);
  assert.match(mine, /\.from-app :is\(#num, #who\) \{\s*height: 44px;/);
  for (const [, size] of mine.matchAll(/font-size: ([^;]+);/g)) assert.match(size, /^(max\(12px, |12px$|16px$)/);
  for (const line of mine.split("\n").filter((one) => /^ {2}\S/.test(one) && one.includes("{"))) assert.match(line, /^ {2}(\.from-app|html:has\(\.from-app\))/, `only the phone's: ${line}`);
});

test("held sideways in the app the story has the height of the screen beside what's inside it, and its bar is one row", () => {
  const css = read("page.css");
  const side = css.slice(css.indexOf("@media (max-height: 480px) and (min-aspect-ratio: 1/1)"));
  assert.match(side, /\.from-app:is\(\[data-mode="think"\], \[data-mode="stops"\]\) \.stage \{ display: grid;/);
  assert.match(side, /\.story-col \{ position: sticky; top: \.3rem; height: calc\(100vh - 4\.4rem\); height: calc\(100dvh - 4\.4rem\); \}/);
  assert.match(side, /\.story-frame \{ flex: 1; height: auto; min-height: 0; \}/);
  assert.match(side, /\.from-app \.transport \{ flex-wrap: nowrap;/);
});
