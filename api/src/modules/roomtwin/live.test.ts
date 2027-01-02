import assert from "node:assert/strict";
import { test } from "node:test";
import type { Facts } from "../printer/view.js";
import type { DoctorReport } from "../system/doctor.js";
import { askedAgain, createRoomLive, doctorLatelyMs, playingLatelyMs, printerLook, remembered, said, serverLook, skyLook, tvLook, tvSeenMs, wallLatelyMs, type LiveSources, type TvSeen } from "./live.js";

const now = Date.parse("2026-12-29T18:00:00.000Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const tv = (on: boolean | null, seen: number | null = 0, paired = true): TvSeen => ({ paired, on, onSeenAt: seen === null ? null : ago(seen) });
const song = (name = "Example Song", by = ["Example Band"], playing = true) => ({ active: true, playing, item: { kind: "track" as const, name, by, album: null, uri: "x", durationMs: null }, progressMs: null, device: null, shuffle: null, repeat: null, context: null });
const report = (state: DoctorReport["state"], checkedAt = ago(0)): DoctorReport => ({ state, summary: "", checkedAt, checks: [{ name: "Disk", state: "ok", detail: "", next: null }, { name: "Backup", state, detail: "", next: null }] });
const printing = (state: string, more: object = {}, power: unknown = null) => ({ waiting: [], plate: null, power, link: { live: true, phase: "live", problem: null, trust: null, mode: { watch: { state: "ok", why: null } }, printer: { state, word: state[0].toUpperCase() + state.slice(1), percent: 42, doneClock: null, errors: [], name: "Secret print", ...more } } }) as unknown as Facts;
const away = (problem: string | null, power: unknown = null) => ({ waiting: [], plate: null, power, link: { live: false, phase: "waiting", problem, trust: null, mode: { watch: { state: "unknown", why: null } }, printer: { state: "printing", percent: 42, errors: [] } } }) as unknown as Facts;
const part = (colour: string, at: number) => Number.parseInt(colour.slice(1 + at * 2, 3 + at * 2), 16);

test("the sky goes from navy with stars at night, through orange low down at sunset, to blue in the day, with no jumps", () => {
  const [night, dusk, day] = [skyLook(-40), skyLook(-1), skyLook(50)];
  assert.deepEqual([night.light, night.stars, night.words], [0, true, "Night"]);
  assert.deepEqual([day.light, day.stars, day.words], [1, false, "Daylight"]);
  assert.ok(part(night.top, 2) > part(night.top, 0) && part(night.top, 2) < 0x40, "navy");
  assert.ok(part(dusk.bottom, 0) > part(dusk.bottom, 2) + 80 && part(dusk.top, 2) > part(dusk.top, 0), "orange low, blue up");
  assert.ok(part(day.top, 2) > 0xc0 && part(day.top, 2) > part(day.top, 0), "blue");
  assert.deepEqual([skyLook(-12.1).stars, skyLook(-12).stars, skyLook(-5).words, skyLook(3).words], [true, false, "Twilight", "Low sun"]);
  let last = skyLook(-90);
  for (let alt = -90; alt <= 90; alt += 0.5) {
    const look = skyLook(alt);
    assert.ok(look.light >= last.light && look.light <= 1);
    for (const at of [0, 1, 2]) for (const where of ["top", "bottom"] as const) assert.ok(/^#[0-9a-f]{6}$/.test(look[where]) && Math.abs(part(look[where], at) - part(last[where], at)) <= 14, `${alt} ${look[where]}`);
    last = look;
  }
});

test("cloud makes the sky greyer and dimmer and hides the stars, and weather nobody knows changes nothing", () => {
  const spread = (colour: string) => Math.max(part(colour, 0), part(colour, 1), part(colour, 2)) - Math.min(part(colour, 0), part(colour, 1), part(colour, 2));
  const [clear, partly, rain] = [skyLook(30, "clear"), skyLook(30, "partly"), skyLook(30, "rain")];
  assert.ok(spread(rain.top) < spread(partly.top) && spread(partly.top) < spread(clear.top));
  assert.ok(rain.light < clear.light);
  assert.equal(skyLook(-30, "cloudy").stars, false);
  assert.equal(skyLook(-30, "partly").stars, true);
  assert.deepEqual([clear.words, partly.words, rain.words], ["Daylight, clear", "Daylight, some cloud", "Daylight, raining"]);
  assert.deepEqual(skyLook(30, "unknown"), skyLook(30));
});

test("a TV is on or off only by what it said itself lately, a paired TV goes before the projector, and one that isn't paired says nothing", () => {
  const state = (tvs: TvSeen[], projector?: TvSeen) => tvLook({ tvs: () => tvs, ...(projector === undefined ? {} : { projector: () => projector }) }, now)?.state ?? null;
  assert.deepEqual([state([tv(true)]), state([tv(false)]), state([tv(null)]), state([tv(true, null)])], ["on", "off", "unknown", "unknown"]);
  assert.deepEqual([state([tv(true, tvSeenMs)]), state([tv(true, tvSeenMs + 1)]), state([tv(false, tvSeenMs + 1)])], ["on", "unknown", "unknown"]);
  assert.deepEqual([state([tv(false), tv(true)]), state([tv(false), tv(null)]), state([tv(false), tv(true, 0, false)])], ["on", "unknown", "off"]);
  assert.deepEqual([state([]), state([tv(true, 0, false)]), state([], tv(true)), state([tv(false)], tv(true)), state([], tv(true, 0, false))], [null, null, "on", "off", null]);
});

test("the TV's title is the wall's page only while a screen has asked for its picture lately, with what's playing under it", () => {
  const wall = (drawnAt: number | null, title = "Your day") => ({ wall: () => ({ title, drawnAt }) });
  const heard = (value = song(), at = now) => ({ playing: () => ({ value, at }) });
  assert.deepEqual(tvLook({ ...wall(now - wallLatelyMs), ...heard() }, now), { state: "unknown", title: "Your day", under: "Example Song · Example Band" });
  assert.deepEqual(tvLook({ tvs: () => [tv(true)], ...wall(now - wallLatelyMs - 1), ...heard() }, now), { state: "on", title: "", under: "" });
  assert.deepEqual(tvLook({ ...wall(null), ...heard() }, now), { state: "unknown", title: "", under: "" });
  assert.equal(tvLook({ ...wall(now), ...heard(song("x", [], false)) }, now)?.under, "", "paused");
  assert.equal(tvLook({ ...wall(now), ...heard(song(), now - playingLatelyMs - 1) }, now)?.under, "", "heard too long ago");
  assert.equal(tvLook({ ...wall(now), playing: () => null }, now)?.under, "");
  assert.equal(tvLook({ ...wall(now), ...heard(song("Only a name", [])) }, now)?.under, "Only a name");
  const long = tvLook({ ...wall(now, "t".repeat(90)), ...heard(song(`\u202eSong\u200b\n${"a".repeat(90)}`)) }, now);
  assert.deepEqual([long?.title.length, long?.under.length, long?.under.slice(0, 6)], [40, 40, "Song a"]);
});

test("words are cleaned and cut by whole characters", () => {
  assert.equal(said("a\u202e\u200bb\n c", 60), "ab c");
  assert.equal(said(`${"a".repeat(38)}\u{1f389}\u{1f389}`, 40), `${"a".repeat(38)}…`);
});

test("the server goes by the doctor's last report while it's fresh, and by the alerts when it isn't", async () => {
  const look = (doctor: DoctorReport | null, problems: string[] = []) => serverLook({ doctor: () => doctor, problems: async () => problems.map((message) => ({ message }) as never) }, now);
  assert.deepEqual(await look(report("ok")), { state: "good", words: "All good" });
  assert.deepEqual(await look(report("warn")), { state: "warn", words: "Backup needs a look" });
  assert.deepEqual(await look(report("problem")), { state: "bad", words: "Backup needs a look" });
  assert.deepEqual(await look(report("problem", ago(doctorLatelyMs + 1))), { state: "unknown", words: "No alerts, but not checked lately" });
  assert.deepEqual(await look(report("problem", "never")), { state: "unknown", words: "No alerts, but not checked lately" });
  assert.deepEqual(await look(null, [`Disk is low\u202e: ${"x".repeat(80)}`]), { state: "warn", words: `Disk is low: ${"x".repeat(46)}…` });
  assert.deepEqual(await serverLook({ problems: async () => [] }, now), { state: "good", words: "No alerts" }, "a hub with no doctor goes by its alerts");
  assert.equal(await serverLook({}, now), null);
});

test("the printer says what it's doing in fixed words, never the print's name, and nothing it did before it stopped answering", () => {
  assert.deepEqual(printerLook(printing("printing", { doneClock: "19:05" })), { state: "printing", percent: 42, words: "Printing, done about 19:05" });
  assert.deepEqual(printerLook(printing("preparing")), { state: "printing", percent: 42, words: "Preparing" });
  assert.deepEqual(printerLook(printing("paused")), { state: "paused", percent: 42, words: "Paused" });
  assert.deepEqual([printerLook(printing("idle")), printerLook(printing("finished"))], [{ state: "idle", percent: null, words: "Idle" }, { state: "idle", percent: null, words: "Finished" }]);
  assert.deepEqual(printerLook(printing("failed")), { state: "problem", percent: null, words: "The print failed" });
  assert.deepEqual(printerLook(printing("paused", { errors: [{ kind: "hms", code: "0000-0001", level: "fatal" }] })), { state: "problem", percent: null, words: "Needs a look" });
  assert.deepEqual(printerLook(printing("unknown")), { state: "unknown", percent: null, words: "Nothing heard yet" });
  assert.deepEqual(printerLook(away("timed out")), { state: "unknown", percent: null, words: "Not answering" });
  assert.deepEqual(printerLook(away("timed out", { on: false })), { state: "off", percent: null, words: "Off at its plug" });
  assert.deepEqual(printerLook(away("timed out", { on: true })).state, "unknown");
  assert.deepEqual(printerLook({ ...away(null), waiting: ["PRINTER_HOST"] } as Facts).words, "Waiting for its settings");
});

test("what's switched off is null, a guest or a locked hub gets the sky only without the rest being asked, and one that fails leaves the others", async () => {
  const asked: string[] = [];
  const logs: unknown[] = [];
  const noted = <Value>(name: string, value: Value) => () => (asked.push(name), value);
  const all: LiveSources = { sky: noted("sky", { sunAlt: 30 }), weather: noted("weather", "rain" as const), tvs: noted("tvs", [tv(true)]), wall: noted("wall", { title: "Home", drawnAt: now }), playing: noted("playing", { value: song(), at: now }), doctor: noted("doctor", report("ok")), printer: noted("printer", printing("idle")) };
  const read = (sources: LiveSources, shut: { guest?: boolean; locked?: boolean } = {}) => createRoomLive(sources, { now: () => now, log: (facts, line) => logs.push([facts, line]) }).read({ guest: false, locked: false, ...shut });
  assert.deepEqual(await read({}), { guest: false, at: ago(0), sky: null, tv: null, server: null, printer: null });
  const whole = await read(all);
  assert.deepEqual([whole.sky?.words, whole.tv?.title, whole.server?.state, whole.printer?.state], ["Daylight, raining", "Home", "good", "idle"]);
  for (const shut of [{ guest: true }, { locked: true }]) {
    asked.length = 0;
    assert.deepEqual(await read(all, shut), { guest: shut.guest === true, at: ago(0), sky: whole.sky, tv: null, server: null, printer: null });
    assert.deepEqual(asked.sort(), ["sky", "weather"]);
  }
  const breaks = () => {
    throw new Error("a secret reason");
  };
  for (const [source, field] of [["sky", "sky"], ["tvs", "tv"], ["doctor", "server"], ["printer", "printer"]] as const) assert.deepEqual(await read({ ...all, [source]: breaks }), { ...whole, [field]: null }, source);
  assert.deepEqual((await read({ ...all, weather: breaks })).sky, skyLook(30));
  assert.doesNotMatch(JSON.stringify(logs), /secret|Example/);
  logs.length = 0;
  const reader = createRoomLive({ printer: breaks }, { now: () => now, log: (facts, line) => logs.push([facts, line]) });
  for (let times = 0; times < 3; times++) await reader.read({ guest: false, locked: false });
  assert.equal(logs.length, 1, "said once, not every ten seconds");
});

test("the last answer is remembered without asking again, and a failure leaves the one before", async () => {
  let at = 1;
  let fails = false;
  const one = remembered(async () => (fails ? Promise.reject(new Error("no")) : at * 10), () => at);
  assert.equal(one.last(), null);
  assert.equal(await one.read(), 10);
  at = 2;
  fails = true;
  await assert.rejects(one.read);
  assert.deepEqual(one.last(), { value: 10, at: 1 });
});

test("the doctor is asked again in the background once its last look is old, one at a time, and a failed look is tried again", async () => {
  const clock = { at: 0 };
  const asked: { done: (value: string) => void; failed: (why: Error) => void }[] = [];
  const last = askedAgain(remembered(() => new Promise<string>((done, failed) => asked.push({ done, failed })), () => clock.at), 1000, () => clock.at);
  const settled = () => new Promise((done) => setImmediate(done));
  assert.deepEqual([last(), last(), asked.length], [null, null, 1]);
  asked[0].failed(new Error("away"));
  await settled();
  assert.deepEqual([last(), asked.length], [null, 2]);
  asked[1].done("well");
  await settled();
  clock.at = 999;
  assert.deepEqual([last(), asked.length], ["well", 2]);
  clock.at = 1000;
  assert.deepEqual([last(), last(), asked.length], ["well", "well", 3]);
});
