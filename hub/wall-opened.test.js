// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { openedPath, tellOpened } from "./wall-opened.js";
import { openWall } from "./wall-rig.js";

/** @typedef {Awaited<ReturnType<typeof openWall>>} Wall */

/** @param {Wall} wall */
async function pointAndOpen(wall) {
  for (let step = 0; step < 40; step++) {
    await wall.key("ArrowUp", { repeat: step > 1 });
    if (wall.byId("bubble").classList.contains("on")) break;
  }
  await wall.key("Enter");
}

/** @param {Wall} wall */
function told(wall) {
  return wall.asks.filter((ask) => ask.path === openedPath).map((ask) => [ask.method, ask.body, ask.outlives === true]);
}

test("a page opened on the wall's own screen, by the TV's remote, is told to the hub once, by its name only", async () => {
  const wall = await openWall({ picture: { remote: true } });
  await pointAndOpen(wall);
  const sent = told(wall);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "POST");
  assert.ok(["server", "deals"].includes(/** @type {{ page: string }} */ (sent[0][1]).page));
  assert.deepEqual(Object.keys(/** @type {object} */ (sent[0][1])), ["page"]);
  assert.equal(sent[0][2], true, "it still goes if the screen's page is put away");
  await wall.key("Enter");
  assert.equal(told(wall).length, 1, "closing it again tells nothing");
  assert.deepEqual(wall.troubles, []);
});

test("nothing's told with guests here, from the phone's copy of the wall, or when the hub can't be reached", async () => {
  const guest = await openWall({ picture: { remote: true, mode: "guest" } });
  await pointAndOpen(guest);
  assert.ok(guest.byId("stage").classList.contains("opened"), "it still opens");
  assert.deepEqual(told(guest), []);
  /** @type {string[]} */
  const sent = [];
  const send = async (/** @type {string} */ path) => void sent.push(path);
  assert.equal(tellOpened("server", { touching: true, guest: false, send }), false);
  assert.equal(tellOpened("server", { touching: false, guest: true, send }), false);
  assert.equal(tellOpened("server", { touching: false, guest: false, send }), true);
  assert.equal(tellOpened("server", { touching: false, guest: false, send: () => Promise.reject(new TypeError("fetch failed")) }), true);
  assert.equal(tellOpened("server", { touching: false, guest: false, send: () => { throw new TypeError("fetch failed"); } }), true);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(sent, [openedPath]);
});
