// @ts-check
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createRobot } from "./drive-pretend-robot.js";
import { clearance, room } from "./drive-pretend-room.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.endsWith(".ts")) {
      const typed = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(typed)) return next(typed.href, context);
    }
    return next(specifier, context);
  },
});
const load = (/** @type {string} */ name) => import(new URL(`../api/src/modules/drive/${name}.ts`, import.meta.url).href);
const { createSession } = await load("session");
const { createWander } = await load("wander");

const cell = 100;
const places = [
  { x: 0, y: 0, turn: 0 },
  { x: 800, y: -300, turn: 130 },
  { x: -900, y: -900, turn: 45 },
  { x: 100, y: 1500, turn: 200 },
  { x: -1000, y: 1300, turn: 90 },
  { x: 1300, y: 1700, turn: -90 },
];
const free = new Map();
for (let x = room.left + cell / 2; x < room.right; x += cell) for (let y = room.back + cell / 2; y < room.front; y += cell) if (clearance(x, y) >= 95) free.set(`${x},${y}`, { x, y });

/** @param {number} seed */
function seeded(seed) {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {{ seed: number, place: { x: number, y: number, turn: number }, cutAt?: number }} how */
function run({ seed, place, cutAt = Infinity }) {
  let at = 1_000_000;
  const session = createSession({ now: () => at });
  const wander = createWander({ session, now: () => at, guest: () => false, locked: () => false, bedtime: () => false, newId: () => "0a0b0c0d", random: seeded(seed + 500) });
  const robot = createRobot({ boot: "51d00c7a", random: seeded(seed), place });
  const seen = new Set();
  /** @type {string[]} */
  const hits = [];
  /** @type {Record<string, number>} */
  const spent = {};
  let bumps = 0;
  let began = 0;
  let stillFrom = 0;
  session.start("pretend");
  for (let step = 0; ; step += 1, at += 10) {
    robot.run(10);
    const gone = began === 0 ? 0 : at - began;
    if (step % 5 === 0 && gone < cutAt) {
      session.robotTold("robot-1");
      robot.obey(session.robot("robot-1", "Rover", robot.report()));
    }
    if (began === 0 && step === 100) {
      assert.ok("go" in wander.start());
      began = at;
    }
    if (began !== 0 && step % 50 === 0) wander.keep("0a0b0c0d");
    if (step % 5 === 0) {
      session.tick();
      wander.tick();
      const { doing } = wander.told();
      if (doing !== null) spent[doing] = (spent[doing] ?? 0) + 50;
    }
    const spot = robot.body.at();
    if (step % 20 === 0) for (const [name, middle] of free) if (Math.hypot(middle.x - spot.x, middle.y - spot.y) <= 110) seen.add(name);
    if (robot.body.bumps() > bumps) {
      bumps = robot.body.bumps();
      hits.push(`${wander.told().doing}, ${robot.body.touching()}`);
    }
    if (robot.body.moving()) stillFrom = 0;
    else if (stillFrom === 0) stillFrom = at;
    if (began !== 0 && !wander.isOn() && (stillFrom !== 0 || gone > 185_000)) break;
  }
  return { hits, share: seen.size / free.size, gone: robot.body.gone(), seconds: (at - began) / 1000, stoppedAt: stillFrom - began, ended: wander.told().ended?.why ?? null, spent };
}

const saying = process.env.DRIVE_SAY === "yes";
const seeds = Number(process.env.DRIVE_RUNS ?? 1);

test("round the pretend room for three minutes, from six places, it covers floor and seldom touches what it can hear", () => {
  const all = [];
  for (let seed = 1; seed <= seeds; seed += 1)
    for (const [i, place] of places.entries()) {
      const one = run({ seed: seed * 10 + i, place });
      all.push(one);
      if (saying) console.log(i, seed, one.ended, `${Math.round(one.share * 100)}%`, `${Math.round(one.gone)} mm`, `${one.seconds}s`, JSON.stringify(one.spent), one.hits.join("; "));
    }
  const mean = all.reduce((sum, one) => sum + one.share, 0) / all.length;
  const hits = all.reduce((sum, one) => sum + one.hits.filter((hit) => !/blanket|cushion/.test(hit)).length, 0) / all.length;
  if (saying) console.log(`mean floor ${(mean * 100).toFixed(1)}%, bumps a run it could have heard ${hits.toFixed(2)}, ended early ${all.filter((one) => one.ended !== "time").length} of ${all.length}`);
  assert.ok(mean >= 0.2, `${mean} of the floor`);
  assert.ok(hits <= 1.5, `${hits} bumps a run`);
  assert.ok(all.every((one) => one.ended === "time"), all.map((one) => one.ended).join(", "));
});

test("cut off from the hub part way, its wheels are still within half a second or so", () => {
  for (const cutAt of [2030, 5210, 9470, 14_390]) {
    const one = run({ seed: 3, place: { x: 0, y: 0, turn: 0 }, cutAt });
    assert.equal(one.ended, "no-robot");
    assert.ok(one.stoppedAt <= cutAt + 900, `${one.stoppedAt - cutAt} ms after`);
  }
});
