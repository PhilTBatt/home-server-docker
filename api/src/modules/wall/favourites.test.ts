import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { listedNow } from "../look/listed.js";
import { pagesBody } from "../look/pages/settings.js";
import { createModes } from "../modes/modes.js";
import { favouritesCallers, favouritesFull, favouritesGuest, favouritesLocked, favouritesNotRead, favouritesNotSaved, favouritesNotThat, favouritesNothingOpen, favouritesShape, favouritesWallOff, setUpPageFavourites } from "./favourite-routes.js";
import { canBeFavourite, createPageFavourites, favouritesFirst, mostPageFavourites, PageFavouritesBad, readPageFavouritesFile, starredFirst, starredMap } from "./favourites.js";
import { folderMap } from "./folders.js";
import { createJarvisDesk } from "./jarvis.js";
import { pageMap } from "./page-map.js";
import { cardOnlyPages, wallFolders, wallPages } from "./pages.js";
import { titleOfPlace } from "./places.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", WALL_TRACKPAD: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };

async function hubWith(more: Record<string, string> = {}, words?: string) {
  const config = readConfig({ ...env, ...more });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const file = join(await mkdtemp(join(tmpdir(), "favourites-")), "wall-favourites.json");
  if (words !== undefined) await writeFile(file, words);
  const app = await buildApp({ logger: false, config, modes, pageFavouritesFile: file });
  const star = (payload: unknown, who: { headers?: Record<string, string>; cookies?: Record<string, string> } = { headers: hub }) => app.inject({ method: "POST", url: "/wall/favourites", ...who, payload: payload as object });
  const read = async () => (await app.inject({ url: "/wall/favourites", headers: hub })).json();
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } });
  const map = async () => (await app.inject({ url: "/wall/pages/pages", headers: hub })).json().details;
  return { app, modes, file, star, read, open, map };
}

const ids = (pages: readonly { id: string }[]) => pages.map((page) => page.id);

test("the file is exactly a short list of page names, each once, and anything else is a bad file", () => {
  assert.deepEqual(readPageFavouritesFile('{"pages":["weather","train"]}'), ["weather", "train"]);
  assert.deepEqual(readPageFavouritesFile('{"pages":[]}'), []);
  assert.deepEqual(readPageFavouritesFile('{"pages":["gonepage"]}'), ["gonepage"], "a page that was cut keeps its star in the file");
  const many = Array.from({ length: mostPageFavourites + 1 }, (_, i) => `p${"a".repeat(i + 1)}`);
  for (const bad of ["", "[]", "{}", '{"pages":"weather"}', '{"pages":["weather","weather"]}', '{"pages":["Weather"]}', '{"pages":["a1"]}', '{"pages":[1]}', '{"pages":["weather"],"more":1}', JSON.stringify({ pages: many }), `{"pages":[]}${" ".repeat(3000)}`]) assert.equal(readPageFavouritesFile(bad), null, bad.slice(0, 60));
});

test("any page of the wall can be a favourite but the ones only a card opens", () => {
  assert.deepEqual(wallPages.filter((page) => !canBeFavourite(page.id)).map((page) => page.id), [...cardOnlyPages]);
  for (const bad of ["home", "folderday", "kepta", "phone", "nope", 4, null, undefined]) assert.equal(canBeFavourite(bad), false, String(bad));
});

test("starred pages lead in the order they were starred, the rest keep their order, and a star with no page leaves no hole", () => {
  const pages = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  assert.deepEqual(ids(starredFirst(pages, ["c", "gone", "a"])), ["c", "a", "b", "d"]);
  assert.deepEqual(ids(starredFirst(pages, [])), ["a", "b", "c", "d"]);
  assert.deepEqual(starredFirst([], ["a"]), []);
});

test("favourites first, then every page in the map's own folders and order", () => {
  const all = wallPages.filter((page) => canBeFavourite(page.id)).map((page) => ({ id: page.id, title: page.title }));
  const ordered = favouritesFirst([...all].reverse(), ["sky", "nosuchpage", "server"]);
  assert.deepEqual(ids(ordered.favourites), ["sky", "server"]);
  assert.deepEqual(ordered.folders.map((folder) => [folder.id, folder.title]), wallFolders.filter((folder) => folder.sections.some((section) => section.ids.some((id) => canBeFavourite(id)))).map((folder) => [folder.id, folder.title]));
  for (const folder of ordered.folders) {
    const own = wallFolders.find((one) => one.id === folder.id);
    assert.deepEqual(ids(folder.pages), own?.sections.flatMap((section) => section.ids.filter((id) => canBeFavourite(id))), folder.id);
    const whole = { kind: "pages" as const, pages: all.map((page) => ({ ...page, say: null, full: true, private: false })), guest: false, hidden: 0 };
    assert.deepEqual(ids(folder.pages), ids(folderMap(whole, folder.id).pages), "the same order the map draws");
  }
  assert.deepEqual(ids(ordered.folders.flatMap((folder) => folder.pages)).sort(), ids(all).sort(), "every page once, favourites too");
  const few = favouritesFirst([{ id: "weather" }, { id: "sky" }], ["train"]);
  assert.deepEqual([few.favourites, few.folders.map((folder) => [folder.id, ids(folder.pages)])], [[], [["folderday", ["weather", "sky"]]]], "a folder with nothing in it isn't there");
});

test("the map of pages puts starred ones first and marks them, in a flat map and in folders, and drops one that can't be shown", () => {
  const shown = wallPages.filter((page) => ["weather", "sky", "train", "server", "security"].includes(page.id));
  const flat = pageMap(shown, [], [], false);
  const starred = starredMap(flat, ["security", "weather", "football", "sky"], (id) => id !== "sky");
  assert.deepEqual(starred.pages.map((page) => [page.id, page.favourite === true]), [["security", true], ["weather", true], ["sky", false], ["train", false], ["server", false]]);
  assert.deepEqual(starredMap(flat, [], () => true), flat);
  const top = starredMap(flat, ["security", "weather"], () => true, (map) => folderMap(map, null));
  assert.deepEqual("favourites" in top && top.favourites?.map((page) => page.id), ["security", "weather"]);
  assert.deepEqual(top.pages, []);
  assert.equal("favourites" in starredMap(flat, ["football"], () => true, (map) => folderMap(map, null)), false, "no favourites that can be shown, no panel");
  const inside = starredMap(flat, ["sky", "security"], () => true, (map) => folderMap(map, "folderday"));
  assert.deepEqual(inside.pages.map((page) => [page.id, page.favourite === true]), [["sky", true], ["train", false], ["weather", false]]);
  assert.equal("favourites" in inside, false);
});

test("the new look's list puts a starred page first in its group and its group first, with no page added or lost", () => {
  const plain = listedNow(() => true, () => false);
  const starred = listedNow(() => true, () => false, ["games", "nosuchpage", "sky", "library"]);
  assert.deepEqual(starred.groups.map((group) => group.name), ["Watch and play", "Your day", "Home", "Travel", "House", "Workshop", "Server", "Jarvis", "Settings"]);
  assert.deepEqual(starred.groups[0].pages.map((page) => [page.id, page.star === true]), [["games", true], ["library", true], ["music", false], ["maze", false]]);
  assert.deepEqual(starred.groups[1].pages.map((page) => [page.id, page.star === true]), [["sky", true], ["daymap", false], ["calendar", false], ["weather", false]]);
  assert.deepEqual([starred.there, starred.off, starred.groups.length], [plain.there, plain.off, plain.groups.length]);
  assert.deepEqual(listedNow(() => true, () => false, []), plain);
  assert.deepEqual(listedNow((id) => id !== "sky", (id) => id === "games", ["games", "sky"]).groups.map((group) => group.name), plain.groups.map((group) => group.name), "a star on a page that's off or hidden moves nothing");
  const cells = (pagesBody(starred, null).draw as { cells: { pages: { open: string; star?: true }[] }[] }).cells;
  assert.deepEqual(cells[0].pages, [{ name: "Games", open: "games", star: true }, { name: "Library", open: "library", star: true }, { name: "Now playing", open: "music" }, { name: "Marble maze", open: "maze" }]);
});

test("the store saves each change whole, keeps a bad file untouched and never answers a change it couldn't save as done", async () => {
  const dir = await mkdtemp(join(tmpdir(), "favourites-"));
  const file = join(dir, "kept", "wall-favourites.json");
  const store = createPageFavourites({ file });
  assert.deepEqual(store.list(), []);
  await store.load();
  assert.deepEqual([await store.set("weather", true), await store.set("train", true), await store.set("weather", true), await store.set("sky", false)], ["starred", "starred", "already", "wasn't"]);
  assert.equal(await readFile(file, "utf8"), '{"pages":["weather","train"]}\n');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(await store.set("weather", false), "taken off");
  const again = createPageFavourites({ file });
  await again.load();
  assert.deepEqual(again.list(), ["train"]);
  for (let i = 0; i < mostPageFavourites - 1; i++) assert.equal(await again.set(`p${"a".repeat(i + 1)}`, true), "starred");
  assert.equal(await again.set("onemore", true), "full");
  assert.equal(again.list().length, mostPageFavourites);

  const bad = join(dir, "bad.json");
  await writeFile(bad, "{not json");
  const notes: string[] = [];
  const damaged = createPageFavourites({ file: bad, note: (facts) => void notes.push(String(facts.event)) });
  await assert.rejects(damaged.load(), PageFavouritesBad);
  await assert.rejects(damaged.set("weather", true), PageFavouritesBad);
  assert.deepEqual([damaged.list(), await readFile(bad, "utf8"), notes], [[], "{not json", ["bad file"]]);

  let fail = true;
  const saved: string[] = [];
  const shaky = createPageFavourites({ file: join(dir, "none.json"), save: async (_file, words) => { if (fail) throw new Error("disk full"); saved.push(words); } });
  await assert.rejects(shaky.set("weather", true), /disk full/);
  assert.deepEqual(shaky.list(), [], "a change that wasn't saved isn't kept in memory either");
  fail = false;
  assert.equal(await shaky.set("weather", true), "starred");
  assert.deepEqual([shaky.list(), saved], [["weather"], ['{"pages":["weather"]}\n']]);
});

test("the phone, the hub's token and Jarvis's token star a page; the wall's own token and no token never do", async () => {
  const { app, star, read, file } = await hubWith();
  assert.deepEqual([(await star({ page: "weather", on: true }, { cookies: phone })).statusCode, (await star({ page: "train", on: true })).statusCode, (await star({ page: "sky", on: true }, { headers: jarvis })).statusCode], [200, 200, 200]);
  for (const who of [{ headers: wall }, { cookies: { wall_token: env.WALL_TOKEN } }, {}]) {
    const refused = await star({ page: "server", on: true }, who);
    assert.ok([401, 403].includes(refused.statusCode), String(refused.statusCode));
    assert.ok([401, 403].includes((await app.inject({ url: "/wall/favourites", ...who })).statusCode));
  }
  assert.deepEqual((await read()).starred, ["weather", "train", "sky"]);
  assert.equal(await readFile(file, "utf8"), '{"pages":["weather","train","sky"]}\n');
  await app.close();
});

test("only login, the hub and Jarvis get past the door, lockdown shuts it to them all, and with the wall off it's a 404", async () => {
  for (const on of [true, false]) {
    const app = fastify();
    let caller = "wall";
    let locked = false;
    app.decorateRequest("caller", "none");
    app.addHook("onRequest", async (request) => void (request.caller = caller as typeof request.caller));
    const dir = await mkdtemp(join(tmpdir(), "favourites-"));
    const set = setUpPageFavourites(app, { prefix: "/wall/favourites", on, file: join(dir, "f.json"), parts: {}, privatePages: [], mode: () => null, binned: () => false, desk: createJarvisDesk(), guest: () => false, locked: () => locked });
    const post = () => app.inject({ method: "POST", url: "/wall/favourites", payload: { page: "how", on: true } });
    if (!on) {
      caller = "login";
      assert.deepEqual([(await post()).statusCode, (await post()).json(), (await app.inject("/wall/favourites")).statusCode], [404, favouritesWallOff, 404]);
      assert.deepEqual([set.shown("how"), set.menu()], [false, { favourites: [], folders: [] }]);
      continue;
    }
    for (const who of ["wall", "none", "deckbuilder", "location", "board"]) {
      caller = who;
      assert.deepEqual([(await post()).statusCode, (await post()).json(), (await app.inject("/wall/favourites")).statusCode], [403, favouritesCallers, 403], who);
    }
    for (const who of ["login", "hub", "jarvis"]) {
      caller = who;
      assert.equal((await post()).statusCode, 200, who);
      assert.equal((await app.inject("/wall/favourites")).statusCode, 200, who);
    }
    assert.equal(set.shown("how"), true);
    locked = true;
    assert.deepEqual([(await post()).statusCode, (await post()).json(), (await app.inject("/wall/favourites")).statusCode, (await app.inject("/wall/favourites")).json()], [423, favouritesLocked, 423, favouritesLocked]);
    assert.deepEqual([set.shown("how"), set.menu()], [false, { favourites: [], folders: [] }], "nothing can be shown in a lockdown, so a menu made from this is empty");
    locked = false;
    assert.deepEqual(ids(set.menu().favourites), ["how"], "and the star is still there after it");
  }
});

test("a body is on with or without one of the wall's pages, and a page only a card opens can't be starred", async () => {
  const { app, star, read } = await hubWith();
  for (const bad of [null, [], {}, { page: "weather" }, { on: "yes" }, { page: "weather", on: 1 }, { page: "Weather", on: true }, { page: ["weather"], on: true }, { page: "weather", on: true, by: "words" }, { page: "nosuchpage", on: true }, { page: "folderday", on: true }, { page: "home", on: true }, { page: "kepta", on: true }, { page: "nosuchpage", on: false }, ...cardOnlyPages.map((page) => ({ page, on: true }))]) {
    const answer = await star(bad);
    assert.deepEqual([answer.statusCode, answer.json()], [400, favouritesShape], JSON.stringify(bad));
  }
  assert.deepEqual((await read()).starred, []);
  await app.close();
});

test("with no page named it's the page open on the wall, and with nothing open nothing is starred", async () => {
  const { app, star, read, open } = await hubWith();
  const none = await star({ on: true }, { headers: jarvis });
  assert.deepEqual([none.statusCode, none.json()], [409, favouritesNothingOpen]);
  assert.equal((await open("how")).statusCode, 200);
  const made = await star({ on: true }, { headers: jarvis });
  assert.deepEqual([made.statusCode, made.json()], [200, { page: "how", title: "How Jarvis works", on: true, changed: true, favourites: 1 }]);
  assert.deepEqual((await star({ on: true }, { headers: jarvis })).json(), { page: "how", title: "How Jarvis works", on: true, changed: false, favourites: 1 });
  assert.deepEqual((await star({ on: false }, { headers: jarvis })).json(), { page: "how", title: "How Jarvis works", on: false, changed: true, favourites: 0 });
  assert.deepEqual((await star({ on: false }, { headers: jarvis })).json(), { page: "how", title: "How Jarvis works", on: false, changed: false, favourites: 0 });
  await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
  assert.equal((await star({ on: true })).statusCode, 409, "a closed page isn't the open one");
  assert.deepEqual((await read()).starred, []);
  await app.close();
});

test("a page that only comes up by a card, open on the wall, can't be made a favourite by voice", async () => {
  const app = fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "jarvis"));
  const desk = createJarvisDesk();
  const dir = await mkdtemp(join(tmpdir(), "favourites-"));
  setUpPageFavourites(app, { prefix: "/wall/favourites", on: true, file: join(dir, "f.json"), parts: {}, privatePages: [], mode: () => null, binned: () => false, desk, guest: () => false, locked: () => false });
  desk.openPage(cardOnlyPages[0], "jarvis", Date.now(), 120_000);
  const answer = await app.inject({ method: "POST", url: "/wall/favourites", payload: { on: true } });
  assert.deepEqual([answer.statusCode, answer.json()], [409, favouritesNotThat]);
});

test("the list is favourites first and then every page the wall can show in its folders, and the map of pages leads with them in the old look", async () => {
  const { app, star, read, open, map } = await hubWith();
  const before = await read();
  assert.deepEqual([before.most, before.read, before.starred, before.favourites], [mostPageFavourites, true, [], []]);
  const there: string[] = before.folders.flatMap((folder: { pages: { id: string }[] }) => ids(folder.pages));
  assert.ok(there.includes("how") && there.includes("settings") && there.every((id) => canBeFavourite(id)), there.join(" "));
  const off = wallPages.map((page) => page.id).filter((id) => canBeFavourite(id) && !there.includes(id));
  assert.ok(off.length > 0, "the test's hub has pages that are switched off");
  for (const page of ["settings", off[0], "how"]) assert.equal((await star({ page, on: true })).statusCode, 200, page);
  const after = await read();
  assert.deepEqual(after.starred, ["settings", off[0], "how"], "the star on a switched-off page is kept");
  assert.deepEqual(after.favourites, [{ id: "settings", title: "Settings" }, { id: "how", title: "How Jarvis works" }], "but it isn't in the list, and leaves no hole");
  assert.deepEqual(after.folders, before.folders);
  assert.equal((await open("pages")).statusCode, 200);
  const top = await map();
  assert.deepEqual([top.open, top.pages, ids(top.favourites)], [null, [], ["settings", "how"]]);
  assert.equal((await open("folderjarvis")).statusCode, 200);
  const inside = await map();
  assert.deepEqual([inside.open, inside.pages[0].id, inside.pages[0].favourite, inside.favourites], ["folderjarvis", "how", true, undefined]);
  assert.deepEqual((await app.inject({ url: "/wall/pages", headers: hub })).json().pages.map((page: { id: string }) => page.id).slice(0, 3), wallPages.map((page) => page.id).filter((id) => there.includes(id) || cardOnlyPages.includes(id)).slice(0, 3), "the list Jarvis reads is in its own order still");
  await app.close();
});

test("the new look's Every page tab leads with a starred page's group, and the wall's own token still can't star", async () => {
  const { app, star, open } = await hubWith();
  assert.equal((await open("settings")).statusCode, 200);
  const cells = async () => {
    const answer = await app.inject({ url: "/wall/look/settings?tab=pages", cookies: { wall_token: env.WALL_TOKEN } });
    const tabs = answer.json().tabs as { id: string; body: { draw: { cells: { name: string; pages: { open: string; star?: true }[] }[] } } | null }[];
    return tabs.find((tab) => tab.id === "pages")?.body?.draw.cells ?? [];
  };
  const before = await cells();
  assert.equal(before[0].name, "Home");
  const last = before[before.length - 1];
  assert.equal((await star({ page: last.pages[last.pages.length - 1].open, on: true })).statusCode, 200);
  const after = await cells();
  assert.deepEqual([after[0].name, after[0].pages[0]], [last.name, { ...last.pages[last.pages.length - 1], star: true }]);
  assert.deepEqual(after.map((cell) => cell.name).sort(), before.map((cell) => cell.name).sort());
  await app.close();
});

test("in guest mode nothing is starred, a private favourite is dropped from the list and the map, and it's back when the guests go", async () => {
  const { app, modes, star, read, open, map } = await hubWith({ WALL_PRIVATE_PAGES: "how" });
  for (const page of ["how", "settings"]) assert.equal((await star({ page, on: true })).statusCode, 200);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  for (const body of [{ page: "weather", on: true }, { page: "how", on: false }, { on: true }]) {
    const refused = await star(body, { headers: jarvis });
    assert.deepEqual([refused.statusCode, refused.json()], [409, favouritesGuest], JSON.stringify(body));
  }
  const guest = await read();
  assert.deepEqual(guest.starred, ids(guest.favourites), "and it isn't named among the starred ones, to the hub's token or to Jarvis's");
  assert.deepEqual((await app.inject({ url: "/wall/favourites", headers: jarvis })).json().starred, guest.starred);
  assert.ok(!JSON.stringify(guest).includes('"how"'), "its short name is nowhere in the reply");
  assert.deepEqual(ids(guest.favourites), guest.folders.some((folder: { pages: { id: string }[] }) => ids(folder.pages).includes("settings")) ? ["settings"] : []);
  assert.ok(!guest.folders.some((folder: { pages: { id: string }[] }) => ids(folder.pages).includes("how")), "a private page isn't in any folder of the list either");
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.deepEqual(ids((await read()).favourites), ["how", "settings"]);
  assert.deepEqual((await read()).starred, ["how", "settings"]);
  assert.equal((await open("pages")).statusCode, 200);
  assert.deepEqual(ids((await map()).favourites), ["how", "settings"]);
  await app.close();
});

test("a star on a page that was cut shows nowhere, breaks nothing, doesn't count towards the most, and is gone from the file at the next change", async () => {
  const { app, star, read, file, open, map } = await hubWith({}, '{"pages":["cutpage","how"]}\n');
  const view = await read();
  assert.deepEqual([view.read, view.starred, ids(view.favourites)], [true, ["how"], ["how"]]);
  assert.equal((await open("pages")).statusCode, 200);
  assert.deepEqual(ids((await map()).favourites), ["how"]);
  assert.equal(await readFile(file, "utf8"), '{"pages":["cutpage","how"]}\n', "reading changes nothing");
  assert.deepEqual((await star({ page: "cutpage", on: true })).statusCode, 400);
  assert.deepEqual((await star({ page: "settings", on: true })).json(), { page: "settings", title: titleOfPlace("settings"), on: true, changed: true, favourites: 2 });
  assert.equal(await readFile(file, "utf8"), '{"pages":["how","settings"]}\n', "the cut page's star went with the first change");
  await app.close();

  const real = wallPages.filter((page) => canBeFavourite(page.id)).map((page) => page.id);
  const cut = Array.from({ length: mostPageFavourites }, (_, i) => `cut${"a".repeat(i + 1)}`);
  const dead = await hubWith({}, `${JSON.stringify({ pages: cut })}\n`);
  assert.deepEqual((await dead.read()).starred, []);
  assert.equal((await dead.star({ page: real[0], on: true })).statusCode, 200, "twelve stars on pages that are gone leave room for twelve that aren't");
  assert.equal(await readFile(dead.file, "utf8"), `${JSON.stringify({ pages: [real[0]] })}\n`);
  await dead.app.close();

  const mixed = await hubWith({}, `${JSON.stringify({ pages: ["cutpage", ...real.slice(0, mostPageFavourites - 1)] })}\n`);
  assert.equal((await mixed.star({ page: "cutpage", on: false })).statusCode, 200, "one that's gone can still be taken off by name");
  for (const page of real.slice(mostPageFavourites - 1, mostPageFavourites + 1)) await mixed.star({ page, on: true });
  assert.deepEqual([(await mixed.read()).starred, (await mixed.star({ page: real[mostPageFavourites], on: true })).json()], [real.slice(0, mostPageFavourites), favouritesFull], "and twelve real ones is still the most");
  await mixed.app.close();

  const store = createPageFavourites({ file: join(await mkdtemp(join(tmpdir(), "favourites-")), "f.json"), still: (id) => id !== "gone" });
  assert.deepEqual([await store.set("gone", true), await store.set("kept", true), store.list()], ["starred", "starred", ["kept"]]);
});

test("a thirteenth favourite is refused, a damaged file is never written over, and a failed save changes nothing", async () => {
  const full = await hubWith({}, `${JSON.stringify({ pages: wallPages.filter((page) => canBeFavourite(page.id)).slice(0, mostPageFavourites).map((page) => page.id) })}\n`);
  const next = wallPages.filter((page) => canBeFavourite(page.id))[mostPageFavourites].id;
  const refused = await full.star({ page: next, on: true });
  assert.deepEqual([refused.statusCode, refused.json()], [409, favouritesFull]);
  await full.app.close();

  const damaged = await hubWith({}, '{"pages":["weather"');
  const view = await damaged.read();
  assert.deepEqual([view.read, view.starred, view.favourites], [false, [], []]);
  assert.ok(view.folders.length > 0, "the wall's pages are still listed");
  const answer = await damaged.star({ page: "weather", on: true });
  assert.deepEqual([answer.statusCode, answer.json()], [500, favouritesNotRead]);
  assert.equal(await readFile(damaged.file, "utf8"), '{"pages":["weather"');
  assert.equal((await damaged.open("pages")).statusCode, 200);
  assert.equal((await damaged.map()).favourites, undefined);
  await damaged.app.close();

  const app = fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "login"));
  const favourites = createPageFavourites({ file: join(await mkdtemp(join(tmpdir(), "favourites-")), "f.json"), save: async () => Promise.reject(new Error("disk full")) });
  setUpPageFavourites(app, { prefix: "/wall/favourites", on: true, favourites, parts: {}, privatePages: [], mode: () => null, binned: () => false, desk: createJarvisDesk(), guest: () => false, locked: () => false });
  const failed = await app.inject({ method: "POST", url: "/wall/favourites", payload: { page: "weather", on: true } });
  assert.deepEqual([failed.statusCode, failed.json(), favourites.list()], [500, favouritesNotSaved, []]);
});

test("a binned page's star shows nowhere until it's put back", async () => {
  const app = fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = "login"));
  let binned = "";
  const set = setUpPageFavourites(app, { prefix: "/wall/favourites", on: true, file: join(await mkdtemp(join(tmpdir(), "favourites-")), "f.json"), parts: {}, privatePages: [], mode: () => null, binned: (id) => id === binned, desk: createJarvisDesk(), guest: () => false, locked: () => false });
  for (const page of ["server", "security"]) await app.inject({ method: "POST", url: "/wall/favourites", payload: { page, on: true } });
  binned = "server";
  assert.deepEqual([ids(set.menu().favourites), set.menu().folders.flatMap((folder) => ids(folder.pages)).includes("server")], [["security"], false]);
  binned = "";
  assert.deepEqual(ids(set.menu().favourites), ["server", "security"]);
});
