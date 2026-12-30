import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reminder } from "../reminders/reminders.js";
import type { DoctorReport } from "../system/doctor.js";
import { catchUpDoctorMs } from "../catchup/catchup.js";
import { alertsItem, backupItem, buildPicture, dealsItem, deviceWord, musicNextMost, keptPicture, minutesUntil, mostTimers, partOfDay, phaseOf, reminderItem, serverItem, sourceMs, timersOf, trainItem, trainOf, type WallItem, type WallPicture, type WallSources } from "./picture.js";

const morning = new Date("2026-11-30T07:02:00Z");
const alerts = { days: ["mon", "wed"], start: 420, end: 510, reminder: 405 };

function reminder(fields: Partial<Reminder>): Reminder {
  return { id: "0123456789abcdef", text: "Stretch", kind: "reminder", mode: null, first: "2026-11-30T07:00:00Z", at: "2026-11-30T07:22:00Z", repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-30T06:52:00Z", ...fields };
}

const report = (states: DoctorReport["checks"][number]["state"][], overall: DoctorReport["state"] = "ok"): DoctorReport => ({ state: overall, summary: "", checkedAt: morning.toISOString(), checks: states.map((state, i) => ({ name: `Check ${i}`, state, detail: "", next: null })) });

test("the part of the day follows London's clock", () => {
  assert.deepEqual([60, 300, 659, 720, 1079, 1080].map(partOfDay), ["night", "morning", "morning", "afternoon", "afternoon", "evening"]);
});

test("bedtime mode is bedtime, the train window on its days is morning, and everything else is daytime", () => {
  assert.equal(phaseOf("bedtime", alerts, morning), "bedtime");
  assert.equal(phaseOf("normal", alerts, morning), "morning");
  assert.equal(phaseOf(null, alerts, morning), "morning");
  assert.equal(phaseOf("normal", alerts, new Date("2026-11-30T06:44:00Z")), "daytime");
  assert.equal(phaseOf("normal", alerts, new Date("2026-11-30T06:45:00Z")), "morning");
  assert.equal(phaseOf("normal", alerts, new Date("2026-11-30T08:30:00Z")), "daytime");
  assert.equal(phaseOf("normal", alerts, new Date("2026-12-01T07:02:00Z")), "daytime", "a Tuesday isn't one of the days");
  assert.equal(phaseOf("normal", null, morning), "daytime");
  assert.equal(phaseOf("normal", { ...alerts, days: [] }, morning), "daytime");
  assert.equal(phaseOf("normal", alerts, new Date("2026-06-01T06:02:00Z")), "morning", "summer time is London's, an hour ahead");
});

test("a bank holiday's morning is daytime on the wall, unless office days say he's going in", async () => {
  const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
  const phase = async (now: string, officeDay?: () => boolean) => (await buildPicture({ ...sources, ...(officeDay === undefined ? {} : { officeDay }) }, { speaking: "wobble", trainAlerts: alerts }, new Date(now))).phase;
  assert.deepEqual([await phase("2026-12-28T07:02:00Z"), await phase("2027-01-04T07:02:00Z"), await phase("2026-12-28T07:02:00Z", () => true), await phase("2026-12-28T07:02:00Z", () => false)], ["daytime", "morning", "morning", "daytime"]);
});

test("the server counts the checks that are on, and names the worst", () => {
  assert.deepEqual(serverItem(report(["ok", "ok", "off"])), { key: "server", label: "Server", value: "2/2", note: "all good", colour: "mint", needs: false });
  assert.deepEqual(serverItem(report(["ok", "warn", "ok"], "warn")), { key: "server", label: "Server", value: "2/3", note: "check 1 needs a look", colour: "yellow", needs: false });
  assert.deepEqual(serverItem(report(["warn", "problem"], "problem")), { key: "server", label: "Server", value: "0/2", note: "check 1 needs a look", colour: "warm", needs: true });
});

test("the backup says when it last ran, or that it failed or never ran", () => {
  assert.deepEqual(backupItem({ lastRun: null, lastSuccess: null }, morning), { key: "backup", label: "Backup", value: "never", note: "not run yet", colour: "grey", needs: false });
  assert.deepEqual(backupItem({ lastRun: { time: "2026-11-30T03:00:00Z", problem: null }, lastSuccess: null }, morning), { key: "backup", label: "Backup", value: "03:00", note: "today", colour: "blue", needs: false });
  assert.equal(backupItem({ lastRun: { time: "2026-11-29T23:30:00Z", problem: null }, lastSuccess: null }, morning).note, "last night");
  assert.equal(backupItem({ lastRun: { time: "2026-11-26T03:00:00Z", problem: null }, lastSuccess: null }, morning).note, "Thursday");
  assert.deepEqual(backupItem({ lastRun: { time: "2026-11-30T03:00:00Z", problem: "restic exited 1" }, lastSuccess: null }, morning), { key: "backup", label: "Backup", value: "failed", note: "restic exited 1", colour: "warm", needs: true });
  assert.equal(backupItem({ lastRun: { time: "not a time", problem: null }, lastSuccess: null }, morning).value, "?");
});

test("a backup from more than a week ago says how many days, never a weekday that sounds like this week", () => {
  const note = (time: string) => backupItem({ lastRun: { time, problem: null }, lastSuccess: time }, morning).note;
  assert.equal(note("2026-11-25T03:00:00Z"), "Wednesday");
  assert.equal(note("2026-11-16T03:00:00Z"), "14 days ago");
});

test("with BACKUP_EXPECTED on, no backup or none for the days allowed is amber, and a fresh one is as before", () => {
  assert.deepEqual(backupItem({ lastRun: null, lastSuccess: null }, morning, 2), { key: "backup", label: "Backup", value: "never", note: "none yet", colour: "yellow", needs: false });
  assert.deepEqual(backupItem({ lastRun: { time: "2026-11-26T03:00:00Z", problem: null }, lastSuccess: null }, morning, 2), { key: "backup", label: "Backup", value: "03:00", note: "Thursday, none since", colour: "yellow", needs: false });
  assert.deepEqual(backupItem({ lastRun: { time: "2026-11-30T03:00:00Z", problem: null }, lastSuccess: null }, morning, 2), backupItem({ lastRun: { time: "2026-11-30T03:00:00Z", problem: null }, lastSuccess: null }, morning));
  assert.equal(backupItem({ lastRun: { time: "2026-11-26T03:00:00Z", problem: null }, lastSuccess: null }, morning).colour, "blue", "off: an old backup stays blue");
  assert.equal(backupItem({ lastRun: { time: "2026-11-30T03:00:00Z", problem: "restic exited 1" }, lastSuccess: null }, morning, 2).colour, "warm", "a failed run is still warm and needs a look");
});

test("the picture passes BACKUP_STALE_DAYS to the backup item", async () => {
  const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
  const on = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, backupStaleDays: 2 }, morning);
  assert.equal(on.items.find((item) => item.key === "backup")?.colour, "yellow");
  assert.ok(!("backupStaleDays" in on), "the setting itself isn't sent to the wall");
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning);
  assert.equal(off.items.find((item) => item.key === "backup")?.colour, "grey");
});

test("alerts count, and the first one's words are cut short", () => {
  assert.deepEqual(alertsItem([]), { key: "alerts", label: "Alerts", value: "0", note: "nothing waiting", colour: "grey", needs: false });
  const item = alertsItem([{ code: "disk-low", message: "Disk is nearly full: only 3 GB free of 120 GB, so clear some space" }, { code: "memory-low", message: "x" }]);
  assert.equal(item.value, "2");
  assert.equal(item.needs, true);
  assert.ok(item.note.length <= 40);
  assert.ok(item.note.endsWith("…"));
});

test("deals are a count of today's alerts, never a listing", () => {
  assert.deepEqual(dealsItem(0), { key: "deals", label: "Deals", value: "0", note: "nothing today", colour: "yellow", needs: false });
  assert.deepEqual(dealsItem(2), { key: "deals", label: "Deals", value: "2 new", note: "today", colour: "yellow", needs: false });
});

test("minutes until a train go round midnight the short way", () => {
  assert.equal(minutesUntil("07:14", morning), 12);
  assert.equal(minutesUntil("06:58", morning), -4);
  assert.equal(minutesUntil("00:10", new Date("2026-11-30T23:50:00Z")), 20);
  assert.equal(minutesUntil("23:50", new Date("2026-12-01T00:10:00Z")), -20);
  assert.equal(minutesUntil("soon", morning), null);
});

test("the next train is read from a board or from journeys", () => {
  const board = { from: "AAA", to: "Bbb Town", departures: [{ due: "07:14", expected: "On time", platform: "2", cancelled: false, reason: null, destination: null }], buses: 0, messages: [] };
  assert.deepEqual(trainOf(board, morning), { leaves: "07:14", expected: "On time", platform: "2", to: "Bbb Town", cancelled: false, late: false, inMinutes: 12 });
  const journeys = { from: "AAA", via: "CCC", to: "Bbb Town", walk: 3, journeys: [{ leaves: "07:14", expected: "07:20", platform: null, cancelled: false }], messages: [] };
  assert.deepEqual(trainOf(journeys, morning), { leaves: "07:14", expected: "07:20", platform: null, to: "Bbb Town", cancelled: false, late: true, inMinutes: 18 });
  const cancelled = { ...board, departures: [{ ...board.departures[0], expected: "Cancelled", cancelled: true }] };
  assert.deepEqual(trainOf(cancelled, morning)?.inMinutes, null);
  assert.equal(trainOf({ ...board, departures: [] }, morning), null);
  assert.equal(trainOf("nope", morning), null);
  assert.equal(trainOf({ departures: [{ due: 7 }] }, morning), null);
});

test("the train's orbit item says how it's running", () => {
  assert.deepEqual(trainItem(null), { key: "train", label: "Next train", value: "none", note: "nothing on the board", colour: "grey", needs: false });
  const train = { leaves: "07:14", expected: "On time", platform: "2", to: "B", cancelled: false, late: false, inMinutes: 12 };
  assert.deepEqual(trainItem(train), { key: "train", label: "Next train", value: "07:14", note: "on time · plat 2", colour: "accent", needs: false });
  assert.equal(trainItem({ ...train, expected: "07:20", late: true, platform: null }).note, "expected 07:20");
  assert.equal(trainItem({ ...train, expected: "Cancelled", cancelled: true, late: true }).colour, "warm");
  assert.equal(trainItem({ ...train, expected: "Delayed", late: true }).note, "delayed · plat 2");
});

test("timers are the next few reminders in the coming day, with when each started", () => {
  const list = [
    reminder({ text: "Later", at: "2026-11-30T09:00:00Z" }),
    reminder({ text: "Stretch" }),
    reminder({ text: "Mode", kind: "mode", mode: "bedtime" }),
    reminder({ text: "Gone", at: "2026-11-30T07:00:00Z" }),
    reminder({ text: "Snoozed", at: null, snoozedTo: "2026-11-30T07:10:00Z", firedAt: "2026-11-30T07:00:00Z" }),
    reminder({ text: "Next week", at: "2026-12-07T07:00:00Z" }),
    reminder({ text: "Tonight", at: "2026-11-30T20:00:00Z" }),
  ];
  assert.deepEqual(timersOf(list, morning), [
    { text: "Snoozed", due: "2026-11-30T07:10:00Z", from: "2026-11-30T07:00:00Z" },
    { text: "Stretch", due: "2026-11-30T07:22:00Z", from: "2026-11-30T06:52:00Z" },
    { text: "Later", due: "2026-11-30T09:00:00Z", from: "2026-11-30T06:52:00Z" },
  ]);
  assert.equal(mostTimers, 3);
});

test("the reminder item counts down in minutes inside the hour, and gives the time after", () => {
  assert.deepEqual(reminderItem([], morning), { key: "reminder", label: "Reminder", value: "none", note: "nothing coming up", colour: "grey", needs: false });
  assert.deepEqual(reminderItem([{ text: "Stretch", due: "2026-11-30T07:22:00Z", from: "" }], morning), { key: "reminder", label: "Reminder", value: "20m", note: "Stretch", colour: "yellow", needs: false });
  assert.equal(reminderItem([{ text: "Later", due: "2026-11-30T09:00:00Z", from: "" }], morning).value, "09:00");
});

const everything: WallSources = {
  mode: () => ({ mode: "normal", since: "2026-11-30T06:00:00Z", until: null, by: "phone", held: 0 }),
  doctor: async () => report(["ok", "ok"]),
  problems: async () => [],
  backup: async () => ({ lastRun: { time: "2026-11-30T03:00:00Z", problem: null }, lastSuccess: null }),
  trains: async () => ({ from: "AAA", to: "B", departures: [{ due: "07:14", expected: "On time", platform: "2", cancelled: false, reason: null, destination: null }], buses: 0, messages: [] }),
  reminders: () => [reminder({})],
  deals: () => ({ alertsToday: 2 }),
  playing: async () => ({ active: true, playing: true, item: { kind: "track", name: "A Song", by: ["One", "Two"], album: null, uri: "spotify:track:x", durationMs: 1 }, progressMs: 0, device: null, shuffle: null, repeat: null, context: null }),
};

test("the picture puts every part on in a fixed order, with the phase, the mode and the train", async () => {
  const picture = await buildPicture(everything, { speaking: "string", trainAlerts: alerts }, morning);
  assert.deepEqual(picture.items.map((item) => item.key), ["server", "train", "backup", "deals", "reminder", "alerts", "music"]);
  assert.deepEqual({ ...picture, items: [] }, {
    at: morning.toISOString(),
    clock: "07:02",
    day: "Monday morning",
    phase: "morning",
    mode: "normal",
    modeUntil: null,
    speaking: "string",
    remote: false,
    wand: false,
    weatherTop: "off",
    standby: null,
    notes: null,
    music: null,
    items: [],
    train: { leaves: "07:14", expected: "On time", platform: "2", to: "B", cancelled: false, late: false, inMinutes: 12 },
    timers: [{ text: "Stretch", due: "2026-11-30T07:22:00Z", from: "2026-11-30T06:52:00Z" }],
    playing: { title: "A Song", by: "One, Two" },
    morning: null,
    retry: true,
    preact: true,
    devicesR9: true,
    gamesR9: true,
  } satisfies WallPicture);
});

test("a wall page left open from before these were built in still reads retry, preact, devicesR9 and gamesR9 from the picture, always true, so it never drops to its old plain look", async () => {
  for (const sources of [everything, { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) }] as WallSources[]) {
    const { retry, preact, devicesR9, gamesR9 } = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning);
    assert.deepEqual([retry, preact, devicesR9, gamesR9], [true, true, true, true]);
  }
});

test("parts that are switched off are left out, and music only shows while it plays", async () => {
  const picture = await buildPicture({ problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), playing: async () => ({ active: true, playing: false, item: null, progressMs: null, device: null, shuffle: null, repeat: null, context: null }) }, { speaking: "wobble", trainAlerts: null }, morning);
  assert.deepEqual(picture.items.map((item) => item.key), ["backup", "alerts"]);
  assert.deepEqual([picture.mode, picture.phase, picture.train, picture.timers, picture.playing], [null, "daytime", null, [], null]);
});

test("a part that fails or is slow shows as couldn't check, and the rest still come", async () => {
  const picture = await buildPicture({ ...everything, doctor: async () => Promise.reject(new Error("down")), trains: () => new Promise(() => {}), playing: async () => Promise.reject(new Error("not signed in")) }, { speaking: "wobble", trainAlerts: alerts, waitMs: 30 }, morning);
  const byKey = Object.fromEntries(picture.items.map((item) => [item.key, item]));
  assert.deepEqual([byKey.server.value, byKey.server.note, byKey.train.value], ["?", "couldn't check", "?"]);
  assert.equal(picture.train, null);
  assert.equal(picture.playing, null);
  assert.equal(byKey.backup.value, "03:00");
});

test("a kept picture is made once for a while, and again after", async () => {
  let made = 0;
  const clock = { at: 0 };
  const picture = keptPicture(async () => ({ made: ++made }) as unknown as WallPicture, 1000, () => clock.at);
  await picture();
  await picture();
  assert.equal(made, 1);
  clock.at = 1000;
  await picture();
  assert.equal(made, 2);
});

test("a card's words are cut by whole characters, so an emoji at the edge is there or gone and never half", () => {
  for (let before = 0; before < 110; before++) {
    const note = alertsItem([{ message: `${"a".repeat(before)}\u{1F389}${"b".repeat(120)}` } as never]).note;
    assert.equal(note, note.toWellFormed(), `${before}`);
    assert.ok(note.endsWith("…"));
  }
});

test("a kept picture is dropped the moment the mode changes, so a second screen never gets the words from before guest mode", async () => {
  const mode = { now: "normal" as string | null };
  const picture = keptPicture(async () => ({ mode: mode.now }) as unknown as WallPicture, 20_000, () => 0, () => mode.now);
  assert.equal((await picture()).mode, "normal");
  mode.now = "guest";
  assert.equal((await picture()).mode, "guest");
  assert.equal(await picture(), await picture(), "and the new one is kept as usual");
  mode.now = "normal";
  assert.equal((await picture()).mode, "normal");
});

test("a picture that failed isn't kept", async () => {
  let made = 0;
  const picture = keptPicture(async () => {
    made++;
    throw new Error("no");
  }, 1000, () => 0);
  await assert.rejects(picture());
  await assert.rejects(picture());
  assert.equal(made, 2);
});

test("the picture tells the wall's page whether the TV remote's pointer is on, off unless WALL_REMOTE says on", async () => {
  const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
  assert.equal((await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning)).remote, false);
  assert.equal((await buildPicture(sources, { speaking: "wobble", remote: true, trainAlerts: null }, morning)).remote, true);
  assert.equal((await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning)).wand, false, "the wand is off unless the hub says it's on");
  assert.equal((await buildPicture(sources, { speaking: "wobble", wand: true, trainAlerts: null }, morning)).wand, true);
  assert.equal((await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning)).weatherTop, "off", "the weather along the top is off unless WALL_WEATHER_TOP says calm or on");
  for (const weatherTop of ["calm", "on"] as const) assert.equal((await buildPicture(sources, { speaking: "wobble", weatherTop, trainAlerts: null }, morning)).weatherTop, weatherTop);
  assert.equal((await buildPicture(sources, { speaking: "wobble", standby: 20, trainAlerts: null }, morning)).standby, 20, "the minutes before the wall rests come through, and no setting means none");
  assert.deepEqual((await buildPicture({ ...sources, notes: async () => ({ count: 3, days: ["2026-11-27", null, "2026-11-28"] }) }, { speaking: "wobble", trainAlerts: null }, morning)).notes, { count: 3, days: ["2026-11-27", null, "2026-11-28"] });
  assert.equal((await buildPicture({ ...sources, notes: async () => Promise.reject(new Error("Couldn't read the brain inbox")) }, { speaking: "wobble", trainAlerts: null }, morning)).notes, null, "an inbox that can't be read shows no fireflies, and nothing else is lost");
});

test("the picture carries the morning's phase, its time and any snooze, and nothing else of it, or null with the morning off", async () => {
  const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
  assert.equal((await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning)).morning, null);
  const seen: Date[] = [];
  const waking = await buildPicture({ ...sources, morning: (now) => (seen.push(now), { phase: "snoozed", day: "2026-11-30", at: "06:45", speakSlot: null, upAt: null, by: "voice", snoozedUntil: "2026-11-30T07:05:00.000Z" }) }, { speaking: "wobble", trainAlerts: null }, morning);
  assert.deepEqual(waking.morning, { phase: "snoozed", at: "06:45", snoozedUntil: "2026-11-30T07:05:00.000Z" });
  assert.deepEqual(seen, [morning]);
});

test("with WALL_MUSIC, a song playing brings its progress, length, the kind of device it's on and up to three songs next, never the device's name", async () => {
  const song = (name: string) => ({ kind: "track" as const, name, by: ["A Band"], album: null, uri: "spotify:track:x", durationMs: 200_000 });
  let asked = 0;
  const sources: WallSources = {
    problems: async () => [],
    backup: async () => ({ lastRun: null, lastSuccess: null }),
    playing: async () => ({ active: true, playing: true, item: song("Now"), progressMs: 92_000, device: { id: "d1", name: "Phil's PC", type: "Computer", active: true, volumePercent: 50, supportsVolume: true, restricted: false, privateSession: false }, shuffle: null, repeat: null, context: null }),
    queue: async () => (asked++, { next: [song("One"), song("Two"), song("Three"), song("Four")] }),
  };
  const picture = await buildPicture(sources, { speaking: "wobble", music: true, trainAlerts: null }, morning);
  assert.deepEqual(picture.music, { progressMs: 92_000, durationMs: 200_000, device: "a computer", next: [{ title: "One", by: "A Band" }, { title: "Two", by: "A Band" }, { title: "Three", by: "A Band" }] });
  assert.equal(musicNextMost, 3);
  assert.ok(!JSON.stringify(picture).includes("Phil"), "the device is a kind, never its name");
  assert.equal((await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, morning)).music, null, "WALL_MUSIC off");
  assert.equal(asked, 1, "the queue is only asked for with WALL_MUSIC on");
  const paused = await buildPicture({ ...sources, playing: async () => ({ ...(await sources.playing?.()), playing: false }) as Awaited<ReturnType<NonNullable<WallSources["playing"]>>> }, { speaking: "wobble", music: true, trainAlerts: null }, morning);
  assert.deepEqual([paused.music, asked], [null, 1], "paused: no music look, and the queue isn't asked");
  const noQueue = await buildPicture({ ...sources, queue: async () => Promise.reject(new Error("Spotify said 429")) }, { speaking: "wobble", music: true, trainAlerts: null }, morning);
  assert.deepEqual(noQueue.music?.next, [], "the queue failing loses only what's next");
});

test("a device's kind is said in plain words, and any kind Spotify adds later is just a device", () => {
  assert.deepEqual([deviceWord("Computer"), deviceWord("Smartphone"), deviceWord("Speaker"), deviceWord("TV"), deviceWord("Something new"), deviceWord(null)], ["a computer", "a phone", "a speaker", "a TV", "a device", null]);
});

test("the mode's look joins the picture only with WALL_MODE_LOOKS on and a mode to read, and the picture is otherwise as before", async () => {
  const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
  const bedtime = { ...sources, mode: () => ({ mode: "bedtime" as const, since: "2026-11-30T00:00:00.000Z", until: null, by: "schedule" as const, held: 4 }), sessions: () => [{ name: "hub", state: "waiting" as const, since: "", lastSeen: "" }] };
  const before = await buildPicture(bedtime, { speaking: "wobble", trainAlerts: null }, morning);
  assert.ok(!("modeLooks" in before));
  const looked = await buildPicture(bedtime, { speaking: "wobble", trainAlerts: null, modeLooks: true }, morning);
  assert.deepEqual(looked.modeLooks, { held: 4, sessions: null });
  const { modeLooks, ...rest } = looked;
  assert.deepEqual(rest, before, "nothing else in the picture changes");
  assert.ok(!("modeLooks" in (await buildPicture(sources, { speaking: "wobble", trainAlerts: null, modeLooks: true }, morning))), "with no mode to read, no look");
  assert.deepEqual((await buildPicture({ ...bedtime, mode: () => ({ ...bedtime.mode(), mode: "coding" as const }) }, { speaking: "wobble", trainAlerts: null, modeLooks: true }, morning)).modeLooks, { held: 4, sessions: { working: 0, waiting: 1 } });
});

test("with WALL_BIG_TIMER the picture says so with bigTimer true, and without it the key isn't there at all, so the picture is as before", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: null }, morning);
  assert.equal("bigTimer" in off, false);
  assert.equal("bigTimer" in (await buildPicture(everything, { speaking: "wobble", bigTimer: false, trainAlerts: null }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", bigTimer: true, trainAlerts: null }, morning);
  assert.equal(on.bigTimer, true);
  assert.deepEqual({ ...on, bigTimer: undefined }, { ...off, bigTimer: undefined }, "with no timer set, nothing else changes");
  assert.ok(on.timers.length > 0);
  for (const timer of [...on.timers, ...off.timers]) assert.deepEqual(Object.keys(timer), ["text", "due", "from"], "no oneOff, on or off: nothing reads it");
});

test("with the big timer on, a reminder Jarvis set as a timer carries timer true, and an ordinary one has no timer key", async () => {
  const list = [
    reminder({ text: "Pasta", at: "2026-11-30T07:10:00Z", createdAt: "2026-11-30T07:00:00Z", timer: true }),
    reminder({ text: "Stretch", at: "2026-11-30T07:12:00Z" }),
  ];
  assert.deepEqual(timersOf(list, morning, true), [
    { text: "Pasta", due: "2026-11-30T07:10:00Z", from: "2026-11-30T07:00:00Z", timer: true },
    { text: "Stretch", due: "2026-11-30T07:12:00Z", from: "2026-11-30T06:52:00Z" },
  ]);
  assert.deepEqual(timersOf(list, morning).map((timer) => Object.keys(timer)), [["text", "due", "from"], ["text", "due", "from"]], "off, as before, flag or not");
  const on = await buildPicture({ ...everything, reminders: () => list }, { speaking: "wobble", bigTimer: true, trainAlerts: null }, morning);
  assert.deepEqual(Object.keys(on.timers[0] ?? {}), ["text", "due", "from", "timer"], "the wall's big countdown is drawn from these four keys");
  assert.equal(on.timers[0]?.timer, true);
  assert.equal("timer" in (on.timers[1] ?? {}), false);
});

test("with MUSIC_BARS the picture says so with musicBars true, and without it the key isn't there at all", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: null }, morning);
  assert.equal("musicBars" in off, false);
  assert.equal("musicBars" in (await buildPicture(everything, { speaking: "wobble", musicBars: false, trainAlerts: null }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", musicBars: true, trainAlerts: null }, morning);
  assert.equal(on.musicBars, true);
  assert.deepEqual({ ...on, musicBars: undefined }, { ...off, musicBars: undefined });
});

test("with JARVIS_DRIVES the picture says so with jarvisDrives true, so the wall knows to ask, and without it the key isn't there at all", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: null }, morning);
  assert.equal("jarvisDrives" in off, false);
  assert.equal("jarvisDrives" in (await buildPicture(everything, { speaking: "wobble", jarvisDrives: false, trainAlerts: null }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", jarvisDrives: true, trainAlerts: null }, morning);
  assert.equal(on.jarvisDrives, true);
  assert.deepEqual({ ...on, jarvisDrives: undefined }, { ...off, jarvisDrives: undefined });
});

test("with WALL_CAST the picture says cast true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts }, morning);
  assert.equal("cast" in off, false);
  assert.equal("cast" in (await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, cast: false }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, cast: true }, morning);
  assert.equal(on.cast, true);
  assert.deepEqual({ ...on, cast: undefined }, { ...off, cast: undefined }, "nothing else changes");
});

test("the picture says which look the wall has only while it's the new one", async () => {
  const old = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts }, morning);
  assert.equal("look" in old, false);
  const now = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, look: "new" }, morning);
  assert.equal(now.look, "new");
  assert.deepEqual({ ...now, look: undefined }, { ...old, look: undefined }, "nothing else changes");
});

test("with the extra surfaces the picture says so with surfaces true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts }, morning);
  assert.equal("surfaces" in off, false);
  assert.equal("surfaces" in (await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, surfaces: false }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, surfaces: true }, morning);
  assert.equal(on.surfaces, true);
  assert.deepEqual({ ...on, surfaces: undefined }, { ...off, surfaces: undefined }, "nothing else changes");
  assert.equal(typeof on.clock, "string");
  assert.equal(typeof on.day, "string");
  assert.ok(["morning", "daytime", "bedtime"].includes(on.phase));
  for (const item of on.items) assert.deepEqual(Object.keys(item), ["key", "label", "value", "note", "colour", "needs"], "the card surface reads these from each item");
  assert.ok(on.train !== null);
  assert.deepEqual(Object.keys(on.train), ["leaves", "expected", "platform", "to", "cancelled", "late", "inMinutes"], "and these from the train");
  for (const timer of on.timers) assert.deepEqual(Object.keys(timer), ["text", "due", "from"], "and these from each timer");
});

test("with HANDS the picture says so with hands true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts }, morning);
  assert.equal("hands" in off, false);
  assert.equal("hands" in (await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, hands: false }, morning)), false);
  const on = await buildPicture(everything, { speaking: "wobble", trainAlerts: alerts, hands: true }, morning);
  assert.equal(on.hands, true);
  assert.deepEqual({ ...on, hands: undefined, at: undefined }, { ...off, hands: undefined, at: undefined });
});

test("in guest mode the picture carries no reminder text: the orbit's reminder note is empty and only timers marked timer keep their label", async () => {
  const list = [
    reminder({ text: "Pasta", at: "2026-11-30T07:10:00Z", createdAt: "2026-11-30T07:00:00Z", timer: true }),
    reminder({ text: "Call the bank", at: "2026-11-30T07:05:00Z" }),
    reminder({ text: "Stretch", at: "2026-11-30T07:12:00Z" }),
  ];
  const guest = { ...everything, reminders: () => list, mode: () => ({ mode: "guest" as const, since: "2026-11-30T06:00:00Z", until: null, by: "phone" as const, held: 0 }) };
  const on = await buildPicture(guest, { speaking: "wobble", bigTimer: true, trainAlerts: null }, morning);
  assert.deepEqual(on.timers.map((timer) => [timer.text, timer.timer === true]), [["", false], ["Pasta", true], ["", false]]);
  assert.deepEqual(on.timers.map((timer) => timer.due), ["2026-11-30T07:05:00Z", "2026-11-30T07:10:00Z", "2026-11-30T07:12:00Z"], "the times stay, for the countdown ring");
  const item = on.items.find((one) => one.key === "reminder");
  assert.equal(item?.note, "");
  assert.equal(item?.value, "3m");
  const off = await buildPicture(guest, { speaking: "wobble", trainAlerts: null }, morning);
  assert.deepEqual(off.timers.map((timer) => timer.text), ["", "", ""], "without the big countdown no label is shown to guests, so none is sent");
  for (const picture of [on, off]) {
    const words = JSON.stringify(picture);
    assert.equal(words.includes("Call the bank"), false);
    assert.equal(words.includes("Stretch"), false);
  }
  const normal = await buildPicture({ ...guest, mode: () => ({ ...guest.mode(), mode: "normal" as const }) }, { speaking: "wobble", bigTimer: true, trainAlerts: null }, morning);
  assert.deepEqual(normal.timers.map((timer) => timer.text), ["Call the bank", "Pasta", "Stretch"]);
  assert.equal(normal.items.find((one) => one.key === "reminder")?.note, "Call the bank");
});

test("in guest mode the picture has nothing about his trains, and the board isn't even asked", async () => {
  let asked = 0;
  const trains = async () => {
    asked += 1;
    return everything.trains?.() ?? null;
  };
  const mode = (name: "guest" | "normal") => () => ({ mode: name, since: "2026-11-30T06:00:00Z", until: null, by: "phone" as const, held: 0 });
  const usual = await buildPicture({ ...everything, trains, mode: mode("normal") }, { speaking: "wobble", trainAlerts: null }, morning);
  assert.ok(usual.train !== null && usual.items.some((one) => one.key === "train"));
  const guest = await buildPicture({ ...everything, trains, mode: mode("guest") }, { speaking: "wobble", trainAlerts: null }, morning);
  assert.equal(asked, 1);
  assert.equal(guest.train, null);
  assert.ok(!guest.items.some((one) => one.key === "train") && !JSON.stringify(guest).includes("07:14"));
});

test("the backup's last night is the London day before, on the 25-hour day and after the 23-hour one", () => {
  const note = (time: string, now: string) => backupItem({ lastRun: { time, problem: null }, lastSuccess: null }, new Date(now)).note;
  assert.equal(note("2026-10-24T03:00:00Z", "2026-10-25T23:30:00Z"), "last night");
  assert.equal(note("2027-03-28T03:00:00Z", "2027-03-28T23:30:00Z"), "last night");
  assert.equal(note("2027-03-27T04:00:00Z", "2027-03-28T23:30:00Z"), "Saturday");
});

test("in the whole app the server card's checks are given less time than the card has, so one that hangs is named on it instead of the card saying couldn't check", async (t) => {
  const { buildApp } = await import("../../app.js");
  const { readConfig } = await import("../../config.js");
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "REMINDERS", "MODES"];
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  const app = await buildApp({ logger: false, config: readConfig(env), doctor: { downloads: async () => [], library: async () => ({ films: 1, shows: 1 }) as never } });
  const waits: unknown[] = [];
  const real = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", ((run: () => void, ms?: number, ...rest: unknown[]) => (waits.push(ms), real(run, ms, ...rest))) as typeof setTimeout);
  const card = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${env.WALL_TOKEN}` } })).json().items.find((item: WallItem) => item.key === "server");
  assert.match(card.value, /^\d+\/\d+$/);
  assert.ok(waits.filter((ms) => ms === catchUpDoctorMs).length >= 2, `downloads and the library: ${waits}`);
  assert.ok(catchUpDoctorMs < sourceMs);
  await app.close();
});

test("in the whole app the kept picture follows the mode, so a screen that asks just after guest mode starts gets guest mode's picture", async () => {
  const { buildApp } = await import("../../app.js");
  const { readConfig } = await import("../../config.js");
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "REMINDERS"];
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", MODES: "on", ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  const mode = { now: "normal" };
  const modes = { view: () => ({ mode: mode.now, since: "2026-12-18T08:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as import("../modes/modes.js").Modes;
  const app = await buildApp({ logger: false, config: readConfig(env), modes });
  const read = async () => (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${env.WALL_TOKEN}` } })).json().mode;
  assert.equal(await read(), "normal");
  mode.now = "guest";
  assert.equal(await read(), "guest");
  await app.close();
});
