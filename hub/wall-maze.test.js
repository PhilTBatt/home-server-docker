// @ts-check
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fakeCanvas } from "./drive-rig.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { look } from "./wall-look-maze.js";
import * as fixtures from "./wall-look-fixtures/maze.js";
import { lookPages } from "./wall-look-pages.js";
import { isLookPlace } from "./wall-look-places.js";
import { isLookPage } from "./wall-look.js";
import { createMazeLayer, fullMs, mazeAddress, mazeLayerClass, mazePath, mazeUp } from "./wall-maze.js";
import { replied } from "./page-rig.js";
import { openWall } from "./wall-rig.js";

/** @typedef {Awaited<ReturnType<typeof openWall>>} Wall */
/** @typedef {import("./maze-play.js").MazeView} MazeView */

const second = 1_000;
const homePage = { kind: "look", id: "home", title: "Home", under: "", bar: "tabs", at: "", opens: "next", guest: false, tabs: [{ id: "next", name: "Next", body: { kick: "Next", big: "Nothing", sub: "", rows: [], state: "ok", tone: "next", draw: null } }] };
const home = { kind: "home", home: homePage, notes: [], morning: null, leave: null, night: null };
const sky = { ...homePage, id: "sky", opens: "sky", tabs: [{ ...homePage.tabs[0], id: "sky" }] };

/** @type {Wall[]} */
const opened = [];
afterEach(() => {
  for (const wall of opened.splice(0)) assert.deepEqual(wall.troubles, []);
});

/** @param {Record<string, any>} [more] */
async function wallWith(more = {}) {
  /** @type {MazeView} */
  let now = { seq: 1, round: null, holds: [], won: null, best: null };
  const maze = (/** @type {any} */ one) => {
    if (one.path.includes("say=start:")) now = { seq: now.seq + 1, round: { n: (now.round?.n ?? 0) + 1, seed: 7, ageMs: 0, slots: [1] }, holds: [{ slot: 1, x: 0, y: 0, heardMs: 0, keys: true }], won: null, best: null };
    return new Promise((done) => setTimeout(() => done(now), 200));
  };
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const wall = await openWall({ picture: { look: "new", remote: true }, looks: { home, sky, maze: fixtures.usual }, replies: { [mazePath]: maze }, ...more });
  opened.push(wall);
  await wall.pass(second);
  return wall;
}

const layers = (/** @type {Wall} */ wall) => wall.page.querySelectorAll(`.${mazeLayerClass}`);
const asks = (/** @type {Wall} */ wall) => wall.asks.filter((/** @type {{ path: string }} */ one) => one.path.startsWith(mazePath)).map((/** @type {{ method: string, path: string }} */ one) => `${one.method} ${one.path}`);
const openMaze = async (/** @type {Wall} */ wall) => {
  await wall.see(() => wall.hub.open("maze", "Marble maze"));
  await wall.pass(2 * second);
};

test("the hub's page is one the new look draws, and only the maze's page is the maze", () => {
  assert.equal(typeof lookPages.maze, "function");
  assert.ok(isLookPlace("maze") && isLookPage(fixtures.usual) && isLookPage(fixtures.guests));
  assert.deepEqual([mazeUp({ page: "maze" }), mazeUp({ page: "games" }), mazeUp(null)], [true, false, false]);
  assert.ok(look.fits("maze", { kind: "maze" }) && !look.fits("maze", { look: "days" }));
  assert.deepEqual([mazeAddress(-1), mazeAddress(4, { say: "start:2" }), mazeAddress(4, { keys: true })], [`${mazePath}?after=-1`, `${mazePath}?after=4&say=start:2`, `${mazePath}?after=4&keys=1`]);
});

test("nothing's asked of the maze until its page is up, and another page, Back or a lockdown each stop it", async () => {
  /** @type {((wall: Wall) => void)[]} */
  const ways = [(wall) => wall.hub.open("sky", "Night sky"), (wall) => wall.hub.back(), (wall) => wall.hub.lock(true)];
  for (const away of ways) {
    const wall = await wallWith();
    assert.deepEqual([layers(wall).length, asks(wall).length], [0, 0]);
    await openMaze(wall);
    assert.equal(layers(wall).length, 1);
    assert.ok(asks(wall).length > 1 && asks(wall).every((one) => /^GET \/api\/wall\/maze\?after=-?\d+$/.test(one)), asks(wall).join());
    await wall.see(() => away(wall));
    await wall.pass(2 * second);
    assert.equal(layers(wall).length, 0);
    const before = asks(wall).length;
    await wall.pass(10 * second);
    assert.equal(asks(wall).length, before);
  }
});

test("space starts it from a keyboard, arrows roll it only then, and letting go of one is taken by the maze too", async () => {
  const wall = await wallWith();
  await openMaze(wall);
  await wall.key("ArrowRight");
  await wall.pass(second);
  assert.ok(!asks(wall).some((one) => one.includes("keys=1")), "before a round the arrows are the wall's");
  await wall.key(" ");
  await wall.pass(second);
  assert.equal(asks(wall).filter((one) => one.includes("say=start:0")).length, 1);
  await wall.key(" ", { repeat: true });
  await wall.pass(second);
  assert.equal(asks(wall).filter((one) => one.includes("say=")).length, 1, "a held space starts it once");
  const down = pageEvent("keydown", { key: "ArrowRight", repeat: false, shiftKey: false });
  wall.view.dispatchEvent(down);
  await wall.pass(second);
  assert.equal(down.defaultPrevented, true);
  assert.ok(asks(wall).at(-1)?.endsWith("&keys=1"));
  wall.view.dispatchEvent(pageEvent("keyup", { key: "ArrowRight" }));
  await wall.pass(second);
  const from = asks(wall).length;
  await wall.pass(2 * second);
  assert.ok(asks(wall).slice(from).every((one) => !one.includes("keys=1")));
});

test("a hub that doesn't know the maze is asked slowly and nothing's said to be playing", async () => {
  const wall = await wallWith({ replies: {} });
  await openMaze(wall);
  const from = asks(wall).length;
  await wall.pass(5 * second);
  assert.ok(asks(wall).length - from <= 6, `${asks(wall).length - from}`);
  assert.equal(layers(wall).length, 1);
});

test("something ringing over the maze hides it and keeps the same one, so a marble carries on from where it was", async () => {
  const wall = await wallWith();
  await openMaze(wall);
  await wall.key(" ");
  await wall.pass(second);
  const [mine] = layers(wall);
  await wall.see(() => wall.hub.say({ ringing: { state: "ringing", ms: 0, sends: 1, limit: 30 } }));
  await wall.pass(2 * second);
  assert.ok(layers(wall)[0] === mine);
  assert.equal(mine.hidden, true);
  const said = asks(wall).filter((one) => one.includes("say=")).length;
  await wall.key(" ");
  await wall.pass(second);
  assert.equal(asks(wall).filter((one) => one.includes("say=")).length, said, "space isn't the maze's while it's covered");
  await wall.see(() => wall.hub.say({ ringing: null }));
  await wall.pass(2 * second);
  assert.ok(layers(wall)[0] === mine);
  assert.equal(mine.hidden, false);
  await wall.see(() => wall.hub.say({ ringing: { state: "ringing", ms: 0, sends: 1, limit: 30 } }));
  await wall.see(() => wall.hub.back());
  await wall.pass(2 * second);
  assert.equal(layers(wall).length, 0, "closed underneath, it goes");
});

test("the menu over the maze, or anything covering it, stops a race's clock at once", async () => {
  const wall = await wallWith();
  let busy = false;
  const body = { seq: 3, round: { n: 1, seed: 7, ageMs: 0, slots: [1, 2] }, holds: [1, 2].map((slot) => ({ slot, x: 0, y: 0, heardMs: 0 })), won: null, best: null };
  const layer = createMazeLayer({ host: /** @type {any} */ (new PageElement("div")), fetch: () => new Promise((done) => setTimeout(() => done({ status: 200, body }), 50)), calm: () => false, guest: () => false, watching: false, saved: () => undefined, busy: () => busy, now: () => Date.now() });
  layer.start();
  await wall.pass(5 * second, 16);
  const going = layer.look().ms;
  assert.ok(going > 0);
  /** @type {((on: boolean) => void)[]} */
  const ways = [(on) => void (busy = on), (on) => layer.hide(on)];
  for (const way of ways) {
    way(true);
    const { ms } = layer.look();
    await wall.pass(3 * second, 16);
    assert.equal(layer.look().ms, ms);
    assert.equal(layer.look().paused, true);
    way(false);
    await wall.pass(second, 16);
    assert.ok(layer.look().ms > ms && layer.look().ms < ms + 1_200);
  }
  layer.stop();
});

test("a hub with too many screens waiting is asked again much later", async () => {
  const wall = await wallWith({ replies: { [mazePath]: () => replied(503, {}) } });
  await openMaze(wall);
  const from = asks(wall).length;
  await wall.pass(4 * fullMs);
  assert.ok(asks(wall).length > from && asks(wall).length - from <= 4, `${asks(wall).length - from}`);
});
