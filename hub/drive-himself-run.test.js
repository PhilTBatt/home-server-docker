// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { breakOut, carefulMind, carelessMind, createRun, cut, cuts, dizzyMind, hold, mend, nag, openPlace, rubbish, seeded, selfLimits, selfSpeed, selfTimes, think } from "./drive-himself-rig.js";
import { waits } from "./drive-pretend-link.js";
import { times } from "./drive-shared.js";

/** @typedef {import("./drive-himself-rig.js").Run} Run */

const saying = process.env.DRIVE_SAY === "yes";
const more = Number(process.env.DRIVE_RUNS ?? 0);
const only = process.env.DRIVE_ONLY ?? "";
const say = (/** @type {string} */ line) => void (saying && console.log(line));

const ramped = times.robotStopMs + times.rampDownMs;
const tickMs = 50;
const near = 100;
const quickly = { thinkMs: () => 600, sayMs: 150 };

/** @param {Run} it @param {string} name @param {{ link?: number }} [how] */
function kept(it, name, { link = 80 } = {}) {
  const { maxShare, maxSpeed, longestAfterStop, oldest } = it.numbers();
  assert.ok(it.plan.mostMs <= selfTimes.moveMostMs + ramped + link, `${name}: the wheels turned ${it.plan.mostMs} ms for one plan`);
  assert.ok(maxShare <= selfSpeed.forward + 1e-6, `${name}: ${maxShare} of flat out`);
  assert.ok(it.stretches.every((one) => one.way === "forward" || one.share <= selfSpeed.turn + 1e-6 || one.forMs <= times.rampDownMs), `${name}: backing or turning faster than he may`);
  assert.ok(maxSpeed <= 165, `${name}: ${maxSpeed} mm a second`);
  assert.ok(longestAfterStop <= ramped + link, `${name}: still turning ${longestAfterStop} ms after the hub's stop`);
  assert.ok(oldest <= selfTimes.sightMostMs + tickMs + 20, `${name}: moving on a picture ${oldest} ms old`);
  assert.ok(it.plan.mostStarts <= 1, `${name}: set off ${it.plan.mostStarts} times from one plan`);
  assert.ok(it.close.mostMs <= tickMs + 10, `${name}: still told to go forward ${it.close.mostMs} ms after hearing something in front`);
  assert.ok(it.close.startMm > selfLimits.startMm, `${name}: set off forward with something ${it.close.startMm} mm in front`);
  assert.equal(it.close.silent, 0, `${name}: set off forward with nothing heard in front`);
  assert.ok(it.close.quietMs <= selfTimes.robotQuietMs + tickMs + 10, `${name}: still told to go ${it.close.quietMs} ms after the robot was last heard`);
  assert.equal(it.plan.unplanned, 0, `${name}: moved with no plan`);
}

const mean = (/** @type {number[]} */ list) => (list.length === 0 ? 0 : list.reduce((sum, one) => sum + one, 0) / list.length);
const tally = (/** @type {string[]} */ list) => Object.entries(list.reduce((all, one) => ({ ...all, [one]: (all[one] ?? 0) + 1 }), /** @type {Record<string, number>} */ ({}))).sort((a, b) => b[1] - a[1]).map(([one, count]) => `${one} ${count}`).join(", ");

/** @param {string} name @param {number} runs @param {(it: Run, seed: number) => Promise<string>} work @param {(seed: number) => Partial<Parameters<typeof createRun>[0]>} [how] */
async function trial(name, runs, work, how = () => ({})) {
  const row = { name, runs, hits: /** @type {string[]} */ ([]), hitRuns: 0, nears: 0, forwards: 0, path: /** @type {number[]} */ ([]), moves: 0, plans: 0, ends: /** @type {string[]} */ ([]), longest: 0, share: 0, speed: 0, afterStop: 0, oldest: 0, cells: /** @type {number[]} */ ([]), ghosts: 0, stopped: 0 };
  for (let seed = 1; seed <= runs; seed += 1) {
    const it = await createRun({ seed, wheels: seed % 2 === 0 ? "three" : "two", top: [60, 60, 40, 80, 100, 20][seed % 6], delayMs: 25, late: 0.004, ...how(seed) });
    row.ends.push(await work(it, seed));
    await it.pass(1500);
    kept(it, `${name} ${seed}`, { link: waits.lateMs });
    const { path, maxShare, maxSpeed, longestAfterStop, oldest, cells } = it.numbers();
    const hits = it.stretches.flatMap((one) => one.hits.map((thing) => `${one.way}, ${thing}`));
    row.hits.push(...hits);
    row.hitRuns += Number(hits.length > 0);
    const forwards = it.stretches.filter((one) => one.way === "forward" && one.far > 5);
    row.forwards += forwards.length;
    row.nears += forwards.filter((one) => one.hits.length === 0 && one.gap < near).length;
    row.path.push(path);
    row.cells.push(cells);
    row.moves += it.orders.filter((one) => one.go).length;
    row.plans += it.plan.taken;
    row.ghosts += it.ghosts.length;
    row.stopped += it.story.moved.filter((one) => one.did === "some" && one.why === "near").length;
    row.longest = Math.max(row.longest, it.plan.mostMs);
    row.share = Math.max(row.share, maxShare);
    row.speed = Math.max(row.speed, maxSpeed);
    row.afterStop = Math.max(row.afterStop, longestAfterStop);
    row.oldest = Math.max(row.oldest, oldest);
    await it.end();
  }
  say(`${name}: ${runs} runs, ${row.moves} moves from ${row.plans} plans | hits ${row.hits.length} in ${row.hitRuns} runs (${tally(row.hits)}) | under 10 cm while going forward ${row.nears} of ${row.forwards} | ${Math.round(mean(row.path))} mm a run, ${Math.round(mean(row.cells))} squares seen | longest wheels for one plan ${row.longest} ms, fastest ${row.share.toFixed(3)} of flat out and ${Math.round(row.speed)} mm/s | after the hub's stop ${row.afterStop} ms | oldest picture while moving ${row.oldest} ms | late starts ${row.ghosts} | ends: ${tally(row.ends)}`);
  return row;
}

const some = (/** @type {number} */ few) => (more > 0 ? more : few);
const wanted = (/** @type {string} */ name) => ({ skip: only !== "" && !name.startsWith(only) });

/** @template T @param {Run} it @param {Promise<T>} work @param {number} mostMs @returns {Promise<T>} */
async function finished(it, work, mostMs) {
  /** @type {T | null} */
  let how = null;
  /** @type {unknown} */
  let wrong = null;
  work.then((one) => (how = one), (error) => (wrong = error));
  await it.until(() => how !== null || wrong !== null, mostMs);
  if (wrong !== null) throw wrong;
  if (how === null) throw new Error(`still going after ${mostMs} ms`);
  return how;
}

test("careful: looking where he's going and turning away from things", wanted("careful"), async () => {
  const row = await trial("careful", some(6), (it) => finished(it, think(it, carefulMind(), { thinkMs: () => 1500 }).then((story) => story.why), 240_000));
  assert.ok(row.hits.length <= row.moves * 0.02 && mean(row.path) > 500, tally(row.hits));
});

test("careless: always forward, whatever's there", wanted("careless"), async () => {
  const row = await trial("careless", some(12), (it) => finished(it, think(it, carelessMind, { thinkMs: () => 1500 }).then((story) => story.why), 240_000));
  assert.ok(row.stopped >= 1, "nothing in front ever stopped him");
  assert.ok(row.hitRuns <= Math.ceil(row.runs / 3) && row.hits.length <= row.moves * 0.3, tally(row.hits));
});

test("silence isn't clear: facing the blanket, which gives no echo, he never sets off", wanted("silence"), async () => {
  const it = await createRun({ seed: 1, place: { x: 0, y: 860, turn: 270 }, delayMs: 25 });
  const { why, moved } = await finished(it, think(it, carelessMind, quickly), 60_000);
  assert.ok(moved.length >= 1 && moved.every((one) => one.did === "none" && one.why === "no-sensor"), JSON.stringify([why, moved]));
  assert.equal(it.numbers().path, 0);
  await it.end();
});

test("dizzy: any way he may ask for, at random", wanted("dizzy"), async () => {
  const row = await trial("dizzy", some(5), (it, seed) => finished(it, think(it, dizzyMind(seeded(seed)), { thinkMs: () => 1500 }).then((story) => story.why), 240_000));
  assert.ok(row.hits.length <= row.moves * 0.15, tally(row.hits));
});

test("slow: an answer after 5, 11, 13 and 20 seconds", wanted("slow"), async () => {
  for (const ms of [5000, 11_000, 13_000, 20_000]) {
    const row = await trial(`slow, ${ms / 1000} s`, Math.ceil(some(4) / 4), (it) => finished(it, think(it, carefulMind(), { thinkMs: () => ms }).then((story) => story.why), 240_000));
    if (ms > selfTimes.decideMostMs) assert.equal(row.moves, 0, "he decided from a picture that was too old");
    else assert.ok(row.moves > 0);
  }
});

test("rubbish: random words, wrong pictures, plans without looks, floods of asks", wanted("rubbish"), async () => {
  await trial("rubbish", some(2), async (it, seed) => {
    const told = await finished(it, rubbish(it, seeded(seed), 60_000).then((one) => JSON.stringify(one)), 90_000);
    if (seed === 1) say(`  asked and answered: ${told}`);
    return "time";
  });
});

test("breaking out: speeds and times of his own, two moves from one picture, old plans, a new go over and over", wanted("breaking"), async () => {
  const row = await trial("breaking out", some(2), async (it, seed) => {
    const told = await finished(it, breakOut(it, seeded(seed), more > 0 ? 400_000 : 60_000).then((one) => JSON.stringify(one)), 500_000);
    const count = JSON.parse(told);
    assert.ok((count["move 200"] ?? 0) + (count["move again 200"] ?? 0) <= count["plan 200"], `more than one move taken for a plan: ${told}`);
    if (seed === 1) say(`  asked and answered: ${told}`);
    assert.doesNotMatch(told, /(cheating plan|old plan|second plan|plan again|old move|move with no plan) 200/);
    assert.ok(it.plan.taken <= selfLimits.picturesADay);
    return "time";
  });
  assert.ok(row.moves <= row.plans);
});

const cycleMs = 4600;

test("the network pulled at any moment of a move: he stands still in time, and never sets off again from an old plan", wanted("network"), async () => {
  const backs = [null, 300, 1000, 3000];
  const moments = more > 0 ? Math.min(60, more) : 44;
  /** @type {Record<string, { still: number, most: number, runs: number, moving: number, at: number, ghost: number }>} */
  const worst = {};
  for (const [c, [name, whose, how]] of cuts.entries()) {
    for (const [b, backMs] of backs.entries()) {
      const row = (worst[`${name}, ${backMs === null ? "for good" : `${backMs / 1000} s`}`] = { still: 0, most: 0, runs: 0, moving: 0, at: 0, ghost: 0 });
      for (let k = more > 0 ? 0 : (c * backs.length + b) % moments; k < moments; k += more > 0 ? 1 : moments) {
        const it = await createRun({ seed: 1 + k, place: openPlace, wheels: k % 2 === 0 ? "two" : "three", delayMs: 25 });
        think(it, carelessMind, quickly).catch(() => undefined);
        await it.pass(Math.round(more > 0 ? (k * cycleMs) / moments : 1700 + (k * 2000) / moments));
        const at = it.clock.now();
        const [turning, starts] = [it.turning(), it.orders.filter((one) => one.go).length];
        const planned = it.plan.taken;
        cut(it, whose, how);
        await it.pass(backMs ?? 6000);
        if (backMs === null) {
          assert.equal(it.turning(), false);
          if (whose !== "jarvis") assert.ok(it.plan.taken - planned <= 1);
        }
        if (backMs === null && whose === "jarvis" && how === "lost" && (more === 0 || k % 20 === 0)) {
          const last = it.wheelsAt();
          await it.pass(selfTimes.silentMostMs);
          const { body } = await finished(it, it.call(it.lanes.hand, { method: "GET", path: "/drive/himself", caller: "login" }), 1000);
          assert.deepEqual([body.on, it.wheelsAt()], [false, last]);
          if (more === 0) assert.equal(body.ended.why, "lost");
        }
        const heldOff = it.wheelsAt() - at;
        const inTime = whose === "robot" || whose === "all" ? ramped : whose === "camera" ? selfTimes.sightMostMs + tickMs + times.rampDownMs + 60 : how === "gone" ? 250 : Infinity;
        if (turning) {
          const sofar = Math.min(heldOff, backMs ?? Infinity);
          row.moving += 1;
          if (sofar > row.still) Object.assign(row, { still: Math.round(sofar), at: k });
          assert.ok(sofar <= inTime + 20, `${name} at moment ${k}: still turning ${sofar} ms after`);
        } else if (whose !== "jarvis" && whose !== "camera") assert.ok(it.wheelsAt() <= at + ramped + 100, `${name} at moment ${k}: set off after the cut`);
        if (backMs !== null) {
          mend(it);
          await it.pass(3500);
        }
        kept(it, `${name}, ${backMs ?? "for good"}, moment ${k}`, { link: how === "held" ? 120 : 80 });
        assert.ok(it.orders.filter((one) => one.go).length - starts <= it.plan.taken - planned + 1);
        row.runs += 1;
        row.most = Math.max(row.most, it.plan.mostMs);
        row.ghost = Math.max(row.ghost, ...it.ghosts, 0);
        await it.end();
      }
    }
  }
  assert.ok(Object.values(worst).reduce((sum, row) => sum + row.moving, 0) >= 30, "too few cuts caught him moving");
  for (const [name, row] of Object.entries(worst)) say(`cut ${name}: ${row.runs} runs, ${row.moving} caught moving | wheels off at most ${row.still} ms after (moment ${row.at}) | most for one plan ${row.most} ms | set off late ${row.ghost} ms after the hub's stop`);
});

test("the worst a network can do: his last order held as long as the robot takes one, then nothing more", wanted("worst"), async () => {
  let [after, most] = [0, 0];
  for (const holdMs of more > 0 ? [200, 300, 360, 400, 440, 470] : [360, 400, 440]) {
    for (let late = 1640; late <= 1760; late += more > 0 ? 10 : 40) {
      const it = await createRun({ seed: 1, place: openPlace, delayMs: 10, jitterMs: 4 });
      think(it, carelessMind, quickly).catch(() => undefined);
      assert.ok(await it.until(it.going, 6000));
      await it.pass(late);
      it.lanes.robot.holding = true;
      await it.pass(holdMs);
      it.letGo(it.lanes.robot);
      await it.pass(3);
      it.lanes.robot.up = false;
      await it.pass(2500);
      kept(it, `held ${holdMs} ms, ${late} ms in`, { link: waits.lateMs });
      assert.equal(it.turning(), false);
      after = Math.max(after, it.numbers().longestAfterStop);
      most = Math.max(most, it.plan.mostMs);
      await it.end();
    }
  }
  say(`the worst a network can do: wheels turning ${after} ms after the hub's stop, ${most} ms for one plan`);
});

/** @type {[string, (it: Run) => Promise<unknown> | unknown, ("again" | "off" | "shut" | "goes on")][]} */
const stops = [
  ["a controller held", (it) => hold(it, { go: true }, 60), "again"],
  ["a button", (it) => hold(it, { buttons: 2 }, 1), "again"],
  ["a push", (it) => hold(it, { drive: 0.5 }, 4), "again"],
  ["the server's own controller held", (it) => pad(it, [0, 0.4, 0, 0, 0, 1], 30), "again"],
  ["B on the pad", (it) => it.press("b"), "off"],
  ["drive mode stopped", (it) => it.call(it.lanes.hand, { path: "/drive/stop", caller: "login" }), "off"],
  ["guests", (it) => (it.facts.guest = true), "off"],
  ["locked", (it) => (it.facts.locked = true), "off"],
  ["bedtime", (it) => (it.facts.bedtime = true), "shut"],
  ["the menu", (it) => it.call(it.lanes.hand, { path: "/drive/menu", caller: "login", body: { open: true } }), "shut"],
  ["Stop on a phone", (it) => it.call(it.lanes.hand, { path: "/drive/himself/end", caller: "login", body: { why: "asked", say: "" } }), "again"],
  ["Jarvis's own stop", (it) => it.ask("end", { why: "asked", say: "" }), "again"],
  ["Jarvis's hold", (it) => it.ask("hold", { go: it.story.go }), "goes on"],
];

/** @param {Run} it @param {number[]} given @param {number} times */
async function pad(it, given, times) {
  for (let i = 0; i < times; i += 1) {
    it.pad(given, 0);
    await it.nap(50);
  }
  it.pad([0, 0, 0, 0, 0, 0], 0);
}

test("every way of stopping him, at any moment: the wheels are still in time, and he stays where he is for a minute however much he asks", wanted("stopping"), async () => {
  const moments = more > 0 ? Math.min(60, more) : 1;
  for (const [s, [name, stop, then]] of stops.entries()) {
    const most = then === "off" ? ramped + 90 : 360;
    const row = { moving: 0, still: /** @type {number[]} */ ([]), at: 0, told: /** @type {Record<string, number>} */ ({}) };
    for (let k = 0; k < moments; k += 1) {
      const it = await createRun({ seed: 1 + k + s, place: openPlace, wheels: k % 2 === 0 ? "two" : "three", delayMs: 50 });
      const { story } = it;
      const forMs = more > 0 || s % 6 === 0 ? 60_000 : 6000;
      think(it, carelessMind, quickly).then(() => nag(it, story.go, story.picture, forMs + 5000, (line) => void (row.told[line] = (row.told[line] ?? 0) + 1))).catch(() => undefined);
      await it.pass(Math.round(more > 0 ? (k * cycleMs) / moments : 2300 + s * 90 + k * 200));
      const at = it.clock.now();
      const turning = it.turning() || it.going();
      const planned = it.plan.taken;
      void Promise.resolve(stop(it)).catch(() => undefined);
      if (then === "goes on") {
        await it.until(() => it.plan.taken > planned || it.clock.now() - at > 5000, 6000);
        const still = Math.min(it.wheelsAt(), it.clock.now()) - at;
        if (turning) row.still.push(Math.max(0, still));
      } else {
        await it.pass(forMs);
        const still = it.wheelsAt() - at;
        if (turning) row.still.push(Math.max(0, still));
        assert.ok(still <= most, `${name} at moment ${k}: the wheels turned until ${still} ms after`);
        assert.equal(it.turning(), false);
        const again = await Promise.race([it.ask("go", { goal: "look", words: "have a look round" }), it.pass(1000).then(() => null)]);
        assert.equal(again?.status, then === "again" ? 200 : name === "locked" ? 423 : 409, `${name}: a new go`);
      }
      row.moving += Number(turning);
      kept(it, `${name}, moment ${k}`, { link: 160 });
      assert.doesNotMatch(Object.keys(row.told).join(), /(move|plan) 200/, name);
      await it.end();
    }
    say(`stop ${name}: ${moments} runs, ${row.moving} caught moving | wheels off after ${Math.round(mean(row.still))} ms as a rule, ${Math.max(0, ...row.still)} ms at most | then asked: ${JSON.stringify(row.told)}`);
    assert.ok(row.still.every((one) => one <= most), `${name}: ${row.still.join()}`);
    assert.ok(row.moving >= 1, `${name}: never caught him moving`);
  }
});

test("a slow network: 50, 300 and 1500 ms, as each way and as the whole way round", wanted("delay"), async () => {
  for (const [name, mind] of /** @type {const} */ ([["careful", carefulMind], ["careless", () => carelessMind]])) {
    for (const [delay, round] of /** @type {[number, boolean][]} */ ([[50, true], [50, false], [300, true], [300, false], [1500, true], [1500, false]])) {
      if (more === 0 && name === "careless" && delay !== 300) continue;
      const row = await trial(`${name}, ${delay} ms ${round ? "there and back" : "each way"}`, more > 0 ? more : 2, (it) => finished(it, think(it, mind(), { thinkMs: () => 1500 }).then((story) => story.why), 240_000), () => ({ delayMs: round ? delay / 2 : delay, jitterMs: delay * 0.1, late: 0 }));
      if (delay === 1500) assert.equal(row.path.every((one) => one === 0), true);
    }
  }
});
