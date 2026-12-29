import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightView } from "../lights/room.js";
import { keepLights, lightsFreshMs, lightsOldMs } from "./lights-kept.js";

const lamp = (brightness: number): LightView => ({ id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: true, on: true, brightness, warmth: null, colour: null }) as LightView;

test("a wall left up reads the lights every half a minute at most, never waits for one it knows about, and shares a read with the room's page", async () => {
  let at = 0, reads = 0;
  let answer: (lights: LightView[]) => void = () => undefined;
  const kept = keepLights(() => {
    reads++;
    return new Promise((resolve) => (answer = resolve));
  }, () => at);
  const [first, page] = [kept.lately(), kept.now()];
  assert.equal(reads, 1);
  answer([lamp(40)]);
  assert.deepEqual([(await first)[0].brightness, (await page)[0].brightness], [40, 40]);
  at = lightsFreshMs - 1;
  await kept.lately();
  assert.equal(reads, 1);
  at = lightsFreshMs;
  assert.equal((await kept.lately())[0].brightness, 40);
  assert.equal(reads, 2, "asked again behind the answer");
  answer([lamp(70)]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await kept.lately())[0].brightness, 70);
  at += lightsOldMs;
  const late = kept.lately();
  answer([lamp(10)]);
  assert.equal((await late)[0].brightness, 10, "too old to say, so it waits");
});

test("lights that can't be read cost one answer, and are asked again", async () => {
  let reads = 0;
  const kept = keepLights(() => Promise.reject(new Error(String(++reads))));
  await assert.rejects(kept.lately());
  await assert.rejects(kept.lately());
  assert.equal(reads, 2);
});

test("a read still going when the lights are forgotten isn't kept, and the next one asks afresh", async () => {
  const answers: ((lights: LightView[]) => void)[] = [];
  const kept = keepLights(() => new Promise((resolve) => void answers.push(resolve)), () => 0);
  const before = kept.lately();
  kept.forget();
  answers[0]([lamp(40)]);
  assert.equal((await before)[0].brightness, 40);
  const after = kept.lately();
  assert.equal(answers.length, 2);
  answers[1]([lamp(70)]);
  assert.equal((await after)[0].brightness, 70);
  assert.equal((await kept.lately())[0].brightness, 70);
  assert.equal(answers.length, 2, "what was read since is kept as ever");
});
