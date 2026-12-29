import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { test } from "node:test";
import { internetAnswer, internetWindowMs, internetWords, middleMs, slowestConnection } from "./answer-times.js";
import type { Connection } from "./list.js";
import { createConnectionStatus, fetchChannels, timesMost, watchFetches } from "./status.js";

const madeUp: Connection[] = ["alpha", "beta"].map((id) => ({ id, name: `The ${id}`, hosts: [`${id}.example`], switches: ["ALPHA"], on: () => true }));
const ok = { ok: true, status: 200 } as const;

function made() {
  const clock = { ms: 10_000_000 };
  const status = createConnectionStatus({ list: madeUp, now: () => clock.ms });
  return { clock, status };
}

test("the middle value isn't moved by one very slow answer", () => {
  assert.deepEqual([middleMs([]), middleMs([120]), middleMs([100, 9_000, 120]), middleMs([100, 200])], [null, 120, 120, 150]);
});

test("how long each answer took is kept from the ask to its first byte, the last twenty per connection, with nothing about what was asked", () => {
  const { status } = made();
  let tick = 0;
  const stop = watchFetches(status, () => tick);
  try {
    for (let i = 1; i <= timesMost + 3; i++) {
      const request = { origin: "https://alpha.example", path: "/secret-path?key=1" };
      channel(fetchChannels.create).publish({ request });
      tick += i;
      channel(fetchChannels.headers).publish({ request, response: { statusCode: i % 2 === 0 ? 200 : 503 } });
    }
    const failed = { origin: "https://beta.example", path: "/" };
    channel(fetchChannels.create).publish({ request: failed });
    tick += 500;
    channel(fetchChannels.error).publish({ request: failed, error: Object.assign(new Error("x"), { code: "ENOTFOUND" }) });
  } finally {
    stop();
  }
  assert.deepEqual(status.times("alpha").map((one) => one.ms), Array.from({ length: timesMost }, (_, i) => i + 4));
  assert.deepEqual(status.times("beta"), [], "no answer has no time");
  assert.deepEqual(Object.keys(status.times("alpha")[0]), ["at", "ms"]);
  assert.deepEqual(status.times("nothing"), []);
});

test("the slowest is the one whose middle answer is longest, and only once it has answered three times", () => {
  const { status } = made();
  assert.equal(slowestConnection(status), null);
  for (const ms of [100, 110, 120]) status.answered("alpha", ok, ms);
  for (const ms of [900, 800]) status.answered("beta", ok, ms);
  assert.deepEqual(slowestConnection(status), { id: "alpha", name: "The alpha", ms: 110 });
  status.answered("beta", { ok: false, why: "limited", status: 429 }, 850);
  assert.deepEqual(slowestConnection(status), { id: "beta", name: "The beta", ms: 850 });
});

test("the internet is answering, with the middle time of the last ten minutes, not answering, or not asked lately, and never a guess", () => {
  const { status, clock } = made();
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "not asked lately");
  status.answered("alpha", ok, 100);
  status.answered("beta", ok, 140);
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "answering, 120 ms");
  clock.ms += internetWindowMs;
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "not asked lately");
  status.answered("alpha", { ok: false, why: "limited", status: 429 });
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "not asked lately", "one service refusing isn't the internet being down");
  status.answered("alpha", { ok: false, why: "unreachable", status: null });
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "not answering");
  status.answered("beta", ok, 1_240);
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "answering, 1.2 s");
});

test("once two services that were answering have both stopped getting through, with no answer from anything since, the internet isn't answering, without waiting ten minutes for the old answers to go", () => {
  const { status, clock } = made();
  const words = () => internetWords(internetAnswer(status, clock.ms));
  status.answered("alpha", ok, 100);
  status.answered("beta", ok, 140);
  clock.ms += 30_000;
  status.answered("alpha", { ok: false, why: "slow", status: null });
  assert.equal(words(), "answering, 120 ms", "one service on its own isn't the internet being down");
  status.answered("alpha", { ok: false, why: "slow", status: null });
  assert.equal(words(), "answering, 120 ms", "nor the same one twice");
  status.answered("beta", { ok: false, why: "unreachable", status: null });
  assert.equal(words(), "not answering");
  clock.ms += 1_000;
  status.answered("alpha", { ok: false, why: "refused", status: 401 }, 180);
  assert.equal(words(), "answering, 140 ms", "any answer at all means it's back");
});

test("two services that never answer don't make the internet look down while another one does", () => {
  const clock = { ms: 10_000_000 };
  const status = createConnectionStatus({ list: [...madeUp, { id: "gamma", name: "The gamma", hosts: ["gamma.example"], switches: ["GAMMA"], on: () => true }], now: () => clock.ms });
  status.answered("gamma", ok, 100);
  clock.ms += 30_000;
  for (const id of ["alpha", "beta"]) status.answered(id, { ok: false, why: "unreachable", status: null });
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "answering, 100 ms");
});

test("two services that are only slow don't make the internet look down", () => {
  const { status, clock } = made();
  for (const id of ["alpha", "beta"]) status.answered(id, ok, 100);
  clock.ms += 30_000;
  for (const id of ["alpha", "beta"]) status.answered(id, { ok: false, why: "slow", status: null });
  assert.equal(internetWords(internetAnswer(status, clock.ms)), "answering, 100 ms");
});
