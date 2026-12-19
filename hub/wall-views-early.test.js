// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openWall } from "./wall-rig.js";
import { createPreactPages, pageViews } from "./wall-preact.js";
import { gettingAfterMs } from "./wall-retry.js";

const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const functions = [...wall.matchAll(/^function \w+\([^)]*\) \{\n[^]*?\n\}$/gm)].map((one) => one[0]);

/**
 * @param {string} id
 * @returns {Set<string>}
 */
function drawnFor(id) {
  const names = new Set();
  for (const body of functions) {
    if (!body.includes(`id === "${id}"`)) continue;
    for (const found of body.matchAll(/viewsFor\("([a-z0-9-]+)"\)/g)) names.add(found[1]);
  }
  return names;
}

test("a page's drawing file can be fetched early, once, without the wall saying it's waiting for it", async () => {
  /** @type {string[]} */
  const asked = [];
  /** @type {(views: unknown) => void} */
  let arrive = () => {};
  let at = 1_000_000;
  const pages = createPreactPages((url) => (asked.push(url), new Promise((done) => void (arrive = done))), () => {}, () => at);
  pages.early("wall-train-view");
  pages.early("wall-train-view");
  pages.early("../api/x");
  assert.deepEqual(asked, ["./dist/wall-train-view.js"]);
  at += gettingAfterMs * 5;
  assert.equal(pages.waiting(), false, "nothing on the wall has asked for it yet");
  const views = { drawTrains: () => {} };
  arrive(views);
  await new Promise((done) => setImmediate(done));
  assert.equal(pages.viewsFor("wall-train-view"), views, "the page has it the moment it wants it");
  assert.deepEqual(asked, ["./dist/wall-train-view.js"]);
});

test("each page's early files are the ones its drawing asks for, and every page that draws with one is listed", () => {
  for (const [id, names] of Object.entries(pageViews)) {
    for (const name of names) {
      assert.ok(existsSync(new URL(`./src/${name}.tsx`, import.meta.url)), `${name} has a source`);
      assert.match(wall, new RegExp(`viewsFor\\("${name}"\\)`), `${name} is drawn somewhere`);
    }
    const drawn = drawnFor(id);
    if (drawn.size > 0) for (const name of names) assert.ok(drawn.has(name), `${id} draws with ${name}`);
  }
  const ids = new Set([...wall.matchAll(/page\.id === "([a-z]+)" \? detailsShown/g)].map((one) => one[1]));
  assert.ok(ids.size >= 20, `${ids.size} pages read their words`);
  for (const id of ids) {
    const drawn = [...drawnFor(id)].filter((name) => name !== "wall-server3d-view");
    if (drawn.length > 0) assert.deepEqual([...drawn].filter((name) => !(pageViews[id] ?? []).includes(name)), [], `the ${id} page's files are all in pageViews`);
  }
});

test("when a page opens, its drawing file is on its way while its words are still being read", async () => {
  const opened = await openWall({ details: { train: () => new Promise(() => {}), server: () => new Promise(() => {}) } });
  assert.equal(opened.viewsAsked().includes("wall-train-view"), false);
  await opened.see(() => opened.hub.open("train", "Your trains"));
  assert.equal(opened.viewsAsked().includes("wall-train-view"), true);
  await opened.see(() => opened.hub.open("server", "The server"));
  assert.equal(opened.viewsAsked().includes("wall-city-view"), true);
});
