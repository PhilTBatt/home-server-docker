// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dragged, homeLook, padWords, pinched, readLook, sendEveryMs, wirePad } from "./bench-pad.js";

/** @param {Partial<{ look: unknown, status: number }>} [more] */
function rig(more = {}) {
  /** @type {Record<string, ((event: any) => void)[]>} */
  const on = {};
  /** @type {{ path: string, body: any }[]} */
  const sent = [];
  /** @type {string[]} */
  const said = [];
  let at = 1_000;
  let inFlight = 0;
  let most = 0;
  const element = /** @type {any} */ ({ addEventListener: (/** @type {string} */ name, /** @type {any} */ run) => void (on[name] = [...(on[name] ?? []), run]), removeEventListener: (/** @type {string} */ name, /** @type {any} */ run) => void (on[name] = (on[name] ?? []).filter((one) => one !== run)) });
  const pad = wirePad(element, (words) => void said.push(words), {
    now: () => at,
    wait: (run, ms) => {
      at += ms;
      run();
    },
    ask: async (path, body) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      sent.push({ path, body });
      await Promise.resolve();
      inFlight -= 1;
      return body === undefined ? { status: 200, reply: { look: more.look ?? homeLook } } : { status: more.status ?? 200, reply: more.status === undefined ? { rev: 1, kept: true } : { error: "Not now" } };
    },
  });
  const fire = (/** @type {string} */ name, /** @type {number} */ x, /** @type {number} */ y, pointerId = 1) => {
    for (const run of on[name] ?? []) run({ pointerId, clientX: x, clientY: y });
  };
  const settle = async () => {
    for (let one = 0; one < 60; one += 1) await Promise.resolve();
  };
  return { pad, sent, said, fire, settle, turns: () => sent.filter((one) => one.body?.seq !== undefined).map((one) => one.body), most: () => most, tick: (/** @type {number} */ ms) => void (at += ms) };
}

test("dragging across turns it round and round, dragging down tips it inside its limits, and pinching zooms inside its own", () => {
  assert.deepEqual(dragged(homeLook, 90, 0), { yaw: 45, pitch: 32, zoom: 1 });
  assert.equal(dragged(homeLook, -90, 0).yaw, 315);
  assert.deepEqual([dragged(homeLook, 0, 999).pitch, dragged(homeLook, 0, -999).pitch], [85, 5]);
  assert.deepEqual([pinched(homeLook, 2).zoom, pinched(homeLook, 99).zoom, pinched(homeLook, 0.01).zoom, pinched(homeLook, Number.NaN)], [2, 3, 0.5, homeLook]);
  assert.deepEqual([readLook({ look: { yaw: 10, pitch: 40, zoom: 9 } }), readLook({ look: { yaw: "10", pitch: 40, zoom: 1 } }), readLook(null)], [{ yaw: 10, pitch: 40, zoom: 3 }, null, null]);
});

test("the first touch asks how it's turned now, so it carries on from there and never jumps back", async () => {
  const { sent, fire, settle, turns } = rig({ look: { yaw: 100, pitch: 40, zoom: 1.5 } });
  fire("pointerdown", 0, 0);
  fire("pointermove", 20, 0);
  await settle();
  assert.equal(sent[0]?.path, "/api/bench");
  assert.deepEqual([turns()[0].yaw, turns()[0].pitch, turns()[0].zoom], [110, 40, 1.5]);
});

test("moves are sent one at a time, no closer than the gap, and the last place the finger was always gets there", async () => {
  const { fire, settle, turns, most } = rig();
  fire("pointerdown", 0, 0);
  await settle();
  for (let x = 1; x <= 40; x += 1) fire("pointermove", x, 0);
  await settle();
  assert.ok(turns().length <= 3, String(turns().length));
  assert.deepEqual([turns().at(-1).yaw, most()], [20, 1]);
  const seqs = turns().map((/** @type {{ seq: number }} */ one) => one.seq);
  assert.ok(seqs.every((/** @type {number} */ one, /** @type {number} */ index) => index === 0 || one > seqs[index - 1]));
  assert.equal(1_000 / sendEveryMs, 20);
});

test("two fingers zoom and don't turn, a finger lifted goes back to turning, and a third is ignored", async () => {
  const { fire, settle, turns } = rig();
  fire("pointerdown", 0, 0, 1);
  fire("pointerdown", 100, 0, 2);
  fire("pointerdown", 50, 50, 3);
  fire("pointermove", 200, 0, 2);
  fire("pointermove", 90, 90, 3);
  await settle();
  assert.deepEqual([turns().at(-1).zoom, turns().at(-1).yaw], [2, 0]);
  fire("pointerup", 200, 0, 2);
  fire("pointermove", 10, 0, 1);
  await settle();
  assert.equal(turns().at(-1).yaw, 5);
});

test("Straighten puts it back, a refusal is said, and a closed pad sends nothing", async () => {
  const { pad, sent, said, fire, settle } = rig({ status: 409 });
  await pad.straighten();
  assert.deepEqual([sent.at(-1), said.at(-1)], [{ path: "/api/bench/look", body: { reset: true } }, "Not now."]);
  assert.deepEqual([padWords(200, null), padWords(429, { error: "Too many" }), padWords(500, null)], ["", "", "The hub replied 500."]);
  pad.close();
  const before = sent.length;
  fire("pointerdown", 0, 0);
  fire("pointermove", 9, 0);
  await settle();
  assert.equal(sent.length, before);
});
