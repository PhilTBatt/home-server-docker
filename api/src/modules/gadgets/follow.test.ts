import assert from "node:assert/strict";
import test from "node:test";
import { wallPages } from "../wall/pages.js";
import { titleOfTarget } from "../wall/moves.js";
import { noScreen } from "../controls/routes.js";
import { sectionTitles } from "../controls/order.js";
import { SpotifyProblem } from "../spotify/auth.js";
import type { Item } from "../spotify/client.js";
import { musicWhys } from "../spotify/now-playing.js";
import { activities } from "../wall/jarvis.js";
import { readScreen } from "../controls/steps.js";
import { optionsFor } from "./options.js";
import { firstFiles } from "./pico-setup.js";
import { kindParts, manifestOf, readParts } from "./pico.js";
import { doingSaid, doingWords, followScreen, followUnder, followView, litWords, mostFollowTitle, mostFollowUnder, musicSoon, musicWaitMs, playingWords, type Doing } from "./screen.js";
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
  const of = (onWall: number | null, pressed: number | null) => followScreen({ shown: async () => shownAt(null), guest: () => false, locked: () => false, controls: { lit: () => null, usedAt: () => onWall }, pressedAt: () => pressed, wallNow: () => 1_000_000, now: () => new Date(5_000_000) })({ id: "littlescreen-1", kind: "littlescreen" }, {});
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
  assert.deepEqual([listed.kind, listed.parts, listed.names, listed.buttons, listed.options], ["littlescreen", ["follow"], [], {}, { shifted: false, playing: false, jarvis: false }]);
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
  assert.deepEqual(optionsFor(["follow"], {}), { shifted: false, playing: false, jarvis: false });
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
  assert.deepEqual(JSON.parse(files["mine.json"] ?? ""), { id: it.id, name: "Little screen", kind: "littlescreen", parts: ["follow"], new: true });
  assert.equal(JSON.parse(files.slot ?? "").version, manifest.version, "with every file there, it has nothing to fetch");
  const box = await it.gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof box === "object");
  const other = (await setup(box.gadget.id)).text as string;
  assert.equal(other.includes("mine.json"), true, "only because the program names it");
  assert.equal(/^ {4}"mine\.json"/m.test(other), false, "a gadget with no screen that has to speak before the Wi-Fi fetches what it is");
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

const song = (name: string, by: string[]): Item => ({ kind: "track", name, by, album: null, uri: "spotify:track:made-up", durationMs: 200_000 });
const quiet: Doing = { running: true, activity: "waiting", muted: false };

test("what's playing is the song big with who it's by under it, paused says so, and silence, a refusal and Spotify being off each have their own words", async () => {
  const of = (playing: boolean, item: Item | null) => playingWords(async () => ({ playing, item }));
  assert.deepEqual(await of(true, song("A Made Up Song", ["The Examples", "Somebody Else"])), { title: "A Made Up Song", under: "The Examples, Somebody Else" });
  assert.deepEqual(await of(false, song("A Made Up Song", ["The Examples"])), { title: "A Made Up Song", under: "Paused: The Examples" });
  assert.deepEqual(await of(false, song("A Made Up Song", [])), { title: "A Made Up Song", under: "Paused" });
  assert.deepEqual(await of(true, song("\u6b4c", ["\u4eba"])), { title: "Spotify", under: "" }, "a name with no letter this screen has");
  assert.deepEqual(await of(false, null), { title: "Nothing playing", under: "" });
  assert.deepEqual(await playingWords(undefined), { title: "Spotify", under: "Switched off on the hub" });
  assert.deepEqual(await playingWords(async () => { throw new SpotifyProblem(409, "a message of Spotify's own"); }), { title: "Spotify", under: musicWhys.signedOut });
  assert.deepEqual(await playingWords(async () => { throw new Error("https://example.com/secret"); }), { title: "Spotify", under: musicWhys.silent }, "never the error's own words");
});

test("what Jarvis is doing is one of the wall's own words for it, with what he's looking at or that he's muted, never a word he heard or said", () => {
  assert.deepEqual(Object.keys(doingSaid), [...activities]);
  const heard = { ...quiet, activity: "looking", heard: { text: "a private question" }, said: "a private answer", using: [{ id: "mail", name: "Your mail", state: "done" }, { id: "trains", name: "Trains", state: "looking" }] } as Doing;
  assert.deepEqual([doingWords(quiet), doingWords(heard), doingWords({ ...quiet, muted: true }), doingWords({ ...quiet, running: false, activity: "speaking" })], [{ title: "Waiting", under: "" }, { title: "Looking it up", under: "Trains" }, { title: "Waiting", under: "Muted" }, { title: "Jarvis is off", under: "" }]);
});

test("one tick swaps the page for the music or for Jarvis, both show him while he's busy and the music when he isn't, and guests and a lockdown never get either", async () => {
  let doing = quiet;
  const read: string[] = [];
  const made = parts(shownAt("weather"), { lit: () => "Tomorrow", usedMs: () => 2_000, music: () => playingWords(async () => (read.push("music"), { playing: true, item: song("A Made Up Song", ["The Examples"]) })), jarvis: () => (read.push("jarvis"), doing) });
  const title = async (picks: Record<string, boolean>) => (await followView(made, picks)).title;
  assert.deepEqual([await title({}), await title({ shifted: true, playing: false, jarvis: false })], ["Weather", "Weather"]);
  assert.deepEqual(read, [], "with neither ticked nobody asks Spotify");
  assert.deepEqual(await followView(made, { playing: true }), { title: "A Made Up Song", under: "The Examples", used: 2 });
  assert.equal(await title({ jarvis: true }), "Waiting");
  assert.equal(await title({ playing: true, jarvis: true }), "A Made Up Song");
  doing = { ...quiet, activity: "thinking" };
  assert.equal(await title({ playing: true, jarvis: true }), "Thinking");
  doing = { ...quiet, running: false };
  assert.equal(await title({ playing: true, jarvis: true }), "A Made Up Song");
  read.length = 0;
  for (const picks of [{ playing: true }, { jarvis: true }, { playing: true, jarvis: true }] as Record<string, boolean>[]) {
    assert.deepEqual(await followView({ ...made, guest: () => true }, picks), { title: "Weather", under: "Guest mode", used: 2 });
    assert.deepEqual(await followView({ ...made, locked: () => true }, picks), { title: "Locked down", under: "", used: null });
  }
  assert.deepEqual(read, []);
});

test("a tick on the phone changes the screen at its next ask, both on the plain read and beside a press", async () => {
  const it = await little();
  const tick = async (body: object) => assert.equal((await it.app.inject({ method: "PUT", url: `/gadgets/${it.id}/options`, cookies: phone, headers: page, payload: body })).statusCode, 200);
  await it.app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "listening", muted: false, heard: null, said: null } });
  assert.equal((await it.mine()).follow.title, "Home");
  await tick({ jarvis: true });
  const doing = await it.mine();
  assert.deepEqual([doing.follow.title, doing.options], ["Listening", { shifted: false, playing: false, jarvis: true }]);
  await tick({ playing: true });
  assert.equal((await it.mine()).follow.title, "Listening");
  await tick({ jarvis: false });
  assert.deepEqual([(await it.mine()).follow.title, (await it.mine()).follow.under], ["Spotify", "Switched off on the hub"]);
  const pressed = (await it.app.inject({ method: "POST", url: "/gadgets/presses", headers: overHttps(it.token), payload: { boot: "bootbootboot", n: 1, ago: 5, button: "a", action: "down" } })).json();
  assert.equal(pressed.follow.title, "Spotify");
  await tick({ playing: false });
  assert.equal((await it.mine()).follow.title, "Home");
  await it.app.close();
});

test("a Spotify that's slow to answer never holds up a press: the last song it gave stays up until the next is here, and it's asked once at a time", async () => {
  let asked = 0;
  let answer: (playing: { playing: boolean; item: Item | null }) => void = () => {};
  const words = musicSoon(() => new Promise((resolve) => void (asked++, (answer = resolve))), 20);
  assert.deepEqual([await words(), await words(), asked], [{ title: "Spotify", under: "Asking" }, { title: "Spotify", under: "Asking" }, 1]);
  answer({ playing: true, item: song("First", ["The Examples"]) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([await words(), asked], [{ title: "First", under: "The Examples" }, 2]);
  answer({ playing: true, item: song("Second", ["The Examples"]) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await words()).title, "Second");
  assert.ok(musicWaitMs <= 200, "the small screen asks five times a second");
});

test("with Spotify on it's the hub's one kept answer that's read, so five asks a second are one to Spotify", async () => {
  let asked = 0;
  const playing = async () => (asked++, { active: true, playing: true, item: song("A Made Up Song", ["The Examples"]), progressMs: 1_000, device: null, shuffle: null, repeat: null, context: null });
  const it = await little({ SPOTIFY: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" }, { spotify: { auth: {} as never, client: { playing } as never } as never });
  await it.app.inject({ method: "PUT", url: `/gadgets/${it.id}/options`, cookies: phone, headers: page, payload: { playing: true } });
  for (let n = 0; n < 5; n++) assert.deepEqual((await it.mine()).follow, { title: "A Made Up Song", under: "The Examples", used: null });
  assert.equal(asked, 1);
  await it.app.close();
});
