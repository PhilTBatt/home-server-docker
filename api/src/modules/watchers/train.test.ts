import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { Notification } from "../notify/notifier.js";
import { createRttClient, reserved, RttError, type RttClient } from "../rtt/client.js";
import { createBudget, pageReserve } from "../rtt/limits.js";
import { explorerClientFor } from "../rtt/source.js";
import { londonLocalMs } from "../rtt/clock.js";
import { createRttStandIn, trainsOn } from "../rtt/stand-in.js";
import type { RttCall, RttService, RttTimes } from "../rtt/shapes-from-spec.js";
import { watchers as watcherRoutes } from "./routes.js";
import { wallTrainWatches, withTrainWatchCard } from "./train-card.js";
import { addTrainWatch } from "./train-routes.js";
import { createTrainFollow, perWatchReserve, watchReserve, watcherClient, gapMs, isDue, minutesDefault, mostTrainWatches, readTrainAsk, readingOf, trainNotification, type TrainReading, type TrainWatch } from "./train.js";
import { createWatchers, type Watchers } from "./watchers.js";

const day = "2026-03-10";
const at = (minutes: number) => londonLocalMs(day, minutes);
const minute = 60_000;
const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };

function times(booked: number | null, extra: Partial<RttTimes> = {}): RttTimes {
  return { booked, actual: null, forecast: null, estimate: null, noReport: false, late: null, cancelled: false, ...extra };
}

function call(name: string, code: string | null, extra: Partial<RttCall> = {}): RttCall {
  return { place: { name, code }, arrival: null, departure: null, pass: null, display: "CALL", booked: "ADVERTISED_OPEN", now: "ADVERTISED_OPEN", status: null, platform: { planned: null, forecast: null, actual: null }, requestStop: false, vehicles: null, ...extra };
}

const leaves = at(14 * 60 + 10);
const arrives = at(14 * 60 + 50);

function made(state: { late: number; cancelled?: boolean; left?: boolean }): RttService {
  const out = leaves + state.late * minute;
  const inn = arrives + state.late * minute;
  return {
    train: { identity: "Q1", date: day, headcode: "1Z23", operatorCode: "ZZ", operator: "Made-up Trains", mode: "TRAIN", passenger: true },
    origin: [{ name: "Testford Central", code: "TQA" }],
    destination: [{ name: "Sample Halt", code: "TQC" }],
    calls: [
      call("Testford Central", "TQA", { departure: times(leaves, { forecast: state.left === true ? null : out, actual: state.left === true ? out : null, cancelled: state.cancelled === true }), display: state.cancelled === true ? "CANCELLED" : "CALL", platform: { planned: "3", forecast: null, actual: null } }),
      call("Testford Parkway", "TQB", { arrival: times(at(14 * 60 + 30), { forecast: at(14 * 60 + 30) + state.late * minute }), departure: times(at(14 * 60 + 31), { forecast: at(14 * 60 + 31) + state.late * minute }) }),
      call("Sample Halt", "TQC", { arrival: times(arrives, { forecast: inn }), platform: { planned: "1", forecast: null, actual: null } }),
    ],
    reasons: [{ kind: "delay", text: "a made-up reason that must never reach the phone" }],
    system: { network: "OK", core: "OK" },
  };
}

function fakeClient() {
  const reads = { lineUp: 0, service: 0, stops: 0 };
  const state = { late: 0, cancelled: false, left: false, fail: false };
  const stops = [{ name: "Testford Central", code: "TQA" }, { name: "Testford Parkway", code: "TQB" }, { name: "Sample Halt", code: "TQC" }, { name: "Testford Docks", code: "TQD" }];
  const client: RttClient = {
    standIn: false,
    credit: "made-up credit",
    async lineUp(code) {
      reads.lineUp += 1;
      const service = made(state);
      const here = service.calls.find((one) => one.place.code === code) ?? service.calls[0];
      return { place: here.place, from: null, to: null, services: [{ train: service.train, here, origin: service.origin, destination: service.destination }] };
    },
    async service() {
      reads.service += 1;
      if (state.fail) throw new RttError("limited", "the hub's own share of the free limit is used up");
      return made(state);
    },
    async stops() {
      reads.stops += 1;
      return stops;
    },
    budget() {
      return { left: { minute: 8, hour: 80, day: 800 }, told: { minute: null, hour: null, day: null, week: null }, holdUntil: null };
    },
  };
  return { client, reads, state };
}

function rig(options: { ids?: string[] } = {}) {
  const fake = fakeClient();
  const sent: Notification[] = [];
  const facts: Record<string, unknown>[] = [];
  const ids = [...(options.ids ?? ["0a1b2c3d", "1a1b2c3d", "2a1b2c3d", "3a1b2c3d"])];
  const follow = createTrainFollow(fake.client, { log: (one) => facts.push(one) });
  const watchers = createWatchers({ sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } }, send: async (notification) => void sent.push(notification), makeId: () => ids.shift() ?? "ffffffff" });
  watchers.useTrains(follow);
  return { ...fake, sent, facts, follow, watchers };
}

async function added(watchers: Watchers, body: Record<string, unknown>, now: number) {
  const follow = watchers.trains();
  assert.ok(follow !== undefined);
  return addTrainWatch(watchers, follow, { kind: "train-due", ...body }, new Date(now));
}

test("a train watch takes only kind, from, at, day, to and minutes, with minutes 1 to 120 and 10 unless given", () => {
  const now = at(12 * 60);
  assert.deepEqual(readTrainAsk({ kind: "train-due", from: "Testford Central", at: "14:10" }, now), { from: "Testford Central", at: "14:10", day, to: null, minutes: minutesDefault });
  assert.equal(minutesDefault, 10);
  assert.deepEqual(readTrainAsk({ kind: "train-due", from: "TQA", at: "14:10", day: "tomorrow", to: "TQC", minutes: 25 }, now), { from: "TQA", at: "14:10", day: "2026-03-11", to: "TQC", minutes: 25 });
  for (const bad of [{ from: "TQA", at: "14:10", hours: 3 }, { from: "TQA", at: "14:10", name: "x" }, { from: "TQA", at: "14:10", minutes: 0 }, { from: "TQA", at: "14:10", minutes: 121 }, { from: "TQA", at: "14:10", minutes: 2.5 }, { from: "TQA", at: "14:10", minutes: "10" }, { from: "TQA", at: "2pm" }, { from: "<b>", at: "14:10" }, { from: "TQA", at: "14:10", day: "yesterday" }, { from: 7, at: "14:10" }, { at: "14:10" }]) assert.ok("refused" in readTrainAsk({ kind: "train-due", ...bad }, now), JSON.stringify(bad));
  assert.ok("refused" in readTrainAsk({ kind: "disk-free-below", percent: 4 }, now));
  assert.ok("refused" in readTrainAsk(null, now));
});

test("adding finds the train once (one line-up and one run read) and watches it leaving, or getting in to where Phil gets off", async () => {
  const { watchers, reads } = rig();
  const now = at(12 * 60);
  const leave = await added(watchers, { from: "Testford Central", at: "14:10" }, now);
  assert.equal(leave.code, 200);
  const view = leave.body as TrainWatch & { what: string; hours: number; expiresAt: string; now: { state: string; expected: string; platform: string | null; dot: unknown } };
  assert.deepEqual([view.kind, view.from, view.fromCode, view.stop, view.side, view.booked, view.minutes], ["train-due", "Testford Central", "TQA", "Testford Central", "leave", "14:10", 10]);
  assert.equal(view.what, "the 14:10 from Testford Central to be 10 minutes from leaving Testford Central");
  assert.equal(view.expiresAt, new Date(leaves + 2 * 3_600_000).toISOString(), "it gives up two hours after the train's time");
  assert.deepEqual([view.now.state, view.now.expected, view.now.platform], ["watching", "14:10", "3"]);
  assert.ok("dot" in view.now, "the dot's field is there for the map");
  assert.deepEqual(reads, { lineUp: 1, service: 1, stops: 1 });
  const arrive = await added(watchers, { from: "TQA", at: "14:10", to: "Sample Halt", minutes: 5 }, now);
  const second = arrive.body as TrainWatch & { what: string };
  assert.deepEqual([arrive.code, second.side, second.stop, second.stopCode, second.booked, second.what], [200, "arrive", "Sample Halt", "TQC", "14:50", "the 14:10 from Testford Central to be 5 minutes from getting in to Sample Halt"]);
  assert.equal(reads.stops, 2, "a code is used as it is; only a name asks for the stops list (kept a day by the client)");
});

test("adding refuses an unknown or ambiguous station, a time no train leaves at, a stop it doesn't call at after, and a train already gone", async () => {
  const { watchers, state } = rig();
  const now = at(12 * 60);
  const unknown = await added(watchers, { from: "Nowhere Junction", at: "14:10" }, now);
  assert.deepEqual([unknown.code, unknown.body], [404, { error: "Realtime Trains has no station by that name" }]);
  const ambiguous = await added(watchers, { from: "Testford", at: "14:10" }, now);
  assert.equal(ambiguous.code, 409);
  assert.deepEqual((ambiguous.body as { choices: string[] }).choices, ["Testford Central", "Testford Parkway", "Testford Docks"]);
  const none = await added(watchers, { from: "TQA", at: "14:11" }, now);
  assert.equal(none.code, 404);
  assert.deepEqual((none.body as { nearest: unknown[] }).nearest, [{ departs: "14:10", to: "Sample Halt" }]);
  const notAfter = await added(watchers, { from: "TQA", at: "14:10", to: "TQD" }, now);
  assert.deepEqual([notAfter.code, notAfter.body], [404, { error: "That train doesn't call there after it leaves" }]);
  state.left = true;
  const gone = await added(watchers, { from: "TQA", at: "14:10" }, now);
  assert.deepEqual([gone.code, gone.body], [409, { error: "That train has already left" }]);
  assert.equal(watchers.list().length, 0);
});

test("reads are sparse far out and tighter near the time, never sleeping past the moment to warn", () => {
  const watch = { minutes: 10 };
  const reading = (expectedMs: number): TrainReading => ({ askedAt: 0, ok: true, expectedMs, cancelled: false, gone: false, platform: null, late: null, dot: null, due: false });
  const now = at(12 * 60);
  const gapAt = (leadMinutes: number) => gapMs(watch, reading(now + (leadMinutes + 10) * minute), now) / minute;
  assert.deepEqual([gapAt(180), gapAt(90), gapAt(45), gapAt(20), gapAt(8), gapAt(61), gapAt(12), gapAt(3), gapAt(0)], [30, 15, 10, 5, 2, 15, 5, 2, 1]);
  assert.equal(gapMs(watch, { ...reading(now + 60 * minute), ok: false }, now) / minute, 5, "a failed read waits 5 minutes far out");
  assert.equal(gapMs(watch, { ...reading(now + 15 * minute), ok: false }, now) / minute, 2, "and 2 near the time");
});

test("a watch made three hours out costs about twenty reads, fires once at ten minutes out by the expected time, and names only the train asked about", async () => {
  const { watchers, reads, sent, state, facts } = rig();
  let now = at(11 * 60);
  const made = await added(watchers, { from: "TQA", at: "14:10" }, now);
  assert.equal(made.code, 200);
  let firedAt: number | null = null;
  for (; now <= at(14 * 60 + 30); now += minute) {
    if (now === at(13 * 60 + 30)) state.late = 4;
    await watchers.run(new Date(now));
    if (firedAt === null && sent.length > 0) firedAt = now;
  }
  assert.equal(firedAt, at(14 * 60 + 4), "four late, so ten minutes before 14:14");
  assert.equal(sent.length, 1);
  assert.ok(reads.service <= 22, `reads: ${reads.service}`);
  assert.ok(reads.service >= 12, `reads: ${reads.service}`);
  const notification = sent[0];
  assert.equal(notification.title, "Home Hub: your train");
  assert.equal(notification.message, "The 14:10 leaves in 10 minutes, at 14:14 (4 late), platform 3.");
  assert.equal(notification.urgent, undefined, "never urgent, so bedtime holds it");
  assert.equal(notification.priority, undefined);
  assert.equal(notification.sequence, "watcher-0a1b2c3d");
  assert.ok(!JSON.stringify(sent).includes("made-up reason") && !JSON.stringify(sent).includes("Made-up Trains") && !JSON.stringify(sent).includes("Parkway"), "no reasons, operator or other stops");
  assert.equal(watchers.list().length, 0);
  for (const one of facts) for (const value of Object.values(one)) assert.ok(typeof value !== "string" || /^[a-z -]+$/.test(value), `log facts hold numbers and fixed words: ${String(value)}`);
  assert.ok(!JSON.stringify(facts).includes("Testford"));
});

test("a cancelled train fires at its next read with its own words; an arrival watch says getting in", async () => {
  const { watchers, sent, state } = rig();
  let now = at(12 * 60);
  await added(watchers, { from: "TQA", at: "14:10", to: "TQC", minutes: 15 }, now);
  state.cancelled = true;
  for (let i = 0; i < 40 && sent.length === 0; i += 1, now += minute) await watchers.run(new Date(now));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message, "The 14:10 is cancelled, so it won't get in.");
  assert.equal(sent[0].title, "Home Hub: your train");
  assert.equal(sent[0].tags, "warning");
  assert.equal(sent[0].urgent, undefined);
  const watch = { minutes: 15, side: "arrive", stop: "Sample Halt", at: "14:10", from: "Testford Central", booked: "14:50" } as TrainWatch;
  const near: TrainReading = { askedAt: 0, ok: true, expectedMs: arrives + 2 * minute, cancelled: false, gone: false, platform: "1", late: 2, dot: null, due: true };
  assert.equal(trainNotification(watch, near, arrives - 13 * minute).message, "The 14:10 gets in in 15 minutes, at 14:52 (2 late), platform 1.");
  assert.equal(trainNotification(watch, { ...near, gone: true }, arrives).message, "The 14:10 got in at 14:52 (2 late).");
});

test("a read that fails never fires or removes the watch; its last check says so, and it gives up two hours after the train's time with a low note", async () => {
  const { watchers, sent, state, reads } = rig();
  const now = at(13 * 60 + 50);
  await added(watchers, { from: "TQA", at: "14:10" }, at(12 * 60));
  state.fail = true;
  const before = reads.service;
  await watchers.run(new Date(now));
  const listed = watchers.list()[0];
  assert.deepEqual([sent.length, listed.lastCheck?.ok], [0, false]);
  await watchers.run(new Date(now + minute));
  assert.equal(reads.service, before + 1, "a failed read waits before asking again");
  await watchers.run(new Date(now + 2 * minute));
  assert.equal(reads.service, before + 2);
  await watchers.run(new Date(leaves + 2 * 3_600_000));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].priority, 2);
  assert.equal(sent[0].message, "Stopped watching for the 14:10 train: it hadn't happened by two hours after its time. The last check couldn't read Realtime Trains.");
});

test("a train read once and then not at all still warns at its last known time, and says that's what it went by", async () => {
  const { watchers, sent, state } = rig();
  await added(watchers, { from: "TQA", at: "14:10" }, at(12 * 60));
  await watchers.run(new Date(at(13 * 60 + 50)));
  assert.equal(sent.length, 0);
  state.fail = true;
  for (let minutes = 51; minutes <= 60; minutes++) await watchers.run(new Date(at(13 * 60 + minutes)));
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, /Realtime Trains can't be read just now, so that's the last time it gave\.$/);
});

test("at most three trains at once and the same train once, both refused before Realtime Trains is asked", async () => {
  const { watchers, reads } = rig();
  const now = at(12 * 60);
  assert.equal(mostTrainWatches, 3);
  assert.equal((await added(watchers, { from: "TQA", at: "14:10" }, now)).code, 200);
  const same = await added(watchers, { from: "TQA", at: "14:10", minutes: 20 }, now);
  assert.deepEqual([same.code, same.body], [409, { error: "That's already being watched" }]);
  assert.equal((await added(watchers, { from: "TQA", at: "14:10", to: "TQB" }, now)).code, 200);
  assert.equal((await added(watchers, { from: "TQA", at: "14:10", to: "TQC" }, now)).code, 200);
  const before = { ...reads };
  const fourth = await added(watchers, { from: "TQB", at: "14:31" }, now);
  assert.equal(fourth.code, 409);
  assert.match((fourth.body as { error: string }).error, /^3 trains are already being watched/);
  assert.deepEqual(reads, before);
  watchers.add({ watch: { kind: "disk-free-below", percent: 5 }, hours: 1 }, new Date(now));
  assert.equal(watchers.list().length, 4);
  const fourthWatch = { ...(watchers.list()[0] as unknown as TrainWatch), stopCode: "TQZ" };
  const direct = watchers.add({ watch: fourthWatch, hours: 1, until: now + 3_600_000 }, new Date(now));
  assert.ok("refused" in direct && /^3 trains/.test(direct.refused), "the list itself refuses a fourth, not only the route");
});

test("the wall's card shows each train watched, then the warned one until just after it goes; nothing in guest mode and no dot on the wall", async () => {
  const { watchers, sent } = rig();
  let now = at(13 * 60 + 50);
  await added(watchers, { from: "TQA", at: "14:10" }, now);
  const card = wallTrainWatches(watchers, false, new Date(now));
  assert.deepEqual(card, [{ from: "Testford Central", at: "14:10", to: null, stop: "Testford Central", side: "leave", minutes: 10, expected: "14:10", left: 20, late: 0, platform: "3", state: "watching", standIn: false }]);
  assert.deepEqual(wallTrainWatches(watchers, true, new Date(now)), []);
  for (; sent.length === 0; now += minute) await watchers.run(new Date(now));
  assert.equal(watchers.list().length, 0);
  assert.deepEqual(wallTrainWatches(watchers, false, new Date(now - minute)).map((one) => [one.state, one.left]), [["due", 10]]);
  assert.deepEqual(wallTrainWatches(watchers, false, new Date(leaves + minute)).map((one) => one.state), ["due"]);
  assert.deepEqual(wallTrainWatches(watchers, false, new Date(leaves + 3 * minute)), [], "gone two minutes after it leaves");
  const picture = withTrainWatchCard(async () => ({ clock: "13:50" }), undefined, () => false);
  assert.deepEqual(await picture(), { clock: "13:50" }, "with the switch off the picture is untouched");
});

test("a fired watch's card is never shown for a watch that was only looked up and refused", async () => {
  const { watchers, follow } = rig();
  const now = at(14 * 60 + 5);
  await added(watchers, { from: "TQA", at: "14:10" }, now);
  await follow.resolve({ from: "TQA", at: "14:10", day, to: "TQC", minutes: 50 }, now);
  assert.deepEqual(wallTrainWatches(watchers, false, new Date(now)).map((one) => one.side), ["leave"]);
});

test("the card puts warned trains first, then cancelled ones, then the rest by minutes left", async () => {
  const { watchers, state } = rig();
  const now = at(13 * 60 + 25);
  await added(watchers, { from: "TQA", at: "14:10" }, now);
  await added(watchers, { from: "TQA", at: "14:10", to: "TQC", minutes: 90 }, now);
  await watchers.run(new Date(now));
  state.cancelled = true;
  await added(watchers, { from: "TQA", at: "14:10", to: "TQB", minutes: 5 }, now);
  assert.deepEqual(wallTrainWatches(watchers, false, new Date(now)).map((one) => [one.state, one.side, one.stop]), [["due", "arrive", "Sample Halt"], ["cancelled", "arrive", "Testford Parkway"], ["watching", "leave", "Testford Central"]]);
});

test("readings: expected from actual, then forecast; the due test; the dot by station codes for the map", () => {
  const watch = { kind: "train-due", from: "Testford Central", fromCode: "TQA", at: "14:10", day, to: null, toCode: null, minutes: 10, stop: "Testford Central", stopCode: "TQA", side: "leave", booked: "14:10", identity: "Q1", date: day, departsMs: leaves, bookedMs: leaves, standIn: false } as TrainWatch;
  const reading = readingOf(made({ late: 3 }), watch, at(14 * 60 + 2));
  assert.deepEqual([reading.expectedMs, reading.late, reading.platform, reading.due, reading.gone], [leaves + 3 * minute, 3, "3", false, false]);
  assert.deepEqual(reading.dot, { kind: "waiting", stop: "TQA", next: null, fraction: 0, reported: false, at: new Date(at(14 * 60 + 2)).toISOString() });
  assert.equal(readingOf(made({ late: 3 }), watch, at(14 * 60 + 3)).due, true);
  assert.equal(readingOf(made({ late: 0, left: true }), watch, at(14 * 60)).gone, true);
  assert.equal(isDue(watch, { ok: false, expectedMs: 0, cancelled: false, gone: false }, leaves), null, "an unread train whose time has long gone isn't due");
  assert.equal(isDue(watch, { ok: false, expectedMs: null, cancelled: false, gone: false }, leaves), null, "nor one never read");
  assert.equal(isDue(watch, { ok: false, expectedMs: leaves, cancelled: false, gone: false }, leaves - 10 * minute), true, "one last known to leave in ten minutes still warns on time");
  assert.equal(readingOf(made({ late: 0, cancelled: true }), watch, at(13 * 60)).due, true);
});

test("POST /watchers takes a train-due watch only with the train follower; without it the answer is the same as before", async () => {
  const quiet = createWatchers({ sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } }, send: async () => undefined });
  const off = Fastify();
  off.register(watcherRoutes, { prefix: "/watchers", features: allOn, watchers: quiet });
  const refused = await off.inject({ method: "POST", url: "/watchers", payload: { kind: "train-due", from: "TQA", at: "14:10" } });
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: "kind must be one of download-finished, disk-free-below, service-answering" }]);
  const { watchers } = rig();
  const on = Fastify();
  on.register(watcherRoutes, { prefix: "/watchers", features: allOn, watchers, now: () => new Date(at(12 * 60)) });
  const ok = await on.inject({ method: "POST", url: "/watchers", payload: { kind: "train-due", from: "TQA", at: "14:10", minutes: 12 } });
  assert.deepEqual([ok.statusCode, ok.json().minutes, ok.json().id], [200, 12, "0a1b2c3d"]);
  const extra = await on.inject({ method: "POST", url: "/watchers", payload: { kind: "train-due", from: "TQA", at: "14:10", hours: 2 } });
  assert.deepEqual([extra.statusCode, extra.json()], [400, { error: "A train-due watcher takes only kind, from, at, day, to and minutes" }]);
  const disk = await on.inject({ method: "POST", url: "/watchers", payload: { kind: "disk-free-below", percent: 9 } });
  assert.equal(disk.statusCode, 200, "the other kinds work as before");
  const cancelled = await on.inject({ method: "DELETE", url: "/watchers/0a1b2c3d" });
  assert.equal(cancelled.statusCode, 200);
});

test("with the stand-in, a real client follows a made-up train end to end and shares the client's kept reads", async () => {
  const date = "2026-03-11";
  const train = trainsOn(date).find((one) => one.line.id === "A" && one.start === 14 * 60 + 3);
  assert.ok(train !== undefined);
  let now = londonLocalMs(date, 13 * 60);
  const client = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(() => now), now: () => now });
  const sent: Notification[] = [];
  const watchers = createWatchers({ sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } }, send: async (one) => void sent.push(one), makeId: () => "4a1b2c3d" });
  watchers.useTrains(createTrainFollow(client));
  const result = await addTrainWatch(watchers, watchers.trains() as NonNullable<ReturnType<Watchers["trains"]>>, { kind: "train-due", from: "Alpha Central", at: "14:03", day: date, to: "Hotel Halt" }, new Date(now));
  assert.equal(result.code, 200);
  for (; now < londonLocalMs(date, 15 * 60 + 30) && sent.length === 0; now += minute) await watchers.run(new Date(now));
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, /^The 14:03 (gets in in 10 minutes, at 14:\d\d|is cancelled, so it won't get in)/);
  const used = 800 - client.budget().left.day;
  assert.ok(used <= 20, `reads used: ${used}`);
});

test("what goes to the phone through ntfy.sh never names a station, the train's origin or anything Realtime Trains wrote: fixed words, times, lateness and the platform only", () => {
  const leave = { minutes: 10, side: "leave", stop: "Testford Central", at: "14:10", from: "Testford Central", booked: "14:10" } as TrainWatch;
  const arrive = { ...leave, side: "arrive", stop: "Sample Halt", booked: "14:50" } as TrainWatch;
  const near: TrainReading = { askedAt: 0, ok: true, expectedMs: leaves + 2 * minute, cancelled: false, gone: false, platform: "3", late: 2, dot: null, due: true };
  const all = [leave, arrive].flatMap((watch) => [near, { ...near, gone: true }, { ...near, cancelled: true }, undefined].map((reading) => trainNotification(watch, reading, leaves - 8 * minute)));
  for (const one of all) {
    assert.equal(one.title, "Home Hub: your train");
    assert.ok(!/Testford|Sample|Central|Halt/.test(`${one.title} ${one.message}`), one.message);
  }
});

test("a watched train reads through the hour's last reads, which the explorer's pages and searches leave for it", async () => {
  const date = "2026-03-11";
  let now = londonLocalMs(date, 13 * 60);
  const plain = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(() => now), now: () => now, budget: createBudget(() => now, { minute: 100, hour: pageReserve + 1, day: 1_000 }) });
  const explorerSide = explorerClientFor({ standIn: true, token: "", tokenKind: "access" }, { now: () => now });
  assert.ok(explorerSide.reserving !== undefined);
  const pages = reserved(plain, pageReserve);
  await pages.lineUp("XAC", now, now + 3_600_000);
  await assert.rejects(pages.lineUp("XHH", now, now + 3_600_000), (error: RttError) => error.reserve, "the pages are at the reserve");
  const sent: Notification[] = [];
  const watchers = createWatchers({ sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } }, send: async (one) => void sent.push(one), makeId: () => "0a1b2c3d" });
  watchers.useTrains(createTrainFollow(watcherClient(pages)));
  const result = await addTrainWatch(watchers, watchers.trains() as NonNullable<ReturnType<Watchers["trains"]>>, { kind: "train-due", from: "Alpha Central", at: "14:03", day: date, to: "Hotel Halt" }, new Date(now));
  assert.equal(result.code, 200);
  for (; now < londonLocalMs(date, 15 * 60 + 30) && sent.length === 0; now += minute) await watchers.run(new Date(now));
  assert.equal(sent.length, 1, "the watch still fired");
});

test("each watched train adds 12 to the reserve the explorer's pages leave, so three watches still all fire while a greedy page reads all hour", async () => {
  assert.equal(perWatchReserve, 12);
  const date = "2026-03-11";
  let now = londonLocalMs(date, 13 * 60);
  const plain = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(() => now), now: () => now });
  const pages = reserved(plain, "page");
  const sent: Notification[] = [];
  let id = 0;
  const watchers = createWatchers({ sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } }, send: async (one) => void sent.push(one), makeId: () => `0a1b2c3${id++}` });
  watchers.useTrains(createTrainFollow(watcherClient(pages)));
  plain.addReserve?.(watchReserve(() => watchers.list()));
  assert.equal(plain.reserve?.(), pageReserve);
  for (const at of ["13:18", "13:33", "13:48"]) {
    const result = await addTrainWatch(watchers, watchers.trains() as NonNullable<ReturnType<Watchers["trains"]>>, { kind: "train-due", from: "Alpha Central", at, day: date }, new Date(now));
    assert.equal(result.code, 200);
  }
  assert.equal(plain.reserve?.(), pageReserve + 36);
  const trains = trainsOn(date);
  let greedy = 0;
  let refused = 0;
  for (let tick = 0; tick < 120 && sent.length < 3; tick += 1) {
    for (let i = 0; i < 2; i += 1) {
      const train = trains[(greedy++) % trains.length];
      await pages.service(train.identity, date).catch((error: RttError) => (error.reserve ? (refused += 1) : undefined));
    }
    if (tick % 2 === 0) await watchers.run(new Date(now));
    now += 30_000;
  }
  assert.equal(sent.length, 3, "every watch fired");
  assert.ok(refused > 0, "the greedy page was held back at the reserve");
  assert.ok(sent.every((one) => /^The 1[34]:\d\d leaves in 10 minutes/.test(one.message)), sent.map((one) => one.message).join(" | "));
});
