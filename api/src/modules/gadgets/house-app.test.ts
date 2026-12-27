import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { roomParts } from "../lights/setup.js";
import { pretendWiz } from "../lights/stand-in.js";
import { createModes } from "../modes/modes.js";
import { createReminders } from "../reminders/reminders.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { notSignedIn, SpotifyProblem, type SignInStatus, type SpotifyAuth } from "../spotify/auth.js";
import { createSpotifyClient, noDevice, playlistGone } from "../spotify/client.js";
import { playlistsGuest, switchedOffError } from "../spotify/routes.js";
import { standInClientId, standInRedirect, standInSpotify, type StandInReply } from "../spotify/stand-in.js";
import { createGadgets } from "./gadgets.js";
import { guestRefusedMoves, houseRunner, notInGuestSaid, oddPlaylist } from "./house-moves.js";
import { moveOf } from "./moves.js";
import { lockedSaid, nothingSet, turnSaid } from "./presses.js";
import { fewest, fromServer, hub, jarvis, nets, page, phone } from "./test-app.js";

const ceiling = "192.168.1.50";
const desk = "192.168.1.51";
const lit = { LIGHTS: "on", LIGHTS_BULBS: `ceiling:big light@${ceiling},desk@${desk}` };
const music = { SPOTIFY: "on", SPOTIFY_CLIENT_ID: standInClientId, SPOTIFY_REDIRECT_URI: standInRedirect };

const mix = "spotify:playlist:0123456789abcdefghijAB";

function spotifyParts(state: { playing: boolean; active: boolean; play?: StandInReply; signedOut?: boolean }) {
  const spotify = standInSpotify((request) => {
    const path = request.url.pathname.replace(/^\/v1/, "");
    if (request.method === "GET" && path === "/me/player") return state.active ? { status: 200, body: { is_playing: state.playing, progress_ms: 1, device: { id: "0d1841b0976bae2a3a310dd74c0f3df354899bc8", name: "Desk speaker", type: "Speaker", is_active: true, volume_percent: 40 } } } : { status: 204 };
    if (path === "/me/player/play" && state.play !== undefined) return state.play;
    if (path === "/me") return { status: 200, body: { id: "me" } };
    if (path === "/me/playlists") return { status: 200, body: { total: 1, items: [{ id: mix.slice(-22), name: "Morning\u202e\u0007 mix", uri: mix, owner: { id: "me" }, collaborative: false, public: false, tracks: { total: 12 } }] } };
    if (path === "/me/player/play") state.playing = true;
    if (path === "/me/player/pause") state.playing = false;
    return { status: 204 };
  });
  const auth: SpotifyAuth = {
    startSignIn: () => ({ url: "", expiresAt: "" }),
    finishSignIn: async () => ({ signedIn: true, scopes: [] }),
    signOut: async () => undefined,
    status: async (): Promise<SignInStatus> => ({ signedIn: true, scopes: [], signedInAt: "2026-11-27T00:00:00.000Z", refreshedAt: null, signingIn: false, problem: null }),
    accessToken: async () => {
      if (state.signedOut === true) throw new SpotifyProblem(409, notSignedIn);
      return "access-1";
    },
    forgetAccess: () => undefined,
  };
  const calls = () => spotify.seen.map((one) => `${one.method} ${one.url.pathname.replace(/^\/v1/, "")}${one.url.search}`);
  return { parts: { auth, client: createSpotifyClient({ auth, fetcher: spotify.fetcher, now: () => 0 }) }, calls, seen: spotify.seen };
}

async function houseApp(settings: Record<string, string>, more: { spotify?: ReturnType<typeof spotifyParts>; lockdown?: true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "gadgets-house-"));
  const config = readConfig({ ...fewest, ...sessionsOn, ...settings, ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = more.lockdown === undefined ? undefined : createLockdown({ file: lockdownPath(dir) });
  await lockdown?.load();
  const wiz = pretendWiz();
  const reminders = createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, reminders, spotify: more.spotify?.parts, room: config.room?.lights === undefined || config.room.lights === null ? undefined : roomParts(config, { wiz: wiz.ask }).room, scenesFile: join(dir, "scenes.json"), gadgets: { gadgets, file, nets, waitMs: 60, buttonsFile: join(dir, "gadget-buttons.json") }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  const asked = (await app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name: "Sofa pad" } })).json();
  await app.inject({ method: "POST", url: "/gadgets/pair/allow", cookies: phone, headers: page, payload: { ask: asked.ask } });
  const { token, id } = (await app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: asked.ask, secret: asked.secret } })).json() as { token: string; id: string };
  let n = 0;
  const send = async (button: string, action = "down", extra: Record<string, unknown> = {}) => {
    const reply = await app.inject({ method: "POST", url: "/gadgets/presses", headers: fromServer(token), payload: { boot: "bootbootboot", n: ++n, ago: 5, button, action, ...extra } });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json() as { ok: boolean; why?: string; did: string | null; said: string; again: number | null; hold: number | null; holding: boolean };
  };
  const set = async (button: string, to: object) => {
    const reply = await app.inject({ method: "PUT", url: `/gadgets/${id}/buttons/${button}`, cookies: phone, headers: page, payload: to });
    assert.equal(reply.statusCode, 200, reply.body);
  };
  return { app, wiz, send, set, modes, lockdown, id };
}

const pilot = (wiz: ReturnType<typeof pretendWiz>, address: string) => wiz.bulbs.get(address)?.pilot;

test("a button set to lights on, lights off or a dimmer changes the same bulbs the same way POST /lights/set does for Jarvis", async () => {
  const pad = await houseApp(lit);
  const voice = await houseApp(lit);
  await pad.set("lt", { press: { move: "lights-on" } });
  await pad.set("view", { press: { move: "lights-off" } });
  await pad.set("share", { press: { move: "lights-dim", with: 40 } });
  await pad.set("xbox", { press: { move: "lights-dim", with: 0 } });
  const steps: [string, object, string][] = [["view", { target: "all", on: false }, "Lights off"], ["lt", { target: "all", on: true }, "Lights on"], ["share", { target: "all", brightness: 40 }, "Lights to 40 percent"], ["xbox", { target: "all", brightness: 1 }, "Lights to 0 percent"]];
  for (const [button, body, said] of steps) {
    const pressed = await pad.send(button);
    assert.deepEqual([pressed.ok, pressed.did, pressed.said, pressed.again, pressed.hold, pressed.holding], [true, button === "lt" ? "lights-on" : button === "view" ? "lights-off" : "lights-dim", said, null, null, false], button);
    await pad.send(button, "up");
    const route = await voice.app.inject({ method: "POST", url: "/lights/set", headers: jarvis, payload: body });
    assert.equal(route.statusCode, 200, route.body);
    for (const bulb of [ceiling, desk]) {
      assert.notEqual(pilot(pad.wiz, bulb), undefined, `${button} reached ${bulb}`);
      assert.deepEqual(pilot(pad.wiz, bulb), pilot(voice.wiz, bulb), `${button}: ${bulb} is as the route leaves it`);
    }
  }
  assert.equal(pilot(pad.wiz, desk)?.state, true, "a dimmer at nothing is the least a bulb takes, never off");
  await pad.app.close();
  await voice.app.close();
});

test("a button set to a scene sets it as POST /scenes/:id/set does, and a scene that isn't there is the route's own refusal", async () => {
  const pad = await houseApp(lit);
  const voice = await houseApp(lit);
  await pad.set("lt", { press: { move: "scene", with: "film" } });
  await pad.set("view", { hold: { move: "scene", with: "disco" } });
  const pressed = await pad.send("lt");
  assert.deepEqual([pressed.ok, pressed.did, pressed.said], [true, "scene", "Scene film"]);
  const route = await voice.app.inject({ method: "POST", url: "/scenes/film/set", headers: jarvis, payload: {} });
  assert.equal(route.statusCode, 200, route.body);
  for (const bulb of [ceiling, desk]) assert.deepEqual(pilot(pad.wiz, bulb), pilot(voice.wiz, bulb), bulb);
  assert.deepEqual(pilot(pad.wiz, desk), { state: true, dimming: 15, temp: 2700 });
  assert.equal((await pad.send("view")).hold !== null, true);
  const missing = await pad.send("view", "held");
  const refusal = (await voice.app.inject({ method: "POST", url: "/scenes/disco/set", headers: jarvis, payload: {} })).json();
  assert.deepEqual([missing.ok, missing.why, missing.did, missing.said], [false, "nothing there", "scene", refusal.error]);
  await pad.app.close();
  await voice.app.close();
});

test("play or pause looks at what's playing and then pauses or plays, next, previous and the volume go to Spotify through the hub's own routes, and nothing's sent twice", async () => {
  const spotify = spotifyParts({ playing: true, active: true });
  const pad = await houseApp(music, { spotify });
  await pad.set("lt", { press: { move: "music-play-pause" } });
  await pad.set("view", { press: { move: "music-next" } });
  await pad.set("share", { press: { move: "music-previous" } });
  await pad.set("xbox", { press: { move: "music-volume", with: 30 } });
  const paused = await pad.send("lt");
  assert.deepEqual([paused.ok, paused.did, paused.said], [true, "music-play-pause", "Paused"]);
  assert.deepEqual(spotify.calls(), ["GET /me/player?additional_types=episode", "PUT /me/player/pause"]);
  await pad.send("lt", "up");
  const played = await pad.send("lt");
  assert.deepEqual([played.ok, played.said], [true, "Playing"]);
  assert.deepEqual(spotify.calls().slice(2), ["GET /me/player?additional_types=episode", "PUT /me/player/play"]);
  const next = await pad.send("view");
  const previous = await pad.send("share");
  const volume = await pad.send("xbox");
  assert.deepEqual([[next.ok, next.did, next.said, next.again], [previous.ok, previous.did, previous.said], [volume.ok, volume.did, volume.said]], [[true, "music-next", "Next song", null], [true, "music-previous", "Previous song"], [true, "music-volume", "Music to 30 percent"]]);
  assert.deepEqual(spotify.calls().slice(4), ["POST /me/player/next", "POST /me/player/previous", "PUT /me/player/volume?volume_percent=30"]);
  const before = spotify.calls().length;
  for (const action of ["again", "up", "alive"]) await pad.send("view", action);
  assert.equal(spotify.calls().length, before, "a song is skipped once however long the button's held");
  const voice = spotifyParts({ playing: true, active: true });
  const other = await houseApp(music, { spotify: voice });
  for (const [url, payload] of [["/spotify/pause", {}], ["/spotify/next", {}], ["/spotify/previous", {}], ["/spotify/volume", { percent: 30 }]] as const) assert.equal((await other.app.inject({ method: "POST", url, headers: jarvis, payload })).statusCode, 200, url);
  assert.deepEqual(voice.calls(), ["PUT /me/player/pause", "POST /me/player/next", "POST /me/player/previous", "PUT /me/player/volume?volume_percent=30"], "the same calls the routes make for Jarvis");
  await pad.app.close();
  await other.app.close();
});

test("with nothing playing anywhere, play or pause asks Spotify to play and passes on what Spotify's route says", async () => {
  const spotify = spotifyParts({ playing: false, active: false });
  const pad = await houseApp(music, { spotify });
  await pad.set("lt", { press: { move: "music-play-pause" } });
  const played = await pad.send("lt");
  assert.deepEqual([played.ok, played.did, played.said], [true, "music-play-pause", "Playing"]);
  assert.deepEqual(spotify.calls(), ["GET /me/player?additional_types=episode", "PUT /me/player/play"]);
  await pad.app.close();
});

test("a button set to a playlist plays it by the one call POST /spotify/play makes when Jarvis asks for it, once a press or a hold, and says so without its name", async () => {
  const spotify = spotifyParts({ playing: false, active: true });
  const voice = spotifyParts({ playing: false, active: true });
  const pad = await houseApp(music, { spotify });
  const other = await houseApp(music, { spotify: voice });
  await pad.set("lt", { press: { move: "music-playlist", with: mix } });
  await pad.set("view", { press: { move: "home" }, hold: { move: "music-playlist", with: mix } });
  const pressed = await pad.send("lt");
  assert.deepEqual([pressed.ok, pressed.did, pressed.said, pressed.again, pressed.hold, pressed.holding], [true, "music-playlist", "Playing the playlist", null, null, false]);
  for (const action of ["again", "up", "alive"]) await pad.send("lt", action);
  assert.equal((await other.app.inject({ method: "POST", url: "/spotify/play", headers: jarvis, payload: { uri: mix } })).statusCode, 200);
  const sent = (one: ReturnType<typeof spotifyParts>) => one.seen.map((each) => `${each.method} ${each.url.pathname}${each.url.search} ${each.body}`);
  assert.deepEqual(sent(spotify), [`PUT /v1/me/player/play {"context_uri":"${mix}"}`]);
  assert.deepEqual(sent(spotify), sent(voice), "one call, and the same one the route makes for Jarvis");
  assert.equal((await pad.send("view")).hold !== null, true);
  const held = await pad.send("view", "held");
  assert.deepEqual([held.ok, held.did, held.said, held.holding, spotify.seen.length], [true, "music-playlist", "Playing the playlist", false, 2]);
  await pad.app.close();
  await other.app.close();
});

test("a playlist button is refused in the words the play route gives Jarvis: Spotify switched off, not signed in, nothing to play on, and a playlist that's gone or private; locked down nothing is asked", async () => {
  const refusals: [string, Parameters<typeof spotifyParts>[0] | null, string, string][] = [
    ["switched off", null, switchedOffError, "switched off"],
    ["signed out", { playing: false, active: true, signedOut: true }, notSignedIn, "nothing there"],
    ["nothing to play on", { playing: false, active: false, play: { status: 404, body: { error: { status: 404, message: "No active device found", reason: "NO_ACTIVE_DEVICE" } } } }, noDevice, "nothing there"],
    ["gone", { playing: false, active: true, play: { status: 404, body: { error: { status: 404, message: "Not found" } } } }, playlistGone, "nothing there"],
    ["not allowed", { playing: false, active: true, play: { status: 400, body: { error: { status: 400, message: "Bad request" } } } }, playlistGone, "nothing there"],
  ];
  for (const [what, state, said, why] of refusals) {
    const pad = await houseApp(state === null ? {} : music, state === null ? {} : { spotify: spotifyParts(state) });
    await pad.set("lt", { press: { move: "music-playlist", with: mix } });
    const pressed = await pad.send("lt");
    const route = await pad.app.inject({ method: "POST", url: "/spotify/play", headers: jarvis, payload: { uri: mix } });
    assert.deepEqual([pressed.ok, pressed.did, pressed.why, pressed.said, route.json().error], [false, "music-playlist", why, said, said], what);
    await pad.app.close();
  }
  const spotify = spotifyParts({ playing: false, active: true });
  const pad = await houseApp(music, { spotify, lockdown: true });
  await pad.set("lt", { press: { move: "music-playlist", with: mix } });
  await pad.lockdown?.lock("phone", new Date());
  const pressed = await pad.send("lt");
  assert.deepEqual([pressed.ok, pressed.why, pressed.said, spotify.calls()], [false, "locked", lockedSaid, []]);
  await pad.app.close();
});

test("only a playlist's own address is kept on a button or played: anything else is refused when it's saved, and one written into the file by hand is never sent to Spotify", async () => {
  const pad = await houseApp(music, { spotify: spotifyParts({ playing: false, active: true }) });
  for (const odd of [mix.replace("playlist", "album"), mix.replace("playlist", "track"), `${mix}A`, "https://open.spotify.com/playlist/0123456789abcdefghijAB", "Morning mix"]) {
    const reply = await pad.app.inject({ method: "PUT", url: `/gadgets/${pad.id}/buttons/lt`, cookies: phone, headers: page, payload: { press: { move: "music-playlist", with: odd } } });
    assert.equal(reply.statusCode, 400, odd);
  }
  await pad.app.close();
  const asked: string[] = [];
  const run = houseRunner(async (method, url) => (asked.push(`${method} ${url}`), { code: 200, body: {} }), { guest: () => false, lit: { ids: [] } });
  const move = moveOf("music-playlist");
  assert.ok(move !== null);
  const press = (what: string) => run({ move, how: "press", with: what, button: "lt", gadget: { id: "pad-1", name: "Sofa pad", kind: "pad", addedAt: "2026-12-24T10:00:00.000Z", tokenAt: "2026-12-24T10:00:00.000Z" } });
  for (const odd of [mix.replace("playlist", "album"), mix.replace("playlist", "track"), `${mix}/../next`]) assert.deepEqual(await press(odd), { ok: false, why: "nothing there", said: oddPlaylist }, odd);
  assert.deepEqual(asked, []);
  assert.equal((await press(mix)).ok, true);
  assert.deepEqual(asked, ["POST /spotify/play"]);
});

test("the phone is told the move takes a playlist and reads the ones to choose from with its login, cleaned; with guests here the phone's list is shut and the hub's own read isn't", async () => {
  const pad = await houseApp(music, { spotify: spotifyParts({ playing: false, active: true }) });
  const { moves } = (await pad.app.inject({ url: "/gadgets/moves", cookies: phone, headers: page })).json() as { moves: { id: string }[] };
  assert.deepEqual(moves.find((move) => move.id === "music-playlist"), { id: "music-playlist", name: "Play a playlist", suits: ["press", "hold"], takes: "playlist", group: "house", there: true, notFor: ["test"] });
  const read = (who: object) => pad.app.inject({ url: "/spotify/playlists?limit=50&offset=0", ...who });
  const list = await read({ cookies: phone, headers: page });
  assert.equal(list.statusCode, 200, list.body);
  assert.deepEqual(list.json(), { playlists: [{ id: mix.slice(-22), name: "Morning mix", uri: mix, yours: true, collaborative: false, public: false, tracks: 12 }], total: 1, more: false });
  await pad.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const shut = await read({ cookies: phone, headers: page });
  assert.deepEqual([shut.statusCode, shut.json()], [409, playlistsGuest]);
  assert.equal((await read({ headers: hub })).statusCode, 200);
  await pad.app.close();
});

test("a timer button starts the same timer POST /reminders makes: a reminder marked as a timer, that many minutes from now, once a press", async () => {
  const pad = await houseApp({});
  await pad.set("lt", { press: { move: "timer", with: 10 } });
  await pad.set("view", { hold: { move: "timer", with: 180 } });
  const before = Date.now();
  const pressed = await pad.send("lt");
  assert.deepEqual([pressed.ok, pressed.did, pressed.said, pressed.again], [true, "timer", "10 minute timer", null]);
  for (const action of ["again", "up"]) await pad.send("lt", action);
  assert.equal((await pad.send("view")).ok, true);
  assert.equal((await pad.send("view", "held")).said, "180 minute timer");
  const byRoute = await pad.app.inject({ method: "POST", url: "/reminders", headers: jarvis, payload: { text: "5 minute timer", at: new Date(Date.now() + 5 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"), timer: true } });
  assert.equal(byRoute.statusCode, 200, byRoute.body);
  const kept = (await pad.app.inject({ method: "GET", url: "/reminders", headers: hub })).json() as { reminders?: Record<string, unknown>[] } | Record<string, unknown>[];
  const list = Array.isArray(kept) ? kept : (kept.reminders ?? []);
  assert.equal(list.length, 3);
  const timers = Object.fromEntries(list.map((one) => [String(one.text), one]));
  const made = timers["10 minute timer"];
  const shape = (one: Record<string, unknown>) => Object.fromEntries(Object.entries(one).filter(([key]) => !["id", "text", "at", "first", "createdAt"].includes(key)));
  assert.deepEqual(shape(made), shape(timers["5 minute timer"]), "the button's timer is the route's timer");
  assert.equal(made.timer, true);
  const due = Date.parse(String(made.at)) - before;
  assert.equal(due > 9 * 60_000 && due <= 10 * 60_000 + 2_000, true, String(due));
  assert.equal(Date.parse(String(timers["180 minute timer"].at)) - before > 179 * 60_000, true);
  await pad.app.close();
});

test("a dial's turn on a button that has only a press set, even a press that suits a dial, changes nothing and says plainly that nothing is set for turning it", async () => {
  const spotify = spotifyParts({ playing: true, active: true });
  const pad = await houseApp({ ...lit, ...music }, { spotify });
  await pad.set("lt", { press: { move: "lights-dim", with: 40 } });
  await pad.set("view", { press: { move: "music-volume", with: 30 } });
  for (const [button, steps] of [["lt", 3], ["view", -20], ["lt", -1]] as const) {
    const turned = await pad.send(button, "turn", { steps });
    assert.deepEqual([turned.ok, turned.why, turned.did, turned.said, turned.again, turned.hold, turned.holding], [false, "nothing there", null, turnSaid, null, null, false], `${button} ${steps}`);
  }
  assert.deepEqual([pilot(pad.wiz, desk), spotify.calls()], [undefined, []], "no bulb and no speaker was touched");
  const unset = await pad.send("rs", "turn", { steps: 2 });
  assert.deepEqual([unset.ok, unset.why, unset.said], [false, "nothing there", nothingSet]);
  assert.notEqual(turnSaid, nothingSet);
  const pressed = await pad.send("lt");
  assert.deepEqual([pressed.ok, pilot(pad.wiz, desk)?.dimming], [true, 40], "the same button still does its press");
  await pad.app.close();
});

test("with guests here the lights' and scenes' buttons do exactly what the routes do for Jarvis, the music's and the timer's are refused in the words voice uses and nothing is sent, and with the part switched off each says so", async () => {
  const spotify = spotifyParts({ playing: true, active: true });
  const pad = await houseApp({ ...lit, ...music }, { spotify });
  await pad.set("lt", { press: { move: "lights-off" } });
  await pad.set("view", { press: { move: "music-next" } });
  await pad.set("share", { press: { move: "timer", with: 5 } });
  await pad.set("xbox", { press: { move: "scene", with: "film" } });
  await pad.set("ls", { press: { move: "music-play-pause" } });
  await pad.set("rs", { press: { move: "music-previous" } });
  await pad.set("menu", { press: { move: "music-volume", with: 30 } });
  await pad.set("lb", { press: { move: "music-playlist", with: mix } });
  await pad.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const routes: Record<string, [string, object]> = { lt: ["/lights/set", { target: "all", on: false }], view: ["/spotify/next", {}], share: ["/reminders", { text: "5 minute timer", at: new Date(Date.now() + 5 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"), timer: true }], xbox: ["/scenes/film/set", {}] };
  const timersBefore = (await pad.app.inject({ url: "/reminders", headers: hub })).body;
  const refused = { view: "music-next", share: "timer", ls: "music-play-pause", rs: "music-previous", menu: "music-volume", lb: "music-playlist" };
  for (const [button, move] of Object.entries(refused)) {
    const pressed = await pad.send(button);
    assert.deepEqual([pressed.ok, pressed.why, pressed.said, pressed.did], [false, "guest", notInGuestSaid, move], button);
    await pad.send(button, "up");
  }
  assert.deepEqual(Object.values(refused).sort(), [...guestRefusedMoves].sort());
  assert.equal(notInGuestSaid, "That isn't available in guest mode.");
  assert.deepEqual([spotify.calls(), (await pad.app.inject({ url: "/reminders", headers: hub })).body], [[], timersBefore], "no speaker was touched and no timer was started");
  for (const [button, [url, payload]] of Object.entries(routes)) {
    if (button === "view" || button === "share") continue;
    const route = await pad.app.inject({ method: "POST", url, headers: jarvis, payload });
    const pressed = await pad.send(button);
    assert.equal(pressed.ok, route.statusCode >= 200 && route.statusCode < 300, `${button}: the button is let through exactly when the route is`);
    if (!pressed.ok) assert.equal(pressed.said, route.json().error, button);
    await pad.send(button, "up");
  }
  await pad.app.close();
  const off = await houseApp({});
  await off.set("lt", { press: { move: "lights-on" } });
  await off.set("view", { press: { move: "music-volume", with: 30 } });
  await off.set("xbox", { press: { move: "scene", with: "film" } });
  for (const [button, url, payload] of [["lt", "/lights/set", { target: "all", on: true }], ["view", "/spotify/volume", { percent: 30 }], ["xbox", "/scenes/film/set", {}]] as const) {
    const route = await off.app.inject({ method: "POST", url, headers: jarvis, payload });
    const pressed = await off.send(button);
    assert.equal(route.statusCode, 404, url);
    assert.deepEqual([pressed.ok, pressed.said], [false, route.json().error], button);
    assert.equal(pressed.why, "switched off", `${button}: ${pressed.said}`);
  }
  await off.app.close();
});
