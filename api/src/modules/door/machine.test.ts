import assert from "node:assert/strict";
import { test } from "node:test";
import { createDoor, idleEveryMs, leaseMs, pollMs, settleMs, shutPolls, staleMs, watchMsOf, type DoorEvent, type Doorway, type Opener, type Reading } from "./machine.js";
import { createHoldRelay } from "./relay.js";
import { createDoorwaySensor } from "./sensor.js";
import { pretendDoor, pretendOpenerHost, pretendSensorHost } from "./stand-in.js";
import { memoryStore } from "./store.js";

const travelMs = 4000;
const watchMs = watchMsOf(travelMs);

const homeMs = (shutPolls - 1) * pollMs;

function rig(more: { store?: ReturnType<typeof memoryStore>; opener?: (real: Opener) => Opener; doorway?: (real: Doorway) => Doorway; allowMs?: number } = {}) {
  let at = Date.parse("2026-12-22T10:00:00.000Z");
  let passed = 0;
  const now = () => new Date(at);
  const world = pretendDoor({ now, travelMs });
  const store = more.store ?? memoryStore();
  const events: DoorEvent[] = [];
  let locked = false;
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: world.fetcher });
  const sensor = createDoorwaySensor({ host: pretendSensorHost, now, fetcher: world.fetcher });
  const make = () => createDoor({ opener: more.opener?.(relay) ?? relay, doorway: more.doorway?.(sensor) ?? sensor, now, store, locked: () => locked, report: (event) => void events.push(event), travelMs: more.allowMs ?? travelMs, steady: () => passed });
  let door = make();
  const sets = () => world.asked.filter((one) => one.includes("Switch.Set")).map((one) => one.split("?")[1]);
  return {
    world,
    store,
    events,
    now,
    sets,
    closes: () => sets().filter((one) => one.includes("on=true")).length,
    get door() {
      return door;
    },
    restart: () => (door = make()),
    lock: (on: boolean) => void (locked = on),
    wait: (ms: number) => void ((at += ms), (passed += ms)),
    clockJumps: (ms: number) => void (at += ms),
    async start() {
      await door.load();
      assert.equal(await door.open("phone"), "opening");
      await this.run(travelMs + idleEveryMs);
      assert.deepEqual([door.view().state, world.held()], ["open", true]);
      events.length = 0;
      world.asked.length = 0;
    },
    async ticks(count: number) {
      for (let i = 0; i < count; i++) {
        at += pollMs;
        passed += pollMs;
        await door.tick();
      }
    },
    async run(ms: number) {
      for (let ran = 0; ran < ms; ran += pollMs) {
        at += pollMs;
        passed += pollMs;
        await door.tick();
      }
    },
  };
}

async function closing(more: Parameters<typeof rig>[0] = {}) {
  const r = rig(more);
  await r.start();
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs);
  assert.equal(r.door.view().state, "closing");
  return r;
}

const kinds = (events: DoorEvent[]) => events.map((event) => `${event.kind}${"why" in event ? `:${event.why}` : ""}${"by" in event ? `:${event.by}` : ""}`);

test("a close waits until the doorway has been clear for the settle time, then closes on a lease it keeps renewing, and ends only when the door's own sensor has said shut on three polls running, with the relay let go for good", async () => {
  const r = rig();
  await r.start();
  assert.deepEqual([r.door.view().closeWhy, r.door.view().moving, r.store.kept()], [null, false, { closing: false, fault: null }]);
  assert.equal(await r.door.close("voice"), "checking");
  await r.run(settleMs - pollMs);
  assert.deepEqual([r.door.view().state, r.closes(), r.store.kept()], ["checking", 0, { closing: false, fault: null }]);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.sets().at(-1), r.store.kept()], ["closing", "id=0&on=true&toggle_after=1", { closing: true, fault: null }]);
  await r.run(travelMs - pollMs);
  assert.deepEqual([r.door.view().state, r.door.view().doorway.shut], ["closing", false]);
  assert.ok(r.sets().every((one) => one === "id=0&on=true&toggle_after=1"));
  assert.equal(r.sets().length, travelMs / pollMs);
  await r.ticks(shutPolls - 1);
  assert.deepEqual([r.door.view().state, r.door.view().doorway.shut, r.world.position(), r.store.kept()], ["closing", true, 0, { closing: true, fault: null }]);
  assert.ok(r.sets().every((one) => one === "id=0&on=true&toggle_after=1"));
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.sets().at(-1), r.world.held(), r.world.position(), r.store.kept()], ["closed", "id=0&on=true", false, 0, { closing: false, fault: null }]);
  r.wait(60_000);
  assert.equal(r.world.held(), false);
  assert.deepEqual(kinds(r.events), ["closing:voice", "closed"]);
  assert.equal(await r.door.close("phone"), "closed");
});

test("a dog walking in at any tick of a close stops it within one poll: the door is told to stop and open, nothing is latched, and it is never tried again by itself", async () => {
  const ticks = (settleMs + travelMs) / pollMs;
  for (let when = 0; when <= ticks; when++) {
    const r = rig();
    await r.start();
    assert.equal(await r.door.close("phone"), "checking");
    await r.ticks(when);
    const was = r.door.view().state;
    if (was === "closed") continue;
    r.world.dog(true);
    await r.ticks(1);
    assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.held()], ["stopped", "doorway", null, true], `tick ${when}`);
    if (was === "closing") assert.deepEqual(r.sets().slice(-2), ["id=0&on=false", "id=0&on=false"], `tick ${when}`);
    else assert.equal(r.closes(), 0, `tick ${when}`);
    assert.equal(r.store.kept() === "missing" ? false : r.store.kept() !== "damaged" && (r.store.kept() as { closing: boolean }).closing, false, `tick ${when}`);
    const sent = r.closes();
    r.world.dog(false);
    await r.run(30_000);
    assert.deepEqual([r.closes(), r.world.held(), r.door.view().state], [sent, true, "stopped"], `tick ${when}`);
    assert.equal(await r.door.close("phone"), "checking", `tick ${when}`);
  }
});

test("a close is refused outright when the doorway isn't clear, the sensor is silent, its answer isn't a plain yes or no, or its reading is old", async () => {
  const r = rig();
  await r.start();
  r.world.dog(true);
  assert.equal(await r.door.close("phone"), "doorway");
  r.world.dog(false);
  r.world.sensorGone(true);
  assert.equal(await r.door.close("phone"), "sensor");
  r.world.sensorGone(false);
  for (const body of [{ clear: "true", shut: false }, { clear: 1, shut: false }, { clear: true }, { clear: true, shut: "no" }, { clear: true, shut: null }, {}, [], "clear", null]) {
    r.world.sensorSays(body);
    assert.equal(await r.door.close("phone"), "sensor", JSON.stringify(body));
  }
  assert.deepEqual([r.closes(), r.door.view().state], [0, "open"]);
  const old = rig({ doorway: () => ({ clear: async (): Promise<Reading> => ({ clear: true, shut: false, at: new Date(old.now().getTime() - staleMs - 1) }) }) });
  await old.start();
  assert.equal(await old.door.close("phone"), "sensor");
  const ahead = rig({ doorway: () => ({ clear: async (): Promise<Reading> => ({ clear: true, shut: false, at: new Date(ahead.now().getTime() + staleMs + 1) }) }) });
  await ahead.start();
  assert.equal(await ahead.door.close("phone"), "sensor");
});

test("the sensor going quiet or stale mid-close opens the door and latches a fault: nothing closes again until it's cleared", async () => {
  const r = await closing();
  await r.ticks(3);
  r.world.sensorGone(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.world.held()], ["stopped", "sensor", "sensor", true]);
  assert.deepEqual(kinds(r.events), ["closing:phone", "stopped:sensor", "fault:sensor"]);
  assert.deepEqual(r.store.kept(), { closing: false, fault: { why: "sensor", at: r.door.view().fault?.at } });
  r.world.sensorGone(false);
  await r.run(10_000);
  assert.equal(await r.door.close("phone"), "fault");
  assert.equal(r.door.view().closeWhy, "fault");
  r.restart();
  await r.door.load();
  assert.equal(await r.door.close("phone"), "fault");
  assert.equal(await r.door.clearFault(), "cleared");
  assert.equal(await r.door.clearFault(), "none");
  assert.equal(await r.door.close("phone"), "unknown");
  assert.equal(await r.door.open("phone"), "opening");
  assert.equal(await r.door.close("phone"), "checking");

  let stale = false;
  const s = await closing({ doorway: (real) => ({ clear: async () => (stale ? { clear: true, shut: false, at: new Date(s.now().getTime() - staleMs - 1) } : real.clear()) }) });
  stale = true;
  await s.ticks(1);
  assert.deepEqual([s.door.view().state, s.door.view().fault?.why, s.world.held()], ["stopped", "sensor", true]);
});

test("the opener vanishing mid-close latches a fault and the hub keeps telling it to open until it answers; the relay's own lease opens the door meanwhile", async () => {
  const r = await closing();
  await r.ticks(2);
  r.world.openerGone(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.door.view().answering], ["stopped", "opener", "opener", false]);
  assert.equal(await r.door.clearFault(), "silent");
  assert.equal(await r.door.close("phone"), "fault");
  r.wait(leaseMs);
  assert.equal(r.world.held(), true);
  const before = r.world.asked.length;
  await r.ticks(3);
  assert.equal(r.world.asked.length - before, 6);
  r.world.openerGone(false);
  await r.ticks(1);
  assert.deepEqual([r.sets().at(-1), r.door.view().answering], ["id=0&on=false", true]);
  assert.equal(await r.door.clearFault(), "cleared");
});

test("an opener that says the door went back to open by itself mid-close is a fault", async () => {
  const r = await closing();
  r.wait(leaseMs + 1);
  await r.door.tick();
  assert.deepEqual([r.door.view().state, r.door.view().fault?.why, r.world.held()], ["stopped", "lease", true]);
});

test("a hub that restarts mid-close finds the door marked closing, stops it and latches a fault", async () => {
  const r = await closing();
  await r.ticks(2);
  assert.equal(r.world.held(), false);
  r.restart();
  await r.door.load();
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.world.held(), r.sets().at(-1)], ["stopped", "restart", "restart", true, "id=0&on=false"]);
  assert.deepEqual(r.store.kept(), { closing: false, fault: { why: "restart", at: r.door.view().fault?.at } });
  assert.equal(await r.door.close("phone"), "fault");
  const damaged = rig({ store: memoryStore("damaged") });
  await damaged.door.load();
  assert.deepEqual([damaged.door.view().fault?.why, await damaged.door.close("phone")], ["file", "fault"]);
});

test("a hub that is shutting down mid-close opens the door and latches a fault", async () => {
  const r = await closing();
  await r.door.shutDown();
  assert.deepEqual([r.door.view().state, r.door.view().fault?.why, r.world.held()], ["stopped", "shutdown", true]);
});

test("lockdown: nothing opens or closes, a close being checked is dropped, and one under way is stopped without a fault", async () => {
  const r = rig();
  await r.start();
  r.lock(true);
  assert.deepEqual([await r.door.close("phone"), await r.door.open("phone"), r.door.view().closeWhy, r.sets().length], ["locked", "locked", "locked", 0]);
  r.lock(false);
  assert.equal(await r.door.close("phone"), "checking");
  r.lock(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.closes()], ["stopped", "lockdown", 0]);
  r.lock(false);
  const c = await closing();
  c.lock(true);
  await c.ticks(1);
  assert.deepEqual([c.door.view().state, c.door.view().stopped, c.door.view().fault, c.world.held(), c.sets().at(-1)], ["stopped", "lockdown", null, true, "id=0&on=false"]);
  assert.deepEqual(kinds(c.events), ["closing:phone", "stopped:lockdown"]);
  await c.run(20_000);
  assert.equal(c.closes(), c.sets().filter((one) => one.includes("on=true")).length);
  assert.equal(c.world.held(), true);
});

test("two requests at once: a second close is told it's already closing, and an open or a stop beats a close that's under way", async () => {
  const r = rig();
  await r.start();
  assert.deepEqual(await Promise.all([r.door.close("phone"), r.door.close("voice")]), ["checking", "already"]);
  await r.run(settleMs + 2 * pollMs);
  const tick = r.door.tick();
  const [opened] = await Promise.all([r.door.open("phone"), tick]);
  assert.deepEqual([opened, r.door.view().state, r.world.held(), r.door.view().fault, r.store.kept()], ["opening", "opening", true, null, { closing: false, fault: null }]);
  assert.equal(await r.door.stop(), "stopped");
  await r.run(travelMs);
  assert.deepEqual([r.door.view().state, r.world.held()], ["stopped", true]);

  const s = await closing();
  const under = s.door.tick();
  assert.equal(await s.door.stop(), "stopped");
  await under;
  assert.deepEqual([s.door.view().state, s.door.view().stopped, s.door.view().fault, s.world.held()], ["stopped", "asked", null, true]);
  assert.equal(await s.door.stop(), "still");
  const sent = s.closes();
  await s.run(10_000);
  assert.equal(s.closes(), sent);
});

test("a stop that arrives while the last check before closing is still waiting on the sensor wins: the relay is never let go", async () => {
  let gate: Promise<void> | null = null;
  let release = () => {};
  const r = rig({ doorway: (real) => ({ clear: async () => (gate === null ? real.clear() : gate.then(() => real.clear())) }) });
  await r.start();
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs - pollMs);
  gate = new Promise((done) => (release = done));
  r.wait(pollMs);
  const tick = r.door.tick();
  const stop = r.door.stop();
  release();
  assert.deepEqual([await stop, await tick], ["stopped", undefined]);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped, r.world.held(), r.store.kept()], [0, "stopped", "asked", true, { closing: false, fault: null }]);
});

test("opening needs no sensor, clears nothing latched, and a silent opener says so", async () => {
  const r = rig();
  await r.start();
  r.world.sensorGone(true);
  r.world.dog(true);
  assert.equal(await r.door.open("away"), "opening");
  await r.run(travelMs);
  assert.deepEqual([r.door.view().state, kinds(r.events)], ["open", ["opened:away"]]);
  r.world.openerGone(true);
  assert.equal(await r.door.open("phone"), "silent");
  assert.equal(r.events.length, 1);
});

test("a closing run has a hard time limit: a door that hasn't read shut by then, because it's slow or its shut sensor never says so, is opened with a fault, and nothing but that sensor ever ends a close", async () => {
  const slow = await closing({ allowMs: 2000 });
  await slow.run(watchMsOf(2000) - pollMs);
  assert.deepEqual([slow.door.view().state, slow.world.held()], ["closing", false]);
  await slow.ticks(1);
  assert.deepEqual([slow.door.view().state, slow.door.view().stopped, slow.door.view().fault?.why, slow.world.held(), slow.sets().at(-1)], ["stopped", "slow", "slow", true, "id=0&on=false"]);
  const stuck = await closing();
  stuck.world.sensorSays({ clear: true, shut: false });
  await stuck.run(watchMs - pollMs);
  assert.deepEqual([stuck.door.view().state, stuck.world.position(), stuck.sets().includes("id=0&on=true")], ["closing", 0, false]);
  await stuck.ticks(1);
  assert.deepEqual([stuck.door.view().state, stuck.door.view().fault?.why, stuck.world.held()], ["stopped", "slow", true]);
  const shut = rig();
  await shut.start();
  shut.world.sensorSays({ clear: true, shut: true });
  assert.deepEqual([await shut.door.close("phone"), shut.closes()], ["closed", 0]);
});

test("a door whose own obstacle stop sends it back mid-close is still being watched when it comes down again, however long that takes within the limit", async () => {
  const r = await closing();
  await r.run(2000);
  r.wait(pollMs / 2);
  r.world.dog(true);
  r.wait(pollMs / 4);
  r.world.dog(false);
  r.wait(pollMs / 4);
  await r.door.tick();
  assert.equal(r.door.view().state, "closing");
  await r.run(travelMs - 2000 - pollMs);
  assert.deepEqual([r.door.view().state, r.world.position() > 0, r.world.held()], ["closing", true, false]);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.world.held()], ["stopped", "doorway", true]);
});

test("a door the hub closed that is opened by something else, a push or the opener's own button, is watched as it comes down by itself: a dog in the doorway makes the hub take hold, and otherwise it does nothing", async () => {
  const r = await closing();
  await r.run(travelMs + homeMs);
  assert.equal(r.door.view().state, "closed");
  const sent = r.sets().length;
  r.world.pushedOpen();
  await r.run(2000);
  assert.deepEqual([r.door.view().state, r.door.view().doorway.shut, r.sets().length, r.world.held()], ["closed", false, sent, false]);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.held(), r.sets().slice(sent)], ["stopped", "doorway", null, true, ["id=0&on=false", "id=0&on=false"]]);
  const quiet = await closing();
  await quiet.run(travelMs + homeMs);
  const before = quiet.sets().length;
  quiet.world.pushedOpen();
  await quiet.run(travelMs + 4000);
  assert.deepEqual([quiet.door.view().state, quiet.door.view().doorway.shut, quiet.sets().length], ["closed", true, before]);
  quiet.world.pushedOpen();
  quiet.lock(true);
  await quiet.run(2000);
  quiet.world.dog(true);
  await quiet.run(1000);
  assert.deepEqual([quiet.sets().length, quiet.world.held()], [before, false]);
});

test("a close never starts unless the hub could first save that it's closing, so a restart can't miss it", async () => {
  const r = rig();
  await r.start();
  await r.door.close("phone");
  r.store.fail(true);
  await r.run(settleMs + 5 * pollMs);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped], [0, "stopped", "file"]);
});

test("not clear always beats shut: a shut contact that reads shut while the beam is broken never ends a close, never counts as closed, and makes the hub take hold of a door coming down by itself", async () => {
  const r = await closing();
  await r.ticks(3);
  r.world.sensorSays({ clear: false, shut: true });
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.held(), r.sets().slice(-2), r.sets().includes("id=0&on=true")], ["stopped", "doorway", null, true, ["id=0&on=false", "id=0&on=false"], false]);
  assert.deepEqual(kinds(r.events), ["closing:phone", "stopped:doorway"]);
  await r.ticks(10);
  assert.deepEqual([r.door.view().closeWhy, await r.door.close("phone"), r.closes() > 0, r.world.held()], ["doorway", "doorway", true, true]);
  const late = await closing();
  await late.run(travelMs);
  assert.deepEqual([late.door.view().state, late.door.view().doorway.shut], ["closing", true]);
  late.world.sensorSays({ clear: false, shut: true });
  await late.ticks(1);
  assert.deepEqual([late.door.view().state, late.door.view().stopped, late.world.held()], ["stopped", "doorway", true]);
  const loose = await closing();
  await loose.run(travelMs + homeMs);
  loose.world.pushedOpen();
  await loose.run(2000);
  loose.world.sensorSays({ clear: false, shut: true });
  await loose.ticks(1);
  assert.deepEqual([loose.door.view().state, loose.door.view().stopped, loose.world.held()], ["stopped", "doorway", true]);
});

test("one shut reading doesn't end the watch: a contact that reads shut early or chatters leaves the door on its lease, still watched, until it has read shut three polls running", async () => {
  const r = await closing();
  await r.ticks(3);
  for (let round = 0; round < 3; round++) {
    r.world.sensorSays({ clear: true, shut: true });
    await r.ticks(shutPolls - 1);
    r.world.sensorSays({ clear: true, shut: false });
    await r.ticks(1);
  }
  assert.deepEqual([r.door.view().state, r.sets().includes("id=0&on=true"), r.store.kept()], ["closing", false, { closing: true, fault: null }]);
  r.world.sensorSays(undefined);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.world.held()], ["stopped", "doorway", true]);
  const dead = await closing();
  dead.world.sensorSays({ clear: true, shut: true });
  await dead.ticks(shutPolls - 1);
  dead.wait(leaseMs);
  assert.equal(dead.world.held(), true, "a hub that dies after an early shut reading leaves the relay to take hold by itself");
});

test("a door coming down by itself after a hub close is held, with a fault, the moment its sensor stops answering or answers rubbish", async () => {
  for (const fail of [(world: ReturnType<typeof rig>["world"]) => world.sensorGone(true), (world: ReturnType<typeof rig>["world"]) => world.sensorSays({ clear: "yes", shut: false })]) {
    const r = await closing();
    await r.run(travelMs + homeMs);
    assert.equal(r.door.view().state, "closed");
    r.world.pushedOpen();
    await r.run(2000);
    assert.equal(r.world.held(), false);
    r.world.dog(true);
    fail(r.world);
    await r.ticks(1);
    assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.world.held(), r.sets().slice(-2)], ["stopped", "sensor", "sensor", true, ["id=0&on=false", "id=0&on=false"]]);
    assert.deepEqual(kinds(r.events).slice(-2), ["stopped:sensor", "fault:sensor"]);
  }
  const shut = await closing();
  await shut.run(travelMs + homeMs);
  const sent = shut.sets().length;
  shut.world.sensorGone(true);
  await shut.run(6000);
  assert.deepEqual([shut.door.view().state, shut.door.view().fault, shut.sets().length], ["closed", null, sent]);
});

test("the relay is never let go on a reading that went old while the hub was saving that it's closing", async () => {
  const kept = memoryStore();
  let slowDisk = 0;
  const r = rig({ store: { ...kept, save: async (one) => (one.closing && r.wait(slowDisk), kept.save(one)) } });
  await r.start();
  assert.equal(await r.door.close("phone"), "checking");
  slowDisk = staleMs + 1;
  await r.run(settleMs);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.held(), kept.kept()], [0, "stopped", "sensor", null, true, { closing: false, fault: null }]);
  slowDisk = staleMs - pollMs;
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs);
  assert.equal(r.door.view().state, "closing");
});

test("the settle time and the time limit are counted on a clock that can't be stepped: the wall clock jumping forward doesn't shorten the settle, and jumping back doesn't stretch the limit", async () => {
  const r = rig();
  await r.start();
  assert.equal(await r.door.close("phone"), "checking");
  r.clockJumps(60_000);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.closes()], ["checking", 0]);
  await r.run(settleMs - 2 * pollMs);
  assert.deepEqual([r.door.view().state, r.closes()], ["checking", 0]);
  await r.ticks(1);
  assert.equal(r.door.view().state, "closing");
  const stuck = await closing();
  stuck.world.sensorSays({ clear: true, shut: false });
  await stuck.run(watchMs - pollMs);
  assert.equal(stuck.door.view().state, "closing");
  stuck.clockJumps(-3_600_000);
  await stuck.ticks(1);
  assert.deepEqual([stuck.door.view().state, stuck.door.view().stopped, stuck.door.view().fault?.why], ["stopped", "slow", "slow"]);
});

test("a close that was marked on disk but dropped because an open came in and the opener was silent isn't left marked, so a restart doesn't take it for a hub that died mid-close", async () => {
  const kept = memoryStore();
  let gate: Promise<void> | null = null;
  let release = () => {};
  const r = rig({ store: { ...kept, save: async (one) => (one.closing && gate !== null ? gate.then(() => kept.save(one)) : kept.save(one)) } });
  await r.start();
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs - pollMs);
  gate = new Promise((done) => (release = done));
  r.wait(pollMs);
  const tick = r.door.tick();
  await new Promise((done) => setImmediate(done));
  r.world.openerGone(true);
  const open = r.door.open("phone");
  release();
  assert.deepEqual([await open, await tick], ["silent", undefined]);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped, kept.kept()], [0, "stopped", "opener", { closing: false, fault: null }]);
  r.world.openerGone(false);
  r.restart();
  await r.door.load();
  assert.deepEqual([r.door.view().fault, r.events.filter((event) => event.kind === "fault")], [null, []]);
});

test("after a restart the hub doesn't know where the door is, held or let go: a close is refused with nothing sent, and only an open, asked for, makes it known again", async () => {
  for (const shut of [false, true]) {
    const r = shut ? await closing() : rig();
    if (shut) await r.run(travelMs + homeMs);
    else await r.start();
    assert.equal(r.door.view().state, shut ? "closed" : "open");
    r.restart();
    await r.door.load();
    const sent = r.sets().length;
    await r.run(5000);
    assert.deepEqual([r.door.view().state, r.door.view().closeWhy, r.door.view().moving, r.door.view().doorway.shut, r.door.view().fault], ["unknown", "unknown", false, shut, null]);
    assert.deepEqual([await r.door.close("phone"), await r.door.close("voice"), r.sets().length, r.world.held()], ["unknown", "unknown", sent, !shut]);
    assert.equal(await r.door.open("phone"), "opening");
    await r.run(travelMs);
    assert.deepEqual([r.door.view().state, r.door.view().closeWhy, r.world.held(), await r.door.close("phone")], ["open", null, true, "checking"]);
  }
  const mid = await closing();
  mid.restart();
  await mid.door.load();
  assert.equal(await mid.door.clearFault(), "cleared");
  await mid.run(travelMs);
  assert.deepEqual([mid.door.view().closeWhy, await mid.door.close("phone")], ["unknown", "unknown"]);
  const silent = rig();
  silent.world.openerGone(true);
  await silent.door.load();
  await silent.ticks(1);
  assert.deepEqual([silent.door.view().state, silent.door.view().closeWhy, await silent.door.close("phone")], ["unknown", "opener", "opener"]);
});

test("a door the hub closed before it restarted is still watched if something opens it: a dog in the doorway as it comes down makes the hub take hold", async () => {
  const r = await closing();
  await r.run(travelMs + homeMs);
  r.restart();
  await r.door.load();
  r.world.pushedOpen();
  await r.run(2000);
  assert.deepEqual([r.door.view().state, r.door.view().moving, r.world.held()], ["unknown", true, false]);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.world.held()], ["stopped", "doorway", true]);
});

test("the relay box losing its power at any tick of a close, or after it, holds the door open at once and never leaves it let go: not while it's dark, not when it comes back, and not until a new close is asked for", async () => {
  const ticks = (settleMs + travelMs) / pollMs + 20;
  for (let when = 0; when <= ticks; when++) {
    for (const darkMs of [pollMs / 2, 5 * pollMs, 30_000]) {
      const r = rig();
      await r.start();
      assert.equal(await r.door.close("phone"), "checking");
      await r.ticks(when);
      r.world.relayPower(false);
      const asked = r.closes();
      assert.equal(r.world.held(), true, `tick ${when}: held the moment the power goes`);
      const step = Math.min(darkMs, pollMs);
      for (let dark = 0; dark < darkMs; dark += step) {
        r.wait(step);
        assert.equal(r.world.held(), true, `tick ${when}: held while it's dark`);
        if (step === pollMs) await r.door.tick();
      }
      r.world.relayPower(true);
      assert.equal(r.world.held(), true, `tick ${when}: held as it comes back`);
      const started = when * pollMs >= settleMs;
      for (let after = 0; after < 100; after++) {
        await r.ticks(1);
        if (started) assert.equal(r.world.held(), true, `tick ${when}, ${after} ticks after it came back`);
      }
      if (started) {
        assert.ok(r.closes() - asked <= 1, `tick ${when}`);
        assert.equal(r.world.position(), 1, `tick ${when}: the door is open again`);
        assert.notEqual(r.door.view().state, "closed", `tick ${when}`);
      }
    }
  }
});

test("a relay box that loses its power with the door shut lets it open, and the hub never goes on calling it closed", async () => {
  const r = await closing();
  await r.run(travelMs + homeMs);
  assert.equal(r.door.view().state, "closed");
  r.world.relayPower(false);
  await r.run(travelMs + 2000);
  assert.deepEqual([r.door.view().state, r.door.view().closeWhy, r.door.view().answering, r.door.view().doorway.shut, r.world.position()], ["unknown", "opener", false, false, 1]);
  r.world.relayPower(true);
  await r.run(2000);
  assert.deepEqual([r.door.view().state, r.door.view().closeWhy, r.world.held(), await r.door.close("phone")], ["unknown", "unknown", true, "unknown"]);
  const blink = await closing();
  await blink.run(travelMs + homeMs);
  blink.world.relayPower(false);
  blink.world.relayPower(true);
  await blink.run(2000);
  assert.deepEqual([blink.door.view().state, blink.world.held()], ["open", true]);
});

test("a relay something else lets go while the hub means to hold the door is noticed within two seconds, whatever the hub last did, and the doorway is watched as it comes down", async () => {
  for (const before of ["open", "stopped", "opening"] as const) {
    const r = rig();
    await r.start();
    if (before === "stopped") {
      assert.equal(await r.door.close("phone"), "checking");
      assert.equal(await r.door.stop(), "stopped");
    }
    if (before === "opening") assert.equal(await r.door.open("phone"), "opening");
    assert.equal(r.door.view().state, before);
    const other = createHoldRelay({ host: pretendOpenerHost, fetcher: r.world.fetcher });
    assert.equal(await other.close(null), "ok");
    if (before !== "opening") {
      assert.deepEqual([await r.door.stop(), r.world.held()], ["stopped", true], `${before}: a stop before the hub has noticed still holds it`);
      assert.equal(await r.door.stop(), "still");
      assert.equal(await other.close(null), "reopened");
    }
    await r.run(2000);
    assert.deepEqual([r.door.view().state, r.door.view().moving, r.world.held()], ["closed", true, false], before);
    r.world.dog(true);
    await r.ticks(1);
    assert.deepEqual([r.door.view().state, r.door.view().stopped, r.world.held()], ["stopped", "doorway", true], before);
  }
});

test("a stop is never refused: in a lockdown, with the sensor silent, with the door coming down by itself or its position unknown, the relay takes hold; only a door that has just read shut or is already held is left alone", async () => {
  const late = await closing();
  late.lock(true);
  assert.deepEqual([await late.door.stop(), late.world.held(), late.door.view().stopped], ["stopped", true, "asked"]);
  const opening = rig();
  await opening.start();
  await opening.door.open("phone");
  opening.lock(true);
  assert.deepEqual([opening.door.view().moving, await opening.door.stop(), opening.world.held(), opening.door.view().moving], [true, "stopped", true, false]);
  const loose = await closing();
  await loose.run(travelMs + homeMs);
  loose.world.pushedOpen();
  loose.lock(true);
  await loose.run(2200);
  assert.deepEqual([loose.door.view().moving, loose.world.held()], [true, false]);
  loose.world.sensorGone(true);
  assert.deepEqual([await loose.door.stop(), loose.world.held(), loose.door.view().moving], ["stopped", true, false]);
  const blind = await closing();
  await blind.run(travelMs + homeMs);
  blind.world.pushedOpen();
  blind.world.sensorGone(true);
  assert.deepEqual([await blind.door.stop(), blind.world.held()], ["stopped", true]);
  const lost = await closing();
  await lost.run(travelMs + homeMs);
  lost.restart();
  await lost.door.load();
  lost.world.pushedOpen();
  assert.deepEqual([await lost.door.stop(), lost.world.held()], ["stopped", true]);
  const shut = await closing();
  await shut.run(travelMs + homeMs);
  assert.deepEqual([await shut.door.stop(), shut.world.held(), await shut.door.stop()], ["still", false, "still"]);
});

test("a door that comes down by itself in a lockdown is held by nothing but a stop, and stops counting as moving once it reads shut", async () => {
  const r = await closing();
  await r.run(travelMs + homeMs);
  r.lock(true);
  r.world.pushedOpen();
  await r.run(2000);
  assert.equal(r.door.view().moving, true);
  await r.run(travelMs);
  assert.deepEqual([r.door.view().moving, r.door.view().state, r.world.held()], [false, "closed", false]);
});

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

test("for random runs of dogs, dead sensors, a vanishing opener, a relay box losing its power, lockdowns and requests, the relay is never left closing for longer than one poll while the doorway isn't known to be clear, and never let go by a power cut", async () => {
  const part = pollMs / 4;
  let closingSteps = 0;
  let caught = 0;
  let cuts = 0;
  let cutsMidClose = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const pick = random(seed);
    const r = rig();
    await r.start();
    let dog = false;
    let sensorGone = false;
    let openerGone = false;
    let badSince: number | null = null;
    let upSince = r.now().getTime();
    let lockedNow = false;
    let powered = true;
    let heldSince: number | null = null;
    const closesStarted = () => r.events.filter((event) => event.kind === "closing").length;
    for (let step = 0; step < 1200; step++) {
      const roll = pick();
      const was = openerGone;
      if (roll < 0.015 && r.world.position() > 0) dog = !dog;
      else if (roll < 0.02 || (sensorGone && roll < 0.07)) sensorGone = !sensorGone;
      else if (roll < 0.025 || (openerGone && roll < 0.075)) openerGone = !openerGone;
      else if (roll >= 0.6 && roll < (powered ? 0.605 : 0.65)) {
        if (powered && !r.world.held()) cutsMidClose++;
        powered = !powered;
        r.world.relayPower(powered);
        if (!powered) cuts++;
        heldSince = closesStarted();
      } else if (roll < 0.028 || (lockedNow && roll < 0.078)) lockedNow = !lockedNow;
      if (r.world.position() === 0) dog = false;
      if (was && !openerGone) upSince = r.now().getTime();
      r.world.dog(dog);
      r.world.sensorGone(sensorGone);
      r.world.openerGone(openerGone);
      r.lock(lockedNow);
      if (roll >= 0.1 && roll < 0.2) await r.door.close(pick() < 0.5 ? "phone" : "voice");
      else if (roll >= 0.2 && roll < 0.21) await r.door.open("phone");
      else if (roll >= 0.21 && roll < 0.215) await r.door.stop();
      else if (roll >= 0.25 && roll < 0.3) await r.door.clearFault();
      if (step % 4 === 0) await r.door.tick();
      r.wait(part);
      if (heldSince !== null && closesStarted() > heldSince) heldSince = null;
      if (!powered || heldSince !== null) assert.equal(r.world.held(), true, `seed ${seed} step ${step}: let go after a power cut with no close asked for since`);
      const at = r.now().getTime();
      badSince = dog || sensorGone ? (badSince ?? at - part) : null;
      if (!r.world.held() && r.world.position() > 0) closingSteps++;
      if (r.world.held() || r.world.position() === 0 || badSince === null) continue;
      caught++;
      assert.ok(at - badSince <= leaseMs + pollMs + part, `seed ${seed} step ${step}: closing for ${at - badSince} ms with the doorway not known clear`);
      assert.ok(openerGone || at - Math.max(badSince, upSince) <= pollMs + part, `seed ${seed} step ${step}: closing for ${at - Math.max(badSince, upSince)} ms with the doorway not known clear and the opener answering`);
    }
  }
  assert.ok(closingSteps > 5000 && caught > 100, `the runs must really close doors and really meet dogs: ${closingSteps} closing steps, ${caught} with the doorway not clear`);
  assert.ok(cuts > 200 && cutsMidClose > 40, `the runs must really cut the power, some of it mid-close: ${cuts} cuts, ${cutsMidClose} with the relay let go`);
});
