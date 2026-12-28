import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommuteJourney } from "../../commute/record.js";
import type { Ahead, AheadHour } from "../../forecast/ahead.js";
import type { CalendarEvent } from "../../google/calendar.js";
import type { LastNight } from "../../morning/last-night.js";
import type { MorningPhase, MorningView } from "../../morning/morning.js";
import type { LeaveView } from "../../trains/leave.js";
import type { MyLeg, MyRow, MyTrain } from "../../trains/my-train.js";
import type { LookAsk, LookPage } from "../types.js";
import { createUpHold, morningLook, morningUp, skyNow, sleptBead, usualHome, type MorningParts } from "./morning.js";
import { overnightLook } from "./overnight.js";

const day = "2026-05-12";
const at = (clock: string, on = day) => new Date(`${on}T${clock}:00.000+01:00`);
const ask = (clock: string, guest = false): LookAsk => ({ tab: null, guest, now: at(clock), picked: null });
const view = (phase: MorningPhase, upAt: string | null = null): MorningView => ({ phase, day, at: "07:00", speakSlot: null, upAt: upAt === null ? null : at(upAt).toISOString(), by: null, snoozedUntil: null });
const leave = (more: Partial<LeaveView> = {}): LeaveView => ({ state: "waiting", day, usual: "07:44", train: "07:44", expected: "On time", platform: "1", usualCancelled: false, leaveAt: "07:32", lastCall: null, stoppedBy: null, board: "live", ...more });
const hour = (clock: string, more: Partial<AheadHour> = {}): AheadHour => ({ at: at(clock).toISOString(), date: day, time: clock, temp: 3, feels: 1, rainChance: 0, rainMm: 0, sky: "clear", windMph: 5, gustMph: 9, day: true, ...more });
const hours = Array.from({ length: 17 }, (_, i) => hour(`${String(7 + i).padStart(2, "0")}:00`, { temp: i === 6 ? 6 : 4, ...(i === 14 ? { rainChance: 80, sky: "rain" as const, rainMm: 1 } : {}) }));
const ahead = (more: Partial<Ahead> = {}): Ahead => ({ state: "ok", why: null, credit: "Weather data by Open-Meteo.com", from: "07:00", stale: false, now: hour("07:00"), hours, days: [{ date: day, name: "today", high: 6, low: 1, sky: "clear", rainChance: 10, rainMm: 0, sunrise: "06:55", sunset: "20:40" }], ...more });
const event = (title: string, from: string, to: string): CalendarEvent => ({ account: "a", title, start: at(from).toISOString(), end: at(to).toISOString(), allDay: false, kind: "event", tentative: false, location: null });
const row = (leaves: string, more: Partial<MyRow> = {}): MyRow => ({ leaves, expected: leaves, late: 0, delayed: false, cancelled: false, bus: false, platform: "1", platformWas: null, leaveBy: "07:32", getsIn: "08:16", minutes: 32, ...more });
const stop = (name: string, time: string, me: "on" | "off" | null = null) => ({ name, booked: time, expected: time, late: 0, platform: null, cancelled: false, seen: false, me });
const leg: MyLeg = { leaves: "07:44", from: "Elmfield", to: "City", stops: [stop("Millbank", "07:30"), stop("Elmfield", "07:44", "on"), stop("Lakeside", "07:58"), stop("City", "08:16", "off")], before: 1, where: { kind: "at", stop: 0, next: 1, fraction: 0, reported: true, name: "Millbank", nextName: "Elmfield" }, away: 2, reported: null, coaches: 4, source: "live" };
const trains = (more: Partial<MyTrain> = {}, train: Partial<NonNullable<MyTrain["train"]>> = {}): MyTrain => ({ state: "ok", way: "out", from: "Elmfield", via: null, to: "City", checked: "07:09", standIn: false, credit: null, walk: 12, train: { ...row("07:44"), onIt: false, stops: 2, coaches: 4, change: null, ...train }, legs: [leg], cantSee: false, after: [row("07:51", { cancelled: true }), row("07:59")], board: [], last: null, ...more });
const journey = (on: string, taken: string | null): CommuteJourney => ({ day: on, way: "evening", planned: null, taken, by: taken === null ? null : "tap", late: 0, cancelled: false, change: null, lost: 0, platform: null, ride: null, tram: null, trains: [] });
const night = (more: Partial<LastNight> = {}): LastNight => ({ from: "23:12", until: "07:10", items: [{ kind: "back", tone: "watch", at: "03:36", atMs: 3, what: "Jellyfin was down 03:36 to 03:40" }, { kind: "print.finished", tone: "next", at: "05:15", atMs: 5, what: "Lampshade finished at 05:15" }, { kind: "hub-update", tone: "next", at: "02:21", atMs: 2, what: "An update went in, patch 9" }], more: 0, needs: 0, big: "All quiet", sub: "Jellyfin was down 03:36 to 03:40. Lampshade finished at 05:15.", rows: [["I held back", "2 alerts"]], ...more });

const full = (more: MorningParts = {}): MorningParts => ({
  morning: () => view("speaking"),
  office: () => true,
  leave: () => leave(),
  train: async () => trains(),
  tram: async () => ({ leaves: "08:21", scheduled: true }),
  ahead: () => ahead(),
  calendar: async () => ({ date: day, events: [event("Stand-up", "09:30", "09:45"), event("Lunch", "13:00", "14:00"), event("Five-a-side", "19:00", "20:00")], more: 0 }),
  commute: async () => ({ journeys: ["2026-05-11", "2026-05-08", "2026-05-07"].map((on) => journey(on, "17:51")) }),
  slept: async () => night(),
  ...more,
});
const read = (parts: MorningParts, clock = "07:10", guest = false) => morningLook(parts)(ask(clock, guest));
const plain = (page: LookPage | null, id: string) => {
  const body = page?.tabs.find((tab) => tab.id === id)?.body ?? null;
  return body === null ? null : JSON.parse(JSON.stringify([body.kick, body.big, body.sub, body.rows]).replace(/\u00a0/g, " "));
};
const beads = (page: LookPage | null, id: string) => (page?.tabs.find((tab) => tab.id === id)?.body?.draw?.beads as { time: string; name: string; on: boolean }[]).map((one) => `${one.time} ${one.name}${one.on ? "!" : ""}`);

test("an office morning has today, your train and while you slept, in the hub's own words", async () => {
  const page = await read(full());
  assert.deepEqual([page?.id, page?.title, page?.opens, page?.tabs.map((tab) => tab.name)], ["morning", "Good morning", "today", ["Today", "Your train", "While you slept"]]);
  assert.deepEqual(plain(page, "today"), ["Good morning", "Office day", "Three degrees and clear. Your train’s on time. Take an umbrella.", [["Leave by", "07:32"], ["Warmest", "6° at 13:00"], ["Rain", "likely at nine"]]]);
  assert.deepEqual(beads(page, "today"), ["07:44 Train in!", "09:30 Stand-up", "13:00 Lunch", "17:51 Train, usually", "19:00 Five-a-side"]);
  assert.equal(page?.tabs[0].body?.credit, "Weather data by Open-Meteo.com");
  assert.deepEqual(plain(page, "yourtrain"), ["Leave in 22 min", "07:44", "Platform 1. It’s two stops away.", [["If you miss it", "07:59"], ["Tram", "08:21, by the timetable"], ["Gets in", "08:16"]]]);
  assert.deepEqual(beads(page, "yourtrain"), ["07:32 Leave!", "07:44 Elmfield", "07:58 Lakeside", "08:16 City"]);
  assert.deepEqual(plain(page, "slept"), ["While you slept", "All quiet", "Jellyfin was down 03:36 to 03:40. Lampshade finished at 05:15.", [["I held back", "2 alerts"]]]);
  assert.deepEqual(beads(page, "slept"), ["23:12 Bedtime", "02:21 Updated", "03:36 Jellyfin back up", "05:15 Print done"]);
});

test("it's up while he's being woken and for twenty minutes after he says so, and never for a guest", async () => {
  for (const phase of ["none", "skipped", "before", "early", "over"] as const) assert.equal(await read(full({ morning: () => view(phase) })), null, phase);
  for (const phase of ["brightening", "sound", "speaking", "snoozed"] as const) assert.notEqual(await read(full({ morning: () => view(phase) })), null, phase);
  assert.deepEqual([morningUp(view("up", "07:10"), at("07:29")), morningUp(view("up", "07:10"), at("07:30")), morningUp(view("over", "07:50"), at("08:05")), morningUp(null, at("07:10"))], [true, false, true, false]);
  assert.equal(await read(full(), "07:10", true), null);
  assert.equal(await read({}), null);
  assert.deepEqual(beads(await read(full({ morning: () => view("up", "07:10") }), "07:12"), "slept").at(-1), "07:10 You’re up");
});

test("after he's up, back, any page or leaving puts it away for that morning, and it doesn't come back", () => {
  const counts = { opens: 4, backs: 2 };
  let leaving = false;
  const hold = createUpHold(() => counts, () => leaving);
  assert.equal(hold(view("speaking"), at("07:05")), false);
  counts.opens = 5;
  assert.equal(hold(view("speaking"), at("07:06")), false, "a page while he's still being woken doesn't end it");
  assert.equal(hold(view("up", "07:07"), at("07:08")), false);
  counts.backs = 3;
  assert.equal(hold(view("up", "07:07"), at("07:09")), true);
  assert.equal(hold(view("up", "07:07"), at("07:10")), true);
  const tomorrow = { ...view("speaking"), day: "2026-05-13" };
  assert.equal(hold(tomorrow, at("07:05", "2026-05-13")), false, "a new day starts again");
  assert.equal(hold({ ...view("up"), day: "2026-05-13", upAt: at("07:07", "2026-05-13").toISOString() }, at("07:08", "2026-05-13")), false);
  leaving = true;
  assert.equal(hold({ ...view("up"), day: "2026-05-13", upAt: at("07:07", "2026-05-13").toISOString() }, at("07:09", "2026-05-13")), true);
  const restarted = createUpHold(() => counts);
  assert.equal(restarted(view("up", "07:07"), at("07:10")), false, "a hub that's just started counts from now");
  counts.opens = 6;
  assert.equal(restarted(view("up", "07:07"), at("07:11")), true);
});

test("a dropped morning isn't sent once he's up, but being woken always is", async () => {
  assert.equal(await read(full({ morning: () => view("up", "07:07"), dropped: () => true })), null);
  assert.notEqual(await read(full({ dropped: () => true })), null);
});

test("a home day has no train, and says what's first; without office days it's the day's name", async () => {
  const page = await read(full({ office: () => false }));
  assert.deepEqual(page?.tabs.map((tab) => tab.id), ["today", "slept"]);
  assert.deepEqual(plain(page, "today"), ["Good morning", "Home day", "Three degrees and clear. Take an umbrella.", [["Warmest", "6° at 13:00"], ["Rain", "likely at nine"], ["First thing", "09:30"]]]);
  assert.deepEqual(beads(page, "today"), ["09:30 Stand-up!", "13:00 Lunch", "19:00 Five-a-side"]);
  assert.equal(plain(await read(full({ office: undefined })), "today")[1], "Tuesday");
});

test("a late, moved, delayed or cancelled train says so in both places", async () => {
  const today = async (more: Partial<LeaveView>) => plain(await read(full({ ahead: undefined, leave: () => leave(more) })), "today")[2];
  assert.equal(await today({ expected: "07:53" }), "Your train’s 9 min late.");
  assert.equal(await today({ expected: "Delayed" }), "Your train’s delayed.");
  assert.equal(await today({ usual: "07:14", usualCancelled: true }), "The 07:14’s cancelled, so it’s the 07:44.");
  assert.equal(await today({ board: "timetable" }), "", "a board it can't see is never called on time");
  const late = plain(await read(full({ train: async () => trains({}, { late: 9, expected: "07:53" }), disruption: () => ({ title: "Engineering works at Lakeside", kind: "planned", summary: "x", way: "y", more: 0 }) })), "yourtrain");
  assert.equal(late[2], "Platform 1. 9 min late, so 07:53. Engineering works at Lakeside.");
  const gone = plain(await read(full({ train: async () => trains({ train: null, board: [row("07:44", { cancelled: true })] }) })), "yourtrain");
  assert.equal(gone[1], "All cancelled");
});

test("one thing that can't be read blanks only itself, and is never filled in", async () => {
  const page = await read(full({ train: async () => { throw new Error("no"); }, slept: async () => { throw new Error("no"); }, calendar: async () => null, ahead: () => ahead({ now: null, state: "failed" }), commute: async () => { throw new Error("no"); } }));
  assert.deepEqual(page?.tabs.map((tab) => tab.body?.state), ["ok", "failed", "failed"]);
  assert.equal(plain(page, "today")[2], "Your train’s on time. I couldn’t read the forecast. I couldn’t read your calendar.");
  const stale = plain(await read(full({ train: async () => trains({ state: "failed", checked: "06:51" }) })), "yourtrain");
  assert.equal(stale[2], "It last worked at 06:51. I’ll keep trying.");
});

test("the sky, the sun and the frost are the real ones: no forecast, no sun and no weather at all", () => {
  assert.deepEqual(skyNow(null, at("07:10"), false), { night: false, up: null, cloud: 0, wet: 0, snow: false, frost: false });
  assert.deepEqual([skyNow(ahead(), at("06:20"), false).up, skyNow(ahead(), at("07:10"), false).up, skyNow(ahead(), at("09:00"), false).up], [0, 0.5, 1]);
  const snow = skyNow(ahead({ now: hour("07:00", { sky: "snow", temp: -1 }) }), at("07:10"), false);
  assert.deepEqual([snow.cloud, snow.wet > 0, snow.snow, snow.frost], [1, true, true, true]);
  assert.deepEqual([skyNow(ahead({ stale: true, now: hour("07:00", { sky: "rain" }) }), at("07:10"), false).wet, skyNow(ahead(), at("07:10"), true).up], [0, null]);
});

test("the train home is only guessed from three of his last ten evenings on it", () => {
  const evenings = (...taken: (string | null)[]) => taken.map((one, i) => journey(`2026-05-${String(11 - i).padStart(2, "0")}`, one));
  assert.equal(usualHome(evenings("17:51", "17:51", "18:06", "17:51"), day), "17:51");
  assert.equal(usualHome(evenings("17:51", "17:51", "18:06", null), day), null);
  assert.equal(usualHome([...evenings("17:51", "17:51"), journey(day, "17:51")], day), null, "today's isn't usual yet");
});

test("a night's lines become short names, worst marked, and one with no time isn't on the hills", () => {
  const short = (kind: string, tone: "bad" | "watch" | "next" | "soft", what: string) => sleptBead({ kind, tone, at: "02:10", atMs: 1, what });
  assert.deepEqual([short("down", "bad", "qBittorrent stopped at 02:10 and isn’t back")?.name, short("down", "bad", "4 apps stopped at 02:10 and aren’t back")?.name, short("backup.ran", "bad", "")?.name, short("tests", "soft", "")?.name, short("updates", "bad", "")?.name], ["qBittorrent down", "4 apps down", "Backup failed", "Tests passed", "Update failed"]);
  assert.equal(short("down", "bad", "Jellyfin stopped at 02:10 and isn’t back")?.on, true);
  assert.equal(sleptBead({ kind: "weather", tone: "soft", at: null, atMs: 1, what: "It rained" }), null);
  assert.equal(short("claude", "next", "Claude finished 3 things"), null);
});

test("overnight opens on last night at any time of day, and isn't there without events", async () => {
  assert.equal(overnightLook({}), undefined);
  const look = overnightLook({ slept: async () => night(), morning: () => view("over", "07:10"), ahead: () => ahead() }) as NonNullable<ReturnType<typeof overnightLook>>;
  const page = await look(ask("21:40"));
  assert.deepEqual([page.id, page.title, page.under, page.opens, page.tabs.length], ["overnight", "Last night", "From 23:12 to 07:10", "slept", 1]);
  assert.equal((await look(ask("08:40"))).title, "Good morning");
});

test("nothing in your calendar is only said when there's nothing, all day or untitled things too", async () => {
  const sub = async (events: CalendarEvent[], more = 0) => (plain(await read(full({ office: () => false, train: undefined, commute: undefined, ahead: undefined, reminders: () => [], calendar: async () => ({ date: day, events, more }) })), "today") as string[])[2];
  const birthday: CalendarEvent = { ...event("Mum's birthday", "00:00", "23:59"), allDay: true, start: day, end: "2026-05-13" };
  assert.equal(await sub([]), "Nothing in your calendar.");
  assert.equal(await sub([birthday]), "Mum's birthday, all day.");
  assert.equal(await sub([{ ...event("x", "11:00", "12:00"), title: null }]), "");
  assert.equal(await sub([event("Early swim", "05:30", "06:30")]), "Nothing in your calendar.", "what's over is over");
  assert.equal(await sub([], 3), "");
});

test("it stops saying leave now once the walk's longer than the time that's left", async () => {
  const kick = async (clock: string) => (plain(await read(full(), clock), "yourtrain") as string[])[0];
  assert.deepEqual([await kick("07:31"), await kick("07:32"), await kick("07:33")], ["Leave in 1 min", "Leave now", "Your train"]);
  const spare = trains({}, { leaveBy: "07:28" });
  const spared = async (clock: string) => (plain(await read(full({ train: async () => spare }), clock), "yourtrain") as string[])[0];
  assert.deepEqual([await spared("07:30"), await spared("07:33")], ["Leave now", "Your train"], "the spare minutes still count");
});

test("While you slept isn't called good morning before the night's over", async () => {
  const title = async (clock: string) => (await (overnightLook({ slept: async () => night() }) as NonNullable<ReturnType<typeof overnightLook>>)(ask(clock))).title;
  assert.deepEqual([await title("00:30"), await title("04:00"), await title("11:59"), await title("12:00")], ["Last night", "Good morning", "Good morning", "Last night"]);
});

test("apps that weren't well in the night are named, not four of the same word", () => {
  const unwell = (what: string) => sleptBead({ kind: "container.unhealthy", tone: "watch", at: "02:01", atMs: 1, what })?.name;
  assert.deepEqual([unwell("Sonarr wasn\u2019t well at 02:01"), unwell("Uptime Kuma wasn\u2019t well at 02:01"), unwell("Something")], ["Sonarr unwell", "Uptime\u2026 unwell", "App unwell"]);
});

test("Today and Your train never give two different times to leave by", async () => {
  const page = await read(full({ train: async () => trains({}, { leaveBy: "07:36", expected: "07:48", late: 4 }), leave: () => leave({ board: "timetable" }) }));
  assert.deepEqual([(plain(page, "today") as string[][])[3][0], beads(page, "yourtrain")[0]], [["Leave by", "07:36"], "07:36 Leave!"]);
  const other = await read(full({ train: async () => trains({}, { leaves: "07:59", leaveBy: "07:47" }) }));
  assert.deepEqual((plain(other, "today") as string[][])[3][0], ["Leave by", "07:32"], "another train's time is never given for his");
});

test("a replacement bus, a delay with no time and a train that isn't on the board are told as they are", async () => {
  const today = async (more: Partial<LeaveView>) => plain(await read(full({ ahead: undefined, leave: () => leave(more) })), "today")[2];
  assert.equal(await today({ expected: "07:44", bus: true, platform: null }), "It’s a replacement bus. Your bus is on time.");
  assert.equal(await today({ expected: "07:44", delayed: true }), "Your train’s delayed.");
  assert.equal(await today({ expected: "07:44", notListed: true }), "", "one that isn't on the board is never called on time");
  assert.ok(beads(await read(full({ leave: () => leave({ bus: true }) })), "today").includes("07:44 Bus in!"));
  assert.match(plain(await read(full({ train: async () => trains({ after: [row("07:59", { bus: true })] }, { bus: true, platform: null }) })), "yourtrain")[2], /^It’s a replacement bus\./);
  assert.deepEqual(plain(await read(full({ train: async () => trains({ after: [row("07:59", { bus: true })] }) })), "yourtrain")[3][0], ["If you miss it", "07:59, a bus"]);
});

test("a Saturday morning is called Saturday, not a home day", async () => {
  const big = async (now: string) => (await morningLook(full({ office: () => false }))({ tab: null, guest: false, now: new Date(now), picked: null }))?.tabs.find((tab) => tab.id === "today")?.body?.big;
  assert.deepEqual([await big("2026-05-16T06:10:00Z"), await big("2026-05-13T06:10:00Z")], ["Saturday", "Home day"]);
});
