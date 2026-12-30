import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createPageReview } from "../pagereview/review.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createWand, nextPage, notSwiped } from "../wand/wand.js";
import { createBuiltPages } from "./built.js";
import { createFolderPick, folderIds, guessedHome, homeOf } from "./folders.js";
import { atTheTop, besideInFolder, besideTheMap, folderOrder, menuTarget, moveCallers, movePhrases, moveShape, moves, nothingBeside, nothingBesideAt, nothingOpen, readMove, sideTarget, titleOfTarget, trackpadOff, upTarget } from "./moves.js";
import { cardOnlyPages, isPrivate, openOnlyPages, pageIds, pageShownMs, wallFolders, wallPages } from "./pages.js";
import { createJarvisDesk } from "./jarvis.js";
import { anotherPage, privateInGuest, wall as wallRoutes, wallReads } from "./routes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };

async function hubWith(more: Record<string, string> = {}, trackpad = true) {
  const read = readConfig({ ...env, ...more });
  const config = trackpad ? read : { ...read, wall: { ...read.wall, trackpad: undefined } };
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

const walkedOnto = (id: string) => id !== "pages" && !notSwiped.includes(id) && !cardOnlyPages.includes(id);

test("each move names a phrase, a body is exactly a move and who it's by, and every page on the wall has a folder to go up to", () => {
  assert.deepEqual(moves, ["next", "previous", "up", "close", "nexttab", "previoustab"]);
  assert.deepEqual(movePhrases, { next: "show-next", previous: "show-back", up: "up-a-level", close: "back", nexttab: "next-tab", previoustab: "previous-tab" });
  assert.deepEqual(readMove({ move: "up", by: "wand" }), { move: "up", by: "wand" });
  for (const bad of [null, "up", [], {}, { move: "up" }, { by: "wand" }, { move: "down", by: "wand" }, { move: "up", by: "phil" }, { move: "up", by: "wand", guest: true }, { move: ["up"], by: "wand" }, { move: "tap", by: "wand" }]) assert.equal(readMove(bad), null, JSON.stringify(bad));
  assert.deepEqual(wallPages.map((page) => page.id).filter((id) => homeOf(id) === null), [], "a new page needs a folder, or going up from it lands in a guess");
  assert.deepEqual([titleOfTarget("folderday"), titleOfTarget("pages"), titleOfTarget("not-a-page")], [wallFolders[0].title, "Every page", "not-a-page"]);
});

test("up goes from a page to its folder, from a folder to every page, and stops at the top", () => {
  const day = wallFolders[0];
  const inside = day.sections[0].ids[0];
  assert.equal(upTarget({ open: null, folder: null }), "nothing");
  assert.equal(upTarget({ open: inside, folder: null }), day.id);
  assert.equal(upTarget({ open: "pages", folder: day.id }), "pages");
  assert.equal(upTarget({ open: "pages", folder: null }), "top");
  assert.equal(upTarget({ open: "built", folder: null }), homeOf("built")?.folder);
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
  for (const page of pageIds) assert.notEqual(sideTarget({ open: page, folder: null }, "next", all), "pages", "the list of every page is a level up, not a page beside the others, so a sideways move never lands on it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "next", all), folderIds[1], "at a folder, left and right are the folders beside it");
  assert.equal(sideTarget({ open: "pages", folder: folderIds[0] }, "previous", all), folderIds[folderIds.length - 1]);
  assert.equal(sideTarget({ open: "pages", folder: null }, "next", all), null, "every page is one thing: nothing beside it");
  assert.equal(sideTarget({ open: "pages", folder: null }, "previous", all), null);
  const firstPages = wallPages.filter((page) => page.listed !== false).map((page) => page.id).filter((id) => !notSwiped.includes(id));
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
  const first = "departures";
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
  assert.equal(upTarget({ open: "not-a-page", folder: null }), guessedHome.folder);
  for (const open of [...notSwiped, ...cardOnlyPages]) {
    const home = homeOf(open)?.folder ?? "";
    assert.equal(home, "folderjarvis", `${open} is in the Jarvis folder`);
    const order = folderOrder(home);
    const at = order.indexOf(open);
    const others = [...order.slice(at + 1), ...order.slice(0, at)].filter(walkedOnto);
    assert.ok(others.length >= 2);
    assert.equal(sideTarget({ open, folder: null }, "next", walkedOnto), others[0], `next from ${open}`);
    assert.equal(sideTarget({ open, folder: null }, "previous", walkedOnto), others[others.length - 1], `previous from ${open}`);
    assert.equal(upTarget({ open, folder: null }), home);
    for (const start of others) for (const way of ["next", "previous"] as const) assert.notEqual(sideTarget({ open: start, folder: null }, way, walkedOnto), open, `${way} from ${start} never lands on ${open}`);
  }
});

test("the trackpad is there with the wall, whatever a leftover WALL_TRACKPAD says; in a hub built without it the route is a 404 and the phone isn't told of it", async () => {
  for (const value of [undefined, "off", "on", "yes"]) {
    assert.equal(readConfig({ ...env, WALL_TRACKPAD: value }).wall.trackpad, true, String(value));
    assert.equal("trackpad" in readConfig({ ...env, WALL_TRACKPAD: value, WALL_TOKEN: "" }).wall, false, String(value));
  }
  const off = await hubWith({}, false);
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

test("in the old look left and right go round the open page's folder and no further, and a folder with one page has nothing beside it", async () => {
  const { app, move, open, opens, canShow, inFolderOf, onWall } = await hubWith({ WALL_LOOK: "old" });
  const page = opens.find((id) => walkedOnto(id) && inFolderOf(id).length >= 3 && !inFolderOf(id).includes(nextPage(id, "next", canShow) ?? "")) ?? "";
  const inFolder = inFolderOf(page);
  const from = inFolder.indexOf(page);
  assert.ok(inFolder.length >= 3 && opens.some((id) => walkedOnto(id) && !inFolder.includes(id)), "a folder of at least three, and pages outside it");
  assert.ok(!inFolder.includes(nextPage(page, "next", canShow) ?? ""), "the touch swipe's next page is in another folder");
  await open(page);
  const round: string[] = [];
  for (let step = 0; step < inFolder.length; step += 1) round.push((await move("next")).json().open);
  assert.deepEqual(round, [...inFolder.slice(from + 1), ...inFolder.slice(0, from + 1)], "next goes round the folder in its own order and comes back to where it started");
  const before = await move("previous", { cookies: phone });
  assert.deepEqual([before.statusCode, before.json().open, before.json().phrase, before.json().title], [200, inFolder[(from - 1 + inFolder.length) % inFolder.length], "show-back", wallPages.find((one) => one.id === before.json().open)?.title], "previous wraps the other way");
  const alone = opens.find((id) => walkedOnto(id) && inFolderOf(id).length === 1) ?? "";
  assert.equal(inFolderOf(alone).length, 1, "one folder has a single page that opens");
  await open(alone);
  for (const way of ["next", "previous"]) {
    const none = await move(way);
    assert.deepEqual([none.statusCode, none.json()], [409, besideInFolder], `${way} from ${alone}`);
  }
  assert.equal(await onWall(), alone, "and the page stayed up");
  for (const id of cardOnlyPages) assert.ok(!opens.includes(id), `${id} is never walked onto`);
  await app.close();
});

test("in the old look, with nothing open next opens the touch swipe's first page and previous its last, and left and right find nothing at the list of every page", async () => {
  const { app, move, open, opens, onWall } = await hubWith({ WALL_LOOK: "old" });
  const first = await move("next");
  assert.deepEqual([first.statusCode, first.json().open, first.json().phrase, first.json().title], [200, opens[0], "show-next", wallPages.find((page) => page.id === opens[0])?.title]);
  assert.equal(await onWall(), opens[0]);
  await move("close");
  assert.equal((await move("previous")).json().open, opens.filter((id) => wallPages.find((page) => page.id === id)?.listed !== false).at(-1), "and previous the last, as the swipe does");
  await open("pages");
  for (const way of ["next", "previous"]) {
    const side = await move(way);
    assert.deepEqual([side.statusCode, side.json()], [409, besideTheMap], `${way} at the list of every page`);
  }
  assert.equal(await onWall(), "settings", "the list of every page stayed up");
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("in the old look up from a page opens its folder, then every page, then stops; left and right stay inside the folder, and at a folder step to the next one", async () => {
  const { app, move, open, opens, canShow } = await hubWith({ WALL_LOOK: "old" });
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
  assert.equal((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page.tab, "pages");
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

test("in the old look, in guest mode a private page is stepped over and not counted, and going up to a private list of pages is refused as opening it would be", async () => {
  const bare = await hubWith({ WALL_LOOK: "old" });
  await bare.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const forGuests: string[] = [];
  for (const id of bare.opens) if ((await bare.open(id)).statusCode === 200) forGuests.push(id);
  const alwaysPrivate = readConfig(env).wall.privatePages;
  assert.ok(bare.opens.some((id) => walkedOnto(id) && !isPrivate(alwaysPrivate, id) && !forGuests.includes(id)), "one that isn't private by name has nothing on it for guests");
  const shownToGuests = (id: string) => bare.inFolderOf(id).filter((one) => forGuests.includes(one));
  const pair = shownToGuests(bare.opens.find((id) => walkedOnto(id) && forGuests.includes(id) && shownToGuests(id).length === 2) ?? "");
  const [first, second, third] = shownToGuests(bare.opens.find((id) => walkedOnto(id) && shownToGuests(id).length >= 3) ?? "");
  for (const start of forGuests.filter(walkedOnto)) {
    await bare.open(start);
    const beside = await bare.move("next");
    assert.ok(beside.statusCode === 409 || forGuests.includes(beside.json().open), `${start}: ${beside.body}`);
  }
  await bare.app.close();
  assert.ok(third !== undefined && pair.length === 2, "a folder of three or more and a folder of two");
  const { app, modes, move, open, onWall } = await hubWith({ WALL_LOOK: "old", WALL_PRIVATE_PAGES: `${second},${pair[1]},pages` });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  await open(first);
  assert.equal((await move("next")).json().open, third, "the private one is skipped");
  assert.equal((await move("previous")).json().open, first, "both ways");
  await open(pair[0]);
  for (const way of ["next", "previous"]) {
    const none = await move(way);
    assert.deepEqual([none.statusCode, none.json()], [409, besideInFolder], `the private page isn't counted, so ${way} from the one page left finds nothing`);
  }
  assert.equal(await onWall(), pair[0]);
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json()], [403, privateInGuest]);
  await app.close();
});

test("in the wall's menu, next and previous step through its pages in its own order, round both ends and Home with them, and a page that isn't in it counts as Home", () => {
  const menu = ["weather", "daymap", "home", "server", "settings"];
  const all = () => true;
  const walk = (from: string | null, way: "next" | "previous", canShow = all as (id: string) => boolean) => menu.map(() => (from = menuTarget(menu, from === "home" ? null : from, way, canShow)));
  assert.deepEqual(walk(null, "next"), ["server", "settings", "weather", "daymap", "home"]);
  assert.deepEqual(walk(null, "previous"), ["daymap", "weather", "settings", "server", "home"]);
  assert.deepEqual([menuTarget(menu, "sensors", "next", all), menuTarget(menu, "sensors", "previous", all)], ["server", "daymap"], "opened by voice, and in nobody's menu");
  assert.deepEqual([menuTarget(menu, "pages", "next", all), menuTarget(menu, "pages", "previous", all)], ["weather", "server"], "the list of every page is a tab of Settings");
  assert.deepEqual(walk(null, "next", (id) => id !== "settings"), ["server", "weather", "daymap", "home", "server"], "one that wouldn't open is stepped over, or he'd be stuck beside it");
  assert.equal(menuTarget(menu, "settings", "next", (id) => id !== "settings"), "weather", "and the open one keeps its place");
  assert.equal(menuTarget(["home"], null, "next", all), null);
  assert.equal(menuTarget(["home"], "sensors", "next", all), null);
  assert.equal(titleOfTarget("home"), "Home");
});

test("next and previous page go through exactly what the wall's menu shows, in its order, for him, for guests, with one starred and one binned, and by voice the same", async () => {
  const review = createPageReview({ file: join(await mkdtemp(join(tmpdir(), "moves-")), "review.json") });
  const file = join(await mkdtemp(join(tmpdir(), "moves-")), "stars.json");
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes, pageReview: review, pageFavouritesFile: file });
  const inMenu = async () => {
    const { sections } = (await app.inject({ url: "/controls/menu", headers: wall })).json() as { sections: { id: string; items: { do: { open?: string } }[] }[] };
    return (sections.find((one) => one.id === "pages")?.items ?? []).map((item) => item.do.open ?? "home");
  };
  const move = async (what: string, by = "words") => (await app.inject({ method: "POST", url: "/wall/page/move", headers: by === "words" ? jarvis : hub, payload: { move: what, by } })).json();
  const onWall = async () => ((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id as string | undefined) ?? "home";
  const goesRound = async (why: string) => {
    const menu = await inMenu();
    assert.ok(menu.length >= 4, `${why}: ${menu.join(" ")}`);
    await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "wand" } });
    const from = menu.indexOf("home");
    const onwards = [...menu.slice(from + 1), ...menu.slice(0, from + 1)];
    for (const [way, order] of [["next", onwards], ["previous", [...onwards.slice(0, -1).reverse(), "home"]]] as const) {
      const said: string[] = [];
      const seen: string[] = [];
      for (const _ of order) {
        said.push((await move(way, said.length % 2 === 0 ? "words" : "wand")).open);
        seen.push(await onWall());
      }
      assert.deepEqual([said, seen], [order, order], `${why}, ${way}`);
    }
  };
  await goesRound("his");
  for (const page of ["how", "security"]) assert.equal((await app.inject({ method: "POST", url: "/wall/favourites", headers: hub, payload: { page, on: true } })).statusCode, 200);
  assert.deepEqual((await inMenu()).slice(0, 5), ["how", "ask", "security", "server", "home"], "the starred ones' groups come first");
  await goesRound("two starred");
  assert.equal((await review.sort("ask", "binned", null, new Date())).pile, "binned");
  assert.ok(!(await inMenu()).includes("ask"));
  await goesRound("one binned");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "overnight", by: "words" } })).statusCode, 200);
  const menu = await inMenu();
  const after = await move("next");
  assert.deepEqual([after.open, after.phrase, after.title], [menu[menu.indexOf("home") + 1], "show-next", wallPages.find((page) => page.id === after.open)?.title], "from a page that isn't in the menu, as from Home");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.ok(!(await inMenu()).includes("security"));
  assert.ok(!(await inMenu()).includes("settings"), "with no guest Wi-Fi there's nothing on Settings for a guest, so it isn't in their menu to be refused");
  await goesRound("guests");
  await app.close();
});

test("in the new look, which has no folders, up from a page is every page and says so, and then it's the top", async () => {
  const { app, move, open, onWall } = await hubWith();
  assert.deepEqual((await move("up")).json(), nothingOpen);
  await open("server");
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json().open, up.json().title], [200, "pages", "Every page"]);
  assert.equal(await onWall(), "settings");
  const top = await move("up");
  assert.deepEqual([top.statusCode, top.json()], [409, atTheTop]);
  await app.close();
});

test("while a slideshow runs, next and previous step the show, as the phrases they're tied to do, and don't take it over", async () => {
  const { app, move } = await hubWith();
  const started = await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { sets: ["visual"], by: "words" } });
  assert.equal(started.statusCode, 200);
  for (const way of ["next", "previous"]) {
    const before = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
    assert.ok(before !== null, `the show is running before ${way}`);
    const stepped = await move(way);
    assert.equal(stepped.statusCode, 200);
    assert.deepEqual([stepped.json().move, stepped.json().phrase, "show" in stepped.json() || stepped.json().ended === true, "open" in stepped.json()], [way, movePhrases[way as "next" | "previous"], true, false]);
    const after = (await app.inject({ url: "/wall/sets", headers: hub })).json().show;
    assert.ok(after === null || after.at !== before.at || JSON.stringify(after) !== JSON.stringify(before), `the show moved on ${way}`);
  }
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
  app.register(wallRoutes, { prefix: "/wall", features: config.features, settings: config.wall, desk, now: () => clock.at, waitMs: 40, folders: createFolderPick() });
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

test("a walk round every folder never lands on a kept page's holder, a card-only page or the map of every page; an open kept page is in the Jarvis folder; and a private page left open when guest mode starts counts as nothing open", async () => {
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
  const details = Object.fromEntries([...pageIds, ...openOnlyPages].map((id) => [id, async () => ({})]));
  app.register(wallRoutes, { prefix: "/wall", features: config.features, settings: config.wall, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails: details, built, folders: createFolderPick() });
  await app.ready();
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
      else assert.deepEqual([inside.length, reply.statusCode, reply.json()], [1, 409, besideInFolder], `${folder.id}`);
    }
    assert.deepEqual(round, inside.length === 1 ? [] : [...inside.slice(1), inside[0]], `next goes round ${folder.id} and comes back to its first page`);
    landed.push(...inside);
  }
  assert.equal(new Set(landed).size, wallPages.length - notSwiped.length - cardOnlyPages.length, "every page that's walked onto is in one folder's round");
  for (const never of [...notSwiped, ...cardOnlyPages, "pages"]) assert.ok(!landed.includes(never), `${never} is never walked onto`);
  const jarvisPages = folderOrder("folderjarvis").filter(walkedOnto);
  assert.deepEqual([(await open(kept.kept.id)).json().open, (await move("next")).json().open], [kept.kept.id, jarvisPages[0]], "next from a kept page wraps to the Jarvis folder's first page");
  await open(kept.kept.id);
  assert.equal((await move("previous")).json().open, jarvisPages[jarvisPages.length - 1], "and previous is the last page that's walked onto there");
  await open(kept.kept.id);
  assert.equal((await move("up")).json().open, "folderjarvis", "up from a kept page");
  assert.equal((await open("server")).statusCode, 200);
  mode.now = "guest";
  const up = await move("up");
  assert.deepEqual([up.statusCode, up.json()], [409, nothingOpen], "the private page still on the desk is as good as closed to a guest");
  const next = (await move("next")).json().open;
  assert.notEqual(next, "server");
  await app.close();
});

test("with nothing beside, the trackpad's answer says which swipe goes on from there", () => {
  assert.deepEqual(nothingBesideAt({ open: "weather", folder: null }), { error: "There's nothing beside this to move to: it's the only page in its folder just now" });
  assert.deepEqual(nothingBesideAt({ open: "pages", folder: null }), { error: "There's nothing beside this to move to: every page is on this one" });
  assert.deepEqual([nothingBesideAt({ open: null, folder: null }), nothingBesideAt({ open: "pages", folder: "server" })], [nothingBeside, nothingBeside]);
  assert.equal(atTheTop.error, "That's the top: the map of every page is already up");
});

test("a swipe on the wall you touch from the phone goes where the next page goes, Home and the ends included", async () => {
  const { app, move, onWall } = await hubWith({ WAND: "on" });
  let seq = 0;
  const swipe = async (way: string) => {
    await new Promise((done) => setTimeout(done, 110));
    return (await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: ++seq, kind: "swipe", way } })).json().open;
  };
  const walked: string[] = [];
  for (let most = 0; walked.at(-1) !== "home" && most < 40; most += 1) walked.push((await move("next")).json().open);
  assert.ok(walked.length > 4 && walked.at(-1) === "home");
  const swiped: string[] = [];
  for (const _ of walked) swiped.push(await swipe("next"));
  assert.deepEqual(swiped, walked);
  assert.equal(await onWall(), null);
  assert.deepEqual([await swipe("back"), await onWall()], [walked.at(-2), walked.at(-2)]);
  await app.close();
});

test("every page the phone's list offers to send goes up when it's sent, a kept page and a project's among them, for him, for guests, with one binned and in a lockdown", async () => {
  const folder = await mkdtemp(join(tmpdir(), "send-"));
  const config = readConfig({ ...env, WAND: "on", LOCKDOWN: "on", PROJECTS: "example/one,example/two", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  const review = createPageReview({ file: join(folder, "review.json") });
  const built = createBuiltPages({ file: "/nowhere/built.json", save: async () => {} });
  built.show({ title: "Earlier", cards: ["train", "weather"] });
  assert.ok("kept" in (await built.keep(new Date())));
  const real = createWand();
  let later = 0;
  const wand = { ...real, gesture: (...[given, at, shut]: Parameters<typeof real.gesture>) => real.gesture(given, at + (later += 1_000), shut) };
  const app = await buildApp({ logger: false, config, modes, lockdown, pageReview: review, builtPages: built, wand });
  let seq = 0;
  const offered = async () => ((await app.inject({ url: "/wall/pages", headers: hub })).json().pages as { id: string; send?: false }[]).filter((page) => page.send !== false).map((page) => page.id);
  const allGoUp = async (why: string): Promise<string[]> => {
    const ids = await offered();
    for (const page of ids) {
      await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "wand" } });
      const sent = await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: ++seq, kind: "flick-up", page } });
      assert.deepEqual([sent.statusCode, sent.json().open], [200, /^project[a-l]$/.test(page) ? "projects" : page], `${why}: ${page} sent`);
      assert.notEqual((await app.inject({ url: "/wall/jarvis", headers: hub })).json().page, null, `${why}: ${page} is up`);
      assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "wand" } })).statusCode, 200, `${why}: ${page} asked for by name`);
    }
    return ids;
  };
  const his = await allGoUp("his");
  for (const page of ["server", "security", "projects", "projecta", "projectb", "kepta", "settings"]) assert.ok(his.includes(page), page);
  for (const page of ["phone", ...folderIds, ...cardOnlyPages, "sky", "dealwatch"]) assert.ok(!his.includes(page), `${page} only comes up by itself, isn't a page of its own, or has nothing on it`);
  await review.sort("projects", "binned", null, new Date());
  await review.sort("how", "binned", null, new Date());
  const fewer = await allGoUp("with two binned");
  assert.deepEqual(his.filter((page) => !fewer.includes(page)), ["how", "projects", "projecta", "projectb"]);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const theirs = await allGoUp("guests");
  assert.ok(theirs.length > 5 && !theirs.includes("security"));
  await lockdown.lock("phone", new Date());
  assert.deepEqual(await offered(), []);
  await app.close();
});

test("with guests here, a swipe or a page sent from the phone never says it opened one that has nothing on it for them", async () => {
  const { app, modes, open, onWall } = await hubWith({ WAND: "on" });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  let seq = 0;
  const gesture = async (body: object) => {
    await new Promise((done) => setTimeout(done, 110));
    return app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: ++seq, ...body } });
  };
  assert.equal((await open("settings")).statusCode, 403);
  const sent = await gesture({ kind: "flick-up", page: "settings" });
  assert.deepEqual([sent.statusCode, sent.json(), await onWall()], [403, privateInGuest, null]);
  const swiped: string[] = [];
  while (new Set(swiped).size === swiped.length) {
    const said = (await gesture({ kind: "swipe", way: "next" })).json().open;
    assert.equal((await onWall()) ?? "home", said);
    swiped.push(said);
  }
  assert.ok(swiped.length > 3);
  const kept = await gesture({ kind: "flick-up", page: "server" });
  assert.deepEqual([kept.statusCode, await onWall()], [200, "server"]);
  await app.close();
});
