import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";
import { createPairWindow, mostPairings, pairCookie, pairOpenMs, pairingMs, refusedLoggedEvery } from "./pairing.js";
import { pairOpenGuest, pairOpenLocked, pairOpeners, pairingClosed, wallCookie } from "./routes.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const hubToken = "test-token-0123456789abcdef0123456789";
const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: hubToken, JARVIS_API_TOKEN: jarvisToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), MODES: "on", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const windowed = { ...env, WALL_PAIR_WINDOW: "on" };
const hub = { authorization: `Bearer ${hubToken}` };
const jarvis = { authorization: `Bearer ${jarvisToken}` };
const phone = { hub_token: hubToken };
const screen = { [wallCookie]: wallToken };

async function hubWith(settings: Record<string, string>) {
  const config = readConfig(settings);
  const clock = { at: Date.parse("2026-12-14T10:00:00.000Z") };
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "pair-open-"))) });
  await lockdown.load();
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  const logger: QuietLogger & { stream: Writable } = { ...quietLogger, stream };
  const app = await buildApp({ logger, config, modes, lockdown, wallNow: () => clock.at });
  const ask = (cookies: Record<string, string> = {}) => app.inject({ method: "POST", url: "/wall/pair", cookies, payload: {} });
  const open = (by: { headers?: Record<string, string>; cookies?: Record<string, string> } = { cookies: phone }) => app.inject({ method: "POST", url: "/wall/pair/open", ...by });
  const state = async () => (await app.inject({ method: "GET", url: "/wall/pair/open", cookies: phone })).json() as { open: boolean; seconds: number; refused: number };
  const pairingLines = () => lines.filter((line) => line.pairing !== undefined).map((line) => line.pairing);
  return { app, clock, modes, lockdown, ask, open, state, pairingLines, config };
}

test("WALL_PAIR_WINDOW is off unless set to on, left out of the settings while off, needs WALL, and anything else is refused", () => {
  assert.equal("pairWindow" in readConfig(env).wall, false);
  assert.equal("pairWindow" in readConfig({ ...env, WALL_PAIR_WINDOW: "off" }).wall, false);
  assert.equal(readConfig(windowed).wall.pairWindow, true);
  assert.throws(() => readConfig({ ...windowed, WALL: "off", WALL_TOKEN: "" }), /WALL_PAIR_WINDOW \(on needs WALL=on too\)/);
  assert.throws(() => readConfig({ ...env, WALL_PAIR_WINDOW: "yes" }), /WALL_PAIR_WINDOW/);
  assert.equal("pairWindow" in featuresShown(readConfig(env), false), false);
  assert.equal(featuresShown(readConfig(windowed), false).pairWindow, true);
  assert.equal(hubSettings.find((one) => one.key === "WALL_PAIR_WINDOW")?.phone, "desk", "switching it off weakens a protection, so the phone never flips it");
  assert.equal(pairOpenMs, 5 * 60_000);
});

test("with the setting off, three asks with no login fill every pairing slot and the next screen is turned away, exactly as before", async () => {
  const { app, ask, pairingLines } = await hubWith(env);
  for (let i = 0; i < mostPairings; i++) {
    const started = await ask();
    assert.equal(started.statusCode, 200);
    assert.deepEqual(Object.keys(started.json()), ["code", "seconds"]);
    assert.equal(started.json().seconds, pairingMs / 1000);
  }
  const mine = await ask();
  assert.equal(mine.statusCode, 429);
  assert.deepEqual(mine.json(), { error: `${mostPairings} screens are already pairing: try again in a few minutes` });
  for (const method of ["GET", "POST"] as const) {
    const opened = await app.inject({ method, url: "/wall/pair/open", cookies: phone });
    const unknown = await app.inject({ method, url: "/wall/pair/nothing", cookies: phone });
    assert.equal(opened.statusCode, 404);
    assert.equal(opened.body, unknown.body.replace("/wall/pair/nothing", "/wall/pair/open"), "no such route while it's off");
    assert.equal((await app.inject({ method, url: "/wall/pair/open" })).statusCode, 401);
  }
  const features = (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json();
  assert.equal("pairWindow" in features, false);
  assert.deepEqual(pairingLines().filter((line) => JSON.stringify(line).includes("closed")), []);
});

test("with the setting on, pairing is closed until it's opened: no ask takes a slot, each is refused with what to do, and counted", async () => {
  const { ask, open, state, pairingLines } = await hubWith(windowed);
  assert.deepEqual(await state(), { open: false, seconds: 0, refused: 0 });
  for (let i = 0; i < mostPairings + 2; i++) {
    const refused = await ask();
    assert.equal(refused.statusCode, 409);
    assert.deepEqual(refused.json(), pairingClosed);
    assert.match(refused.json().error, /On your phone, open the hub app, go to Wall, then Screens, and tap Pair a screen\./);
    assert.equal(refused.headers["cache-control"], "no-store");
    assert.equal(refused.cookies.some((one) => one.name === pairCookie), false);
  }
  assert.deepEqual(await state(), { open: false, seconds: 0, refused: mostPairings + 2 });
  assert.deepEqual(pairingLines(), [{ refused: "closed", count: 1 }], "the log has the first refusal as a count, then stays quiet");
  assert.equal((await open()).statusCode, 200);
  const mine = await ask();
  assert.equal(mine.statusCode, 200, "nothing was squatting, so the first screen to ask once it's open gets a code");
  assert.match(mine.json().code, /^\d{6}$/);
});

test("refusals while closed reach the log as a count only, the first and then every hundredth", async () => {
  const { ask, pairingLines } = await hubWith(windowed);
  for (let i = 0; i < refusedLoggedEvery * 2; i++) await ask();
  assert.deepEqual(pairingLines(), [{ refused: "closed", count: 1 }, { refused: "closed", count: refusedLoggedEvery }, { refused: "closed", count: refusedLoggedEvery * 2 }]);
});

test("an ask that would have been refused anyway isn't counted as a closed one", async () => {
  const { app, state } = await hubWith(windowed);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair", headers: { "content-type": "text/plain" }, payload: "x" })).statusCode, 415);
  assert.equal((await state()).refused, 0);
});

test("only the phone's login and the hub's token open pairing or read whether it's open", async () => {
  const { app, open, state } = await hubWith(windowed);
  for (const method of ["GET", "POST"] as const) {
    assert.equal((await app.inject({ method, url: "/wall/pair/open" })).statusCode, 401, `${method} with no login`);
    assert.equal((await app.inject({ method, url: "/wall/pair/open", cookies: screen })).statusCode, 401, `${method} with the wall's cookie`);
    assert.equal((await app.inject({ method, url: "/wall/pair/open", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401, `${method} with the wall's token`);
    const fromJarvis = await app.inject({ method, url: "/wall/pair/open", headers: jarvis });
    assert.equal(fromJarvis.statusCode, 403, `${method} with Jarvis's token`);
    assert.deepEqual(fromJarvis.json(), pairOpeners);
  }
  assert.equal((await state()).open, false, "none of those opened it");
  const byPhone = await open({ cookies: phone });
  assert.equal(byPhone.statusCode, 200);
  assert.deepEqual(byPhone.json(), { open: true, seconds: pairOpenMs / 1000, refused: 0 });
  assert.equal(byPhone.headers["cache-control"], "no-store");
  const other = await hubWith(windowed);
  const byHub = await other.open({ headers: hub });
  assert.equal(byHub.statusCode, 200);
  assert.deepEqual(byHub.json(), { open: true, seconds: pairOpenMs / 1000, refused: 0 });
});

test("it closes by itself 5 minutes after it was opened, and opening again starts the 5 minutes again", async () => {
  const { clock, ask, open, state, pairingLines } = await hubWith(windowed);
  await open();
  clock.at += pairOpenMs - 1;
  assert.deepEqual(await state(), { open: true, seconds: 1, refused: 0 });
  assert.equal((await ask()).statusCode, 200);
  clock.at += 1;
  assert.deepEqual(await state(), { open: false, seconds: 0, refused: 0 });
  assert.equal((await ask()).statusCode, 409);
  await open();
  clock.at += 4 * 60_000;
  assert.equal((await state()).seconds, 60);
  await open();
  assert.equal((await state()).seconds, pairOpenMs / 1000);
  clock.at += pairOpenMs - 1;
  assert.equal((await state()).open, true);
  clock.at += 1;
  assert.equal((await state()).open, false);
  assert.deepEqual(pairingLines().filter((line) => (line as { opened?: boolean }).opened === true), [
    { opened: true, by: "login", seconds: 300, refused: 0 },
    { opened: true, by: "login", seconds: 300, refused: 1 },
    { opened: true, by: "login", seconds: 300, refused: 1 },
  ]);
});

test("a code shown while it was open still pairs after it has closed, and pairing a screen closes it", async () => {
  const { app, clock, ask, open, state, pairingLines } = await hubWith(windowed);
  await open();
  const first = await ask();
  const second = await ask();
  const id = (response: typeof first) => response.cookies.find((one) => one.name === pairCookie)?.value ?? "";
  clock.at += 60_000;
  const confirmed = await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: first.json().code } });
  assert.equal(confirmed.statusCode, 200);
  assert.deepEqual(await state(), { open: false, seconds: 0, refused: 0 });
  assert.equal((await ask()).statusCode, 409, "a new screen needs it opened again");
  const took = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id(first) } });
  assert.equal(took.json().state, "paired");
  assert.equal(took.cookies.find((one) => one.name === wallCookie)?.value, wallToken);
  const other = await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: second.json().code } });
  assert.equal(other.statusCode, 200, "the second screen's code was already showing, so it still pairs");
  assert.deepEqual(pairingLines().filter((line) => (line as { closed?: boolean }).closed === true), [{ closed: true, why: "paired" }]);
  const wrong = await hubWith(windowed);
  await wrong.open();
  await wrong.ask();
  assert.equal((await wrong.app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: "000000" } })).statusCode, 404);
  assert.equal((await wrong.state()).open, true, "a wrong code closes nothing");
});

test("it isn't opened in guest mode or while the hub is locked down, and nothing about it is kept across a restart", async () => {
  const guest = await hubWith(windowed);
  await guest.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const inGuest = await guest.open();
  assert.equal(inGuest.statusCode, 403);
  assert.deepEqual(inGuest.json(), pairOpenGuest);
  assert.equal((await guest.state()).open, false);
  const locked = await hubWith(windowed);
  await locked.lockdown.lock("voice", new Date());
  const inLockdown = await locked.open({ headers: hub });
  assert.equal(inLockdown.statusCode, 423);
  assert.deepEqual(inLockdown.json(), pairOpenLocked);
  assert.equal((await locked.state()).open, false);
  const before = createPairWindow();
  before.open(1_000);
  before.refuse();
  assert.deepEqual(createPairWindow().view(1_000), { open: false, seconds: 0, refused: 0 }, "a new one, as after a restart, starts closed with nothing counted");
});

test("guest mode or lockdown starting while pairing is open closes it: a screen asking is refused, it stays closed when the mode ends, and a code already shown still pairs", async () => {
  const guest = await hubWith(windowed);
  assert.equal((await guest.open()).statusCode, 200);
  const shown = await guest.ask();
  assert.equal(shown.statusCode, 200);
  await guest.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const asked = await guest.ask();
  assert.deepEqual([asked.statusCode, asked.json()], [409, pairingClosed]);
  assert.equal(asked.headers["set-cookie"], undefined);
  assert.deepEqual(await guest.state(), { open: false, seconds: 0, refused: 1 });
  await guest.modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await guest.state()).open, false, "ending guest mode doesn't open it again");
  assert.equal((await guest.ask()).statusCode, 409);
  assert.deepEqual(guest.pairingLines().filter((line) => (line as { closed?: boolean }).closed === true), [{ closed: true, why: "guest mode" }]);
  const confirmed = await guest.app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: shown.json().code } });
  assert.deepEqual([confirmed.statusCode, confirmed.json()], [200, { paired: true }]);
  const seen = await hubWith(windowed);
  assert.equal((await seen.open()).statusCode, 200);
  await seen.modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await seen.state()).open, false, "the phone's card shows it closed without a screen having asked");
  await seen.modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await seen.ask()).statusCode, 409);
  const locked = await hubWith(windowed);
  assert.equal((await locked.open()).statusCode, 200);
  locked.clock.at += 1_000;
  await locked.lockdown.lock("phone", new Date());
  const refused = await locked.ask();
  assert.deepEqual([refused.statusCode, refused.json()], [409, pairingClosed]);
  assert.equal(refused.headers["set-cookie"], undefined);
  assert.deepEqual(await locked.state(), { open: false, seconds: 0, refused: 1 });
  assert.deepEqual(locked.pairingLines().filter((line) => (line as { closed?: boolean }).closed === true), [{ closed: true, why: "locked down" }]);
});

test("the squatting that filled every slot: with the setting on it fills none, and the owner's screen pairs", async () => {
  const { app, ask, open, state } = await hubWith(windowed);
  for (let i = 0; i < mostPairings; i++) assert.equal((await ask()).statusCode, 409);
  assert.equal((await state()).refused, mostPairings);
  await open();
  const mine = await ask();
  assert.equal(mine.statusCode, 200);
  const confirmed = await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: mine.json().code } });
  assert.equal(confirmed.statusCode, 200);
  for (let i = 0; i < mostPairings; i++) assert.equal((await ask()).statusCode, 409);
});

test("every paired screen holds the same token, and logging one out revokes nothing: un-pairing means a new WALL_TOKEN", async () => {
  const { app, ask } = await hubWith(env);
  const cookies: string[] = [];
  for (let i = 0; i < 2; i++) {
    const started = await ask();
    const id = started.cookies.find((one) => one.name === pairCookie)?.value ?? "";
    await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: started.json().code } });
    const took = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
    cookies.push(took.cookies.find((one) => one.name === wallCookie)?.value ?? "");
  }
  assert.deepEqual(cookies, [wallToken, wallToken]);
  const out = await app.inject({ method: "POST", url: "/wall/logout", cookies: { [wallCookie]: cookies[0] } });
  assert.equal(out.statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis?after=-1", cookies: { [wallCookie]: cookies[0] } })).statusCode, 200, "a copy of the logged-out screen's cookie still reads the wall");
  const { app: renewed } = await hubWith({ ...env, WALL_TOKEN: "another-wall-token-0123456789abcdef01" });
  assert.equal((await renewed.inject({ method: "GET", url: "/wall/jarvis?after=-1", cookies: { [wallCookie]: cookies[0] } })).statusCode, 401, "only a new WALL_TOKEN turns it away");
});
