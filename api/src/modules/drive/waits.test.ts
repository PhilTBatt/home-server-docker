import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { FastifyReply } from "fastify";
import { test } from "node:test";
import { createWaits } from "./waits.js";

const screen = () => {
  const raw = new EventEmitter();
  return { raw, reply: { raw } as unknown as Pick<FastifyReply, "raw"> };
};

test("a question is answered at once if it can be, as soon as something's stirred, or when its time's up", async () => {
  const waits = createWaits();
  const { raw, reply } = screen();
  let ready = true;
  assert.equal(await waits.until(() => ready, 60_000, reply), true);
  ready = false;
  const held = waits.until(() => ready, 60_000, reply);
  waits.stir();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(waits.size(), 1, "stirred, but there was nothing for it");
  ready = true;
  waits.stir();
  assert.equal(await held, true);
  ready = false;
  assert.equal(await waits.until(() => ready, 5, reply), true);
  assert.deepEqual([waits.size(), raw.listenerCount("close")], [0, 0]);
});

test("one whose device has gone is let go of there and then", async () => {
  const waits = createWaits();
  const { raw, reply } = screen();
  const held = waits.until(() => false, 60_000, reply);
  raw.emit("close");
  assert.equal(await held, false);
  assert.deepEqual([waits.size(), raw.listenerCount("close")], [0, 0]);
});

test("closing answers everyone, and nobody waits after that", async () => {
  const waits = createWaits();
  const held = [1, 2, 3].map(() => waits.until(() => false, 60_000, screen().reply));
  waits.close();
  assert.deepEqual(await Promise.all(held), [true, true, true]);
  assert.equal(await waits.until(() => false, 60_000, screen().reply), true);
});
