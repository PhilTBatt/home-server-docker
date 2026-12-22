import assert from "node:assert/strict";
import { test } from "node:test";
import { createDoor, leaseMs, pollMs, settleMs, staleMs, watchMsOf, type DoorEvent, type Doorway, type Opener, type Reading } from "./machine.js";
import { createHoldRelay } from "./relay.js";
import { createDoorwaySensor } from "./sensor.js";
import { pretendDoor, pretendOpenerHost, pretendSensorHost } from "./stand-in.js";
import { memoryStore } from "./store.js";

const travelMs = 4000;
const watchMs = watchMsOf(travelMs);

function rig(more: { store?: ReturnType<typeof memoryStore>; opener?: (real: Opener) => Opener; doorway?: (real: Doorway) => Doorway; allowMs?: number } = {}) {
  let at = Date.parse("2026-12-22T10:00:00.000Z");
  const now = () => new Date(at);
  const world = pretendDoor({ now, travelMs });
  const store = more.store ?? memoryStore();
  const events: DoorEvent[] = [];
  let locked = false;
  const relay = createHoldRelay({ host: pretendOpenerHost, fetcher: world.fetcher });
  const sensor = createDoorwaySensor({ host: pretendSensorHost, now, fetcher: world.fetcher });
  const make = () => createDoor({ opener: more.opener?.(relay) ?? relay, doorway: more.doorway?.(sensor) ?? sensor, now, store, locked: () => locked, report: (event) => void events.push(event), travelMs: more.allowMs ?? travelMs });
  let door = make();
  const sets = () => world.asked.filter((one) => one.includes("Switch.Set")).map((one) => one.split("?")[1]);
  return {
    world,
    store,
    events,
    now,
    sets,
    closes: () => sets().filter((one) => one.includes("on=false")).length,
    get door() {
      return door;
    },
    restart: () => (door = make()),
    lock: (on: boolean) => void (locked = on),
    wait: (ms: number) => void (at += ms),
    async ticks(count: number) {
      for (let i = 0; i < count; i++) {
        at += pollMs;
        await door.tick();
      }
    },
    async run(ms: number) {
      for (let passed = 0; passed < ms; passed += pollMs) {
        at += pollMs;
        await door.tick();
      }
    },
  };
}

async function closing(more: Parameters<typeof rig>[0] = {}) {
  const r = rig(more);
  await r.door.load();
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs);
  assert.equal(r.door.view().state, "closing");
  return r;
}

const kinds = (events: DoorEvent[]) => events.map((event) => `${event.kind}${"why" in event ? `:${event.why}` : ""}${"by" in event ? `:${event.by}` : ""}`);

test("a close waits until the doorway has been clear for the settle time, then closes on a lease it keeps renewing, and ends only when the door's own sensor says shut, with the relay let go for good", async () => {
  const r = rig();
  await r.door.load();
  assert.deepEqual([r.door.view().state, r.door.view().closeWhy], ["open", "sensor"]);
  await r.ticks(1);
  assert.equal(r.door.view().closeWhy, null);
  assert.equal(await r.door.close("voice"), "checking");
  await r.run(settleMs - pollMs);
  assert.deepEqual([r.door.view().state, r.closes(), r.store.kept()], ["checking", 0, "missing"]);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.sets().at(-1), r.store.kept()], ["closing", "id=0&on=false&toggle_after=2", { closing: true, fault: null }]);
  await r.run(travelMs - pollMs);
  assert.deepEqual([r.door.view().state, r.door.view().doorway.shut], ["closing", false]);
  assert.ok(r.sets().every((one) => one === "id=0&on=false&toggle_after=2"));
  assert.equal(r.sets().length, travelMs / pollMs);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.sets().at(-1), r.world.relayOn(), r.world.position(), r.store.kept()], ["closed", "id=0&on=false", false, 0, { closing: false, fault: null }]);
  r.wait(60_000);
  assert.equal(r.world.relayOn(), false);
  assert.deepEqual(kinds(r.events), ["closing:voice", "closed"]);
  assert.equal(await r.door.close("phone"), "closed");
});

test("a dog walking in at any tick of a close stops it within one poll: the door is told to stop and open, nothing is latched, and it is never tried again by itself", async () => {
  const ticks = (settleMs + travelMs) / pollMs;
  for (let when = 0; when <= ticks; when++) {
    const r = rig();
    await r.door.load();
    assert.equal(await r.door.close("phone"), "checking");
    await r.ticks(when);
    const was = r.door.view().state;
    if (was === "closed") continue;
    r.world.dog(true);
    await r.ticks(1);
    assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.relayOn()], ["stopped", "doorway", null, true], `tick ${when}`);
    if (was === "closing") assert.deepEqual(r.sets().slice(-2), ["id=0&on=true", "id=0&on=true"], `tick ${when}`);
    else assert.equal(r.closes(), 0, `tick ${when}`);
    assert.equal(r.store.kept() === "missing" ? false : r.store.kept() !== "damaged" && (r.store.kept() as { closing: boolean }).closing, false, `tick ${when}`);
    const sent = r.closes();
    r.world.dog(false);
    await r.run(30_000);
    assert.deepEqual([r.closes(), r.world.relayOn(), r.door.view().state], [sent, true, "stopped"], `tick ${when}`);
    assert.equal(await r.door.close("phone"), "checking", `tick ${when}`);
  }
});

test("a close is refused outright when the doorway isn't clear, the sensor is silent, its answer isn't a plain yes or no, or its reading is old", async () => {
  const r = rig();
  await r.door.load();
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
  await old.door.load();
  assert.equal(await old.door.close("phone"), "sensor");
  const ahead = rig({ doorway: () => ({ clear: async (): Promise<Reading> => ({ clear: true, shut: false, at: new Date(ahead.now().getTime() + staleMs + 1) }) }) });
  await ahead.door.load();
  assert.equal(await ahead.door.close("phone"), "sensor");
});

test("the sensor going quiet or stale mid-close opens the door and latches a fault: nothing closes again until it's cleared", async () => {
  const r = await closing();
  await r.ticks(3);
  r.world.sensorGone(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.world.relayOn()], ["stopped", "sensor", "sensor", true]);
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
  assert.equal(await r.door.close("phone"), "checking");

  let stale = false;
  const s = await closing({ doorway: (real) => ({ clear: async () => (stale ? { clear: true, shut: false, at: new Date(s.now().getTime() - staleMs - 1) } : real.clear()) }) });
  stale = true;
  await s.ticks(1);
  assert.deepEqual([s.door.view().state, s.door.view().fault?.why, s.world.relayOn()], ["stopped", "sensor", true]);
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
  assert.equal(r.world.relayOn(), true);
  const before = r.world.asked.length;
  await r.ticks(3);
  assert.equal(r.world.asked.length - before, 6);
  r.world.openerGone(false);
  await r.ticks(1);
  assert.deepEqual([r.sets().at(-1), r.door.view().answering], ["id=0&on=true", true]);
  assert.equal(await r.door.clearFault(), "cleared");
});

test("an opener that says the door went back to open by itself mid-close is a fault", async () => {
  const r = await closing();
  r.wait(leaseMs + 1);
  await r.door.tick();
  assert.deepEqual([r.door.view().state, r.door.view().fault?.why, r.world.relayOn()], ["stopped", "lease", true]);
});

test("a hub that restarts mid-close finds the door marked closing, stops it and latches a fault", async () => {
  const r = await closing();
  await r.ticks(2);
  assert.equal(r.world.relayOn(), false);
  r.restart();
  await r.door.load();
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault?.why, r.world.relayOn(), r.sets().at(-1)], ["stopped", "restart", "restart", true, "id=0&on=true"]);
  assert.deepEqual(r.store.kept(), { closing: false, fault: { why: "restart", at: r.door.view().fault?.at } });
  assert.equal(await r.door.close("phone"), "fault");
  const damaged = rig({ store: memoryStore("damaged") });
  await damaged.door.load();
  assert.deepEqual([damaged.door.view().fault?.why, await damaged.door.close("phone")], ["file", "fault"]);
});

test("a hub that is shutting down mid-close opens the door and latches a fault", async () => {
  const r = await closing();
  await r.door.shutDown();
  assert.deepEqual([r.door.view().state, r.door.view().fault?.why, r.world.relayOn()], ["stopped", "shutdown", true]);
});

test("lockdown: nothing opens or closes, a close being checked is dropped, and one under way is stopped without a fault", async () => {
  const r = rig();
  await r.door.load();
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
  assert.deepEqual([c.door.view().state, c.door.view().stopped, c.door.view().fault, c.world.relayOn(), c.sets().at(-1)], ["stopped", "lockdown", null, true, "id=0&on=true"]);
  assert.deepEqual(kinds(c.events), ["closing:phone", "stopped:lockdown"]);
  await c.run(20_000);
  assert.equal(c.closes(), c.sets().filter((one) => one.includes("on=false")).length);
  assert.equal(c.world.relayOn(), true);
});

test("two requests at once: a second close is told it's already closing, and an open or a stop beats a close that's under way", async () => {
  const r = rig();
  await r.door.load();
  assert.deepEqual(await Promise.all([r.door.close("phone"), r.door.close("voice")]), ["checking", "already"]);
  await r.run(settleMs + 2 * pollMs);
  const tick = r.door.tick();
  const [opened] = await Promise.all([r.door.open("phone"), tick]);
  assert.deepEqual([opened, r.door.view().state, r.world.relayOn(), r.door.view().fault, r.store.kept()], ["opening", "opening", true, null, { closing: false, fault: null }]);
  assert.equal(await r.door.stop(), "stopped");
  await r.run(travelMs);
  assert.deepEqual([r.door.view().state, r.world.relayOn()], ["stopped", true]);

  const s = await closing();
  const under = s.door.tick();
  assert.equal(await s.door.stop(), "stopped");
  await under;
  assert.deepEqual([s.door.view().state, s.door.view().stopped, s.door.view().fault, s.world.relayOn()], ["stopped", "asked", null, true]);
  assert.equal(await s.door.stop(), "still");
  const sent = s.closes();
  await s.run(10_000);
  assert.equal(s.closes(), sent);
});

test("a stop that arrives while the last check before closing is still waiting on the sensor wins: the relay is never let go", async () => {
  let gate: Promise<void> | null = null;
  let release = () => {};
  const r = rig({ doorway: (real) => ({ clear: async () => (gate === null ? real.clear() : gate.then(() => real.clear())) }) });
  await r.door.load();
  assert.equal(await r.door.close("phone"), "checking");
  await r.run(settleMs - pollMs);
  gate = new Promise((done) => (release = done));
  r.wait(pollMs);
  const tick = r.door.tick();
  const stop = r.door.stop();
  release();
  assert.deepEqual([await stop, await tick], ["stopped", undefined]);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped, r.world.relayOn(), r.store.kept()], [0, "stopped", "asked", true, { closing: false, fault: null }]);
});

test("opening needs no sensor, clears nothing latched, and a silent opener says so", async () => {
  const r = rig();
  await r.door.load();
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
  assert.deepEqual([slow.door.view().state, slow.world.relayOn()], ["closing", false]);
  await slow.ticks(1);
  assert.deepEqual([slow.door.view().state, slow.door.view().stopped, slow.door.view().fault?.why, slow.world.relayOn(), slow.sets().at(-1)], ["stopped", "slow", "slow", true, "id=0&on=true"]);
  const stuck = await closing();
  stuck.world.sensorSays({ clear: true, shut: false });
  await stuck.run(watchMs - pollMs);
  assert.deepEqual([stuck.door.view().state, stuck.world.position(), stuck.sets().includes("id=0&on=false")], ["closing", 0, false]);
  await stuck.ticks(1);
  assert.deepEqual([stuck.door.view().state, stuck.door.view().fault?.why, stuck.world.relayOn()], ["stopped", "slow", true]);
  const shut = rig();
  await shut.door.load();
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
  assert.deepEqual([r.door.view().state, r.world.position() > 0, r.world.relayOn()], ["closing", true, false]);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.world.relayOn()], ["stopped", "doorway", true]);
});

test("a door the hub closed that is opened by something else, a push or the opener's own button, is watched as it comes down by itself: a dog in the doorway makes the hub take hold, and otherwise it does nothing", async () => {
  const r = await closing();
  await r.run(travelMs);
  assert.equal(r.door.view().state, "closed");
  const sent = r.sets().length;
  r.world.pushedOpen();
  await r.run(2000);
  assert.deepEqual([r.door.view().state, r.door.view().doorway.shut, r.sets().length, r.world.relayOn()], ["closed", false, sent, false]);
  r.world.dog(true);
  await r.ticks(1);
  assert.deepEqual([r.door.view().state, r.door.view().stopped, r.door.view().fault, r.world.relayOn(), r.sets().slice(sent)], ["stopped", "doorway", null, true, ["id=0&on=true", "id=0&on=true"]]);
  const quiet = await closing();
  await quiet.run(travelMs);
  const before = quiet.sets().length;
  quiet.world.pushedOpen();
  await quiet.run(travelMs + 4000);
  assert.deepEqual([quiet.door.view().state, quiet.door.view().doorway.shut, quiet.sets().length], ["closed", true, before]);
  quiet.world.pushedOpen();
  quiet.lock(true);
  await quiet.run(2000);
  quiet.world.dog(true);
  await quiet.run(1000);
  assert.deepEqual([quiet.sets().length, quiet.world.relayOn()], [before, false]);
});

test("a close never starts unless the hub could first save that it's closing, so a restart can't miss it", async () => {
  const r = rig();
  await r.door.load();
  await r.door.close("phone");
  r.store.fail(true);
  await r.run(settleMs + 5 * pollMs);
  assert.deepEqual([r.closes(), r.door.view().state, r.door.view().stopped], [0, "stopped", "file"]);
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

test("for random runs of dogs, dead sensors, a vanishing opener, lockdowns and requests, the relay is never left closing for longer than one poll while the doorway isn't known to be clear", async () => {
  const part = pollMs / 4;
  let closingSteps = 0;
  let caught = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const pick = random(seed);
    const r = rig();
    await r.door.load();
    let dog = false;
    let sensorGone = false;
    let openerGone = false;
    let badSince: number | null = null;
    let upSince = r.now().getTime();
    let lockedNow = false;
    for (let step = 0; step < 1200; step++) {
      const roll = pick();
      const was = openerGone;
      if (roll < 0.015 && r.world.position() > 0) dog = !dog;
      else if (roll < 0.02 || (sensorGone && roll < 0.07)) sensorGone = !sensorGone;
      else if (roll < 0.025 || (openerGone && roll < 0.075)) openerGone = !openerGone;
      else if (roll < 0.028 || (lockedNow && roll < 0.078)) lockedNow = !lockedNow;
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
      const at = r.now().getTime();
      badSince = dog || sensorGone ? (badSince ?? at - part) : null;
      if (!r.world.relayOn() && r.world.position() > 0) closingSteps++;
      if (r.world.relayOn() || r.world.position() === 0 || badSince === null) continue;
      caught++;
      assert.ok(at - badSince <= leaseMs + pollMs + part, `seed ${seed} step ${step}: closing for ${at - badSince} ms with the doorway not known clear`);
      assert.ok(openerGone || at - Math.max(badSince, upSince) <= pollMs + part, `seed ${seed} step ${step}: closing for ${at - Math.max(badSince, upSince)} ms with the doorway not known clear and the opener answering`);
    }
  }
  assert.ok(closingSteps > 5000 && caught > 100, `the runs must really close doors and really meet dogs: ${closingSteps} closing steps, ${caught} with the doorway not clear`);
});
