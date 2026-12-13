import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import Fastify from "fastify";
import { createReminders } from "../reminders/reminders.js";
import { createJarvisSwitches } from "../wall/switchboard.js";
import { createJarvisVolumes, volumesNotTaken } from "../wall/jarvis-volumes.js";
import { generalLinks, generalPage, hiddenPagesOf, keyRows, keysOf, laterWaiting, sentAgo, soundIds, tramChangeOf, volumeWords, volumesNever, volumesOld, walkOf, type GeneralFacts, type GeneralVolumes } from "./general.js";
import { hubSettings } from "./registry.js";
import { generalOff, generalReaders, settingsGuest, settingsRoutes } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "on", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic-not-to-be-shown" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const nothing: GeneralFacts = { switches: null, jarvis: null, his: null, volumes: null, officeDays: null, walk: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} };

test("a key is only ever set, half set or not set, and the list holds outside services' keys and none of the hub's own tokens or passwords", () => {
  const states = keysOf({ RAIL_DATA_KEY: "sk-real-looking-key", EBAY_CLIENT_ID: "an-id", GOOGLE_CLIENT_ID: "one", GOOGLE_CLIENT_SECRET: "two", STEAM_API_KEY: "   ", NTFY_TOPIC: "a-topic" });
  assert.deepEqual([states.rail, states.ebay, states.google, states.steam, states.ntfy, states.xbox], ["set", "part", "set", "unset", "set", "unset"]);
  assert.deepEqual(Object.keys(states), keyRows.map((row) => row.id));
  assert.ok(!JSON.stringify(states).includes("sk-real") && !JSON.stringify(states).includes("a-topic"));
  const names = keyRows.flatMap((row) => row.settings);
  assert.equal(new Set(names).size, names.length);
  assert.equal(new Set(keyRows.map((row) => row.id)).size, keyRows.length);
  for (const name of names) {
    assert.match(name, /(KEY|TOKEN|CLIENT_ID|CLIENT_SECRET|TOPIC|URL)$/, name);
    assert.doesNotMatch(name, /^(API_TOKEN|WALL_TOKEN|JARVIS_API_TOKEN|LOCATION_TOKEN|DECKBUILDER_TOKEN)$|PASSWORD|WIFI/, `${name} is the hub's own, not an outside service's`);
    assert.ok(!hubSettings.some((entry) => entry.key === name), `${name} is a key, so it's never on the switch list`);
  }
});

test("with nothing set every row says so and where to set it, and nothing links anywhere", () => {
  const page = generalPage(nothing);
  assert.deepEqual(page.groups.map((group) => group.id), ["switches", "sound", "day", "does", "guest", "privacy"]);
  const rows = page.groups.flatMap((group) => group.rows);
  assert.ok(rows.every((row) => row.set === false && row.link === null && row.where.length > 10 && row.where.length <= 200 && row.value.length <= 80 && row.name.length <= 60));
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  const value = (id: string) => rows.find((row) => row.id === id)?.value;
  assert.deepEqual([value("hub-switches"), value("jarvis-switches"), value("voice"), value("office-days"), value("walk"), value("tram-change"), value("routines"), value("later"), value("hidden-pages"), value("knows"), value("key-rail")], ["The Switches page is switched off", undefined, "Jarvis hasn't told the hub his switches yet", "Not set", "Not set", "Not used", "Routines are switched off", "Doing things later is switched off", "Guest mode needs MODES and WALL on", "Switched off", "Not set"]);
  assert.equal(rows.find((row) => row.id === "tram-change")?.value, "Not used");
  assert.equal(rows.filter((row) => /volume/.test(`${row.name} ${row.value} ${row.where}`)).length >= 3, true, "searching volume finds the three rows even before Jarvis has said anything");
});

test("with things set the rows give the values in plain words, counts and never names, and say where each is changed", () => {
  const page = generalPage({ switches: { on: 62, off: 140 }, jarvis: { on: 30, off: 66 }, his: { JARVIS_VOLUMES: "on", JARVIS_OFFICE_DAYS: "on", JARVIS_LATER: "on" }, volumes: null, officeDays: ["tue", "thu", "sat"], walk: 12, tramChange: { minutes: 1, given: true }, routines: { saved: 3, most: 20 }, later: { waiting: 0, most: 10 }, hiddenPages: 4, privacy: true, keys: { rail: "set", ebay: "part" } });
  const rows = page.groups.flatMap((group) => group.rows);
  const row = (id: string) => rows.find((one) => one.id === id);
  assert.deepEqual([row("hub-switches")?.value, row("hub-switches")?.link, row("jarvis-switches")?.value], ["62 on, 140 off", generalLinks.switches, "30 on, 66 off"]);
  assert.deepEqual([row("voice")?.where, row("alarm")?.where, row("reminders")?.where], ['Say "set your volume to 60", or ask "what\'s your volume" to hear it.', 'Say "alarm volume 40", or ask "what\'s your volume" to hear it.', 'Say "set the reminders volume to 30", or ask "what\'s your volume" to hear it.']);
  assert.equal(row("voice")?.value, "Kept by Jarvis, who doesn't tell the hub", "the hub is never told a volume, and the page says so rather than guessing one");
  assert.deepEqual([row("office-days")?.value, row("walk")?.value, row("tram-change")?.value], ["Tue, Thu and Sat", "12 minutes", "1 minute"]);
  assert.deepEqual([row("routines")?.value, row("routines")?.set, row("later")?.value, row("later")?.set], ["3 saved, of 20 at most", true, "0 waiting, of 10 at most", false]);
  assert.deepEqual([row("hidden-pages")?.value, row("knows")?.link], ["4 pages", generalLinks.privacy]);
  assert.deepEqual([row("key-rail")?.value, row("key-rail")?.set, row("key-ebay")?.value, row("key-ebay")?.where, row("key-xbox")?.value], ["Set", true, "Half set", "It needs both: EBAY_CLIENT_ID and EBAY_CLIENT_SECRET in api/.env on the server.", "Not set"]);
  assert.equal(generalPage({ ...nothing, his: {} }).groups[1].rows[0].value, "One volume for everything he says");
  const where = (facts: GeneralFacts, id: string) => generalPage(facts).groups.flatMap((group) => group.rows).find((one) => one.id === id)?.where;
  const days = { ...nothing, officeDays: ["tue"], later: { waiting: 1, most: 10 } };
  assert.equal(where({ ...days, his: { JARVIS_OFFICE_DAYS: "on", JARVIS_LATER: "on" } }, "office-days"), 'The OFFICE_DAYS line in api/.env on the server. For one day, tell Jarvis "I\'m going in tomorrow" or "I\'m working from home today".');
  assert.equal(where({ ...days, his: {} }, "office-days"), "The OFFICE_DAYS line in api/.env on the server. Telling Jarvis about one day needs JARVIS_OFFICE_DAYS on in jarvis/.env.", "words Jarvis wouldn't take aren't taught while his switch for them is off");
  assert.equal(where(days, "office-days"), "The OFFICE_DAYS line in api/.env on the server.", "and while the hub doesn't know his switches it teaches none");
  assert.deepEqual([where({ ...days, his: { JARVIS_LATER: "on" } }, "later"), where({ ...days, his: {} }, "later"), where(days, "later")], ['Ask Jarvis, like "stop the music in 30 minutes".', "Asking Jarvis for one needs JARVIS_LATER on in jarvis/.env.", "Jarvis sets these when you ask him, with JARVIS_LATER on in jarvis/.env."]);
  const tram = (tramChange: GeneralFacts["tramChange"]) => generalPage({ ...nothing, tramChange }).groups[2].rows[2];
  assert.deepEqual([tram({ minutes: 8, given: false }).value, tram({ minutes: 8, given: false }).set, tram({ minutes: 6, given: true }).value, tram({ minutes: 6, given: true }).set], ["8 minutes (not set)", false, "6 minutes", true], "the hub's usual number is never passed off as one you set");
  assert.deepEqual([generalPage({ ...nothing, officeDays: ["mon"] }).groups[2].rows[0].value, generalPage({ ...nothing, hiddenPages: 0 }).groups[4].rows[0].value, generalPage({ ...nothing, hiddenPages: 1 }).groups[4].rows[0].value], ["Mon", "None", "1 page"]);
  for (const link of rows.map((one) => one.link)) assert.ok(link === null || (Object.values(generalLinks) as string[]).includes(link));
});

test("the tram minutes only show when trams or the timetable have your stops, and pages are only hidden when guest mode can happen", () => {
  assert.equal(tramChangeOf(undefined, undefined, true), null);
  assert.equal(tramChangeOf(undefined, { change: 8, out: null }, false), null, "the timetable on with no stops of yours uses no change time");
  assert.deepEqual(tramChangeOf(undefined, { change: 8, out: { from: "a", to: "b" } }, false), { minutes: 8, given: false });
  assert.deepEqual(tramChangeOf({ change: 6 }, { change: 8, out: null }, true), { minutes: 6, given: true });
  assert.deepEqual([hiddenPagesOf(true, true, 3), hiddenPagesOf(true, false, 3), hiddenPagesOf(false, true, 3), hiddenPagesOf(true, true, 0)], [3, null, null, 0]);
});

test("the walk only counts while the leave nudge is on, and set for later counts only the ones still waiting", () => {
  assert.deepEqual([walkOf(undefined), walkOf({ nudge: false, walk: 12 }), walkOf({ nudge: true, walk: 0 }), walkOf({ nudge: true, walk: 12 })], [null, null, null, 12]);
  assert.equal(laterWaiting([{ kind: "ask", firedAt: null }, { kind: "ask", firedAt: "2026-12-08T10:00:00.000Z" }, { kind: "reminder", firedAt: null }, { kind: "ask", firedAt: null }]), 2, "one that already ran is kept for a day but isn't waiting");
});

test("the rows quote what to say for each volume and for an office day; Jarvis's own tests check he takes every one", () => {
  const said = JSON.stringify(generalPage({ ...nothing, his: { JARVIS_VOLUMES: "on", JARVIS_OFFICE_DAYS: "on" }, officeDays: ["tue"] }));
  for (const words of ["set your volume to 60", "alarm volume 40", "set the reminders volume to 30", "what's your volume", "I'm going in tomorrow", "I'm working from home today"]) assert.ok(said.includes(words), words);
});

test("SETTINGS_GENERAL is off unless on; off, the route is a 404; on, only the phone and the hub's token read it, never in guest mode, and no key or topic is in the answer", async () => {
  assert.ok(!("settingsGeneral" in readConfig(fewest)));
  assert.throws(() => readConfig({ ...fewest, SETTINGS_GENERAL: "yes" }), /SETTINGS_GENERAL \(off or on\)/);
  const off = await buildApp({ logger: false, config: readConfig(fewest) });
  const none = await off.inject({ url: "/settings/general", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, generalOff]);
  assert.ok(!("settingsGeneral" in (await off.inject({ url: "/system/features", headers: hub })).json()));
  await off.close();
  const dir = await mkdtemp(join(tmpdir(), "general-"));
  const routinesFile = join(dir, "routines.json");
  await writeFile(routinesFile, JSON.stringify({ routines: [] }));
  const config = readConfig({ ...fewest, SETTINGS_GENERAL: "on", OFFICE_DAYS: "tue,thu", ROUTINES: "on", STEAM_API_KEY: "steam-key-not-to-be-shown", WALL_PRIVATE_PAGES: "weather" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, config, modes, routinesFile });
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().settingsGeneral, true);
  for (const who of [{ headers: hub }, { cookies: phone }]) {
    const reply = await app.inject({ url: "/settings/general", ...who });
    assert.equal(reply.statusCode, 200);
    assert.equal(reply.headers["cache-control"], "no-store");
    const rows = reply.json().groups.flatMap((group: { rows: { id: string; value: string }[] }) => group.rows);
    const value = (id: string) => rows.find((row: { id: string }) => row.id === id)?.value;
    assert.deepEqual([value("hub-switches"), value("office-days"), value("routines"), value("hidden-pages"), value("key-steam"), value("key-ntfy"), value("key-xbox"), value("voice")], ["The Switches page is switched off", "Tue and Thu", "0 saved, of 20 at most", "1 page", "Set", "Set", "Not set", "Jarvis hasn't told the hub his switches yet"]);
    assert.deepEqual([value("tram-change"), value("later"), value("walk")], ["Not used", "Doing things later is switched off", "Not set"]);
    for (const secret of ["steam-key-not-to-be-shown", "test-topic-not-to-be-shown", fewest.API_TOKEN, fewest.WALL_TOKEN, fewest.JARVIS_API_TOKEN]) assert.ok(!reply.body.includes(secret), secret);
  }
  const his = await app.inject({ url: "/settings/general", headers: jarvis });
  assert.deepEqual([his.statusCode, his.json()], [403, generalReaders], "it holds nothing Jarvis needs, so his token isn't given it");
  assert.equal((await app.inject({ url: "/settings/general", headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } })).statusCode, 401);
  assert.equal((await app.inject({ url: "/settings/general" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches: { JARVIS_WALL: "on", JARVIS_VOLUMES: "on" } } })).statusCode, 200);
  const told = (await app.inject({ url: "/settings/general", cookies: phone })).json();
  assert.equal(told.groups[1].rows[0].value, "Kept by Jarvis, who doesn't tell the hub");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await app.inject({ url: "/settings/general", cookies: phone });
  assert.deepEqual([guest.statusCode, guest.json()], [403, settingsGuest], "office days say when the house is empty, so a guest never sees the page");
  await app.close();
  const both = await buildApp({ logger: false, config: readConfig({ ...fewest, SETTINGS_GENERAL: "on", SETTINGS: "on" }) });
  const counts = (await both.inject({ url: "/settings/general", cookies: phone })).json().groups[0].rows[0];
  assert.match(counts.value, /^\d+ on, \d+ off$/);
  assert.equal(counts.link, generalLinks.switches);
  await both.close();
});

test("the facts are gathered from the real hub: later counts only what's waiting, pages are only counted with modes on, and the tram minutes need a line to count as set", async () => {
  const reminders = createReminders({ store: { load: async () => "missing", save: async () => {} }, later: true, send: async () => {} });
  const at = new Date("2026-12-05T21:00:00.000Z");
  const ask = { text: "Stop the music", at: new Date("2026-12-05T21:30:00.000Z"), repeat: null, urgent: false, kind: "ask" as const, mode: null };
  assert.ok("added" in (await reminders.add(ask, at)));
  assert.ok("added" in (await reminders.add({ ...ask, text: "Wall standby" }, at)));
  assert.ok("added" in (await reminders.add({ ...ask, kind: "reminder" as const, text: "Bins" }, at)));
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, SETTINGS_GENERAL: "on", REMINDERS_LATER: "on", MODES: "off", WALL_PRIVATE_PAGES: "weather" }), reminders });
  const rows = (await app.inject({ url: "/settings/general", headers: hub })).json().groups.flatMap((group: { rows: { id: string; value: string }[] }) => group.rows);
  const value = (id: string) => rows.find((row: { id: string }) => row.id === id)?.value;
  assert.deepEqual([value("later"), value("hidden-pages"), value("tram-change")], ["2 waiting, of 10 at most", "Guest mode needs MODES and WALL on", "Not used"]);
  await app.close();
  const tram = async (more: Record<string, string>) => {
    const one = await buildApp({ logger: false, config: readConfig({ ...fewest, SETTINGS_GENERAL: "on", TRAM_TIMETABLE: "on", ...more }) });
    const row = (await one.inject({ url: "/settings/general", headers: hub })).json().groups[2].rows[2];
    await one.close();
    return [row.id, row.value, row.set];
  };
  assert.deepEqual(await tram({}), ["tram-change", "Not used", false], "the timetable on with no stops of yours uses no change time");
  assert.deepEqual(await tram({ TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" }), ["tram-change", "8 minutes (not set)", false], "the hub's usual 8 is shown as not set");
  assert.deepEqual(await tram({ TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay", TRAMS_CHANGE_MINUTES: "6", LEAVE_WALK_MINUTES: "" }), ["tram-change", "6 minutes", true], "and a line of yours as set");
});

test("the Settings route checks who's asking for itself: the phone's login and the hub's token, and nobody else", async () => {
  const who = { caller: "none" };
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    (request as { caller: string }).caller = who.caller;
  });
  await app.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: createJarvisSwitches(), guest: () => false });
  for (const caller of ["jarvis", "wall", "deckbuilder", "location", "none"]) {
    who.caller = caller;
    const reply = await app.inject({ url: "/settings/general" });
    assert.deepEqual([reply.statusCode, reply.json()], [403, generalReaders], caller);
  }
  for (const caller of ["login", "hub"]) {
    who.caller = caller;
    assert.equal((await app.inject({ url: "/settings/general" })).statusCode, 200, caller);
  }
  await app.close();
});

test("with JARVIS_VOLUMES_SHOWN on and his numbers fresh the three rows show them with how long ago he sent them; a default and quiet mode are said, and old or never-sent ones are never shown as current", () => {
  const on = { JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "on" };
  const known: GeneralVolumes = { state: "known", ageMs: 3 * 60_000 + 59_000, voice: 60, alarm: 37, reminders: 41, quiet: false, defaults: ["alarm"] };
  const sound = (facts: Partial<GeneralFacts>) => generalPage({ ...nothing, ...facts }).groups[1].rows.map((row) => [row.id, row.value, row.set]);
  assert.deepEqual(sound({ his: on, volumes: known }), [["voice", "60, sent 3 minutes ago", true], ["alarm", "37 (his default), sent 3 minutes ago", false], ["reminders", "41, sent 3 minutes ago", true]]);
  assert.deepEqual(sound({ his: on, volumes: { ...known, ageMs: 0, quiet: true, voice: 25, reminders: 20, defaults: ["voice", "alarm"] } }), [["voice", "25 in quiet mode, sent just now", false], ["alarm", "37 (his default), sent just now", false], ["reminders", "20 in quiet mode, sent just now", true]], "quiet mode holds his voice and the reminders down, never the alarm");
  assert.deepEqual([sentAgo(0), sentAgo(59_999), sentAgo(60_000), sentAgo(119_999), sentAgo(15 * 60_000), sentAgo(-5)], ["sent just now", "sent just now", "sent 1 minute ago", "sent 1 minute ago", "sent 15 minutes ago", "sent just now"]);
  assert.deepEqual(sound({ his: on, volumes: { state: "old" } }), [["voice", volumesOld, false], ["alarm", volumesOld, false], ["reminders", volumesOld, false]]);
  assert.deepEqual(sound({ his: on, volumes: { state: "never" } }), [["voice", volumesNever, false], ["alarm", volumesNever, false], ["reminders", volumesNever, false]]);
  const before = generalPage({ ...nothing, his: { JARVIS_VOLUMES: "on" } }).groups[1];
  const notOn: Record<string, string>[] = [{ JARVIS_VOLUMES: "on" }, { JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "off" }, { JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "kokoro" }];
  for (const his of notOn) assert.deepEqual(generalPage({ ...nothing, his, volumes: known }).groups[1], before, "with his switch for it off the rows are word for word what they were, even if the hub still holds numbers");
  assert.deepEqual(before.rows.map((row) => [row.value, row.set]), [["Kept by Jarvis, who doesn't tell the hub", true], ["Kept by Jarvis, who doesn't tell the hub", true], ["Kept by Jarvis, who doesn't tell the hub", true]]);
  assert.deepEqual(sound({ his: on, volumes: null }), before.rows.map((row) => [row.id, row.value, row.set]), "a hub that isn't keeping them says what it always said");
  assert.deepEqual(sound({ his: { JARVIS_VOLUMES: "off", JARVIS_VOLUMES_SHOWN: "on" }, volumes: known }).map((row) => row[1]), ["One volume for everything he says", "One volume for everything he says", "One volume for everything he says"]);
  assert.deepEqual(sound({ his: null, volumes: known }).map((row) => row[1]), ["Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet"], "once his switches have aged out the hub can't know he still means them shown, so numbers it still holds aren't");
  const said = (facts: Partial<GeneralFacts>) => generalPage({ ...nothing, ...facts }).groups[1].rows.map((row) => row.where);
  for (const volumes of [known, { state: "old" } as const, { state: "never" } as const, null]) assert.deepEqual(said({ his: on, volumes }), said({ his: { JARVIS_VOLUMES: "on" } }), "what to say stays as it was in every state");
  for (const ageMs of [0, 60_000, 15 * 60_000]) for (const level of [0, 100]) for (const quiet of [true, false]) for (const defaults of [[], [...soundIds]]) for (const row of generalPage({ ...nothing, his: on, volumes: { state: "known", ageMs, voice: level, alarm: level, reminders: level, quiet, defaults } }).groups[1].rows) assert.ok(row.value.length <= 80 && row.name.length <= 60 && row.where.length <= 200 && /^[a-z][a-z0-9-]{1,39}$/.test(row.id), row.value);
  assert.ok(volumesOld.length <= 80 && volumesNever.length <= 80);
  assert.equal(volumeWords({ ...known, defaults: ["voice", "alarm", "reminders"] }, "voice"), "60 (his default), sent 3 minutes ago");
});

test("at the route: his numbers reach the Settings page only from his own token, only while his switches say to show them, and nowhere else", async () => {
  const levels = { voice: 60, alarm: 37, reminders: 41, quiet: false, defaults: ["alarm"] };
  const post = (app: Awaited<ReturnType<typeof buildApp>>, headers: Record<string, string> | undefined, cookies?: Record<string, string>) => app.inject({ method: "POST", url: "/wall/jarvis/volumes", headers, cookies, payload: { volumes: levels } });
  const off = await buildApp({ logger: false, config: readConfig(fewest) });
  const closed = await post(off, jarvis);
  assert.deepEqual([closed.statusCode, closed.json()], [404, volumesNotTaken], "with SETTINGS_GENERAL off the hub takes nothing, as before");
  await off.close();
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, SETTINGS_GENERAL: "on", SETTINGS: "on" }) });
  const sound = async () => (await app.inject({ url: "/settings/general", cookies: phone })).json().groups[1].rows.map((row: { value: string }) => row.value);
  const tell = (switches: Record<string, string>) => app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches } });
  assert.equal((await tell({ JARVIS_WALL: "on", JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "on" })).statusCode, 200);
  assert.deepEqual(await sound(), [volumesNever, volumesNever, volumesNever]);
  assert.deepEqual([(await post(app, hub)).statusCode, (await post(app, undefined, phone)).statusCode, (await post(app, { authorization: `Bearer ${fewest.WALL_TOKEN}` })).statusCode, (await post(app, undefined)).statusCode, (await post(app, undefined, { wall_token: fewest.WALL_TOKEN })).statusCode], [403, 403, 401, 401, 401], "the hub's token, the phone and the wall can't plant numbers");
  assert.deepEqual(await sound(), [volumesNever, volumesNever, volumesNever]);
  const scrubbed = (value: unknown): unknown => (Array.isArray(value) ? value.map(scrubbed) : typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value).filter(([key]) => !/^(at|ageMs|jarvisAgeMs)$/.test(key)).map(([key, one]) => [key, scrubbed(one)])) : value);
  const others: [string, Record<string, unknown>][] = [
    ["/wall/pages/switches", { headers: jarvis }],
    ["/wall/pages/switches", { headers: hub }],
    ["/wall/pages/how", { headers: jarvis }],
    ["/settings", { headers: jarvis }],
    ["/settings", { cookies: phone }],
    ["/wall/jarvis?after=-1", { headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }],
    ["/system/features", { headers: jarvis }],
  ];
  const readAll = async () =>
    Promise.all(
      others.map(async ([url, who]) => {
        const reply = await app.inject({ url, ...who });
        assert.equal(reply.statusCode, 200, url);
        return scrubbed(reply.json());
      }),
    );
  const earlier = await readAll();
  const taken = await post(app, jarvis);
  assert.deepEqual([taken.statusCode, taken.json()], [200, { count: 3 }], "the answer is a count, not the numbers back");
  assert.deepEqual(await sound(), ["60, sent just now", "37 (his default), sent just now", "41, sent just now"]);
  assert.deepEqual(await readAll(), earlier, "no other read changed by a word: not the wall's switches page, the how page or the Switches page, for any token");
  assert.equal(earlier.length, 7);
  assert.ok(JSON.stringify(earlier[0]).includes("JARVIS_VOLUMES_SHOWN"), "those reads do hold his switches, so the comparison is of real pages");
  for (const [url, who] of [["/settings/general", { headers: jarvis }], ["/settings/general", { headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }], ["/settings/general", { cookies: { wall_token: fewest.WALL_TOKEN } }]] as const) assert.ok([401, 403].includes((await app.inject({ url, ...who })).statusCode), "neither Jarvis's token nor the wall's reads the page that shows them");
  assert.equal((await app.inject({ url: "/wall/jarvis/volumes", headers: jarvis })).statusCode, 404, "and there's no GET to read them back");
  assert.equal((await tell({ JARVIS_WALL: "on", JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "off" })).statusCode, 200);
  assert.deepEqual(await sound(), ["Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub"], "his switch off: the numbers the hub still holds stop being shown at once");
  assert.equal((await tell({ JARVIS_WALL: "on", JARVIS_VOLUMES: "on" })).statusCode, 200);
  assert.deepEqual(await sound(), ["Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub"], "a Jarvis from before the switch existed: as it was");
  await app.close();
});

test("the Settings route hands the page his volumes with their age from its own clock, and says old once they're 15 minutes stale", async () => {
  const clock = { at: 1_000_000 };
  const switches = createJarvisSwitches();
  const volumes = createJarvisVolumes();
  const app = Fastify();
  app.decorateRequest("caller", "login");
  await app.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: switches, jarvisVolumes: volumes, guest: () => false, now: () => clock.at });
  const sound = async () => (await app.inject({ url: "/settings/general" })).json().groups[1].rows.map((row: { value: string }) => row.value);
  const tellSwitches = () => switches.tell({ switches: { JARVIS_VOLUMES: "on", JARVIS_VOLUMES_SHOWN: "on" } }, clock.at);
  tellSwitches();
  volumes.tell({ volumes: { voice: 70, alarm: 40, reminders: 70, quiet: false, defaults: [] } }, clock.at);
  clock.at += 7 * 60_000;
  tellSwitches();
  assert.deepEqual(await sound(), ["70, sent 7 minutes ago", "40, sent 7 minutes ago", "70, sent 7 minutes ago"]);
  clock.at += 8 * 60_000 + 1;
  tellSwitches();
  assert.deepEqual(await sound(), [volumesOld, volumesOld, volumesOld], "his switches still arrive but his volumes stopped: the page says so and shows no number");
  clock.at += 16 * 60_000;
  assert.deepEqual(await sound(), ["Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet"], "Jarvis stopped altogether: as it always said");
  await app.close();
  const without = Fastify();
  without.decorateRequest("caller", "login");
  await without.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: switches, guest: () => false, now: () => clock.at });
  tellSwitches();
  assert.equal((await without.inject({ url: "/settings/general" })).json().groups[1].rows[0].value, "Kept by Jarvis, who doesn't tell the hub");
  await without.close();
});
