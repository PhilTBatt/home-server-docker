// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const built = await build({ entryPoints: [new URL("./src/studio/back.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const { arrive, createBack, stepsToApp } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/pc/ui/${name}`, import.meta.url), "utf8");

function studio() {
  /** @type {unknown[]} */
  const entries = [null];
  let at = 0;
  let left = false;
  /** @type {(() => void)[]} */
  const waiting = [];
  /** @type {(() => void)[]} */
  const heard = [];
  const go = (/** @type {number} */ by) =>
    waiting.push(() =>
      waiting.push(() => {
        if (at + by < 0) left = true;
        else if (at + by < entries.length) {
          at += by;
          for (const work of heard) work();
        }
      }),
    );
  const open = createBack({
    history: {
      get state() {
        return entries[at];
      },
      pushState: (/** @type {unknown} */ state) => {
        entries.splice(at + 1, entries.length, state);
        at += 1;
      },
      back: () => go(-1),
    },
    addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.push(work),
    setTimeout: (/** @type {() => void} */ work) => waiting.push(work),
  });
  const settle = () => {
    for (let turn = 0; turn < 50 && waiting.length > 0; turn++) waiting.shift()?.();
  };
  /** @type {string[]} */
  const up = [];
  const layer = (/** @type {string} */ name) => {
    up.push(name);
    const gone = open(() => {
      up.splice(up.indexOf(name), 1);
      gone();
    });
  };
  return { layer, settle, up, back: () => (go(-1), settle()), left: () => left };
}

test("Back closes the picker over the bench, then the menu under it, and only then leaves the studio", () => {
  const page = studio();
  page.layer("menu");
  page.layer("Pick a CPU");
  page.settle();
  page.back();
  assert.deepEqual([page.up, page.left()], [["menu"], false]);
  page.back();
  assert.deepEqual([page.up, page.left()], [[], false]);
  page.back();
  assert.equal(page.left(), true);
});

test("every window over the bench is a shared Sheet that closes on Back, and the menu does too", () => {
  assert.match(read("sheet.tsx"), /import \{ Sheet as Shared \} from "\.\.\/\.\.\/studio\/sheet\.js";/);
  assert.match(read("sheet.tsx"), /focusBack="\.stu-title-button, \.stu-door-top > h1"/);
  assert.match(read("top-bar.tsx"), /<TitleMenu\b[^]*open=\{props\.menuOpen\}\s*onOpen=\{props\.onMenu\}/);
  assert.match(readFileSync(new URL("./src/studio/title.tsx", import.meta.url), "utf8"), /useBack\(open, \(\) => onOpen\(false\)\);/);
  assert.match(read("studio.tsx"), /usePlace<PcTab>\(start\)/, "being inside is a layer too, so Back gives the front page");
  const files = readdirSync(new URL("./src/pc/ui/", import.meta.url)).filter((name) => /\.tsx?$/.test(name));
  for (const name of files) assert.doesNotMatch(read(name), /role="dialog"|<dialog/, `${name}: a window over the bench is a Sheet`);
  for (const name of ["picker-sheet.tsx", "ready-sheet.tsx", "builds-sheet.tsx"]) assert.match(read(name), /<Sheet\b/, name);
});

test("opened from the app, the arrow goes back to it; any other way it's a link to the Workshop", () => {
  const view = { location: { pathname: "/pc.html", search: "?from=app", hash: "" }, history: { state: /** @type {unknown} */ (null), replaceState: (/** @type {unknown} */ next) => (view.history.state = next) } };
  arrive(view);
  assert.equal(stepsToApp(view.history.state), -1);
  const bar = read("top-bar.tsx");
  assert.match(bar, /href="\/#studios" aria-label="Back to the hub" onClick=\{goBack\}/);
  assert.match(bar, /import \{ goBack \} from "\.\.\/\.\.\/studio\/back\.js";/);
  assert.match(readFileSync(new URL("./src/studio/back.ts", import.meta.url), "utf8"), /if \(steps === null \|\| event\.ctrlKey \|\| event\.metaKey \|\| event\.shiftKey\) return;\s*event\.preventDefault\(\);\s*history\.go\(steps\);/);
  assert.match(readFileSync(new URL("./src/pc.tsx", import.meta.url), "utf8"), /arrive\(window\);\s*if \(app !== null\)/);
  assert.deepEqual([...read("studio.tsx").matchAll(/href="\/(#[a-z/-]*)?"/g)].map((one) => one[1]), ["#pc"], "the Log in link comes back to the studio");
});
