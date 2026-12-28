import assert from "node:assert/strict";
import test from "node:test";
import { wallPages } from "../wall/pages.js";
import { titleOfTarget } from "../wall/moves.js";
import { noScreen } from "../controls/routes.js";
import { sectionTitles } from "../controls/order.js";
import { readScreen } from "../controls/steps.js";
import { optionsFor } from "./options.js";
import { firstFiles } from "./pico-setup.js";
import { kindParts, manifestOf, readParts } from "./pico.js";
import { followScreen, followUnder, followView, litWords, mostFollowTitle, mostFollowUnder } from "./screen.js";
import { fromServer, gadgetsApp, hub, jarvis, overHttps, page, phone, wall } from "./test-app.js";
import type { TvShown } from "./tv-moves.js";

const shut = { up: false, at: null, groups: [] };
const shownAt = (open: string | null, menu: TvShown["menu"] = shut): TvShown => ({ open, tab: null, folder: null, menu });
const parts = (shown: TvShown, more: Partial<Parameters<typeof followView>[0]> = {}) => ({ shown: async () => shown, guest: () => false, locked: () => false, lit: () => null, usedMs: () => null, ...more });
const tv = "tvscreen01";

test("the small screen is told the page's own name and what's highlighted on it, in plain letters, and nothing about how to draw it", async () => {
  assert.deepEqual(await followView(parts(shownAt(null))), { title: "Home", under: "", used: null });
  assert.deepEqual(await followView(parts(shownAt("weather"), { lit: () => "Tomorrow\u2019s caf\u00e9", usedMs: () => 4_900 })), { title: titleOfTarget("weather"), under: "Tomorrow's cafe", used: 4 });
  assert.equal((await followView(parts(shownAt("weather"), { usedMs: () => 86_400_000 }))).used, 999, "a day ago is only a long time ago");
  assert.equal((await followView(parts(shownAt("weather"), { usedMs: () => -20 }))).used, 0, "two clocks that disagree by a hair");
  assert.equal((await followView(parts(shownAt("weather"), { lit: () => titleOfTarget("weather") }))).under, "", "the page's own name isn't said twice");
  for (const one of wallPages) {
    const view = await followView(parts(shownAt(one.id), { lit: () => "A highlighted thing with a name that goes on for a good while longer than any screen" }));
    assert.ok(view.title.length > 0 && view.title.length <= mostFollowTitle && view.under.length <= mostFollowUnder && /^[\x20-\x7e]+$/.test(view.title + view.under), one.id);
  }
});

test("with the menu up it's the menu's highlighted row, whichever level he's on, whatever the page under it says is highlighted", () => {
  const groups = [
    { name: sectionTitles.favourites, entries: [{ id: "fav-trains", title: "Your trains" }] },
    { name: sectionTitles.pages, entries: [{ id: "page-weather", title: "Weather" }] },
    { name: sectionTitles.music, entries: [{ id: "music-next", title: "Next song" }] },
  ];
  const under = (at: string | null) => followUnder(shownAt("weather", { up: true, at, groups }), "Tomorrow", "Weather");
  assert.deepEqual([under("fav-trains"), under("music"), under("music-next"), under(null), under("gone")], ["Menu: Your trains", "Menu: Music", "Menu: Next song", "Menu", "Menu"]);
  const map = [{ name: "Home", entries: [{ id: "home", title: "Home" }] }, { name: "Jarvis", entries: [{ id: "how", title: "How Jarvis works" }] }];
  assert.equal(followUnder(shownAt("pages", { up: true, at: "how", groups: map }), null, "Pages"), "Menu: How Jarvis works");
});

test("guests get the page's name and never what's highlighted, and a lockdown gets two words and nothing else, not even how long ago something moved", async () => {
  const asked: string[] = [];
  const watched = parts(shownAt("weather"), { lit: () => (asked.push("lit"), "Something private"), usedMs: () => 1_000 });
  assert.deepEqual(await followView({ ...watched, guest: () => true }), { title: "Weather", under: "Guest mode", used: 1 });
  assert.deepEqual(await followView({ ...watched, guest: () => true, locked: () => true, shown: async () => assert.fail("the wall isn't asked") }), { title: "Locked down", under: "", used: null });
  assert.deepEqual(asked, [], "what's highlighted isn't even read");
});

test("how long ago something moved is the later of the wall's own word and any gadget's press, each by its own clock", async () => {
  const of = (onWall: number | null, pressed: number | null) => followScreen({ shown: async () => shownAt(null), guest: () => false, locked: () => false, controls: { lit: () => null, usedAt: () => onWall }, pressedAt: () => pressed, wallNow: () => 1_000_000, now: () => new Date(5_000_000) })({ id: "littlescreen-1", kind: "littlescreen" });
  assert.deepEqual((await Promise.all([of(null, null), of(990_000, null), of(null, 4_997_000), of(990_000, 4_997_000), of(999_000, 4_900_000)])).map((one) => one.used), [null, 10, 3, 3, 1]);
  assert.deepEqual([litWords(null), litWords({ words: "Tomorrow" }), litWords({ page: "weather" })], [null, "Tomorrow", titleOfTarget("weather")]);
});

test("a screen says what's highlighted in its own words or by a page's name, cleaned and capped, and anything odd is refused", () => {
  const says = (query: object) => {
    const read = readScreen({ screen: tv, ...query });
    return read === null || read === "wrong" ? read : (read.says.lit ?? null);
  };
  assert.deepEqual([says({}), says({ lit: "Tomorrow" }), says({ litpage: "weather" }), says({ lit: "" }), says({ lit: " \u202e\u0000 " })], [null, { words: "Tomorrow" }, { page: "weather" }, null, null]);
  assert.deepEqual(says({ lit: ` a\u200b\n b${"c".repeat(200)}` }), { words: `a b${"c".repeat(57)}` });
  for (const bad of [{ lit: ["a", "b"] }, { lit: "x".repeat(241) }, { litpage: "" }, { litpage: "Weather" }, { litpage: "../weather" }, { litpage: "x".repeat(21) }, { lit: "a", litpage: "weather" }]) assert.equal(says(bad), "wrong", JSON.stringify(bad));
});

async function little(settings: Record<string, string> = {}, more: Parameters<typeof gadgetsApp>[1] = {}) {
  const made = await gadgetsApp({ PICO_GADGETS: "on", ...settings }, more);
  const added = await made.app.inject({ method: "POST", url: "/gadgets/pico", cookies: phone, headers: page, payload: { kind: "littlescreen", name: "Little screen", parts: ["follow"] } });
  assert.equal(added.statusCode, 201, added.body);
  const id = added.json().gadget.id as string;
  const token = await made.gadgets.reissue(id, new Date());
  const mine = async (query = "?follow=1") => (await made.app.inject({ url: `/gadgets/mine${query}`, headers: overHttps(token) })).json();
  const poll = (query = "", after = -1) => made.app.inject({ url: `/wall/jarvis?after=${after}&screen=${tv}${query}`, headers: wall });
  const open = (name: string) => made.app.inject({ method: "POST", url: "/wall/page", headers: jarvis, payload: { page: name, by: "words" } });
  return { ...made, id, token, mine, poll, open };
}

test("a gadget with only this screen has no buttons, follows the wall whoever moves it, and is told when a controller was last used", async () => {
  const it = await little();
  const listed = (await it.app.inject({ url: "/gadgets", cookies: phone })).json().gadgets[0];
  assert.deepEqual([listed.kind, listed.parts, listed.names, listed.buttons, listed.options], ["littlescreen", ["follow"], [], {}, { shifted: false }]);
  const bare = await it.mine("");
  assert.equal("follow" in bare, false, "a plain read is as it was, so nothing that changes is kept on the Pico's flash");
  assert.equal("follow" in (await it.mine("?follow=2")), false);
  assert.deepEqual((await it.mine()).follow, { title: "Home", under: "", used: null });
  assert.equal((await it.open("settings")).statusCode, 200);
  assert.deepEqual((await it.mine()).follow, { title: "Settings", under: "", used: null }, "opened by voice, it's there at the next ask, and voice isn't a controller");
  const pad = await it.join();
  await it.poll("&lit=Tomorrow");
  assert.deepEqual((await it.mine()).follow, { title: "Settings", under: "Tomorrow", used: null });
  await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "dpad-right", action: "down" } });
  await it.poll("&litpage=trains");
  const after = (await it.mine()).follow;
  assert.deepEqual([after.title, after.under, after.used], ["Settings", titleOfTarget("trains"), 0], "a game pad on the server moved it, and this screen knows");
  await it.app.close();
});

test("only the screen that leads says what's highlighted, and one that has gone says nothing", async () => {
  let at = Date.parse("2026-12-28T20:00:00Z");
  const it = await little({}, { wallNow: () => at });
  await it.poll("&lit=Old%20screen");
  at += 10;
  await it.app.inject({ url: `/wall/jarvis?after=-1&screen=otherscrn1&lit=New%20screen`, headers: wall });
  assert.equal((await it.mine()).follow.under, "New screen", "the one opened last leads");
  at += 60_000;
  assert.equal((await it.mine()).follow.under, "", "nobody has the wall open now");
  await it.app.close();
});

test("in guest mode the page he had open goes if guests may not see it, and in a lockdown the screen says that and no more", async () => {
  const it = await little({}, { locked: false });
  await it.open("calendar");
  await it.poll("&lit=A%20private%20thing");
  assert.deepEqual([(await it.mine()).follow.title, (await it.mine()).follow.under], [titleOfTarget("calendar"), "A private thing"]);
  await it.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = (await it.mine()).follow;
  assert.deepEqual([guest.title, guest.under], ["Home", "Guest mode"]);
  await it.modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await it.lockdown?.lock("phone", new Date());
  assert.deepEqual((await it.mine()).follow, { title: "Locked down", under: "", used: null });
  await it.app.close();
});

test("nobody but a gadget with this screen is told any of it", async () => {
  const it = await little();
  const face = await it.gadgets.add({ name: "Jarvis's face", kind: "face" }, new Date());
  assert.ok(typeof face === "object");
  assert.equal("follow" in (await it.app.inject({ url: "/gadgets/mine?follow=1", headers: overHttps(face.token) })).json(), false);
  for (const headers of [hub, jarvis, wall]) assert.ok([401, 403].includes((await it.app.inject({ url: "/gadgets/mine?follow=1", headers })).statusCode));
  assert.deepEqual([readParts(["follow"], "littlescreen"), readParts(["follow"], "test"), readParts(["follow"], "shortcuts"), readParts(["oled"], "littlescreen")], [["follow"], null, null, null]);
  assert.deepEqual(optionsFor(["follow"], {}), { shifted: false });
  await it.app.close();
});

test("its set-up file holds the whole program and what it is, so a wrong Wi-Fi name is said on the screen the first time it's switched on", async () => {
  const it = await little({}, { root: async () => "TUFERS1VUC1ST09ULUZPUi1BLVRFU1Q=" });
  const ask = { wifiName: "made-up wifi", wifiPassword: "made up words", address: "192.168.50.2" };
  const setup = async (id: string) => (await it.app.inject({ method: "POST", url: `/gadgets/${id}/setup`, cookies: phone, headers: page, payload: ask })).json();
  const made = await setup(it.id);
  const files = JSON.parse(`{${/FILES = \{\n([\s\S]*?)\n\}/.exec(made.text)?.[1].replace(/,$/, "")}}`) as Record<string, string>;
  const manifest = manifestOf(kindParts.littlescreen);
  assert.deepEqual(Object.keys(files).sort(), ["secrets.py", "main.py", "mine.json", "slot", ...manifest.files.map((file) => `a/${file.as}`)].sort());
  assert.deepEqual(JSON.parse(files["mine.json"] ?? ""), { id: it.id, name: "Little screen", kind: "littlescreen", parts: ["follow"] });
  assert.equal(JSON.parse(files.slot ?? "").version, manifest.version, "with every file there, it has nothing to fetch");
  const controller = await it.gadgets.add({ name: "Sofa controller", kind: "controller" }, new Date());
  assert.ok(typeof controller === "object");
  const other = (await setup(controller.gadget.id)).text as string;
  assert.equal(other.includes("mine.json"), true, "only because the program names it");
  assert.equal(/^ {4}"mine\.json"/m.test(other), false, "every other gadget's file is what it was");
  assert.equal(other.match(/^ {4}"a\//gm)?.length, firstFiles.length);
  await it.app.close();
});

test("a press that finds no screen says so on the pad's side, and a gadget with this screen never has its refusals put on the TV", async () => {
  const it = await little();
  await it.poll("&hidden=yes");
  const pad = await it.join();
  const said = (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(pad.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "dpad-down", action: "down" } })).json();
  assert.equal(said.said, noScreen.error);
  assert.equal((await it.mine()).follow.used, 0);
  await it.app.close();
});
