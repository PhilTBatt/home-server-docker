import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import Fastify from "fastify";
import { createReminders } from "../reminders/reminders.js";
import { tramAfter } from "../trams/legs.js";
import { connectionsFor } from "../trains/journeys.js";
import { leavePlan } from "../trains/leave.js";
import { createJarvisSwitches } from "../wall/switchboard.js";
import { createJarvisVolumes, volumesNotTaken } from "../wall/jarvis-volumes.js";
import { generalLinks, generalPage, hiddenPagesOf, jarvisFirstWaitMs, jarvisSoon, jarvisTellsEvery, jarvisTellsEveryMs, keyRows, keysOf, laterWaiting, sentAgo, soundIds, trainChangeOf, tramChangeOf, switchesSoon, switchesSoonWhere, volumeWords, volumesNever, volumesOld, volumesSoon, walkOf, type GeneralFacts, type GeneralVolumes } from "./general.js";
import { isPrivate, wallPages } from "../wall/pages.js";
import { alwaysPrivate } from "../wall/tabs.js";
import { hubSettings } from "./registry.js";
import { generalOff, generalReaders, settingsGuest, settingsRoutes } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "on", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic-not-to-be-shown" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const nothing: GeneralFacts = { switches: null, jarvis: null, his: null, volumes: null, officeDays: null, walk: null, trainChange: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} };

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
  assert.deepEqual([value("hub-switches"), value("jarvis-switches"), value("voice"), value("office-days"), value("walk"), value("tram-change"), value("routines"), value("later"), value("hidden-pages"), value("knows"), value("key-rail")], ["The Switches page isn't there", undefined, "Jarvis hasn't told the hub his switches yet", "Not set", "Not set", "Not used", "The hub has no routines", "Doing things later is switched off", "The hub has no wall yet", "Switched off", "Not set"]);
  assert.equal(rows.find((row) => row.id === "tram-change")?.value, "Not used");
  assert.equal(rows.filter((row) => /volume/.test(`${row.name} ${row.value} ${row.where}`)).length >= 3, true, "searching volume finds the three rows even before Jarvis has said anything");
});

test("with things set the rows give the values in plain words, counts and never names, and say where each is changed", () => {
  const page = generalPage({ switches: { on: 62, off: 140 }, jarvis: { on: 30, off: 66 }, his: { JARVIS_OFFICE_DAYS: "on", JARVIS_HUB_ACTIONS: "on" }, volumes: null, officeDays: ["tue", "thu", "sat"], walk: 12, trainChange: 3, tramChange: { minutes: 1, given: true }, routines: { saved: 3, most: 20 }, later: { waiting: 0, most: 10 }, hiddenPages: 4, privacy: true, keys: { rail: "set", ebay: "part" } });
  const rows = page.groups.flatMap((group) => group.rows);
  const row = (id: string) => rows.find((one) => one.id === id);
  assert.deepEqual([row("hub-switches")?.value, row("hub-switches")?.link, row("jarvis-switches")?.value], ["62 on, 140 off", generalLinks.switches, "30 on, 66 off"]);
  assert.deepEqual([row("voice")?.where, row("alarm")?.where, row("reminders")?.where], ['Say "set your volume to 60", or ask "what\'s your volume" to hear it.', 'Say "alarm volume 40", or ask "what\'s your volume" to hear it.', 'Say "set the reminders volume to 30", or ask "what\'s your volume" to hear it.']);
  assert.equal(row("voice")?.value, "Kept by Jarvis, who doesn't tell the hub", "the hub is never told a volume, and the page says so rather than guessing one");
  assert.deepEqual([row("office-days")?.value, row("walk")?.value, row("train-change")?.value, row("tram-change")?.value], ["Tue, Thu and Sat", "12 minutes", "3 minutes", "1 minute"]);
  assert.deepEqual([row("routines")?.value, row("routines")?.set, row("later")?.value, row("later")?.set], ["3 saved, of 20 at most", true, "0 waiting, of 10 at most", false]);
  assert.deepEqual([row("hidden-pages")?.value, row("knows")?.link], ["4 pages", generalLinks.privacy]);
  assert.match(row("hidden-pages")?.where ?? "", /^Change WALL_PRIVATE_PAGES in the hub's settings file on the server\. /);
  assert.deepEqual(["key-rail", "key-xbox"].map((id) => /^(Set )?[A-Z_]+/.exec(row(id)?.where ?? "")?.[1]), [undefined, "Set "], "only one that isn't set is asked for");
  assert.deepEqual([row("key-rail")?.value, row("key-rail")?.set, row("key-ebay")?.value, row("key-ebay")?.where, row("key-xbox")?.value], ["Set", true, "Half set", "It needs both: EBAY_CLIENT_ID and EBAY_CLIENT_SECRET in the hub's settings file on the server.", "Not set"]);
  assert.equal(generalPage({ ...nothing, his: {} }).groups[1].rows[0].value, "Kept by Jarvis, who doesn't tell the hub");
  const where = (facts: GeneralFacts, id: string) => generalPage(facts).groups.flatMap((group) => group.rows).find((one) => one.id === id)?.where;
  const days = { ...nothing, officeDays: ["tue"], later: { waiting: 1, most: 10 } };
  assert.equal(where({ ...days, his: { JARVIS_OFFICE_DAYS: "on", JARVIS_HUB_ACTIONS: "on" } }, "office-days"), 'Change OFFICE_DAYS in the hub\'s settings file on the server. For one day, tell Jarvis "I\'m going in tomorrow" or "I\'m working from home today".');
  assert.equal(where({ ...days, his: {} }, "office-days"), "Change OFFICE_DAYS in the hub's settings file on the server. To tell Jarvis about one day, turn on his switch for it (JARVIS_OFFICE_DAYS) in his settings file, then restart him.", "words Jarvis wouldn't take aren't taught while his switch for them is off");
  assert.equal(where(days, "office-days"), "Change OFFICE_DAYS in the hub's settings file on the server.", "and while the hub doesn't know his switches it teaches none");
  assert.deepEqual([where({ ...days, his: { JARVIS_HUB_ACTIONS: "on" } }, "later"), where({ ...days, his: {} }, "later"), where(days, "later")], ['Ask Jarvis, like "stop the music in 30 minutes".', "To ask Jarvis for one, turn on his switch for doing things on the hub (JARVIS_HUB_ACTIONS) in his settings file on the server, then restart him.", "Jarvis sets these when you ask him, while his switch for doing things on the hub (JARVIS_HUB_ACTIONS) is on."]);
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
  assert.deepEqual([walkOf(undefined, false), walkOf({ nudge: false, walk: 12 }, false), walkOf({ nudge: true, walk: 0 }, false), walkOf({ nudge: true, walk: 12 }, true), walkOf({ nudge: true, walk: 12 }, false)], [null, null, null, 12, 12]);
  assert.deepEqual([walkOf(undefined, true), walkOf({ nudge: false, walk: 0 }, true)], ["unused", "unused"], "a line that's there but doesn't count is said to be not used, never not set");
  assert.deepEqual([trainChangeOf(true, { walk: 3 }), trainChangeOf(false, { walk: 3 }), trainChangeOf(true, undefined), trainChangeOf(false, undefined)], [3, null, null, null], "the change between trains only counts with trains on and a change station");
  assert.equal(laterWaiting([{ kind: "ask", firedAt: null }, { kind: "ask", firedAt: "2026-12-08T10:00:00.000Z" }, { kind: "reminder", firedAt: null }, { kind: "ask", firedAt: null }]), 2, "one that already ran is kept for a day but isn't waiting");
});

test("the rows quote what to say for each volume and for an office day; Jarvis's own tests check he takes every one", () => {
  const said = JSON.stringify(generalPage({ ...nothing, his: { JARVIS_OFFICE_DAYS: "on" }, officeDays: ["tue"] }));
  for (const words of ["set your volume to 60", "alarm volume 40", "set the reminders volume to 30", "what's your volume", "I'm going in tomorrow", "I'm working from home today"]) assert.ok(said.includes(words), words);
});

test("the Settings page is built in: only the phone and the hub's token read it, never in guest mode, and no key or topic is in the answer; without it the route is a 404", async () => {
  for (const left of ["on", "off", "yes"]) assert.equal(readConfig({ ...fewest, SETTINGS_GENERAL: left }).settingsGeneral?.on, true, left);
  const off = await buildApp({ logger: false, config: { ...readConfig(fewest), settingsGeneral: undefined } });
  const none = await off.inject({ url: "/settings/general", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, generalOff]);
  assert.ok(!("settingsGeneral" in (await off.inject({ url: "/system/features", headers: hub })).json()));
  await off.close();
  const dir = await mkdtemp(join(tmpdir(), "general-"));
  const routinesFile = join(dir, "routines.json");
  await writeFile(routinesFile, JSON.stringify({ routines: [] }));
  const config = readConfig({ ...fewest, OFFICE_DAYS: "tue,thu", STEAM_API_KEY: "steam-key-not-to-be-shown", WALL_PRIVATE_PAGES: "weather" });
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
    assert.match(value("hub-switches") ?? "", /^\d+ on, \d+ off$/);
    assert.deepEqual([value("office-days"), value("routines"), value("hidden-pages"), value("key-steam"), value("key-ntfy"), value("key-xbox"), value("voice")], ["Tue and Thu", "0 saved, of 20 at most", `${wallPages.filter((page) => isPrivate(["weather", "roadmap", "model", ...alwaysPrivate], page.id)).length} pages`, "Set", "Set", "Not set", "Waiting for Jarvis to send his switches"]);
    assert.deepEqual([value("tram-change"), value("later"), value("walk")], ["Not used", "Doing things later is switched off", "Not set"]);
    for (const secret of ["steam-key-not-to-be-shown", "test-topic-not-to-be-shown", fewest.API_TOKEN, fewest.WALL_TOKEN, fewest.JARVIS_API_TOKEN]) assert.ok(!reply.body.includes(secret), secret);
  }
  const his = await app.inject({ url: "/settings/general", headers: jarvis });
  assert.deepEqual([his.statusCode, his.json()], [403, generalReaders], "it holds nothing Jarvis needs, so his token isn't given it");
  assert.equal((await app.inject({ url: "/settings/general", headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } })).statusCode, 401);
  assert.equal((await app.inject({ url: "/settings/general" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches: { JARVIS_WALL: "on" } } })).statusCode, 200);
  const told = (await app.inject({ url: "/settings/general", cookies: phone })).json();
  assert.equal(told.groups[1].rows[0].value, "Kept by Jarvis, who doesn't tell the hub");
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const guest = await app.inject({ url: "/settings/general", cookies: phone });
  assert.deepEqual([guest.statusCode, guest.json()], [403, settingsGuest], "office days say when the house is empty, so a guest never sees the page");
  await app.close();
  const both = await buildApp({ logger: false, config: readConfig(fewest) });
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
  const read = readConfig({ ...fewest, REMINDERS_LATER: "on", WALL_PRIVATE_PAGES: "weather" });
  const app = await buildApp({ logger: false, config: { ...read, features: { ...read.features, modes: false } }, reminders });
  const rows = (await app.inject({ url: "/settings/general", headers: hub })).json().groups.flatMap((group: { rows: { id: string; value: string }[] }) => group.rows);
  const value = (id: string) => rows.find((row: { id: string }) => row.id === id)?.value;
  assert.deepEqual([value("later"), value("hidden-pages"), value("tram-change")], ["2 waiting, of 10 at most", "The hub has no wall yet", "Not used"]);
  await app.close();
  const tram = async (more: Record<string, string>) => {
    const one = await buildApp({ logger: false, config: readConfig({ ...fewest, TRAM_TIMETABLE: "on", ...more }) });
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
  await app.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, trainChange: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: createJarvisSwitches(), guest: () => false });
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
  const on = { JARVIS_VOLUMES_SHOWN: "on" };
  const known: GeneralVolumes = { state: "known", ageMs: 3 * 60_000 + 59_000, voice: 60, alarm: 37, reminders: 41, quiet: false, defaults: ["alarm"] };
  const sound = (facts: Partial<GeneralFacts>) => generalPage({ ...nothing, ...facts }).groups[1].rows.map((row) => [row.id, row.value, row.set]);
  assert.deepEqual(sound({ his: on, volumes: known }), [["voice", "60, sent 3 minutes ago", true], ["alarm", "37 (his default), sent 3 minutes ago", false], ["reminders", "41, sent 3 minutes ago", true]]);
  assert.deepEqual(sound({ his: on, volumes: { ...known, ageMs: 0, quiet: true, voice: 25, reminders: 20, defaults: ["voice", "alarm"] } }), [["voice", "25 in quiet mode, sent just now", false], ["alarm", "37 (his default), sent just now", false], ["reminders", "20 in quiet mode, sent just now", true]], "quiet mode holds his voice and the reminders down, never the alarm");
  assert.deepEqual([sentAgo(0), sentAgo(59_999), sentAgo(60_000), sentAgo(119_999), sentAgo(15 * 60_000), sentAgo(-5)], ["sent just now", "sent just now", "sent 1 minute ago", "sent 1 minute ago", "sent 15 minutes ago", "sent just now"]);
  assert.deepEqual(sound({ his: on, volumes: { state: "old" } }), [["voice", volumesOld, false], ["alarm", volumesOld, false], ["reminders", volumesOld, false]]);
  assert.deepEqual(sound({ his: on, volumes: { state: "never" } }), [["voice", volumesNever, false], ["alarm", volumesNever, false], ["reminders", volumesNever, false]]);
  const before = generalPage({ ...nothing, his: { JARVIS_WALL: "on" } }).groups[1];
  const notOn: Record<string, string>[] = [{ JARVIS_WALL: "on" }, { JARVIS_VOLUMES_SHOWN: "off" }, { JARVIS_VOLUMES_SHOWN: "kokoro" }];
  for (const his of notOn) assert.deepEqual(generalPage({ ...nothing, his, volumes: known }).groups[1], before, "with his switch for it off the rows are word for word what they were, even if the hub still holds numbers");
  assert.deepEqual(before.rows.map((row) => [row.value, row.set]), [["Kept by Jarvis, who doesn't tell the hub", true], ["Kept by Jarvis, who doesn't tell the hub", true], ["Kept by Jarvis, who doesn't tell the hub", true]]);
  assert.deepEqual(sound({ his: on, volumes: null }), before.rows.map((row) => [row.id, row.value, row.set]), "a hub that isn't keeping them says what it always said");
  assert.deepEqual(sound({ his: null, volumes: known }).map((row) => row[1]), ["Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet", "Jarvis hasn't told the hub his switches yet"], "once his switches have aged out the hub can't know he still means them shown, so numbers it still holds aren't");
  const said = (facts: Partial<GeneralFacts>) => generalPage({ ...nothing, ...facts }).groups[1].rows.map((row) => row.where);
  for (const volumes of [known, { state: "old" } as const, { state: "never" } as const, null]) assert.deepEqual(said({ his: on, volumes }), said({ his: { JARVIS_WALL: "on" } }), "what to say stays as it was in every state");
  for (const ageMs of [0, 60_000, 15 * 60_000]) for (const level of [0, 100]) for (const quiet of [true, false]) for (const defaults of [[], [...soundIds]]) for (const row of generalPage({ ...nothing, his: on, volumes: { state: "known", ageMs, voice: level, alarm: level, reminders: level, quiet, defaults } }).groups[1].rows) assert.ok(row.value.length <= 80 && row.name.length <= 60 && row.where.length <= 200 && /^[a-z][a-z0-9-]{1,39}$/.test(row.id), row.value);
  assert.ok(volumesOld.length <= 80 && volumesNever.length <= 80);
  assert.equal(volumeWords({ ...known, defaults: ["voice", "alarm", "reminders"] }, "voice"), "60 (his default), sent 3 minutes ago");
});

test("at the route: his numbers reach the Settings page only from his own token, only while his switches say to show them, and nowhere else", async () => {
  const levels = { voice: 60, alarm: 37, reminders: 41, quiet: false, defaults: ["alarm"] };
  const post = (app: Awaited<ReturnType<typeof buildApp>>, headers: Record<string, string> | undefined, cookies?: Record<string, string>) => app.inject({ method: "POST", url: "/wall/jarvis/volumes", headers, cookies, payload: { volumes: levels } });
  const off = await buildApp({ logger: false, config: { ...readConfig(fewest), settingsGeneral: undefined } });
  const closed = await post(off, jarvis);
  assert.deepEqual([closed.statusCode, closed.json()], [404, volumesNotTaken], "without the page the hub takes nothing");
  await off.close();
  const app = await buildApp({ logger: false, config: readConfig(fewest) });
  const sound = async () => (await app.inject({ url: "/settings/general", cookies: phone })).json().groups[1].rows.map((row: { value: string }) => row.value);
  const tell = (switches: Record<string, string>) => app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: jarvis, payload: { switches } });
  assert.equal((await tell({ JARVIS_WALL: "on", JARVIS_VOLUMES_SHOWN: "on" })).statusCode, 200);
  assert.deepEqual(await sound(), [volumesSoon, volumesSoon, volumesSoon]);
  assert.deepEqual([(await post(app, hub)).statusCode, (await post(app, undefined, phone)).statusCode, (await post(app, { authorization: `Bearer ${fewest.WALL_TOKEN}` })).statusCode, (await post(app, undefined)).statusCode, (await post(app, undefined, { wall_token: fewest.WALL_TOKEN })).statusCode], [403, 403, 401, 401, 401], "the hub's token, the phone and the wall can't plant numbers");
  assert.deepEqual(await sound(), [volumesSoon, volumesSoon, volumesSoon]);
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
  assert.equal((await tell({ JARVIS_WALL: "on", JARVIS_VOLUMES_SHOWN: "off" })).statusCode, 200);
  assert.deepEqual(await sound(), ["Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub"], "his switch off: the numbers the hub still holds stop being shown at once");
  assert.equal((await tell({ JARVIS_WALL: "on" })).statusCode, 200);
  assert.deepEqual(await sound(), ["Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub", "Kept by Jarvis, who doesn't tell the hub"], "a Jarvis from before the switch existed: as it was");
  await app.close();
});

test("the Settings route hands the page his volumes with their age from its own clock, and says old once they're 15 minutes stale", async () => {
  const clock = { at: 1_000_000 };
  const switches = createJarvisSwitches();
  const volumes = createJarvisVolumes();
  const app = Fastify();
  app.decorateRequest("caller", "login");
  await app.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, trainChange: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: switches, jarvisVolumes: volumes, guest: () => false, now: () => clock.at });
  const sound = async () => (await app.inject({ url: "/settings/general" })).json().groups[1].rows.map((row: { value: string }) => row.value);
  const tellSwitches = () => switches.tell({ switches: { JARVIS_VOLUMES_SHOWN: "on" } }, clock.at);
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
  await without.register(settingsRoutes, { prefix: "/settings", general: async () => ({ officeDays: null, walk: null, trainChange: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: readConfig(fewest).features, jarvisSwitches: switches, guest: () => false, now: () => clock.at });
  tellSwitches();
  assert.equal((await without.inject({ url: "/settings/general" })).json().groups[1].rows[0].value, "Kept by Jarvis, who doesn't tell the hub");
  await without.close();
});

test("Your day has the three walks, each with a plain name, minutes or not set, and no place: home to the station, the change between trains only when there is one, and train to tram", () => {
  const day = (facts: Partial<GeneralFacts>) => generalPage({ ...nothing, ...facts }).groups[2].rows.map((row) => [row.id, row.name, row.value, row.set]);
  assert.deepEqual(day({ walk: 12, trainChange: 3, tramChange: { minutes: 6, given: true } }).slice(1), [["walk", "the walk from home to the station", "12 minutes", true], ["train-change", "the change between trains", "3 minutes", true], ["tram-change", "from the train to the tram", "6 minutes", true]]);
  assert.deepEqual(day({}).slice(1), [["walk", "the walk from home to the station", "Not set", false], ["tram-change", "from the train to the tram", "Not used", false]], "with no change station there's no row for changing trains at all");
  assert.deepEqual(day({ walk: "unused", trainChange: 1, tramChange: { minutes: 8, given: false } }).slice(1), [["walk", "the walk from home to the station", "Not used", false], ["train-change", "the change between trains", "1 minute", true], ["tram-change", "from the train to the tram", "8 minutes (not set)", false]]);
  const where = (facts: Partial<GeneralFacts>, id: string) => generalPage({ ...nothing, ...facts }).groups[2].rows.find((row) => row.id === id)?.where;
  assert.deepEqual([where({}, "walk"), where({ walk: "unused" }, "walk"), where({ walk: 12 }, "walk")], ["Set LEAVE_WALK_MINUTES in the hub's settings file on the server, and LEAVE_TRAIN beside it.", "LEAVE_WALK_MINUTES is set, but it only counts with LEAVE_TRAIN set beside it, in the hub's settings file on the server.", "Change LEAVE_WALK_MINUTES in the hub's settings file on the server. The hub says leave this long before your train is expected to go, plus any LEAVE_SPARE_MINUTES."]);
  assert.equal(where({ trainChange: 3 }, "train-change"), "TRAINS_CHANGE_MINUTES in the hub's settings file, or TRAINS_HOME_CHANGE_MINUTES if set for the way home. Counted from the board's expected time in to the next train leaving; shorter shows as tight.");
  assert.deepEqual([where({ tramChange: { minutes: 6, given: true } }, "tram-change"), where({ tramChange: { minutes: 8, given: false } }, "tram-change"), where({}, "tram-change")], ["Change TRAMS_CHANGE_MINUTES in the hub's settings file. Counted from when the board expects the train in, not from when you're off it, so allow for a slow arrival as well as the walk.", "The hub's usual number. For your own, set TRAMS_CHANGE_MINUTES in its settings file: it counts from when the board expects the train in, so cover a slow arrival and the walk.", "Set TRAMS_CHANGE_MINUTES in the hub's settings file on the server, once TRAMS or TRAM_TIMETABLE is on with your stops."]);
  const walks: GeneralFacts["walk"][] = [null, "unused", 1, 60];
  for (const walk of walks) for (const trainChange of [null, 1, 30]) for (const tramChange of [null, { minutes: 30, given: true }, { minutes: 8, given: false }]) for (const row of generalPage({ ...nothing, walk, trainChange, tramChange }).groups[2].rows) assert.ok(/^[a-z][a-z0-9-]{1,39}$/.test(row.id) && row.name.length <= 60 && row.value.length <= 80 && row.where.length > 10 && row.where.length <= 200 && row.link === null && !row.where.includes('"'), `${row.id}: ${row.where.length}`);
  assert.equal(generalPage({ ...nothing, walk: 12, trainChange: 3, tramChange: { minutes: 6, given: true } }).groups[2].rows.filter((row) => /walk/.test(`${row.name} ${row.where}`)).length >= 2, true, "searching walk finds the home walk and the tram row");
});

test("each walk's hint says how the hub really counts it: from the board's expected times, with nothing added for a slow arrival", () => {
  const tram = (leaves: string) => ({ leaves, inMinutes: 0, destination: "Example Quay", platform: null, status: "due" as const, carriages: null });
  const trams = { from: "Example Square", to: "Example Quay", trams: ["08:15", "08:17", "08:18", "08:25"].map(tram), message: null, updated: null, stale: false };
  const caught = tramAfter("08:10", trams, 8, 8 * 60);
  assert.deepEqual([caught?.leaves, caught?.catch, caught?.tight], ["08:18", 8, false], "the tram minutes run from the train's expected time in to the tram leaving, so the 08:17 is seven minutes after an 08:10 arrival and doesn't count");
  assert.deepEqual([tramAfter("08:10", { ...trams, trams: [tram("08:17")] }, 8, 8 * 60)?.tight, tramAfter("08:12", trams, 8, 8 * 60)?.leaves], [true, "08:25"], "and a train the board expects two minutes later moves the tram on: nothing is allowed for it stopping slowly");
  const first = { leaves: "07:30", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "08:00", arrivesExpected: "08:02", platform: null };
  const second = (leaves: string, arrives: string) => ({ leaves, expected: "On time", platform: null, destination: null, arrives, arrivesExpected: "On time", cancelled: false, bus: false, reason: null });
  const found = connectionsFor(first, [second("08:04", "08:25"), second("08:05", "08:30")], 3, 7 * 60 + 40);
  assert.deepEqual([found.best?.leaves, found.best?.change, found.tight?.leaves, found.tight?.change], ["08:05", 3, "08:04", 2], "the change between trains runs from the first train's expected time in (08:02, not the timetable's 08:00) to the next one leaving, and under your minutes is tight");
  assert.deepEqual(leavePlan({ due: "07:14", expected: "07:20", platform: null, cancelled: false }, { walk: 12, spare: 5 }), { leaveAt: 7 * 60 + 3, lastCall: 7 * 60 + 8, departs: 7 * 60 + 20 }, "the walk home to the station is counted back from when the train is expected to go, with the spare minutes on top");
});

const commute = { TRAINS: "on", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/", TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "mon,wed", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45" };
const changing = { TRAINS_CHANGE_AT: "CCC", TRAINS_CHANGE_MINUTES: "3", RAIL_ARRIVALS_KEY: "test-arrivals-key", TRAINS_ARRIVALS_URL: "https://api1.raildata.org.uk/test-arrivals/GetArrBoardWithDetails", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/GetDepartureBoard" };
const leaving = { LEAVE_NUDGE: "on", LEAVE_TRAIN: "07:14", LEAVE_WALK_MINUTES: "12", LEAVE_SPARE_MINUTES: "5" };
const tramStops = { TRAM_TIMETABLE: "on", TRAMS_FROM: "Example Square", TRAMS_TO: "Example Quay" };
const planning = { TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", TRAIN_JOURNEYS: "on", LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Far End+4" };

test("at the route the three walks come from the real settings, each from its own line: set, not set, not used, and the train change only with trains on and a change station", async () => {
  const day = async (more: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...fewest, ...more }) });
    const reply = await app.inject({ url: "/settings/general", headers: hub });
    await app.close();
    assert.equal(reply.statusCode, 200);
    return (reply.json().groups[2].rows as { id: string; value: string; set: boolean }[]).slice(1).map((row) => [row.id, row.value, row.set]);
  };
  assert.deepEqual(await day({ ...commute, ...changing, ...leaving, ...tramStops, TRAMS_CHANGE_MINUTES: "6" }), [["walk", "12 minutes", true], ["train-change", "3 minutes", true], ["tram-change", "6 minutes", true]], "three different numbers, each on its own row");
  assert.deepEqual(await day({ ...commute, ...changing, ...leaving, ...tramStops }), [["walk", "12 minutes", true], ["train-change", "3 minutes", true], ["tram-change", "8 minutes (not set)", false]], "the hub's usual 8 for the tram is never passed off as a line of yours, whatever the other two are");
  assert.deepEqual(await day({ ...commute, ...leaving }), [["walk", "12 minutes", true], ["tram-change", "Not used", false]], "trains with no change station: no row for changing trains");
  assert.deepEqual(await day({ ...changing, TRAIN_ALERTS: "off", LEAVE_WALK_MINUTES: "12", TRAMS_CHANGE_MINUTES: "6" }), [["walk", "Not used", false], ["tram-change", "Not used", false]], "lines that are there but whose features are off: the walk is said to be not used, and the change between trains isn't shown");
  assert.deepEqual(await day({ ...commute, ...changing }), [["walk", "Not set", false], ["train-change", "3 minutes", true], ["tram-change", "Not used", false]], "no leave nudge and no line: not set");
  assert.deepEqual(await day({ ...commute, LEAVE_WALK_MINUTES: "12", LEAVE_SPARE_MINUTES: "5" }), [["walk", "Not used", false], ["tram-change", "Not used", false]], "the walk with no LEAVE_TRAIN, so there's no leave nudge to use it");
});

test("no station, stop or place's name is ever on the Settings page, and the walk from the tram stop to work isn't shown: only minutes and set or not", async () => {
  const env = { ...fewest, ...commute, ...changing, ...leaving, ...tramStops, TRAMS_CHANGE_MINUTES: "6", ...planning };
  const config = readConfig(env);
  assert.deepEqual([config.trains.from, config.trains.to, config.trains.journey?.at, config.tramTimetable?.out?.from, config.tramTimetable?.out?.to, config.leavePlan?.places.map((place) => [place.name, place.stop, place.walk])], ["AAA", "BBB", "CCC", "Example Square", "Example Quay", [["Work", "Far End", 4]]], "the names are really in the hub's settings");
  const app = await buildApp({ logger: false, config });
  const reply = await app.inject({ url: "/settings/general", cookies: phone });
  await app.close();
  assert.equal(reply.statusCode, 200);
  assert.deepEqual((reply.json().groups[2].rows as { id: string; value: string }[]).map((row) => [row.id, row.value]), [["office-days", "Not set"], ["walk", "12 minutes"], ["train-change", "3 minutes"], ["tram-change", "6 minutes"]]);
  for (const name of ["AAA", "BBB", "CCC", "Example", "Square", "Quay", "Work", "Far End", "07:14", "test-rail-key", "test-arrivals-key", "raildata"]) assert.ok(!reply.body.includes(name), name);
  assert.doesNotMatch(reply.body, /\b[45] minutes?\b/, "neither the spare minutes nor the walk from the tram stop to work has a row");
  const source = readFileSync(new URL("../../../src/modules/settings/general.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\.from\b|\.to\b|\.at\b|\.stop\b|places|station:|stop:/, "general.ts is never handed a station, a stop or a place to begin with");
});

test("for the first 6 minutes after the hub starts, what Jarvis hasn't sent yet is said to be on its way, on the Settings page and the Switches page; after that, and without a start time, the words are as before", async () => {
  const clock = { at: 5_000_000 };
  const started = clock.at;
  const switches = createJarvisSwitches();
  const volumes = createJarvisVolumes();
  const config = readConfig({ ...fewest, SETTINGS: "on" });
  const build = async (startedAt: number | undefined) => {
    const app = Fastify();
    app.decorateRequest("caller", "login");
    await app.register(settingsRoutes, { prefix: "/settings", seen: config.settings?.seen, general: async () => ({ officeDays: null, walk: null, trainChange: null, tramChange: null, routines: null, later: null, hiddenPages: null, privacy: false, keys: {} }), features: config.features, jarvisSwitches: switches, jarvisVolumes: volumes, guest: () => false, now: () => clock.at, ...(startedAt === undefined ? {} : { startedAt }) });
    return app;
  };
  const app = await build(started);
  const plain = await build(undefined);
  type Row = { id: string; value: string; where: string; set: boolean };
  const rows = async (from: typeof app): Promise<Row[]> => (await from.inject({ url: "/settings/general" })).json().groups.flatMap((group: { rows: Row[] }) => group.rows);
  const row = async (from: typeof app, id: string) => (await rows(from)).find((one) => one.id === id);
  const page = async (from: typeof app) => (await from.inject({ url: "/settings" })).json();
  const before = "Jarvis hasn't told the hub his switches yet";
  assert.deepEqual(await row(app, "jarvis-switches"), { id: "jarvis-switches", name: "Jarvis's switches", value: switchesSoon, set: false, where: switchesSoonWhere, link: null });
  assert.deepEqual([(await row(app, "voice"))?.value, (await row(app, "voice"))?.where, (await row(app, "alarm"))?.value, (await row(app, "reminders"))?.value], ["Waiting for Jarvis to send his switches", switchesSoonWhere, "Waiting for Jarvis to send his switches", "Waiting for Jarvis to send his switches"]);
  assert.deepEqual([(await page(app)).jarvis, (await page(app)).jarvisSoon], [null, true]);
  assert.deepEqual([(await row(plain, "jarvis-switches"))?.value, (await row(plain, "voice"))?.value, "jarvisSoon" in (await page(plain))], [before, before, false], "a hub that isn't told when it started says what it always said");
  clock.at = started + jarvisFirstWaitMs;
  assert.equal((await row(app, "jarvis-switches"))?.value, switchesSoon, "still inside the wait at its last millisecond");
  switches.tell({ switches: { JARVIS_VOLUMES_SHOWN: "on" } }, clock.at);
  assert.deepEqual([(await row(app, "voice"))?.value, (await row(app, "voice"))?.set, (await row(plain, "voice"))?.value], [volumesSoon, false, volumesNever], "his switches are in but his volumes aren't yet");
  assert.equal("jarvisSoon" in (await page(app)), false, "once his switches are in, the Switches page isn't told to wait");
  clock.at = started + jarvisFirstWaitMs + 1;
  assert.equal((await row(app, "voice"))?.value, volumesNever, "past the wait, volumes that never came are said to be not known");
  clock.at += 16 * 60_000;
  assert.deepEqual([(await row(app, "jarvis-switches"))?.value, (await row(app, "jarvis-switches"))?.where, (await row(app, "voice"))?.value, "jarvisSoon" in (await page(app))], [before, "He does when he's running, while his switch for reading the hub (JARVIS_HUB_TOOLS) is on.", before, false], "past the wait with nothing from him, the words are as before");
  assert.deepEqual([jarvisSoon(undefined, 5), jarvisSoon(10, 9), jarvisSoon(10, 10), jarvisSoon(10, 10 + jarvisFirstWaitMs), jarvisSoon(10, 11 + jarvisFirstWaitMs)], [false, false, true, true, false]);
  const his = readFileSync(new URL("../../../../jarvis/src/switches.ts", import.meta.url), "utf8");
  assert.ok(his.includes(`export const switchesEveryMs = ${jarvisTellsEveryMs / 60_000} * 60_000;`), "Jarvis sends his switches as often as the hub's wait assumes");
  assert.equal(jarvisFirstWaitMs, jarvisTellsEveryMs + 60_000);
  assert.equal(jarvisTellsEvery, "every few minutes");
  assert.ok(volumesSoon.length <= 80 && switchesSoon.length <= 80 && volumesSoon.includes(jarvisTellsEvery) && switchesSoonWhere.includes(jarvisTellsEvery));
  assert.match(switchesSoonWhere, /while his switch for reading the hub \(JARVIS_HUB_TOOLS\) is on\.$/, "called what he'd call it, with its name after");
  for (const words of [volumesSoon, switchesSoon, switchesSoonWhere]) assert.doesNotMatch(words, /\d/, "no number, so the Settings page's walks stay the only minutes on it");
  await app.close();
  await plain.close();
});
