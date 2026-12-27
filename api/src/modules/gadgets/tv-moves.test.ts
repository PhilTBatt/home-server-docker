import assert from "node:assert/strict";
import { test } from "node:test";
import type { WallDoes } from "../wall/routes.js";
import { moreShape, privateInGuest } from "../wall/routes.js";
import type { Gadget } from "./gadgets.js";
import { moveOf, type MoveEntry, type RunAsk } from "./moves.js";
import { lockedSaid } from "./presses.js";
import { fromServer, gadgetsApp, hub, jarvis, page, phone, wall } from "./test-app.js";
import { createTv, menuClosed, menuEmpty, menuList, menuStep, moreOldLook, moreSaid, mostMenuEntries, pickedSaid, type MenuGroup } from "./tv-moves.js";
import { wallNotUp } from "./wall-moves.js";

type App = Awaited<ReturnType<typeof gadgetsApp>>["app"];

function sender(app: App, token: string) {
  let n = 0;
  return async (button: string, action = "down") => {
    const reply = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action } });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json();
  };
}
const seen = async (app: App, headers: Record<string, string> = hub) => (await app.inject({ url: "/wall/jarvis", headers })).json();
const upNow = async (app: App) => {
  const page = (await seen(app)).page;
  return page === null ? null : (page.tab ?? page.id);
};

const groups: MenuGroup[] = [
  { name: "One", entries: [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }] },
  { name: "Two", entries: [{ id: "d", title: "D" }] },
  { name: "Three", entries: [{ id: "e", title: "E" }, { id: "f", title: "F" }] },
];

test("the highlight walks the menu in the order it's drawn: down and up go through every entry and round again, left and right go to the group beside on the same row", () => {
  const walk = (way: "up" | "down" | "left" | "right", from: string | null, steps: number) => {
    const went: string[] = [];
    let at = from;
    for (let i = 0; i < steps; i++) {
      at = menuStep(groups, at, way)?.id ?? null;
      went.push(String(at));
    }
    return went.join("");
  };
  assert.equal(walk("down", null, 7), "abcdefa");
  assert.equal(walk("up", "a", 6), "fedcba");
  assert.equal(walk("right", "a", 3), "dea");
  assert.equal(walk("right", "c", 1), "d", "a shorter group beside gives its last entry");
  assert.equal(walk("left", "b", 3), "fda", "the same row in the group beside, where it has one");
  assert.equal(menuStep(groups, "gone", "left")?.id, "a", "a highlight on something that left the menu starts again at the top");
  assert.equal(menuStep([], null, "down"), null);
  assert.equal(menuStep([groups[0]], "a", "right")?.id, "b", "with one group left and right step through it");
  assert.equal(menuStep([groups[0]], "a", "left")?.id, "c");
});

test("the menu's list is read from what the wall draws, in either look, and anything that isn't a page's name and title is left out", () => {
  assert.deepEqual(menuList({ groups: [{ name: "Home", tone: "next", pages: [{ id: "home", title: "Home" }] }, { name: "Trains", tone: "civic", pages: [{ id: "train", title: "Trains" }, { id: "Bad Id", title: "x" }, { id: "departures", title: "" }] }, { name: "Empty", pages: [] }], there: 2, off: 0 }), [{ name: "Home", entries: [{ id: "home", title: "Home" }] }, { name: "Trains", entries: [{ id: "train", title: "Trains" }] }]);
  const folders = [{ id: "folderday", title: "Your day", say: null, count: 2, sections: [{ name: "Trains", say: null, count: 2 }, { name: "Weather", say: null, count: 1 }] }, { id: "folderserver", title: "The server", say: null, count: 0, sections: [] }];
  assert.deepEqual(menuList({ kind: "pages", pages: [], folders, open: null, guest: false, hidden: 0, favourites: [{ id: "weather", title: "Weather" }] }), [{ name: "Favourites", entries: [{ id: "weather", title: "Weather" }] }, { name: "Folders", entries: [{ id: "folderday", title: "Your day" }] }], "starred pages come first, as their panel does");
  assert.deepEqual(menuList({ kind: "pages", folders, open: "folderday", guest: false, hidden: 0, pages: [{ id: "weather", title: "Weather", section: "Weather", favourite: true }, { id: "train", title: "Trains", section: "Trains" }, { id: "odd", title: "Odd", section: "Elsewhere" }] }), [{ name: "Trains", entries: [{ id: "train", title: "Trains" }] }, { name: "Weather", entries: [{ id: "weather", title: "Weather" }] }, { name: "Pages", entries: [{ id: "odd", title: "Odd" }] }], "inside a folder the panels are drawn in the folder's own order, so that's the order walked");
  assert.deepEqual(menuList({ kind: "pages", pages: [], folders, open: null, guest: false, hidden: 0 }), [{ name: "Folders", entries: [{ id: "folderday", title: "Your day" }] }], "an empty folder isn't drawn, so it isn't walked");
  assert.deepEqual(menuList({ kind: "pages", folders, open: "folderday", guest: false, hidden: 0, pages: [{ id: "train", title: "Trains", section: "Trains" }, { id: "departures", title: "Departures", section: "Trains" }, { id: "weather", title: "Weather", section: "Weather" }] }), [{ name: "Trains", entries: [{ id: "train", title: "Trains" }, { id: "departures", title: "Departures" }] }, { name: "Weather", entries: [{ id: "weather", title: "Weather" }] }]);
  assert.deepEqual(menuList({ kind: "pages", guest: false, hidden: 0, pages: [{ id: "train", title: "Trains" }] }), [{ name: "Pages", entries: [{ id: "train", title: "Trains" }] }]);
  for (const odd of [null, undefined, "pages", [], { groups: "no" }, { pages: [null, 4, { id: 7, title: "x" }] }]) assert.deepEqual(menuList(odd), []);
  const many = menuList({ pages: Array.from({ length: mostMenuEntries + 30 }, (_, i) => ({ id: `p${"abcdefghij"[i % 10]}${"abcdefghij"[Math.floor(i / 10) % 10]}${"abcdefghij"[Math.floor(i / 100)]}`, title: "T" })) });
  assert.equal(many.flatMap((group) => group.entries).length, mostMenuEntries);
});

const gadget: Gadget = { id: "pad-1", name: "Sofa pad", kind: "pad", addedAt: "2026-01-01T00:00:00.000Z", tokenAt: "2026-01-01T00:00:00.000Z" };
const askOf = (id: string): RunAsk => ({ move: moveOf(id) as MoveEntry, how: "press", gadget, button: "x" });

function fakeWall(start: { open: string | null; folder?: string | null } = { open: null }) {
  const now = { open: start.open, tab: null as string | null, folder: start.folder ?? null };
  const did: string[] = [];
  const does: WallDoes = {
    move: async (move, by) => {
      did.push(`move ${move} ${by}`);
      if (move === "close") Object.assign(now, { open: null, folder: null });
      if (move === "up") now.folder = null;
      return { code: 200, body: {} };
    },
    open: async (body) => {
      did.push(`open ${String(body.page)} ${String(body.by)}`);
      if (body.page === "nope") return { code: 404, body: { error: "That page is switched off, so it isn't opened on the wall" } };
      if (String(body.page).startsWith("folder")) Object.assign(now, { open: "pages", folder: String(body.page) });
      else now.open = String(body.page);
      return { code: 200, body: { open: body.page, seconds: 120 } };
    },
    back: async (by) => {
      did.push(`back ${by}`);
      return { code: 200, body: {} };
    },
    home: async (by) => {
      did.push(`home ${by}`);
      now.open = null;
      return { code: 200, body: { open: "home" } };
    },
    at: () => ({ ...now }),
  };
  return { does, did, now };
}

test("the tv's moves with stand-ins: every one goes through the wall's own open, move and home, the wall's screens are stirred only when what they show changes, and nothing is there without a wall", async () => {
  const { does, did, now } = fakeWall();
  let list = groups;
  let inFolder: MenuGroup[] = [];
  let stirs = 0;
  const tv = createTv({ wall: () => does, list: async () => (now.folder === null ? list : inFolder), stir: () => void stirs++, newLook: () => true, guest: () => false });
  assert.deepEqual(tv.view(), { at: null, pick: 0, more: 0 });
  assert.deepEqual(await tv.runner(askOf("menu-down")), { ok: true, said: "The menu: A" });
  assert.deepEqual([did, tv.view(), tv.up(), stirs], [["open pages wand"], { at: "a", pick: 0, more: 0 }, true, 1]);
  assert.deepEqual(await tv.runner(askOf("menu-down")), { ok: true, said: "B" });
  assert.deepEqual(await tv.runner(askOf("menu-right")), { ok: true, said: "D" });
  assert.deepEqual(await tv.runner(askOf("menu-left")), { ok: true, said: "A" });
  assert.deepEqual(await tv.runner(askOf("menu-up")), { ok: true, said: "F" });
  assert.deepEqual([tv.view().at, stirs, did.length], ["f", 5, 1], "moving the highlight opens nothing");
  assert.deepEqual(await tv.shown(), { open: "pages", tab: null, folder: null, menu: { up: true, at: "f", groups } });
  list = [{ name: "One", entries: [{ id: "f", title: "F" }] }];
  assert.deepEqual(await tv.runner(askOf("menu-down")), { ok: true, said: "F" });
  assert.equal(stirs, 5, "landing where it already was wakes nobody");
  list = [{ name: "One", entries: [{ id: "nope", title: "Nope" }] }];
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: true, said: "Nope" }, "a highlight on something that's gone moves to the top first");
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: false, why: "switched off", said: "That page is switched off, so it isn't opened on the wall" });
  assert.equal(tv.view().at, "nope", "a refused pick leaves the menu and its highlight as they were");
  list = [];
  assert.deepEqual(await tv.runner(askOf("menu-down")), { ok: false, why: "nothing there", said: menuEmpty });
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: false, why: "nothing there", said: menuEmpty });
  list = [{ name: "One", entries: [{ id: "home", title: "Home" }, { id: "train", title: "Trains" }, { id: "folderday", title: "Your day" }] }];
  await tv.runner(askOf("menu-down"));
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: true, said: "Opened Home" });
  assert.deepEqual([did.at(-1), tv.up(), tv.view().at], ["home wand", false, null], "Home is gone to, never opened as a page");
  await tv.runner(askOf("menu"));
  await tv.runner(askOf("menu-down"));
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: true, said: "Opened Trains" });
  assert.deepEqual([did.at(-1), now.open, tv.view().at], ["open train wand", "train", null]);
  assert.deepEqual(await tv.shown(), { open: "train", tab: null, folder: null, menu: { up: false, at: null, groups: [] } });
  assert.deepEqual(await tv.runner(askOf("menu-close")), { ok: true, said: "Back" }, "with no menu up, closing it is back");
  await tv.runner(askOf("menu"));
  await tv.runner(askOf("menu-up"));
  assert.equal(tv.view().at, "folderday");
  const folders = list;
  inFolder = [{ name: "Trains", entries: [{ id: "train", title: "Trains" }] }];
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: true, said: "Opened Your day" });
  assert.deepEqual([now.folder, tv.up(), tv.view().at], ["folderday", true, "train"], "a folder opens inside the menu, with the highlight on its first page");
  assert.deepEqual(await tv.runner(askOf("menu-close")), { ok: true, said: "Up a level" });
  assert.deepEqual([did.at(-1), tv.up(), tv.view().at, list === folders], ["move up wand", true, "folderday", true], "B in a folder goes back to the folders, on the one it came from");
  assert.deepEqual(await tv.runner(askOf("menu-close")), { ok: true, said: menuClosed });
  assert.deepEqual([did.at(-1), tv.up(), tv.view().at], ["move close wand", false, null]);
  await tv.runner(askOf("menu"));
  assert.deepEqual(await tv.runner(askOf("menu")), { ok: true, said: menuClosed }, "the menu button closes it too");
  const before = stirs;
  assert.deepEqual(await tv.runner(askOf("pick")), { ok: true, said: pickedSaid });
  assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: true, said: moreSaid });
  assert.deepEqual([tv.view(), stirs - before], [{ at: null, pick: 1, more: 1 }, 2]);
  const off = createTv({ wall: () => undefined, list: async () => groups, stir: () => undefined, newLook: () => true, guest: () => false });
  for (const id of ["menu", "menu-up", "menu-close", "pick", "tell-me-more"]) assert.deepEqual(await off.runner(askOf(id)), { ok: false, why: "switched off", said: wallNotUp });
  assert.deepEqual([off.up(), off.view()], [false, { at: null, pick: 0, more: 0 }]);
});

test("a highlight left behind is never shown again: the map closed and opened again by another way, with nothing reading the wall in between, starts with no ring", async () => {
  const { does, now } = fakeWall();
  let opened = 1_000;
  const timed: WallDoes = { ...does, open: async (body) => (opened++, does.open(body)), at: () => ({ ...now, since: now.open === null ? null : opened }) };
  const tv = createTv({ wall: () => timed, list: async () => groups, stir: () => undefined, newLook: () => true, guest: () => false });
  await tv.runner(askOf("menu"));
  await tv.runner(askOf("menu-down"));
  await tv.runner(askOf("menu-down"));
  assert.equal(tv.view().at, "c", "moving the ring doesn't lose it");
  now.open = null;
  opened++;
  now.open = "pages";
  assert.deepEqual([tv.view().at, (await tv.shown()).menu.at], [null, null], "opened by voice a moment later: no ring from last time");
  assert.deepEqual(await tv.runner(askOf("menu-down")), { ok: true, said: "A" }, "and the first move starts at the top");
  now.open = "train";
  now.open = "pages";
  assert.equal(tv.view().at, "a", "the same opening keeps its ring");
});

test("Tell me more in the old look asks what a hook gives it, the way what am I looking at is asked, and says so plainly when nothing is hooked up", async () => {
  const { does } = fakeWall();
  let stirs = 0;
  const tv = createTv({ wall: () => does, list: async () => groups, stir: () => void stirs++, newLook: () => false, guest: () => false });
  assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: false, why: "nothing there", said: moreOldLook });
  let asked = 0;
  tv.looking(async (ask) => {
    asked++;
    return { ok: true, said: `Asked Jarvis by ${ask.move.id} from ${ask.button}` };
  });
  assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: true, said: "Asked Jarvis by tell-me-more from x" });
  assert.deepEqual([asked, stirs, tv.view().more], [1, 0, 0], "the old look's screens are told nothing");
});

test("in the new look Tell me more presses the page's own button unless a screen has said the page up draws none: then, once something can ask Jarvis, it asks him what's on the wall", async () => {
  const { does, now } = fakeWall({ open: "train" });
  const up = now as typeof now & { more?: boolean | null };
  let stirs = 0;
  let asked = 0;
  const tv = createTv({ wall: () => does, list: async () => groups, stir: () => void stirs++, newLook: () => true, guest: () => false });
  up.more = false;
  assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: true, said: moreSaid }, "with nothing to ask Jarvis through, the button's count is all there is");
  tv.looking(async () => {
    asked++;
    return { ok: true, said: "Asked Jarvis what's on the wall" };
  });
  assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: true, said: "Asked Jarvis what's on the wall" });
  assert.deepEqual([asked, tv.view().more, stirs], [1, 1, 1], "and the screens are told nothing, so nothing is pressed twice");
  for (const more of [true, null, undefined]) {
    up.more = more;
    assert.deepEqual(await tv.runner(askOf("tell-me-more")), { ok: true, said: moreSaid }, String(more));
  }
  assert.deepEqual([asked, tv.view().more], [1, 4], "a yes, or no word from any screen, presses the page's own button");
});

test("a screen may add a plain yes or no to its own read of the wall, saying whether the page it has up draws a Tell me more, and anything else is refused", async () => {
  const { app } = await gadgetsApp();
  for (const word of ["maybe", "", "YES", "1", "yes,no"]) {
    const reply = await app.inject({ url: `/wall/jarvis?after=-1&more=${encodeURIComponent(word)}`, headers: wall });
    assert.deepEqual([reply.statusCode, reply.json()], [400, moreShape], word);
  }
  for (const word of ["yes", "no"]) assert.equal((await app.inject({ url: `/wall/jarvis?after=-1&more=${word}`, headers: wall })).statusCode, 200, word);
  await app.close();
});

test("with the new look the pad's menu is the wall's own Every page: up opens it, the highlight goes through it in the order the screen draws it, A opens what's highlighted and B closes it", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token } = await joined();
  const send = sender(app, token);
  assert.deepEqual((await seen(app)).pad, { at: null, pick: 0, more: 0 });
  const opened = await send("dpad-up");
  assert.deepEqual([opened.ok, opened.did, opened.again > 0], [true, "menu-up", true]);
  assert.equal(await upNow(app), "pages");
  const opens = (await seen(app)).opens;
  const drawn = (await app.inject({ url: "/wall/look/settings?tab=pages", headers: hub })).json().tabs.find((tab: { id: string }) => tab.id === "pages").body.draw.cells as { name: string; pages: { name: string; open: string }[] }[];
  const flat = drawn.flatMap((cell) => cell.pages);
  assert.ok(flat.length >= 3 && drawn.length >= 2, "the test needs a few pages in the map");
  assert.equal(opened.said, `The menu: ${flat[0].name}`);
  assert.equal((await seen(app)).pad.at, flat[0].open);
  await send("dpad-up", "up");
  for (let i = 1; i <= flat.length; i++) {
    const moved = await send(i % 2 === 0 ? "dpad-down" : "stick-down");
    assert.deepEqual([moved.ok, moved.did, moved.said], [true, "menu-down", flat[i % flat.length].name]);
    assert.equal((await seen(app)).pad.at, flat[i % flat.length].open);
    await send(i % 2 === 0 ? "dpad-down" : "stick-down", "up");
  }
  const right = await send("dpad-right");
  assert.deepEqual([right.did, right.said], ["menu-right", drawn[1].pages[0].name], "while the menu's up, right moves through it");
  await send("dpad-right", "up");
  assert.equal((await send("stick-left")).said, drawn[0].pages[0].name);
  assert.equal((await send("dpad-down", "again")).said, flat[1].name, "holding a direction keeps going");
  assert.deepEqual([(await seen(app)).opens, await upNow(app)], [opens, "pages"], "moving the highlight opens nothing");
  const target = flat.find((page) => page.open !== "home" && page.open !== "settings") as { name: string; open: string };
  await send("dpad-down", "up");
  for (let i = 0; i < flat.length && (await seen(app)).pad.at !== target.open; i++) {
    await send("dpad-down");
    await send("dpad-down", "up");
  }
  assert.equal((await seen(app)).pad.at, target.open);
  const done = await send("a");
  assert.deepEqual([done.ok, done.did, done.said], [true, "pick", `Opened ${target.name}`]);
  assert.equal((await seen(app)).page.id, target.open);
  assert.equal((await seen(app)).pad.at, null, "the highlight goes when the menu does");
  await app.close();
});

test("the menu button opens and closes the menu, B closes it and is back anywhere else, and A with no menu up tells every screen to pick what its pointer is on", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token } = await joined();
  const send = sender(app, token);
  const menu = await send("menu");
  assert.deepEqual([menu.ok, menu.did, menu.again], [true, "menu", null]);
  assert.equal(await upNow(app), "pages");
  assert.deepEqual([(await send("b")).did, await upNow(app)], ["menu-close", null]);
  await send("menu");
  assert.deepEqual([(await send("menu")).said, await upNow(app)], [menuClosed, null]);
  await send("menu");
  assert.equal(await upNow(app), "pages");
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "settings", by: "words" } });
  assert.equal((await seen(app)).pad.at, null, "another page opened by voice takes the menu and its highlight away");
  assert.deepEqual([(await send("b")).did, await upNow(app)], ["close", null], "B with no menu is back");
  const pick = await send("a");
  assert.deepEqual(pick, { ok: true, did: "pick", said: pickedSaid, again: null, hold: null, holding: false });
  assert.deepEqual((await seen(app)).pad, { at: null, pick: 1, more: 0 });
  const more = await send("x");
  assert.deepEqual([more.ok, more.did, more.said], [true, "tell-me-more", moreSaid]);
  assert.deepEqual((await seen(app)).pad, { at: null, pick: 1, more: 1 });
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "pages", by: "words" } });
  assert.equal(await upNow(app), "pages");
  assert.equal((await seen(app)).pad.at, null, "the map opened by voice has no highlight until the pad moves");
  const first = await send("a");
  assert.deepEqual([first.ok, first.did], [true, "pick"]);
  assert.equal(typeof (await seen(app)).pad.at, "string", "A with nothing highlighted in the menu highlights the first entry, and opens nothing");
  assert.equal(await upNow(app), "pages");
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "settings", by: "words" } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "pages", by: "words" } });
  assert.deepEqual((await seen(app)).pad.at, null, "closed and opened again by voice with no screen looking in between: the old highlight doesn't come back");
  await app.close();
});

test("every screen hears a move at once: two walls waiting on the hub both get the new highlight from one press, quickly, and a wall's own token can read it but never move it", async () => {
  const { app, join: joined } = await gadgetsApp({}, {});
  const { token } = await joined();
  const send = sender(app, token);
  await send("menu");
  const before = await seen(app, wall);
  assert.equal(typeof before.pad.at, "string", "the wall's token reads the highlight");
  const waiting = [app.inject({ url: `/wall/jarvis?after=${before.seq}`, headers: wall }), app.inject({ url: `/wall/jarvis?after=${before.seq}`, headers: wall })];
  await new Promise((resolve) => setTimeout(resolve, 30));
  const started = Date.now();
  const moved = await send("dpad-down");
  const [one, other] = await Promise.all(waiting);
  const took = Date.now() - started;
  assert.equal(moved.ok, true);
  assert.notEqual(one.json().pad.at, before.pad.at);
  assert.deepEqual(one.json().pad, other.json().pad);
  assert.ok(took < 250, `both screens knew within ${took} ms`);
  for (const headers of [wall, hub, jarvis]) {
    const tried = await app.inject({ method: "POST", url: "/gadgets/presses", headers, payload: { boot: "bootbootboot", n: 999, ago: 5, button: "dpad-down", action: "down" } });
    assert.ok(tried.statusCode === 401 || tried.statusCode === 403, `${tried.statusCode}`);
  }
  assert.deepEqual((await seen(app, wall)).pad, one.json().pad, "nothing but a gadget's press moved it");
  await app.close();
});

test("in the old look the menu is the map of folders: A opens the highlighted folder, then a page in it, B goes back up to the folders and then closes, and Tell me more says where it lives", async () => {
  const { app, join: joined } = await gadgetsApp({ WALL_LOOK: "old" });
  const { token } = await joined();
  const send = sender(app, token);
  const opened = await send("stick-down");
  assert.deepEqual([opened.ok, opened.did], [true, "menu-down"]);
  const top = (await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details;
  const folders = top.folders.filter((folder: { count: number }) => folder.count > 0) as { id: string; title: string }[];
  assert.ok(folders.length >= 2);
  assert.deepEqual([opened.said, (await seen(app)).pad.at], [`The menu: ${folders[0].title}`, folders[0].id]);
  assert.deepEqual([(await send("dpad-down")).said, (await seen(app)).pad.at], [folders[1].title, folders[1].id]);
  assert.equal((await send("dpad-left")).said, folders[0].title, "with one group, left steps back");
  const inside = await send("a");
  assert.deepEqual([inside.ok, inside.said], [true, `Opened ${folders[0].title}`]);
  const folder = (await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details;
  assert.equal(folder.open, folders[0].id);
  assert.ok(folder.pages.length >= 1);
  assert.equal((await seen(app)).pad.at, folder.pages[0].id, "inside a folder the highlight starts on its first page");
  const up = await send("b");
  assert.deepEqual([up.did, up.said.startsWith("Up a level"), (await seen(app)).pad.at], ["menu-close", true, folders[0].id]);
  assert.equal((await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details.open, null);
  await send("a");
  const page = await send("a");
  assert.deepEqual([page.ok, page.said], [true, `Opened ${folder.pages[0].title}`]);
  assert.equal((await seen(app)).pad.at, null);
  assert.notEqual(await upNow(app), "pages");
  const more = await send("x");
  assert.deepEqual([more.ok, more.why, more.said, (await seen(app)).pad.more], [false, "nothing there", "Jarvis isn't running in the room, so nothing happened", 0], "it's Jarvis who's asked, and he isn't there");
  await app.close();
});

test("guest mode and lockdown: the menu is refused exactly as saying it would be, nothing opens or is highlighted, and a locked wall is told nothing about the pad", async () => {
  const { app, modes, join: joined } = await gadgetsApp();
  const { token } = await joined();
  const send = sender(app, token);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const byVoice = await app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: "pages", by: "words" } });
  assert.deepEqual([byVoice.statusCode, byVoice.json()], [403, privateInGuest]);
  for (const button of ["menu", "dpad-up", "stick-down"]) {
    const refused = await send(button);
    assert.deepEqual([refused.ok, refused.why, refused.said, refused.again], [false, "guest", privateInGuest.error, null], button);
  }
  assert.deepEqual([await upNow(app), (await seen(app)).pad.at], [null, null]);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await send("menu");
  assert.equal(typeof (await seen(app)).pad.at, "string");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual([await upNow(app), (await seen(app, wall)).pad.at], [null, null], "guest mode coming on takes the menu and its highlight off every screen");
  const stale = await send("a");
  assert.deepEqual([stale.ok, stale.said], [true, pickedSaid], "A is then only the screen's own pick, and opens nothing by name");
  assert.equal(await upNow(app), null);
  await app.close();
  const shut = await gadgetsApp({}, { locked: false });
  const pad = await shut.join();
  await shut.lockdown?.lock("phone", new Date());
  const locked = sender(shut.app, pad.token);
  for (const button of ["menu", "dpad-up", "a", "x", "b"]) assert.deepEqual([(await locked(button)).why, (await locked(button, "up")).said], ["locked", ""], button);
  assert.equal((await locked("menu")).said, lockedSaid);
  const view = await seen(shut.app, wall);
  assert.equal(view.lockdown, true);
  assert.equal("pad" in view, false);
  await shut.app.close();
});

test("a starred page comes first in the pad's menu in both looks, exactly where the wall draws it", async () => {
  for (const look of ["new", "old"]) {
    const { app, join: joined } = await gadgetsApp(look === "old" ? { WALL_LOOK: "old" } : {});
    const { token } = await joined();
    const send = sender(app, token);
    const before = await send("menu");
    await send("menu");
    const starred = await app.inject({ method: "POST", url: "/wall/favourites", cookies: phone, headers: page, payload: { page: "how", on: true } });
    assert.equal(starred.statusCode, 200, starred.body);
    const after = await send("menu");
    assert.notEqual(before.said, after.said, look);
    assert.equal((await seen(app)).pad.at, "how", look);
    if (look === "new") {
      const cells = (await app.inject({ url: "/wall/look/settings?tab=pages", headers: hub })).json().tabs.find((tab: { id: string }) => tab.id === "pages").body.draw.cells as { pages: { open: string }[] }[];
      assert.equal(cells[0].pages[0].open, "how");
    } else {
      const map = (await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details;
      assert.equal(map.favourites[0].id, "how");
      const folders = map.folders.filter((folder: { count: number }) => folder.count > 0);
      assert.equal((await send("dpad-down")).said, folders[0].title, "after the favourites come the folders");
      assert.equal((await send("dpad-up")).said, map.favourites[0].title);
      assert.equal((await send("a")).ok, true);
      assert.equal((await seen(app)).page.id, "how", "a starred page opens straight from the top of the map");
    }
    await app.close();
  }
});
