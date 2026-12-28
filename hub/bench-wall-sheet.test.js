// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";

const built = await build({ entryPoints: [new URL("./src/bench/wall-sheet.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
const { askMs, loginWords, putOnWall } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

test("On the wall sends what's open in the studio once and says what the hub said, and a refusal is said, not hidden", async () => {
  /** @type {unknown[]} */
  const sent = [];
  const answer = (/** @type {number} */ status, /** @type {unknown} */ reply) => async (/** @type {string} */ path, /** @type {unknown} */ body) => (sent.push([path, body]), { status, reply });
  assert.deepEqual(await putOnWall("circuit", "0123abcd", answer(200, { shown: true, wall: "opened", say: "It's on the wall." })), { on: true, words: "It's on the wall." });
  assert.deepEqual(sent, [["/api/bench/show", { what: "circuit", id: "0123abcd" }]]);
  assert.deepEqual(await putOnWall("pc", "0123abcd", answer(409, { error: "A walk-through is open on the workbench. Stop that first, then try again" })), { on: false, words: "A walk-through is open on the workbench. Stop that first, then try again." });
  assert.deepEqual(await putOnWall("pc", null, async () => { throw new Error("gone"); }), { on: false, words: "Couldn't reach the hub." });
});

test("logged out it says to log in with a way there, and a hub that never answers isn't waited on for ever", async (t) => {
  const before = process.getActiveResourcesInfo().filter((one) => one === "Timeout").length;
  assert.deepEqual(await putOnWall("circuit", "0123abcd", async () => ({ status: 401, reply: { error: "Unauthorized" } })), { on: false, words: loginWords });
  assert.equal(process.getActiveResourcesInfo().filter((one) => one === "Timeout").length, before, "and nothing's left waiting once it's answered");
  const sheet = readFileSync(new URL("./src/bench/wall-sheet.tsx", import.meta.url), "utf8");
  assert.match(sheet, /shown\.words === loginWords \? \(\s*<a class=\{`\$\{prefix\}-pill`\} href=\{what === "pc" \? "\/#pc" : "\/#circuits"\}>\s*Log in/);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const waiting = putOnWall("circuit", "0123abcd", () => new Promise(() => undefined));
  t.mock.timers.tick(askMs);
  assert.deepEqual(await waiting, { on: false, words: "Couldn't reach the hub." });
});

test("both studios have it in their menus, last, and only for a circuit or build that's saved and isn't a lesson's", () => {
  for (const [studio, prefix, saved] of [["circuits", "cs", "state.doc.id !== null && lesson === null"], ["pc", "pc", "state.doc.id !== null && lessons.learning === null"]]) {
    const bar = readFileSync(new URL(`./src/${studio}/ui/top-bar.tsx`, import.meta.url), "utf8");
    const items = [...bar.matchAll(new RegExp(`class="${prefix}-menu-item"[^>]*onClick=\\{([^}]*)\\}`, "g"))].map((found) => found[1]);
    assert.equal(items.at(-1), "props.onWall", studio);
    const whole = readFileSync(new URL(`./src/${studio}/ui/studio.tsx`, import.meta.url), "utf8");
    assert.ok(whole.includes(`onWall={\n          ${saved}`), studio);
  }
});
