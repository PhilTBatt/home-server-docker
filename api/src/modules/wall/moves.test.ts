import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { nextPage, notSwiped } from "../wand/wand.js";
import { folderIds, homeOf } from "./folders.js";
import { atTheTop, folderOrder, moveCallers, movePhrases, moveShape, moves, nothingBeside, nothingOpen, readMove, sideTarget, titleOfTarget, trackpadOff, upTarget } from "./moves.js";
import { cardOnlyPages, pageShownMs, wallFolders, wallPages } from "./pages.js";
import { createJarvisDesk } from "./jarvis.js";
import { privateInGuest, wall as wallRoutes, wallReads } from "./routes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", WALL_TRACKPAD: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };

async function hubWith(more: Record<string, string> = {}) {
  const config = readConfig({ ...env, ...more });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes });
  const move = (what: string, who: { headers?: Record<string, string>; cookies?: Record<string, string> } = { headers: hub }) => app.inject({ method: "POST", url: "/wall/page/move", ...who, payload: { move: what, by: "wand" } });
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "wand" } });
  const opens: string[] = [];
  for (const page of wallPages) if (!notSwiped.includes(page.id) && (await open(page.id)).statusCode === 200) opens.push(page.id);
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "wand" } });
  return { app, modes, move, open, opens, canShow: (id: string) => opens.includes(id) };
}

test("each move names a phrase, a body is exactly a move and who it's by, and every page on the wall has a folder to go up to", () => {
  assert.deepEqual(moves, ["next", "previous", "up", "close"]);
  assert.deepEqual(movePhrases, { next: "show-next", previous: "show-back", up: "up-a-level", close: "back" });
  assert.deepEqual(readMove({ move: "up", by: "wand" }), { move: "up", by: "wand" });
  for (const bad of [null, "up", [], {}, { move: "up" }, { by: "wand" }, { move: "down", by: "wand" }, { move: "up", by: "phil" }, { move: "up", by: "wand", guest: true }, { move: ["up"], by: "wand" }, { move: "tap", by: "wand" }]) assert.equal(readMove(bad), null, JSON.stringify(bad));
  assert.deepEqual(wallPages.map((page) => page.id).filter((id) => homeOf(id) === null), [], "a new page needs a folder, or going up from it lands in a guess");
  assert.deepEqual([titleOfTarget("folderday"), titleOfTarget("pages"), titleOfTarget("not-a-page")], [wallFolders[0].title, wallPages.find((page) => page.id === "pages")?.title, "not-a-page"]);
});

test("up goes from a page to its folder, from a folder to every page, and stops at the top; with folders off it goes straight to every page", () => {
  const day = wallFolders[0];
  const inside = day.sections[0].ids[0];
  assert.equal(upTarget({ open: null, folder: null }, true), "nothing");
  assert.equal(upTarget({ open: inside, folder: null }, true), day.id);
  assert.equal(upTarget({ open: "pages", folder: day.id }, true), "pages");
  assert.equal(upTarget({ open: "pages", folder: null }, true), "top");
  assert.equal(upTarget({ open: inside, folder: null }, false), "pages");
  assert.equal(upTarget({ open: "pages", folder: null }, false), "top");
  assert.equal(upTarget({ open: "built", folder: null }, true), homeOf("built")?.folder);
});

test("left and right walk the pages of the open page's folder in the folder's own order, wrapping, and skip a page that can't be shown", () => {
  const day = wallFolders[0];
  const order = folderOrder(day.id);
  assert.ok(order.length >= 4 && order.every((id) => homeOf(id)?.folder === day.id));
  const all = () => true;
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", true, all), order[1]);
  assert.equal(sideTarget({ open: order[1], folder: null }, "previous", true, all), order[0]);
  assert.equal(sideTarget({ open: order[0], folder: null }, "previous", true, all), order[order.length - 1], "wraps at the start");
  assert.equal(sideTarget({ open: order[order.length - 1], folder: null }, "next", true, all), order[0], "and at the end");
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", true, (id) => id !== order[1]), order[2], "a page that can't be shown is stepped over");
  assert.equal(sideTarget({ open: order[1], folder: null }, "next", true, (id) => id !== order[1]), order[2], "the open page keeps its place even if it couldn't be opened again");
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", true, (id) => id === order[0]), null, "a folder with one page that can be shown has nothing beside it");
  for (const folder of wallFolders) {
    const inside = folderOrder(folder.id).filter((id) => id !== "pages");
    for (const way of ["next", "previous"] as const) {
      if (inside.length === 1) {
        assert.equal(sideTarget({ open: inside[0], folder: null }, way, true, all), null, `${folder.id} has one page, so nothing is beside it`);
        continue;
      }
      const walked: string[] = [];
      let at: string | null = inside[0];
      for (let step = 0; step < inside.length && at !== null; step += 1) {
        at = sideTarget({ open: at, folder: null }, way, true, all);
        if (at !== null) walked.push(at);
      }
      assert.deepEqual([...walked].sort(), [...inside].sort(), `${way} from the first page of ${folder.id} visits every page in it once and comes back round`);
      assert.equal(walked[walked.length - 1], inside[0]);
    }
  }
  assert.ok(folderOrder("folderjarvis").includes("pages"), "one folder lists the map of every page as a member");
  assert.equal(sideTarget({ open: "today", folder: null }, "next", true, all) === "pages" || sideTarget({ open: "mum", folder: null }, "next", true, all) === "pages", false, "which is a level up, not a page beside the others, so a sideways move never lands on it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "next", true, all), folderIds[1], "at a folder, left and right are the folders beside it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "previous", true, all), folderIds[folderIds.length - 1]);
  assert.equal(sideTarget({ open: "pages", folder: null }, "next", true, all), null, "every page is one thing: nothing beside it");
  const firstPages = wallPages.map((page) => page.id).filter((id) => !notSwiped.includes(id));
  const shown = (id: string) => !notSwiped.includes(id);
  assert.equal(sideTarget({ open: null, folder: null }, "next", true, shown), firstPages[0], "with nothing open, the first page the touch swipe would open");
  assert.equal(sideTarget({ open: null, folder: null }, "previous", true, shown), firstPages[firstPages.length - 1]);
  for (const open of [firstPages[0], firstPages[3], firstPages[firstPages.length - 1]]) for (const way of ["next", "previous"] as const) assert.equal(sideTarget({ open, folder: null }, way, false, shown), nextPage(open, way === "next" ? "next" : "back", shown), "with folders off it's the touch swipe's order exactly");
  assert.equal(sideTarget({ open: firstPages[0], folder: null }, "next", false, (id) => id === firstPages[0]), null);
});

test("WALL_TRACKPAD is left out unless on and needs WALL; off, the route is a 404 and the phone isn't told of it", async () => {
  assert.equal("trackpad" in readConfig({ ...env, WALL_TRACKPAD: "off" }).wall, false);
  assert.equal(readConfig(env).wall.trackpad, true);
  assert.throws(() => readConfig({ ...env, WALL_TRACKPAD: "yes" }), /WALL_TRACKPAD \(off or on\)/);
  assert.throws(() => readConfig({ ...env, WALL: "off" }), /WALL_TRACKPAD \(on needs WALL=on too\)/);
  const off = await hubWith({ WALL_TRACKPAD: "off" });
  const none = await off.move("close");
  assert.deepEqual([none.statusCode, none.json()], [404, trackpadOff]);
  assert.ok(!("trackpad" in (await off.app.inject({ url: "/system/features", headers: hub })).json()));
  await off.app.close();
  const on = await hubWith();
  assert.equal((await on.app.inject({ url: "/system/features", headers: hub })).json().trackpad, true);
  await on.app.close();
});

test("the phone, the hub's token and Jarvis's token move the wall; the wall's own token never does, and a wrong body moves nothing", async () => {
  const { app, move, open, opens } = await hubWith();
  assert.ok(opens.length >= 6, `${opens.length} pages open in a bare hub`);
  assert.ok(![...wallReads].some((route) => route.includes("/page/move")), "the route is not one the wall's token reads");
  for (const who of [{ headers: wall }, { cookies: { wall_token: env.WALL_TOKEN } }, {}]) assert.equal((await move("close", who)).statusCode, 401);
  for (const who of [{ headers: hub }, { cookies: phone }, { headers: jarvis }]) {
    await open(opens[0]);
    const reply = await move("close", who);
    assert.deepEqual([reply.statusCode, reply.json()], [200, { move: "close", phrase: "back", back: true }]);
    assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page, null, "the page was closed");
  }
  assert.deepEqual((await move("close")).json(), { move: "close", phrase: "back", back: false }, "with nothing open it says so, as POST /wall/page/back does");
  for (const payload of [{ move: "sideways", by: "wand" }, { move: "up" }, { move: "up", by: "wand", page: "server" }, {}]) {
    const reply = await app.inject({ method: "POST", url: "/wall/page/move", headers: hub, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, moveShape], JSON.stringify(payload));
  }
  const nothing = await move("up");
  assert.deepEqual([nothing.statusCode, nothing.json()], [409, nothingOpen]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page, null, "and nothing was opened by any of those");
  await app.close();
});

test("the route with folders off: next and previous open what the touch swipe would, and up opens every page, then says it's the top", async () => {
  const { app, move, open, opens, canShow } = await hubWith();
  const first = await move("next");
  assert.deepEqual([first.statusCode, first.json().open, first.json().phrase, first.json().title], [200, opens[0], "show-next", wallPages.find((page) => page.id === opens[0])?.title]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page.id, opens[0]);
  assert.equal((await move("next")).json().open, nextPage(opens[0], "next", canShow));
  assert.equal((await move("previous")).json().open, opens[0]);
  assert.equal((await move("previous", { cookies: phone })).json().open, opens[opens.length - 1], "wrapping, as the swipe does");
  for (const id of cardOnlyPages) assert.ok(!opens.includes(id), `${id} is never walked onto`);
  await open(opens[2]);
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json().open, up.json().phrase], [200, "pages", "up-a-level"]);
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("the route with folders on: up from a page opens its folder, then every page, then stops; left and right stay inside the folder, and at a folder step to the next one", async () => {
  const { app, move, open, opens, canShow } = await hubWith({ WALL_FOLDERS: "on" });
  const page = opens.find((id) => id !== "pages" && folderOrder(homeOf(id)?.folder ?? "").filter(canShow).length >= 2);
  assert.ok(page !== undefined);
  const folder = homeOf(page)?.folder ?? "";
  const inFolder = folderOrder(folder).filter(canShow);
  await open(page);
  const beside = await move("next");
  assert.deepEqual([beside.statusCode, beside.json().open], [200, inFolder[(inFolder.indexOf(page) + 1) % inFolder.length]]);
  assert.equal(homeOf(beside.json().open)?.folder, folder, "it stayed in the folder");
  assert.equal((await move("previous")).json().open, page);
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json().open, up.json().title], [200, folder, wallFolders.find((one) => one.id === folder)?.title]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page.id, "pages");
  const nextFolder = await move("next");
  assert.deepEqual([nextFolder.statusCode, nextFolder.json().open], [200, folderIds[(folderIds.indexOf(folder) + 1) % folderIds.length]]);
  const all = await move("up");
  assert.deepEqual([all.statusCode, all.json().open], [200, "pages"]);
  const side = await move("next");
  assert.deepEqual([side.statusCode, side.json()], [409, nothingBeside]);
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("in guest mode a private page is stepped over, and going up to a private list of pages is refused as opening it would be", async () => {
  const bare = await hubWith();
  const [first, second, third] = bare.opens;
  await bare.app.close();
  const { app, modes, move, open } = await hubWith({ WALL_PRIVATE_PAGES: `${second},pages` });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  await open(first);
  assert.equal((await move("next")).json().open, third, "the private one is skipped");
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json()], [403, privateInGuest]);
  await app.close();
});

test("while a slideshow runs, next and previous step the show, as the phrases they're tied to do, and don't take it over", async () => {
  const { app, move } = await hubWith({ WALL_PREACT: "on", WALL_PAGE_SETS: "on" });
  const started = await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { sets: ["visual"], by: "words" } });
  assert.equal(started.statusCode, 200);
  const before = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
  const stepped = await move("next");
  assert.equal(stepped.statusCode, 200);
  assert.deepEqual([stepped.json().move, stepped.json().phrase, "show" in stepped.json() || stepped.json().ended === true, "open" in stepped.json()], ["next", "show-next", true, false]);
  const after = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
  assert.ok(after === null || after.at !== before.at || JSON.stringify(after) !== JSON.stringify(before), "the show moved on");
  await app.close();
});

test("the route checks who's asking for itself, and a page that's had its time on the wall no longer counts as open", async () => {
  const config = readConfig(env);
  const clock = { at: 1_000_000 };
  const who = { caller: "hub" };
  const desk = createJarvisDesk();
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    (request as { caller: string }).caller = who.caller;
  });
  app.register(wallRoutes, { prefix: "/wall", features: config.features, settings: config.wall, desk, now: () => clock.at, waitMs: 40 });
  await app.ready();
  const move = (what: string) => app.inject({ method: "POST", url: "/wall/page/move", payload: { move: what, by: "wand" } });
  for (const caller of ["wall", "deckbuilder", "location", "none"]) {
    who.caller = caller;
    const reply = await move("close");
    assert.deepEqual([reply.statusCode, reply.json()], [403, moveCallers], caller);
  }
  for (const caller of ["login", "hub", "jarvis"]) {
    who.caller = caller;
    assert.equal((await move("close")).statusCode, 200, caller);
  }
  const first = (await move("next")).json().open;
  assert.equal(typeof first, "string");
  assert.equal((await move("up")).statusCode, 200, "a page that's up can be gone up from");
  await move("close");
  assert.equal((await move("next")).json().open, first);
  clock.at += pageShownMs + 1;
  const late = await move("up");
  assert.deepEqual([late.statusCode, late.json()], [409, nothingOpen], "after its two minutes the wall is back on its main page, so there's nothing to go up from");
  assert.equal((await move("next")).json().open, first, "and next starts again from the first page, as the touch swipe does");
  await app.close();
});

test("a walk all the way round never lands on a kept page's holder or a card-only page, and a private page left open when guest mode starts counts as nothing open", async () => {
  const config = readConfig({ ...env, WALL_PRIVATE_PAGES: "server" });
  const clock = { at: 1_000_000 };
  const mode: { now: string | null } = { now: null };
  const desk = createJarvisDesk();
  const app = Fastify();
  app.decorateRequest("caller", "hub");
  const details = Object.fromEntries(wallPages.map((page) => [page.id, async () => ({})]));
  app.register(wallRoutes, { prefix: "/wall", features: config.features, settings: config.wall, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails: details });
  await app.ready();
  const move = (what: string) => app.inject({ method: "POST", url: "/wall/page/move", payload: { move: what, by: "wand" } });
  const landed: string[] = [];
  for (let step = 0; step < wallPages.length + 2; step += 1) landed.push((await move("next")).json().open);
  assert.ok(new Set(landed).size >= wallPages.length - notSwiped.length - cardOnlyPages.length - 1, `${new Set(landed).size} pages walked`);
  for (const never of [...notSwiped, ...cardOnlyPages]) assert.ok(!landed.includes(never), `${never} is never walked onto`);
  assert.equal(landed[0], landed[new Set(landed).size], "and it comes back round to the first");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "wand" } })).statusCode, 200);
  mode.now = "guest";
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json()], [409, nothingOpen], "the private page still on the desk is as good as closed to a guest");
  const next = (await move("next")).json().open;
  assert.notEqual(next, "server");
  await app.close();
});
