import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import type { Modes } from "../modes/modes.js";
import { createJarvisDesk } from "./jarvis.js";
import { pageAbout } from "./looking.js";
import { pageIds, pageShownMs, tinyShownMs, usualShownMs } from "./pages.js";

const env: Record<string, string> = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", LOGIN_GUARD: "off", MODES: "on", WALL_PINS: "on" };
const auth = { authorization: `Bearer ${env.API_TOKEN}` };
const wallAuth = { authorization: `Bearer ${env.WALL_TOKEN}` };
const anHour = 60 * 60_000;

async function hubWith(t: TestContext, more: Record<string, string> = {}, review = false) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-23T19:00:00Z") });
  const folder = await mkdtemp(join(tmpdir(), "tiny-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const mode = { now: "normal" };
  const modes = { view: () => ({ mode: mode.now, since: "2026-12-23T08:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
  const lockdown = more.LOCKDOWN === "on" ? createLockdown({ file: lockdownPath(folder) }) : undefined;
  const app = await buildApp({ logger: false, config: readConfig({ ...env, ...more }), modes, lockdown, ...(review ? { pageReviewFile: join(folder, "page-review.json") } : {}) });
  t.after(() => app.close());
  const post = (url: string, payload: object, headers = auth) => app.inject({ method: "POST", url, headers, payload });
  const get = async (url: string) => (await app.inject({ method: "GET", url, headers: auth })).json();
  return {
    app,
    mode,
    lockdown,
    post,
    get,
    pick: async (tab: string) => (await post("/wall/opened", { page: "how", tab }, wallAuth)).statusCode,
    open: async (page: string, extra: object = {}) => {
      const reply = await post("/wall/page", { page, by: "words", ...extra });
      return [reply.statusCode, reply.json()];
    },
    showing: async () => {
      const page = (await get("/wall/jarvis")).page;
      return page === null || page === undefined ? null : [page.id, page.tab ?? null];
    },
    look: async () => {
      const reply = await app.inject({ method: "GET", url: "/wall/look/how?tab=tiny", headers: wallAuth });
      return [reply.statusCode, reply.statusCode === 200 && (reply.json().tabs as { id: string; body: unknown }[]).some((tab) => tab.id === "tiny" && tab.body !== null)];
    },
    async later(ms: number) {
      for (let left = ms; left > 0; left -= 60_000) {
        t.mock.timers.tick(Math.min(left, 60_000));
        await get("/wall/jarvis");
      }
    },
  };
}

test("the tiny AI is a step of How Jarvis works, never a page of its own, listed under it with its words", async (t) => {
  const hub = await hubWith(t);
  const pages = (await hub.get("/wall/pages")).pages as { id: string; tabs?: { id: string; title: string; say: string[]; private: boolean; of?: string }[] }[];
  assert.ok(!pageIds.includes("tiny") && !pages.some((page) => page.id === "tiny"));
  const tab = pages.find((page) => page.id === "how")?.tabs?.find((one) => one.id === "tiny");
  assert.deepEqual([tab?.title, tab?.private, tab?.of], ["The tiny AI", false, undefined]);
  for (const words of ["show me the tiny ai", "show me the tiny a i", "open the tiny ai", "put the tiny ai on the wall", "put the tiny ai on the tv"]) assert.ok(tab?.say.includes(words), words);
});

test("asked for, How Jarvis works opens on it for five minutes rather than two, or as long as was said, and any other ask is the page as it was", async (t) => {
  const hub = await hubWith(t);
  assert.deepEqual([usualShownMs("tiny"), usualShownMs("how"), tinyShownMs], [tinyShownMs, pageShownMs, 300_000]);
  assert.deepEqual(await hub.open("tiny"), [200, { open: "tiny", seconds: 300 }]);
  assert.deepEqual([await hub.showing(), await hub.look()], [["how", "tiny"], [200, true]]);
  assert.equal((await hub.get("/wall/jarvis")).page.shownMs, tinyShownMs);
  await hub.later(tinyShownMs - 60_000);
  assert.deepEqual(await hub.showing(), ["how", "tiny"], "still there a minute before its time");
  await hub.later(60_000);
  assert.equal(await hub.showing(), null, "then the wall goes back by itself");
  await hub.open("tiny", { seconds: 600 });
  assert.equal((await hub.get("/wall/jarvis")).page.shownMs, 600_000);
  assert.deepEqual(await hub.open("how"), [200, { open: "how", seconds: 120 }]);
  assert.deepEqual(await hub.showing(), ["how", "how"]);
});

test("landed on from the step beside it, it gets its five minutes, and leaving it for another step never cuts the page short", async (t) => {
  const hub = await hubWith(t);
  await hub.open("answers");
  assert.equal(await hub.pick("tiny"), 204);
  await hub.later(tinyShownMs - 60_000);
  assert.deepEqual(await hub.showing(), ["how", "tiny"]);
  const desk = createJarvisDesk();
  desk.openPage("tiny", "words", 0);
  desk.pickTab("thinks", 60_000);
  assert.deepEqual([desk.view(tinyShownMs - 1).page?.tab, desk.view(tinyShownMs).page], ["thinks", null]);
  await hub.open("brain");
  const moved = (await hub.post("/wall/page/move", { move: "nexttab", by: "words" })).json();
  assert.deepEqual([moved.tab, moved.title, moved.seconds], ["tiny", "The tiny AI", 300], "next tab gets there too");
});

test("undo, which sends back for the tiny AI by name, closes it and leaves any other step or page alone", async (t) => {
  const hub = await hubWith(t);
  const back = async (only: string) => (await hub.post("/wall/page/back", { by: "words", only })).statusCode;
  await hub.open("tiny");
  assert.deepEqual([await back("tiny"), await hub.showing()], [200, null]);
  await hub.open("how");
  assert.deepEqual([await back("tiny"), await hub.showing()], [409, ["how", "how"]]);
  await hub.open("tiny");
  await hub.open("server");
  assert.equal(await back("tiny"), 409);
  await hub.open("tiny");
  assert.deepEqual([await back("how"), await hub.showing()], [200, null], "back by the page's own name works on it");
});

test("kept up, by name or while it's up, it's still the tiny AI hours later and once it's let go", async (t) => {
  const hub = await hubWith(t);
  for (const page of [undefined, "tiny"]) {
    await hub.open(page === undefined ? "tiny" : "server");
    const kept = await hub.post("/wall/pin", { how: "keep", by: "words", ...(page === undefined ? {} : { page }) });
    assert.equal(kept.statusCode, 200, kept.body);
    await hub.later(3 * anHour);
    assert.deepEqual(await hub.showing(), ["how", "tiny"]);
    assert.equal((await hub.post("/wall/pin/off", { by: "words" })).statusCode, 200);
    assert.deepEqual(await hub.showing(), ["how", "tiny"]);
    await hub.later(pageShownMs);
    assert.equal(await hub.showing(), null, "two minutes after it's let go, as he says");
  }
});

test("what am I looking at names it only while it's up", async (t) => {
  const hub = await hubWith(t);
  await hub.open("tiny");
  const { about, tab } = (await hub.get("/wall/looking")).page;
  assert.deepEqual([about, tab], [pageAbout.tiny, { id: "tiny", title: "The tiny AI" }]);
  await hub.open("how");
  assert.equal((await hub.get("/wall/looking")).page.about, pageAbout.how);
});

test("guests see it exactly when they may see How Jarvis works: opened, picked, kept, listed and read", async (t) => {
  const seen = async (more: Record<string, string>, page: string) => {
    const hub = await hubWith(t, more);
    hub.mode.now = "guest";
    const listed = ((await hub.get("/wall/pages")).pages as { id: string; private: boolean; tabs: { id: string; private: boolean }[] }[]).find((one) => one.id === "how");
    const opened = (await hub.open(page))[0];
    const up = (await hub.showing()) !== null;
    const read = await hub.look();
    const kept = (await hub.post("/wall/pin", { how: "keep", page, by: "words" })).statusCode;
    hub.mode.now = "normal";
    await hub.open("how");
    hub.mode.now = "guest";
    const picked = await hub.pick(page);
    t.mock.timers.reset();
    return { shut: listed?.tabs.find((one) => one.id === page)?.private, opened, up, read, kept, picked };
  };
  const may = await seen({}, "tiny");
  assert.deepEqual(may, { shut: false, opened: 200, up: true, read: [200, true], kept: 200, picked: 204 });
  assert.deepEqual(await seen({}, "how"), may);
  const mayNot = await seen({ WALL_PRIVATE_PAGES: "how" }, "tiny");
  assert.deepEqual([mayNot.shut, mayNot.opened, mayNot.up, mayNot.read[1], mayNot.kept, mayNot.picked], [true, 403, false, false, 403, 403]);
  assert.deepEqual(await seen({ WALL_PRIVATE_PAGES: "how" }, "how"), mayNot);
});

test("one that's up goes the moment guests who mayn't see it come, or a lockdown starts, and nothing brings it back while it's locked", async (t) => {
  const hidden = await hubWith(t, { WALL_PRIVATE_PAGES: "how" });
  await hidden.open("tiny");
  hidden.mode.now = "guest";
  assert.equal(await hidden.showing(), null);
  t.mock.timers.reset();
  const locked = await hubWith(t, { LOCKDOWN: "on" });
  await locked.open("tiny");
  assert.deepEqual(await locked.showing(), ["how", "tiny"]);
  await locked.lockdown?.lock("phone", new Date());
  assert.deepEqual([await locked.showing(), (await locked.look())[1]], [null, false]);
  await locked.open("tiny");
  assert.deepEqual([await locked.showing(), (await locked.look())[1]], [null, false]);
});

test("with How Jarvis works in the bin, or no wall, there's no tiny AI either", async (t) => {
  const hub = await hubWith(t, {}, true);
  const binned = await hub.app.inject({ method: "POST", url: "/page-review/pile", cookies: { hub_token: env.API_TOKEN }, payload: { pile: "binned", page: "how" } });
  assert.equal(binned.statusCode, 200, binned.body);
  assert.ok(!JSON.stringify(await hub.get("/wall/pages")).includes("tiny ai"));
  assert.equal((await hub.open("tiny"))[0], 409);
  t.mock.timers.reset();
  const none = await hubWith(t, { WALL_TOKEN: "", WALL_PINS: "off" });
  assert.equal((await none.open("tiny"))[0], 404);
});
