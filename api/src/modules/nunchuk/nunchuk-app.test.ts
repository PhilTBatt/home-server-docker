import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { askGraceMs } from "../controls/asks.js";
import { controlsGuest, noScreen } from "../controls/routes.js";
import type { ControlsView } from "../controls/steps.js";
import { choiceNotKept, driveModeGuest, driveModeLocked, notHubPage, wrongShape } from "../drive/routes.js";
import { buttons } from "../drive/shared.js";
import { notYourKey } from "../drive/who.js";
import { createGadgets } from "../gadgets/gadgets.js";
import { notInGuestSaid } from "../gadgets/house-moves.js";
import { fewest, hub, jarvis, nets, overHttps, page, phone, wall } from "../gadgets/test-app.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { SpotifyAuth } from "../spotify/auth.js";
import { createSpotifyClient } from "../spotify/client.js";
import { standInClientId, standInRedirect, standInSpotify } from "../spotify/stand-in.js";
import { turnSaid } from "./turning.js";
import { drivingSaid, stoppedSaid } from "./setup.js";
import type { HandReply, HandView } from "./hand.js";

const tv = "tvscreen01";
const uri = "spotify:track:0123456789abcdefghijAB";
const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));

function music() {
  const state = { playing: true, volume: 40, item: true, down: false };
  const spotify = standInSpotify((request) => {
    const path = request.url.pathname.replace(/^\/v1/, "");
    if (state.down) return { status: 500, body: {} };
    const item = { type: "track", id: uri.slice(-22), uri, name: "A song", duration_ms: 100_000, artists: [{ name: "Somebody" }], album: { name: "An album", images: [] } };
    if (request.method === "GET" && path === "/me/player") return { status: 200, body: { is_playing: state.playing, progress_ms: 1, item: state.item ? item : null, currently_playing_type: "track", device: { id: "0d1841b0976bae2a3a310dd74c0f3df354899bc8", name: "Desk speaker", type: "Speaker", is_active: true, volume_percent: state.volume } } };
    if (path === "/me/player/pause") state.playing = false;
    return { status: 204 };
  });
  const auth: SpotifyAuth = {
    startSignIn: () => ({ url: "", expiresAt: "" }),
    finishSignIn: async () => ({ signedIn: true, scopes: [] }),
    signOut: async () => undefined,
    status: async () => ({ signedIn: true, scopes: [], signedInAt: "2026-11-27T00:00:00.000Z", refreshedAt: null, signingIn: false, problem: null }),
    accessToken: async () => "access-1",
    forgetAccess: () => undefined,
  };
  return { state, parts: { auth, client: createSpotifyClient({ auth, fetcher: spotify.fetcher, now: () => 0 }) }, calls: () => spotify.seen.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.url.pathname.replace(/^\/v1/, "")}${decodeURIComponent(one.url.search)}`) };
}

async function sofa(t: TestContext, settings: Record<string, string> = {}, nunchukFile?: string, wiz = pretendWiz(), wand = true) {
  const dir = await mkdtemp(join(tmpdir(), "nunchuk-app-"));
  const read = readConfig({ ...fewest, ...sessionsOn, WALL_LOOK: "new", MODES: "on", LOCKDOWN: "on", PICO_GADGETS: "on", DRIVE_MODE: "on", SPOTIFY_CLIENT_ID: standInClientId, SPOTIFY_REDIRECT_URI: standInRedirect, ...settings });
  const config = wand ? read : { ...read, wall: { ...read.wall, wand: false, touch: undefined } };
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const songs = music();
  const app = await buildApp({ logger: false, room: roomParts(config, { wiz: wiz.ask }).room, loginSessions: testSessions(), config, modes, lockdown, spotify: config.features.spotify ? songs.parts : undefined, nunchukFile: nunchukFile ?? join(dir, "nunchuk.json"), driveFile: join(dir, "drive.json"), driveLogsFolder: join(dir, "logs"), driveFilmsFolder: join(dir, "films"), driveRaceFile: join(dir, "race.json"), gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") }, sensorsFiles: { boards: join(dir, "sensor-boards.json"), readings: null }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), pageFavouritesFile: join(dir, "wall-favourites.json"), wallMenuFile: join(dir, "wall-menu.json"), wallMissedFile: join(dir, "wall-missed.json") });
  t.after(() => app.close());
  const made = await gadgets.add({ name: "My Nunchuk", kind: "nunchuk" }, new Date());
  const token = typeof made === "object" ? made.token : assert.fail("no gadget");
  let n = 0;
  const post = (more: object = {}, headers: Record<string, string> = overHttps(token)) => app.inject({ method: "POST", url: "/drive/hand", headers, payload: { v: 1, boot: "9f3a1c2e", n: (n += 1), kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, ...more } });
  const send = async (more: object = {}) => (await post(more)).json() as HandReply;
  const tapZ = async () => {
    await send({ go: true });
    return send();
  };
  const tapC = async (bit: number = buttons.swap) => {
    await send({ buttons: bit });
    return send();
  };
  const poll = async (query = "", after = -1) => (await app.inject({ url: `/wall/jarvis?after=${after}&screen=${tv}${query}`, headers: wall })).json() as { seq: number; controls: ControlsView; page: { id: string } | null };
  const open = (name: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: name, by: "words" } });
  const view = async (headers: Record<string, string> = {}) => (await app.inject({ url: "/drive/hand", cookies: phone, headers })).json() as HandView & { sightMs: number | null };
  const choose = (payload: object, headers: Record<string, string> = page) => app.inject({ method: "PUT", url: "/drive/hand", cookies: phone, headers, payload });
  const menu = async () => ((await app.inject({ url: "/controls/menu", headers: wall })).json() as { sections: { id: string; items: { title: string }[] }[] }).sections.find((one) => one.id === "nunchuk")?.items.map((one) => one.title) ?? null;
  const guests = (come: boolean) => modes.set({ mode: come ? "guest" : "normal", by: "phone", until: null }, new Date());
  await send();
  return { app, lockdown, songs, post, send, tapZ, tapC, poll, open, view, choose, menu, guests };
}

test("the Nunchuk works the wall: the stick, Z and C reach the screen that leads, with its own buttons named, and Z with a lean turns the page", async (t) => {
  const it = await sofa(t);
  const first = await it.poll();
  await it.send({ y: 1 });
  await it.tapZ();
  await it.tapC();
  await it.tapC(buttons.menu);
  const next = await it.poll("&step=0", first.seq);
  assert.deepEqual(next.controls.steps?.map((one) => one.do), ["up", "choose", "back", "menu"]);
  assert.deepEqual([next.controls.by?.kind, next.controls.by?.buttons], ["nunchuk", { z: { press: "pick" }, c: { press: "close", hold: "menu" } }]);
  await it.send({ go: true });
  await it.send({ go: true, slide: 0.8 });
  await it.send();
  await nap(20);
  assert.notEqual((await it.poll()).page, null);
});

test("Z never answers Jarvis: with his question up it's still only a pick on the page", async (t) => {
  const it = await sofa(t, { TALK: "on" });
  const first = await it.poll();
  const id = "0000000000000001";
  await it.app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity: "needs", muted: false, heard: null, said: null, yes: { counts: "voice", from: "room", ms: null, id, button: true } } });
  assert.deepEqual((await it.poll()).controls.ask, { id, can: true });
  const seen = it.poll(`&ask=${id}`, first.seq);
  await nap(askGraceMs + 50);
  await it.tapZ();
  await seen;
  const now = await it.poll("&step=0", first.seq);
  assert.deepEqual([now.controls.steps?.at(-1)?.do, now.controls.ask], ["choose", { id, can: true }]);
});

test("with no screen up it says so on the phone", async (t) => {
  const it = await sofa(t);
  await it.tapZ();
  await nap(5);
  assert.deepEqual((await it.view()).said, { text: noScreen.error, ok: false });
});

test("on Now playing it's the music: play and pause, skip, the volume, and a like that's saved to his library", async (t) => {
  const it = await sofa(t);
  await it.poll();
  await it.open("music");
  assert.equal((await it.send()).set, "music");
  await it.tapZ();
  await it.send({ spin: 1 });
  await it.send();
  await it.send({ y: 1 });
  await it.send();
  await it.tapC();
  await nap(60);
  assert.deepEqual(it.songs.calls().sort(), [`PUT /me/library?uris=${uri}`, "POST /me/player/next", "PUT /me/player/pause", "PUT /me/player/volume?volume_percent=44"].sort());
  assert.deepEqual((await it.view()).said, { text: "Liked A song", ok: true });
  it.songs.state.item = false;
  await it.guests(true);
  const before = it.songs.calls().length;
  await it.tapC();
  await it.tapZ();
  await it.send({ y: 1 });
  await nap(40);
  assert.equal(it.songs.calls().length, before, "a guest's here, so none of it is his music's");
  assert.deepEqual((await it.view()).said, { text: notInGuestSaid, ok: false });
});

const bulbs = { LIGHTS: "on", LIGHTS_BULBS: "ceiling:big light@192.168.1.50,desk lamp@192.168.1.51" };
const deskHost = "192.168.1.51";

test("with lights set up, your room is theirs: the stick picks and dims, Z switches, C goes back, and the page rings the picked one", async (t) => {
  const wiz = pretendWiz({ "192.168.1.50": { state: true, dimming: 100, temp: 2700 }, [deskHost]: { state: false, dimming: 50, temp: 2700 } });
  const it = await sofa(t, bulbs, undefined, wiz);
  const first = await it.poll();
  await it.open("myroom");
  const draw = async () => ((await it.app.inject({ url: "/wall/look/myroom", headers: wall })).json() as { tabs: { body: { draw: { picked: unknown; cards: string[][] } } }[] }).tabs[0].body.draw;
  assert.equal((await draw()).picked, null);
  assert.equal((await it.send()).set, "lights");
  await it.send({ spin: 1 });
  await it.send();
  await it.send({ spin: 1 });
  await it.send();
  await it.tapZ();
  await nap(60);
  assert.deepEqual([wiz.bulbs.get(deskHost)?.pilot.state, wiz.bulbs.get("192.168.1.50")?.pilot.state], [true, true]);
  assert.deepEqual([(await draw()).picked, (await draw()).cards], [{ lamp: 0, big: null }, [["Desk lamp", "50%", "next"], ["Big light", "100%", "next"]]]);
  await it.send({ y: 1 });
  await it.send();
  await nap(400);
  assert.equal((await draw()).cards[0][1], "55%");
  assert.deepEqual((await it.poll("&step=0", first.seq)).controls.steps?.map((one) => one.name).filter((name) => name !== undefined), ["Big light", "Desk lamp", "Desk lamp on", "Desk lamp 55%"]);
  await it.guests(true);
  await it.tapZ();
  await it.send({ spin: 1 });
  await nap(40);
  assert.equal(wiz.bulbs.get(deskHost)?.pilot.state, true, "a guest here can't use it");
  await it.guests(false);
  await it.send();
  await it.send();
  await it.tapC();
  assert.equal((await it.poll("&step=0", first.seq)).controls.steps?.at(-1)?.do, "back");
  assert.equal((await it.view()).lights, true);
  assert.deepEqual(await it.menu(), ["Follow the screen (now)", "Menus", "Music", "Lights", "Pointer"]);
});

test("with LIGHTS on and no light set up, nothing about the Nunchuk changes, and an old pin follows the screen", async (t) => {
  const it = await sofa(t, { LIGHTS: "on", SENSORS: "on" });
  await it.open("myroom");
  assert.equal((await it.send()).set, "menus");
  assert.deepEqual([(await it.view()).lights, await it.menu()], [false, ["Follow the screen (now)", "Menus", "Music", "Pointer"]]);
  await it.choose({ pin: "lights", steer: "tilt" });
  assert.equal((await it.send()).set, "menus");
});

test("a set is pinned from the phone or the wall's own menu, is there after a restart, and a guest can't change it", async (t) => {
  const file = join(await mkdtemp(join(tmpdir(), "nunchuk-kept-")), "nunchuk.json");
  const it = await sofa(t, {}, file);
  assert.deepEqual(await it.menu(), ["Follow the screen (now)", "Menus", "Music", "Pointer"]);
  assert.equal((await it.choose({ pin: "pointer", steer: "stick" })).json().set, "menus", "it's the set it was till the next thing it says");
  assert.equal((await it.send()).set, "pointer");
  const first = await it.poll();
  await it.app.inject({ method: "POST", url: "/controls/press", cookies: phone, headers: page, payload: { do: "choose" } });
  const press = (await it.poll("&step=0", first.seq)).controls.n;
  assert.equal((await it.app.inject({ method: "POST", url: "/controls/do", headers: wall, payload: { screen: tv, press, run: "nunchuk-set", with: "music" } })).statusCode, 200);
  assert.deepEqual([(await it.view()).pin, (await it.view()).steer, (await it.send()).set], ["music", "stick", "music"]);
  assert.equal((await (await sofa(t, {}, file)).view()).pin, "music");
  assert.deepEqual((await it.choose({ pin: "auto" })).json(), wrongShape);
  assert.deepEqual((await it.choose({ pin: "auto", steer: "tilt" }, {})).json(), notHubPage);
  await it.guests(true);
  assert.deepEqual((await it.choose({ pin: "auto", steer: "tilt" })).json(), driveModeGuest);
  assert.equal(await it.menu(), null);
  assert.equal((await it.app.inject({ method: "POST", url: "/controls/pad", cookies: phone, headers: page, payload: { ago: 0, run: "nunchuk-set", with: "auto" } })).statusCode, 409);
  assert.equal((await it.view()).pin, "music");
  assert.ok([choiceNotKept, controlsGuest].every((one) => one.error.length > 10));
});

test("before one has been heard the wall's menu has nothing about it, and with no music or wand those two sets aren't offered", async (t) => {
  const it = await sofa(t, { SPOTIFY_CLIENT_ID: "", SPOTIFY_REDIRECT_URI: "" }, undefined, undefined, false);
  assert.deepEqual(await it.menu(), ["Follow the screen (now)", "Menus"]);
  const { music: hasMusic, pointer } = await it.view();
  assert.deepEqual([hasMusic, pointer], [false, false]);
});

test("the pointer is the wand's: it moves on the wall and Z clicks", async (t) => {
  const it = await sofa(t);
  await it.choose({ pin: "pointer", steer: "tilt" });
  await it.send();
  await nap(30);
  await it.send({ spin: 1 });
  await it.tapZ();
  const wand = (await it.app.inject({ url: "/wall/wand?after=-1", headers: wall })).json() as { x: number; active: boolean; gestures: { kind: string }[] };
  assert.ok(wand.x > 0 && wand.active);
  assert.deepEqual(wand.gestures.map((one) => one.kind), ["tap"]);
});

test("in drive mode the same button drives, letting go stops, and the phone is told how old the picture on the other screen is", async (t) => {
  const it = await sofa(t);
  await it.app.inject({ method: "POST", url: "/drive/start", cookies: phone, headers: page, payload: { robot: "real" } });
  assert.equal((await it.send()).set, "robot");
  const going = await it.send({ go: true, drive: 1 });
  assert.deepEqual([going.on, going.yours, going.set], [true, true, "robot"]);
  const look = async () => (await it.app.inject({ url: "/drive", cookies: phone })).json() as { driver: { go: boolean; drive: number } | null };
  assert.deepEqual([(await look()).driver?.go, (await look()).driver?.drive], [true, 1]);
  await it.send({ drive: 1 });
  assert.equal((await look()).driver?.go, false);
  assert.equal((await it.view()).sightMs, null);
  await it.app.inject({ url: "/drive", headers: { ...wall, "x-screen": "aaaa0001", "x-seen-ms": "120" } });
  assert.ok(((await it.view()).sightMs ?? 0) >= 120);
  assert.equal((await it.view({ "x-screen": "aaaa0001" })).sightMs, null, "a screen isn't told about itself");
});

test("only the Nunchuk's own key and his phone's page may send it, only his login may read it, and locked down it does nothing", async (t) => {
  const it = await sofa(t);
  for (const headers of [hub, jarvis, wall]) {
    assert.deepEqual((await it.post({}, headers)).json(), notYourKey);
    assert.deepEqual((await it.app.inject({ url: "/drive/hand", headers })).json(), notYourKey);
  }
  assert.equal((await it.app.inject({ method: "POST", url: "/drive/hand", cookies: phone, headers: page, payload: { v: 1, boot: "aaaa0002", n: 1, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0 } })).statusCode, 200);
  for (const bad of [{ y: 2 }, { y: undefined }, { kind: "pad" }, { more: 1 }, { at: "wall" }]) assert.deepEqual((await it.post(bad)).json(), wrongShape, JSON.stringify(bad));
  await it.poll();
  const before = (await it.poll()).controls.n;
  await it.lockdown.lock("phone", new Date());
  await it.post({ go: true });
  assert.deepEqual((await it.post()).json(), driveModeLocked);
  assert.equal((await it.app.inject({ url: `/wall/jarvis?after=-1&screen=${tv}`, headers: wall })).json().controls?.n ?? before, before);
});

test("only a page he's logged in to can say it's the app that's in front, and an open wall says when drive mode has the Nunchuk", async (t) => {
  const it = await sofa(t);
  const pageSends = async (more: object, boot = "aaaa0003", n = 1) => (await it.app.inject({ method: "POST", url: "/drive/hand", cookies: phone, headers: page, payload: { v: 1, boot, n, kind: "nunchuk", go: false, drive: 0, slide: 0, spin: 0, buttons: 0, y: 0, ...more } })).json() as HandReply;
  assert.equal((await pageSends({ at: "app" })).set, "app");
  assert.deepEqual((await pageSends({ at: "app", buttons: buttons.swap }, "aaaa0003", 2)).app, ["back"]);
  assert.equal((await it.send({ at: "app" })).set, "menus", "its own key can't");
  assert.equal((await pageSends({ at: "app-wall" }, "aaaa0004")).set, "app", "no wall is open yet");
  await it.poll();
  assert.equal((await pageSends({ at: "app-wall" }, "aaaa0004", 2)).set, "menus");
  await it.app.inject({ method: "POST", url: "/drive/start", cookies: phone, headers: page, payload: { robot: "pretend" } });
  const { seq } = await it.poll();
  await it.send({ buttons: buttons.menu });
  assert.match(JSON.stringify((await it.poll("&step=0", seq)).controls), new RegExp(drivingSaid));
});

test("a screen that has places gets the next place from Z and a lean, and while something's lit there the music page doesn't take the stick", async (t) => {
  const it = await sofa(t);
  const first = await it.poll("&places=yes");
  await it.send({ go: true });
  await it.send({ go: true, slide: 0.8 });
  await it.send();
  const next = await it.poll("&places=yes&step=0&litpage=music", first.seq);
  assert.deepEqual(next.controls.steps?.map((one) => one.do), ["rb"]);
  await it.open("music");
  assert.equal((await it.send()).set, "menus");
  await it.poll("&places=yes");
  assert.equal((await it.send()).set, "music");
});

test("on the TV's workbench a tilt with Z turns the board there and nothing else, and it's left where it is for guests", async (t) => {
  const it = await sofa(t);
  const ask = async (url: string) => (await it.app.inject({ url, headers: wall })).json();
  await it.poll("&places=yes");
  await it.app.inject({ method: "POST", url: "/guides/open", cookies: phone, headers: page, payload: { guide: "door" } });
  await it.app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, headers: page, payload: { to: "step", step: 6 } });
  assert.equal((await it.send()).set, "menus", "the TV hasn't drawn it yet");
  await ask("/wall/look/bench");
  assert.equal((await it.send()).set, "turn");
  assert.doesNotMatch(JSON.stringify((await it.poll("&places=yes&step=0")).controls), new RegExp(turnSaid));
  await it.send({ go: true });
  assert.match(JSON.stringify((await it.poll("&places=yes&step=0")).controls), new RegExp(turnSaid));
  const sent = await it.send({ go: true, slide: 0.4 });
  assert.equal(sent.on, false);
  const { yaw } = await ask("/wall/bench/look?after=-1");
  assert.ok(yaw > 20, String(yaw));
  assert.equal((await ask("/wall/bench/look?after=-1&of=thing")).yaw, 0);
  await it.send();
  await it.guests(true);
  await it.send({ go: true });
  await it.send({ go: true, slide: -0.8 });
  assert.equal((await ask("/wall/bench/look?after=-1")).yaw, yaw);
});

test("a turned board is back how it started when the page is closed and opened again, and a push along is a step for the TV", async (t) => {
  const it = await sofa(t);
  const ask = async (url: string) => (await it.app.inject({ url, headers: wall })).json();
  const door = async () => {
    await it.app.inject({ method: "POST", url: "/guides/open", cookies: phone, headers: page, payload: { guide: "door" } });
    await it.app.inject({ method: "POST", url: "/guides/open/move", cookies: phone, headers: page, payload: { to: "step", step: 6 } });
    await ask("/wall/look/bench");
  };
  const first = await it.poll("&places=yes");
  await door();
  await it.send();
  await it.send({ go: true });
  await it.send({ go: true, slide: 0.6 });
  await it.send();
  await ask("/wall/look/bench");
  assert.ok((await ask("/wall/bench/look?after=-1")).yaw > 20);
  await it.send({ spin: 1 });
  await it.send();
  assert.ok((await it.poll("&places=yes&step=0", first.seq)).controls.steps?.some((one) => one.do === "right"));
  await it.app.inject({ method: "DELETE", url: "/wall/page", headers: hub });
  await it.open("bench");
  await ask("/wall/look/bench");
  assert.equal((await ask("/wall/bench/look?after=-1")).yaw, 0);
});

test("each extra button does what's picked on the phone: the next set that's there, Home, the music, and it's there after a restart", async (t) => {
  const file = join(await mkdtemp(join(tmpdir(), "nunchuk-kept-")), "nunchuk.json");
  const it = await sofa(t, {}, file, undefined, false);
  const picked = await it.choose({ extras: ["next-set", "home", "play-pause", "menu"] });
  assert.deepEqual([picked.statusCode, (picked.json() as HandView).extras.map((one) => one.does)], [200, ["next-set", "home", "play-pause", "menu"]]);
  assert.deepEqual((await it.choose({ extras: ["next-set"] })).json(), wrongShape);
  const first = await it.poll();
  await it.open("music");
  const press = async (extra: number) => {
    await it.send({ extra });
    await it.send();
    await nap(40);
  };
  const pinned = async (pin: string) => {
    for (let turn = 0; turn < 60 && (await it.view()).pin !== pin; turn += 1) await nap(25);
    return (await it.view()).pin;
  };
  await it.send({ extra: 1 });
  await it.send();
  await press(1);
  assert.deepEqual([await pinned("music"), (await it.view()).said], ["music", { text: "Nunchuk: Music", ok: true }], "two quick presses are two steps");
  await press(1);
  assert.equal(await pinned("auto"), "auto", "no pointer without the wand");
  await press(4);
  assert.deepEqual(it.songs.calls(), ["PUT /me/player/pause"]);
  assert.notEqual((await it.poll()).page, null);
  await press(2);
  assert.equal((await it.poll()).page, null);
  await press(8);
  assert.equal((await it.poll("&step=0", first.seq)).controls.steps?.at(-1)?.do, "menu");
  assert.deepEqual((await (await sofa(t, {}, file)).view()).extras.map((one) => one.does), ["next-set", "home", "play-pause", "menu"]);
  await it.guests(true);
  assert.deepEqual((await it.choose({ extras: ["none", "none", "none", "none"] })).json(), driveModeGuest);
  const before = it.songs.calls().length;
  await press(15);
  assert.deepEqual([it.songs.calls().length, (await it.view()).said?.text], [before, notInGuestSaid]);
});

test("Stop everything stops the robot whatever set it's on, pauses the music, and a Spotify that fails never holds the robot up", async (t) => {
  const it = await sofa(t);
  await it.choose({ extras: ["stop", "menu", "none", "none"] });
  await it.choose({ pin: "music", steer: "tilt" });
  const start = () => it.app.inject({ method: "POST", url: "/drive/start", cookies: phone, headers: page, payload: { robot: "real" } });
  const on = async () => ((await it.app.inject({ url: "/drive", cookies: phone })).json() as { on: boolean }).on;
  await start();
  await it.send({ extra: 2 });
  await it.send();
  await nap(20);
  assert.deepEqual([(await it.view()).said, await on()], [{ text: drivingSaid, ok: false }, true]);
  assert.equal((await it.send({ extra: 1 })).on, false);
  await nap(40);
  assert.deepEqual([await on(), it.songs.calls(), (await it.view()).said], [false, ["PUT /me/player/pause"], { text: stoppedSaid, ok: true }]);
  await it.send();
  await it.send({ extra: 1 });
  await nap(40);
  assert.equal(it.songs.calls().length, 1, "never starts it again");
  await it.send();
  it.songs.state.down = true;
  await start();
  assert.equal((await it.send({ extra: 1 })).on, false);
  await nap(40);
  assert.match((await it.view()).said?.text ?? "", /^The robot's stopped, but the music may not be\./);
  await it.send();
  await start();
  await it.lockdown.lock("phone", new Date());
  assert.deepEqual((await it.post({ extra: 1 })).json(), driveModeLocked);
});
