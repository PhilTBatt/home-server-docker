import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { nextPage, notSwiped } from "../wand/wand.js";
import { createBuiltPages } from "./built.js";
import { createFolderPick, folderIds, guessedHome, homeOf } from "./folders.js";
import { atTheTop, besideInFolder, besideNoFolders, besideTheMap, folderOrder, moveCallers, movePhrases, moveShape, moves, nothingBeside, nothingBesideAt, nothingOpen, readMove, sideTarget, titleOfTarget, trackpadOff, upTarget } from "./moves.js";
import { cardOnlyPages, pageShownMs, wallFolders, wallPages } from "./pages.js";
import { createJarvisDesk } from "./jarvis.js";
import { anotherPage, privateInGuest, wall as wallRoutes, wallReads } from "./routes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", WALL_TRACKPAD: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };

async function hubWith(more: Record<string, string> = {}, folders = false) {
  const read = readConfig({ ...env, ...more });
  const config = folders ? read : { ...read, wall: { ...read.wall, folders: undefined } };
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes });
  const move = (what: string, who: { headers?: Record<string, string>; cookies?: Record<string, string> } = { headers: hub }) => app.inject({ method: "POST", url: "/wall/page/move", ...who, payload: { move: what, by: "wand" } });
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "wand" } });
  const opens: string[] = [];
  for (const page of wallPages) if (!notSwiped.includes(page.id) && (await open(page.id)).statusCode === 200) opens.push(page.id);
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "wand" } });
  const canShow = (id: string) => opens.includes(id);
  const inFolderOf = (id: string) => folderOrder(homeOf(id)?.folder ?? "").filter((one) => one !== "pages" && canShow(one));
  const onWall = async () => (await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id ?? null;
  return { app, modes, move, open, opens, canShow, inFolderOf, onWall };
}

const foldersEitherWay = [false, true] as const;
const walkedOnto = (id: string) => id !== "pages" && !notSwiped.includes(id) && !cardOnlyPages.includes(id);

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
  assert.deepEqual(order, day.sections.flatMap((section) => section.ids), "the folder's own order is its sections, one after another");
  assert.notDeepEqual(order, wallPages.map((page) => page.id).filter((id) => order.includes(id)), "which is not the order the pages are listed in");
  const all = () => true;
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", all), order[1]);
  assert.equal(sideTarget({ open: order[1], folder: null }, "previous", all), order[0]);
  assert.equal(sideTarget({ open: order[0], folder: null }, "previous", all), order[order.length - 1], "wraps at the start");
  assert.equal(sideTarget({ open: order[order.length - 1], folder: null }, "next", all), order[0], "and at the end");
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", (id) => id !== order[1]), order[2], "a page that can't be shown is stepped over");
  assert.equal(sideTarget({ open: order[1], folder: null }, "next", (id) => id !== order[1]), order[2], "the open page keeps its place even if it couldn't be opened again");
  assert.equal(sideTarget({ open: order[0], folder: null }, "next", (id) => id === order[0]), null, "a folder with one page that can be shown has nothing beside it");
  for (const folder of wallFolders) {
    const inside = folderOrder(folder.id).filter((id) => id !== "pages");
    for (const way of ["next", "previous"] as const) {
      if (inside.length === 1) {
        assert.equal(sideTarget({ open: inside[0], folder: null }, way, all), null, `${folder.id} has one page, so nothing is beside it`);
        continue;
      }
      const walked: string[] = [];
      let at: string | null = inside[0];
      for (let step = 0; step < inside.length && at !== null; step += 1) {
        at = sideTarget({ open: at, folder: null }, way, all);
        if (at !== null) walked.push(at);
      }
      assert.deepEqual([...walked].sort(), [...inside].sort(), `${way} from the first page of ${folder.id} visits every page in it once and comes back round`);
      assert.equal(walked[walked.length - 1], inside[0]);
    }
  }
  assert.ok(folderOrder("folderjarvis").includes("pages"), "one folder lists the map of every page as a member");
  assert.equal(sideTarget({ open: "today", folder: null }, "next", all) === "pages" || sideTarget({ open: "mum", folder: null }, "next", all) === "pages", false, "which is a level up, not a page beside the others, so a sideways move never lands on it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "next", all), folderIds[1], "at a folder, left and right are the folders beside it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "previous", all), folderIds[folderIds.length - 1]);
  assert.equal(sideTarget({ open: "pages", folder: null }, "next", all), null, "every page is one thing: nothing beside it");
  assert.equal(sideTarget({ open: "pages", folder: null }, "previous", all), null);
  const firstPages = wallPages.map((page) => page.id).filter((id) => !notSwiped.includes(id));
  const shown = (id: string) => !notSwiped.includes(id);
  assert.equal(sideTarget({ open: null, folder: null }, "next", shown), firstPages[0], "with nothing open, the first page the touch swipe would open");
  assert.equal(sideTarget({ open: null, folder: null }, "previous", shown), firstPages[firstPages.length - 1]);
  assert.equal(sideTarget({ open: null, folder: null }, "next", () => false), null, "and nothing at all when no page can be shown");
});

test("from any page the walk never leaves that page's folder, never lands on a page that can't be shown and never counts one", () => {
  for (const folder of wallFolders) {
    const inside = folderOrder(folder.id).filter((id) => id !== "pages");
    const shownHere = inside.filter((_, at) => at % 2 === 0);
    const can = (id: string) => shownHere.includes(id);
    for (const start of shownHere) {
      const from = shownHere.indexOf(start);
      const round: (string | null)[] = [];
      let at: string | null = start;
      for (let step = 0; step < shownHere.length && at !== null; step += 1) {
        at = sideTarget({ open: at, folder: null }, "next", can);
        round.push(at);
      }
      assert.deepEqual(round, shownHere.length === 1 ? [null] : [...shownHere.slice(from + 1), ...shownHere.slice(0, from + 1)], `${folder.id} from ${start}: only the pages that can be shown, in the folder's order, then round to the start`);
      const back = sideTarget({ open: start, folder: null }, "previous", can);
      assert.equal(back, shownHere.length === 1 ? null : shownHere[(from - 1 + shownHere.length) % shownHere.length]);
    }
  }
  const first = wallPages.map((page) => page.id).filter(walkedOnto)[0];
  const itsFolder = folderOrder(homeOf(first)?.folder ?? "");
  assert.notEqual(nextPage(first, "next", walkedOnto), sideTarget({ open: first, folder: null }, "next", walkedOnto), "the touch swipe's next page is another folder's here, so this isn't the touch swipe's order");
  assert.ok(!itsFolder.includes(nextPage(first, "next", walkedOnto) ?? ""));
});

test("the edges of the walk: a page with no folder counts as last in the folder the map of maps files it under, and an open kept or card-only page keeps its place but is never walked onto", () => {
  const all = () => true;
  const guessed = folderOrder(guessedHome.folder);
  assert.equal(homeOf("not-a-page"), null);
  assert.equal(sideTarget({ open: "not-a-page", folder: null }, "next", all), guessed[0], "next from the end of that folder wraps to its first page");
  assert.equal(sideTarget({ open: "not-a-page", folder: null }, "previous", all), guessed[guessed.length - 1], "and previous is its last listed page");
  assert.deepEqual([upTarget({ open: "not-a-page", folder: null }, true), upTarget({ open: "not-a-page", folder: null }, false)], [guessedHome.folder, "pages"]);
  for (const open of [...notSwiped, ...cardOnlyPages]) {
    const home = homeOf(open)?.folder ?? "";
    assert.equal(home, "folderjarvis", `${open} is in the Jarvis folder`);
    const order = folderOrder(home);
    const at = order.indexOf(open);
    const others = [...order.slice(at + 1), ...order.slice(0, at)].filter(walkedOnto);
    assert.ok(others.length >= 2);
    assert.equal(sideTarget({ open, folder: null }, "next", walkedOnto), others[0], `next from ${open}`);
    assert.equal(sideTarget({ open, folder: null }, "previous", walkedOnto), others[others.length - 1], `previous from ${open}`);
    assert.deepEqual([upTarget({ open, folder: null }, true), upTarget({ open, folder: null }, false)], [home, "pages"]);
    for (const start of others) for (const way of ["next", "previous"] as const) assert.notEqual(sideTarget({ open: start, folder: null }, way, walkedOnto), open, `${way} from ${start} never lands on ${open}`);
  }
});

test("WALL_TRACKPAD is left out unless on and needs the wall; off, the route is a 404 and the phone isn't told of it", async () => {
  assert.equal("trackpad" in readConfig({ ...env, WALL_TRACKPAD: "off" }).wall, false);
  assert.equal(readConfig(env).wall.trackpad, true);
  assert.throws(() => readConfig({ ...env, WALL_TRACKPAD: "yes" }), /WALL_TRACKPAD \(off or on\)/);
  assert.throws(() => readConfig({ ...env, WALL_TOKEN: "" }), /WALL_TRACKPAD \(on needs WALL_TOKEN set too\)/);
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
  const back = async (only: string) => {
    const reply = await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words", only } });
    return [reply.statusCode, reply.json()];
  };
  await open(opens[0]);
  assert.deepEqual(await back(opens[1]), [409, anotherPage], "putting one page back never closes another that's up now");
  assert.deepEqual(await back(opens[0]), [200, { back: true }]);
  assert.deepEqual(await back(opens[0]), [409, anotherPage], "nor does it say it did something once the page has gone");
  for (const payload of [{ move: "sideways", by: "wand" }, { move: "up" }, { move: "up", by: "wand", page: "server" }, {}]) {
    const reply = await app.inject({ method: "POST", url: "/wall/page/move", headers: hub, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [400, moveShape], JSON.stringify(payload));
  }
  const nothing = await move("up");
  assert.deepEqual([nothing.statusCode, nothing.json()], [409, nothingOpen]);
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page, null, "and nothing was opened by any of those");
  await app.close();
});

test("left and right go round the open page's folder and no further, whether folders are on or off, and a folder with one page has nothing beside it", async () => {
  for (const folders of foldersEitherWay) {
    const { app, move, open, opens, canShow, inFolderOf, onWall } = await hubWith({}, folders);
    const said = folders ? "folders" : "no folders";
    const page = opens.find(walkedOnto) ?? "";
    const inFolder = inFolderOf(page);
    const from = inFolder.indexOf(page);
    assert.ok(inFolder.length >= 3 && opens.some((id) => walkedOnto(id) && !inFolder.includes(id)), `${said}: a folder of at least three, and pages outside it`);
    assert.ok(!inFolder.includes(nextPage(page, "next", canShow) ?? ""), `${said}: the touch swipe's next page is in another folder`);
    await open(page);
    const round: string[] = [];
    for (let step = 0; step < inFolder.length; step += 1) round.push((await move("next")).json().open);
    assert.deepEqual(round, [...inFolder.slice(from + 1), ...inFolder.slice(0, from + 1)], `${said}: next goes round the folder in its own order and comes back to where it started`);
    const before = await move("previous", { cookies: phone });
    assert.deepEqual([before.statusCode, before.json().open, before.json().phrase, before.json().title], [200, inFolder[(from - 1 + inFolder.length) % inFolder.length], "show-back", wallPages.find((one) => one.id === before.json().open)?.title], `${said}: previous wraps the other way`);
    const alone = opens.find((id) => walkedOnto(id) && inFolderOf(id).length === 1) ?? "";
    assert.equal(inFolderOf(alone).length, 1, `${said}: one folder has a single page that opens`);
    await open(alone);
    for (const way of ["next", "previous"]) {
      const none = await move(way);
      assert.deepEqual([none.statusCode, none.json()], [409, folders ? besideInFolder : besideNoFolders], `${said}: ${way} from ${alone}`);
    }
    assert.equal(await onWall(), alone, `${said}: and the page stayed up`);
    for (const id of cardOnlyPages) assert.ok(!opens.includes(id), `${id} is never walked onto`);
    await app.close();
  }
});

test("the route with folders off: with nothing open next opens the touch swipe's first page, up opens every page, where left and right find nothing, then says it's the top", async () => {
  const { app, move, open, opens, onWall } = await hubWith();
  const first = await move("next");
  assert.deepEqual([first.statusCode, first.json().open, first.json().phrase, first.json().title], [200, opens[0], "show-next", wallPages.find((page) => page.id === opens[0])?.title]);
  assert.equal(await onWall(), opens[0]);
  await move("close");
  assert.equal((await move("previous")).json().open, opens[opens.length - 1], "and previous the last, as the swipe does");
  await open(opens[2]);
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json().open, up.json().phrase], [200, "pages", "up-a-level"]);
  for (const way of ["next", "previous"]) {
    const side = await move(way);
    assert.deepEqual([side.statusCode, side.json()], [409, besideTheMap], `${way} at the list of every page`);
  }
  assert.equal(await onWall(), "pages", "the list of every page stayed up");
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("the route with folders on: up from a page opens its folder, then every page, then stops; left and right stay inside the folder, and at a folder step to the next one", async () => {
  const { app, move, open, opens, canShow } = await hubWith({}, true);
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
  assert.deepEqual([side.statusCode, side.json()], [409, besideTheMap]);
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("in guest mode a private page is stepped over and not counted, whether folders are on or off, and going up to a private list of pages is refused as opening it would be", async () => {
  const bare = await hubWith();
  const [first, second, third] = bare.inFolderOf(bare.opens.find(walkedOnto) ?? "");
  const pair = bare.inFolderOf(bare.opens.find((id) => walkedOnto(id) && bare.inFolderOf(id).length === 2) ?? "");
  await bare.app.close();
  assert.ok(third !== undefined && pair.length === 2, "a folder of three or more and a folder of two");
  for (const folders of foldersEitherWay) {
    const { app, modes, move, open, onWall } = await hubWith({ WALL_PRIVATE_PAGES: `${second},${pair[1]},pages` }, folders);
    const said = folders ? "folders" : "no folders";
    await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
    await open(first);
    assert.equal((await move("next")).json().open, third, `${said}: the private one is skipped`);
    assert.equal((await move("previous")).json().open, first, `${said}: both ways`);
    await open(pair[0]);
    for (const way of ["next", "previous"]) {
      const none = await move(way);
      assert.deepEqual([none.statusCode, none.json()], [409, folders ? besideInFolder : besideNoFolders], `${said}: the private page isn't counted, so ${way} from the one page left finds nothing`);
    }
    assert.equal(await onWall(), pair[0]);
    const up = await move("up");
    assert.deepEqual([up.statusCode, up.json()], [403, privateInGuest], said);
    await app.close();
  }
});

test("while a slideshow runs, next and previous step the show, as the phrases they're tied to do, and don't take it over, whether folders are on or off", async () => {
  for (const folders of foldersEitherWay) {
    const { app, move } = await hubWith({}, folders);
    const said = folders ? "folders" : "no folders";
    const started = await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { sets: ["visual"], by: "words" } });
    assert.equal(started.statusCode, 200, said);
    for (const way of ["next", "previous"]) {
      const before = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
      assert.ok(before !== null, `${said}: the show is running before ${way}`);
      const stepped = await move(way);
      assert.equal(stepped.statusCode, 200);
      assert.deepEqual([stepped.json().move, stepped.json().phrase, "show" in stepped.json() || stepped.json().ended === true, "open" in stepped.json()], [way, movePhrases[way as "next" | "previous"], true, false], said);
      const after = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
      assert.ok(after === null || after.at !== before.at || JSON.stringify(after) !== JSON.stringify(before), `${said}: the show moved on ${way}`);
    }
    await app.close();
  }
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

test("a walk round every folder never lands on a kept page's holder, a card-only page or the map of every page, whether folders are on or off; an open kept page is in the Jarvis folder; and a private page left open when guest mode starts counts as nothing open", async () => {
  for (const foldersOn of [false, true]) {
    const config = readConfig({ ...env, WALL_PRIVATE_PAGES: "server" });
    const clock = { at: 1_000_000 };
    const mode: { now: string | null } = { now: null };
    const desk = createJarvisDesk();
    const built = createBuiltPages({ file: "/nowhere/built.json", save: async () => {} });
    built.show({ title: "Earlier", cards: ["train", "weather"] });
    const kept = await built.keep(new Date(clock.at));
    assert.ok("kept" in kept);
    const app = Fastify();
    app.decorateRequest("caller", "hub");
    const details = Object.fromEntries(wallPages.map((page) => [page.id, async () => ({})]));
    app.register(wallRoutes, { prefix: "/wall", features: config.features, settings: config.wall, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails: details, built, ...(foldersOn ? { folders: createFolderPick() } : {}) });
    await app.ready();
    const said = foldersOn ? "folders on" : "folders off";
    const move = (what: string) => app.inject({ method: "POST", url: "/wall/page/move", payload: { move: what, by: "wand" } });
    const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", payload: { page, by: "wand" } });
    const landed: string[] = [];
    for (const folder of wallFolders) {
      const inside = folderOrder(folder.id).filter(walkedOnto);
      assert.equal((await open(inside[0])).statusCode, 200);
      const round: string[] = [];
      for (let step = 0; step < inside.length; step += 1) {
        const reply = await move("next");
        if (reply.statusCode === 200) round.push(reply.json().open);
        else assert.deepEqual([inside.length, reply.statusCode, reply.json()], [1, 409, foldersOn ? besideInFolder : besideNoFolders], `${said}: ${folder.id}`);
      }
      assert.deepEqual(round, inside.length === 1 ? [] : [...inside.slice(1), inside[0]], `${said}: next goes round ${folder.id} and comes back to its first page`);
      landed.push(...inside);
    }
    assert.equal(new Set(landed).size, wallPages.length - notSwiped.length - cardOnlyPages.length - 1, `${said}: every page that's walked onto is in one folder's round`);
    for (const never of [...notSwiped, ...cardOnlyPages, "pages"]) assert.ok(!landed.includes(never), `${never} is never walked onto`);
    const jarvisPages = folderOrder("folderjarvis").filter(walkedOnto);
    assert.deepEqual([(await open(kept.kept.id)).json().open, (await move("next")).json().open], [kept.kept.id, jarvisPages[0]], `${said}: next from a kept page wraps to the Jarvis folder's first page`);
    await open(kept.kept.id);
    assert.equal((await move("previous")).json().open, jarvisPages[jarvisPages.length - 1], `${said}: and previous is the last page that's walked onto there`);
    await open(kept.kept.id);
    assert.equal((await move("up")).json().open, foldersOn ? "folderjarvis" : "pages", `${said}: up from a kept page`);
    assert.equal((await open("server")).statusCode, 200);
    mode.now = "guest";
    const up = await move("up");
    assert.deepEqual([up.statusCode, up.json()], [409, nothingOpen], "the private page still on the desk is as good as closed to a guest");
    const next = (await move("next")).json().open;
    assert.notEqual(next, "server");
    await app.close();
  }
});

test("with nothing beside, the trackpad's answer says which swipe goes on from there", () => {
  assert.deepEqual(nothingBesideAt({ open: "weather", folder: null }, true), { error: "There's nothing beside this to move to: swipe up for its folder" });
  assert.deepEqual(nothingBesideAt({ open: "weather", folder: null }, false), { error: "There's nothing beside this to move to: swipe up for every page" });
  for (const foldersOn of [true, false]) assert.deepEqual(nothingBesideAt({ open: "pages", folder: null }, foldersOn), { error: "There's nothing beside this to move to: swipe down to close it" });
  assert.deepEqual([nothingBesideAt({ open: null, folder: null }, true), nothingBesideAt({ open: "pages", folder: "server" }, true)], [nothingBeside, nothingBeside]);
  assert.equal(atTheTop.error, "That's the top: the map of every page is already up");
});
