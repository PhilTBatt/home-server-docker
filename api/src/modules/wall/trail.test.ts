import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features, WallSettings } from "../../config.js";
import { createFolderPick } from "./folders.js";
import { createJarvisDesk } from "./jarvis.js";
import { openOnlyPages, pageShownMs, withForcedPrivate } from "./pages.js";
import { wall, type WallDoes } from "./routes.js";
import { createSlideShow } from "./sets.js";
import { createTrail, mostTrail, trailDesk, type PageUp } from "./trail.js";

const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: withForcedPrivate(["security"]), remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };
const everyDetail = Object.fromEntries([...openOnlyPages].map((id) => [id, async () => ({ kind: id })]));

async function room(look: "new" | "old" = "new") {
  const clock = { at: 1_000_000 };
  const mode = { now: null as string | null };
  const inner = createJarvisDesk();
  const trail = createTrail();
  const desk = trailDesk(inner, trail);
  const show = createSlideShow(inner);
  let does: WallDoes | undefined;
  const pageDetails: Record<string, () => Promise<unknown>> = { ...everyDetail };
  const app = Fastify();
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features: { wall: true } as Features, settings: { ...settings, folders: true, ...(look === "new" ? { look } : {}) }, desk, now: () => clock.at, waitMs: 20, mode: () => mode.now, pageDetails, folders: createFolderPick(), show, trail, handed: (given) => void (does = given) });
  await app.ready();
  const wallDoes = does as unknown as WallDoes;
  const up = () => {
    const { page } = desk.view(clock.at);
    return page === null ? "home" : (page.tab ?? page.id);
  };
  const open = async (...pages: string[]) => {
    for (const page of pages) assert.equal((await wallDoes.open({ page, by: "wand" })).code, 200, page);
  };
  const back = async () => {
    const answer = await wallDoes.back("wand");
    assert.equal(answer.code, 200);
    return up();
  };
  const backs = async (times: number) => {
    const went: string[] = [];
    for (let n = 0; n < times; n++) went.push(await back());
    return went;
  };
  return { app, clock, mode, inner, trail, show, does: wallDoes, up, open, back, backs, pageDetails };
}

const at = (page: string, opens: number, name = page): PageUp => ({ page, name, opens });

test("the way back is the pages he came through, the newest first, no more than twelve, and going Home starts it again", () => {
  const trail = createTrail();
  trail.moved(null, at("server", 1));
  trail.moved(at("server", 1, "memory"), at("how", 2));
  trail.moved(at("how", 2), at("sky", 3));
  assert.deepEqual(trail.names(), ["memory", "how"], "a page is kept by the tab it was on");
  assert.deepEqual([trail.back(3), trail.back(3), trail.back(3)], ["how", "memory", null]);
  for (let n = 3; n < 30; n++) trail.moved(at(`p${n}`, n), at(`p${n + 1}`, n + 1));
  assert.deepEqual([trail.names().length, trail.names()[0], trail.names().at(-1)], [mostTrail, `p${30 - mostTrail}`, "p29"]);
  trail.forget();
  assert.deepEqual([trail.names(), trail.back(30)], [[], null]);
});

test("the same page opened again is no step, nor is one opened from beside, and a page from Home starts a new way", async () => {
  const trail = createTrail();
  trail.moved(null, at("server", 1));
  trail.moved(at("server", 1), at("server", 2));
  assert.deepEqual(trail.names(), []);
  trail.moved(at("server", 2), at("how", 3));
  const did = await trail.sideways(async () => {
    trail.moved(at("how", 3), at("sky", 4));
    return "done";
  });
  assert.deepEqual([did, trail.names()], ["done", ["server"]]);
  await assert.rejects(trail.sideways(async () => Promise.reject(new Error("broken"))), /broken/);
  trail.moved(at("sky", 4), at("weather", 5));
  assert.deepEqual(trail.names(), ["server", "sky"], "something that broke on its way beside doesn't leave every later page counted as beside");
  trail.moved(null, at("train", 6));
  assert.deepEqual(trail.names(), []);
});

test("a way that something else has walked off is never followed: only pages one after another are a way back", async () => {
  const trail = createTrail();
  trail.moved(null, at("server", 1));
  trail.moved(at("server", 1), at("how", 2));
  assert.equal(trail.back(3), null, "the page up was opened by something the way never saw");
  assert.deepEqual(trail.names(), []);
  trail.moved(at("server", 7), at("how", 8));
  trail.moved(at("sky", 12), at("train", 13));
  assert.deepEqual(trail.names(), ["sky"], "it starts again from the page he left");
  await trail.sideways(async () => trail.moved(null, at("weather", 14)));
  assert.deepEqual(trail.names(), [], "a flip from Home to the first page has nothing behind it but Home");
});

test("Back goes one page at a time to where he came from, on the tab he left it on, then Home, and on Home it changes nothing", async () => {
  const it = await room();
  await it.open("server");
  assert.equal((await it.does.move("nexttab", "wand")).code, 200);
  const tab = it.up();
  await it.open("how", "sky");
  assert.deepEqual(await it.backs(4), ["how", tab, "home", "home"]);
  await it.open("server", "how");
  assert.deepEqual(it.trail.names(), ["server"]);
  await it.does.home("wand");
  assert.deepEqual([it.up(), it.trail.names()], ["home", []], "going Home leaves no way behind it");
  await it.open("server");
  assert.deepEqual(await it.backs(1), ["home"], "the way there from last time is forgotten");
  await it.app.close();
});

test("a page that has gone, or that guests may not see now, is passed over on the way back", async () => {
  const it = await room();
  await it.open("server", "security", "mission", "how");
  delete it.pageDetails.mission;
  it.mode.now = "guest";
  assert.deepEqual(await it.backs(2), ["server", "home"], "a page with nothing to show and a private one are both skipped");
  await it.open("server", "how");
  it.mode.now = null;
  await it.open("security");
  it.mode.now = "guest";
  assert.deepEqual(await it.backs(1), ["home"], "the page he was on went private while he was on it, so Back shows Home and none of the way there");
  await it.app.close();
});

test("a flip to the page beside isn't a step, and Back never opens the page that's already up", async () => {
  const it = await room();
  await it.open("server");
  const first = it.up();
  assert.equal((await it.does.move("next", "wand")).code, 200);
  const beside = it.up();
  assert.notEqual(beside, first);
  await it.open("weather");
  assert.equal(await it.back(), beside);
  assert.equal(await it.back(), "home");
  await it.open("server");
  await it.does.move("next", "wand");
  const { id } = it.inner.view(it.clock.at).page as { id: string };
  await it.does.home("wand");
  await it.open("server", id);
  await it.does.move("previous", "wand");
  assert.deepEqual([it.up(), it.trail.names()], [first, [first]], "flipped back to the very page he came from");
  assert.equal(await it.back(), "home", "so Back does something he can see");
  await it.app.close();
});

test("a slideshow's pages aren't steps: Back out of one goes Home and ends it, and a page he opens from it goes back to the slide he left", async () => {
  const it = await room();
  await it.open("server", "how");
  it.show.start({ sets: [], pages: ["sky", "weather"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words" }, () => true, it.clock.at);
  assert.equal(it.up(), "sky");
  assert.equal(await it.back(), "home", "never to a page from before it that he'd have to guess at");
  assert.equal(it.show.view(() => false, it.clock.at), null);
  it.show.start({ sets: [], pages: ["sky", "weather"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words" }, () => true, it.clock.at);
  await it.open("server");
  assert.deepEqual(await it.backs(2), ["sky", "home"]);
  await it.app.close();
});

test("a page Jarvis puts up for an answer, after the last one went by itself, goes back to Home and not to a page from before", async () => {
  const it = await room();
  await it.open("server", "how");
  it.clock.at += pageShownMs + 1;
  assert.equal(it.up(), "home");
  it.inner.openPage("weather", "jarvis", it.clock.at, 20_000);
  assert.equal(it.up(), "weather");
  assert.equal(await it.back(), "home");
  await it.open("server", "how");
  it.clock.at += pageShownMs + 1;
  await it.does.move("next", "wand");
  assert.notEqual(it.up(), "home");
  assert.equal(await it.back(), "home", "and so does the first page he flips to from Home");
  await it.app.close();
});

test("in the old look Back in a folder of the map goes up to the folders, then closes the map, as B always has; the new look has no folders to go up from", async () => {
  const it = await room("old");
  await it.open("folderserver");
  assert.deepEqual([it.does.at().open, it.does.at().folder], ["pages", "folderserver"]);
  await it.back();
  assert.deepEqual([it.does.at().open, it.does.at().folder], ["pages", null]);
  assert.equal(await it.back(), "home");
  await it.app.close();
  const now = await room();
  await now.open("folderserver");
  assert.equal(await now.back(), "home");
  await now.app.close();
});
