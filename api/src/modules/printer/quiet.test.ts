import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Speed } from "./commands.js";
import { confirmMs, createQuiet, createQuietRule, needsDeveloperWhy, quietFileName, readQuietFile, type QuietFacts } from "./quiet.js";

const start = Date.parse("2026-12-30T22:00:00.000Z");
const printing = (more: Partial<QuietFacts> = {}): QuietFacts => ({ bedtime: false, live: true, state: "printing", speed: "standard", standing: "works", print: "0123456789ab", ...more });

function bench() {
  const rule = createQuietRule();
  const sent: Speed[] = [];
  let now = start;
  return {
    rule,
    sent,
    step(facts: QuietFacts, on = true, ms = 1000, answer: boolean | null = true) {
      now += ms;
      const asked = rule.tick(now, facts, on);
      if (asked !== null) {
        sent.push(asked.send);
        if (answer !== null) rule.sent(answer, now);
      }
      return asked;
    },
  };
}

test("when bedtime starts during a print the hub sets silent, and when bedtime ends it puts back the speed it was", () => {
  const on = bench();
  assert.equal(on.step(printing()), null, "nothing before bedtime");
  assert.deepEqual(on.step(printing({ bedtime: true, speed: "sport" })), { send: "silent" });
  assert.deepEqual(on.rule.holding(), { print: "0123456789ab", before: "sport" });
  assert.equal(on.step(printing({ bedtime: true, speed: "sport" })), null, "it waits for the printer to say silent, and doesn't ask twice");
  for (let minutes = 0; minutes < 480; minutes++) assert.equal(on.step(printing({ bedtime: true, speed: "silent" }), true, 60_000), null);
  assert.deepEqual(on.step(printing({ speed: "silent" })), { send: "sport" });
  assert.equal(on.rule.holding(), null);
  assert.equal(on.step(printing({ speed: "sport" })), null);
  assert.deepEqual(on.sent, ["silent", "sport"]);
});

test("a pause in the night, or bedtime ending during one, still puts the speed back once the print goes on", () => {
  for (const resting of ["paused", "preparing"] as const) {
    const on = bench();
    on.step(printing({ bedtime: true, speed: "sport" }));
    on.step(printing({ bedtime: true, speed: "silent" }));
    assert.equal(on.step(printing({ bedtime: true, speed: "silent", state: resting })), null);
    assert.deepEqual(on.rule.holding(), { print: "0123456789ab", before: "sport" });
    assert.equal(on.step(printing({ speed: "silent", state: resting })), null, "nothing is sent while it's paused");
    assert.deepEqual(on.step(printing({ speed: "silent" })), { send: "sport" });
    const other = bench();
    other.step(printing({ bedtime: true, speed: "sport" }));
    other.step(printing({ bedtime: true, speed: "silent" }));
    assert.equal(other.step(printing({ speed: "silent", state: resting, print: "ba9876543210" })), null);
    assert.equal(other.rule.holding(), null, "another print is never given this one's speed");
  }
});

test("only silent and back: nothing else is ever sent, and only during a print", () => {
  for (const state of ["idle", "preparing", "paused", "finished", "failed", "unknown", null] as const) {
    const on = bench();
    for (let steps = 0; steps < 5; steps++) assert.equal(on.step(printing({ bedtime: true, state })), null, String(state));
  }
  const noPrint = bench();
  assert.equal(noPrint.step(printing({ bedtime: true, print: null })), null);
  const offline = bench();
  assert.equal(offline.step(printing({ bedtime: true, live: false })), null);
  const unknownSpeed = bench();
  assert.equal(unknownSpeed.step(printing({ bedtime: true, speed: null })), null, "with the speed it was unknown there'd be nothing to put back");
  const already = bench();
  assert.equal(already.step(printing({ bedtime: true, speed: "silent" })), null, "already silent: his own choice, left alone");
  assert.equal(already.step(printing({ speed: "silent" })), null, "and nothing to put back in the morning");
  const ended = bench();
  ended.step(printing({ bedtime: true }));
  ended.step(printing({ bedtime: true, speed: "silent" }));
  assert.equal(ended.step(printing({ bedtime: true, speed: "silent", state: "finished" })), null);
  assert.equal(ended.rule.holding(), null, "the print ended in the night");
  assert.equal(ended.step(printing({ state: "idle" })), null);
  assert.equal(ended.step(printing({ print: "ba9876543210", speed: "standard" })), null, "the next print isn't touched in the morning");
  assert.deepEqual(ended.sent, ["silent"]);
  const every = bench();
  for (const speed of ["standard", "sport", "ludicrous"] as const) {
    const one = bench();
    one.step(printing({ bedtime: true, speed }));
    one.step(printing({ bedtime: true, speed: "silent" }));
    one.step(printing({ speed: "silent" }));
    assert.deepEqual(one.sent, ["silent", speed]);
  }
  assert.deepEqual(every.sent, []);
});

test("a morning change the printer didn't take is kept hold of, so the speed isn't left on silent for good", () => {
  const on = bench();
  on.step(printing({ bedtime: true, speed: "sport" }));
  on.step(printing({ bedtime: true, speed: "silent" }));
  assert.deepEqual(on.step(printing({ speed: "silent" }), true, 1000, false), { send: "sport" });
  assert.deepEqual(on.rule.holding(), { print: "0123456789ab", before: "sport" });
});

test("only in Developer Mode: a printer that refuses speed changes is never asked, and a refusal isn't repeated", () => {
  const refused = bench();
  for (let steps = 0; steps < 10; steps++) assert.equal(refused.step(printing({ bedtime: true, standing: "refused" })), null);
  const asked = bench();
  assert.deepEqual(asked.step(printing({ bedtime: true, standing: "unknown" }), true, 1000, false), { send: "silent" });
  assert.equal(asked.rule.holding(), null, "the printer said no");
  for (let steps = 0; steps < 10; steps++) assert.equal(asked.step(printing({ bedtime: true, standing: "refused" })), null);
  assert.equal(asked.step(printing({ bedtime: true, standing: "unknown" })), null, "not again for this print tonight, even after a reconnect forgets the refusal");
  assert.deepEqual(asked.sent, ["silent"]);
  const later = bench();
  later.step(printing({ bedtime: true }));
  later.step(printing({ bedtime: true, speed: "silent" }));
  assert.equal(later.step(printing({ speed: "silent", standing: "refused" })), null, "refused by morning: nothing is sent");
  assert.equal(later.rule.holding(), null);
});

test("never if he changed the speed by hand in between: at the printer, or from the phone", () => {
  const atPrinter = bench();
  atPrinter.step(printing({ bedtime: true }));
  atPrinter.step(printing({ bedtime: true, speed: "silent" }));
  assert.equal(atPrinter.step(printing({ bedtime: true, speed: "sport" })), null, "he turned it up in the night");
  assert.equal(atPrinter.rule.holding(), null);
  assert.equal(atPrinter.step(printing({ bedtime: true, speed: "sport" })), null, "the hub doesn't turn it back down");
  assert.equal(atPrinter.step(printing({ speed: "sport" })), null, "and puts nothing back in the morning");
  const fromPhone = bench();
  fromPhone.step(printing({ bedtime: true }));
  fromPhone.step(printing({ bedtime: true, speed: "silent" }));
  fromPhone.rule.byHand();
  assert.equal(fromPhone.step(printing({ bedtime: true, speed: "silent" })), null, "he picked silent himself on the phone: it's his now");
  assert.equal(fromPhone.step(printing({ speed: "silent" })), null);
  const racing = bench();
  racing.step(printing({ bedtime: true }), true, 1000, null);
  racing.rule.byHand();
  racing.rule.sent(true, start);
  assert.equal(racing.rule.holding(), null, "a tap that lands while the hub's own change is in the air wins");
  assert.equal(racing.step(printing({ speed: "silent" })), null);
  const never = bench();
  never.step(printing({ bedtime: true }));
  assert.equal(never.step(printing({ bedtime: true, speed: "standard" }), true, confirmMs + 1000), null);
  assert.equal(never.rule.holding(), null, "the printer never said silent, so there's nothing of the hub's to put back");
  assert.equal(never.step(printing({ speed: "standard" })), null);
  for (const on of [atPrinter, fromPhone, racing, never]) assert.deepEqual(on.sent, ["silent"]);
});

test("unticked it does nothing; one go per print per bedtime; a print started after bedtime began is quietened too; the next night starts afresh", () => {
  const off = bench();
  for (let steps = 0; steps < 5; steps++) assert.equal(off.step(printing({ bedtime: true }), false), null);
  const lateStart = bench();
  assert.equal(lateStart.step(printing({ bedtime: true, state: "idle", print: null })), null);
  assert.deepEqual(lateStart.step(printing({ bedtime: true })), { send: "silent" });
  const nights = bench();
  nights.step(printing({ bedtime: true }));
  nights.step(printing({ bedtime: true, speed: "silent" }));
  nights.step(printing({ bedtime: true, speed: "standard" }));
  assert.equal(nights.step(printing({ bedtime: true, speed: "standard" })), null);
  nights.step(printing());
  assert.deepEqual(nights.step(printing({ bedtime: true })), { send: "silent" }, "a new bedtime, the same long print");
  const dropped = bench();
  dropped.step(printing({ bedtime: true }));
  dropped.step(printing({ bedtime: true, speed: "silent" }));
  assert.equal(dropped.step(printing({ bedtime: true, live: false, state: null, speed: null, print: null })), null);
  assert.notEqual(dropped.rule.holding(), null, "a dropped connection isn't the print ending");
  assert.deepEqual(dropped.step(printing({ speed: "silent" })), { send: "standard" });
});

test("the tick is kept, starts on once the speed control has been seen to work, and the card says why it's greyed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "quiet-"));
  const file = join(dir, quietFileName);
  const facts = { live: true, state: "printing" as const, speed: "standard" as Speed, standing: "unknown" as "unknown" | "works" | "refused", print: "0123456789ab" as string | null };
  const world = { bedtime: false, now: start, sent: [] as Speed[], answer: true };
  const make = () => createQuiet({ file, now: () => world.now, bedtime: () => world.bedtime, facts: () => ({ ...facts }), send: async (speed) => (world.sent.push(speed), world.answer), refusedWhy: () => null });
  const quiet = make();
  await quiet.load();
  assert.deepEqual(quiet.view(), { on: false, chosen: false, can: true, why: null, holding: false }, "off until the printer has taken a speed change");
  world.bedtime = true;
  quiet.tick();
  await quiet.settled();
  assert.deepEqual(world.sent, [], "so the hub never tries it on a printer that may refuse, unasked");
  world.bedtime = false;
  facts.standing = "works";
  quiet.tick();
  await quiet.settled();
  assert.deepEqual([quiet.view().on, quiet.view().chosen, readQuietFile(await readFile(file, "utf8"))], [true, false, { v: 1, on: null, worked: true, night: null }]);
  facts.standing = "unknown";
  const again = make();
  await again.load();
  assert.equal(again.view().on, true, "remembered across a restart and a reconnect");
  world.bedtime = true;
  again.tick();
  await again.settled();
  assert.deepEqual([world.sent, again.view().holding], [["silent"], true]);
  assert.equal(await again.set(false), true);
  assert.deepEqual([again.view().on, again.view().chosen, readQuietFile(await readFile(file, "utf8"))], [false, true, { v: 1, on: false, worked: true, night: { print: "0123456789ab", before: "standard" } }]);
  facts.standing = "refused";
  assert.deepEqual([again.view().can, again.view().why], [false, needsDeveloperWhy]);
  for (const bad of ["{", "[]", JSON.stringify({ v: 1, on: "yes", worked: true }), JSON.stringify({ v: 2, on: null, worked: true }), JSON.stringify({ v: 1, on: null, worked: true, more: 1 }), JSON.stringify({ v: 1, on: null, worked: true, night: { print: "../x", before: "sport" } }), JSON.stringify({ v: 1, on: null, worked: true, night: { print: "0123456789ab", before: "warp" } }), JSON.stringify({ v: 1, on: null, worked: true, night: { print: "0123456789ab" } }), JSON.stringify({ v: 1, on: null, worked: true, night: { print: "0123456789ab", before: null, more: 1 } })]) assert.equal(readQuietFile(bad), null, bad);
  await writeFile(file, "{ broken");
  const damaged = make();
  await damaged.load();
  assert.equal(damaged.view().on, false, "a damaged file is off, not a guess");
});

test("the speed to put back survives a restart in the night, and so does his own change of it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "quiet-night-"));
  const file = join(dir, quietFileName);
  const facts = { live: true, state: "printing" as "printing" | null, speed: "sport" as Speed | null, standing: "works" as const, print: "0123456789ab" as string | null };
  const world = { bedtime: true, now: start, sent: [] as Speed[] };
  const make = async () => {
    const quiet = createQuiet({ file, now: () => world.now, bedtime: () => world.bedtime, facts: () => ({ ...facts }), send: async (speed) => (world.sent.push(speed), true), refusedWhy: () => null });
    await quiet.load();
    return quiet;
  };
  const step = async (quiet: Awaited<ReturnType<typeof make>>) => {
    world.now += 1000;
    quiet.tick();
    await quiet.settled();
    await quiet.settled();
  };
  const before = await make();
  await step(before);
  await step(before);
  facts.speed = "silent";
  await step(before);
  assert.deepEqual(world.sent, ["silent"]);
  const back = await make();
  assert.equal(back.view().holding, true);
  Object.assign(facts, { live: false, state: null, speed: null });
  await step(back);
  Object.assign(facts, { live: true, state: "printing" });
  await step(back);
  facts.speed = "silent";
  await step(back);
  assert.deepEqual([world.sent, back.view().holding], [["silent"], true], "still the hub's own quiet, not his choice, however slowly the printer's facts arrive");
  world.bedtime = false;
  await step(back);
  assert.deepEqual(world.sent, ["silent", "sport"]);
  world.bedtime = true;
  facts.speed = "standard";
  await step(back);
  facts.speed = "silent";
  await step(back);
  facts.speed = "ludicrous";
  await step(back);
  const again = await make();
  await step(again);
  assert.deepEqual([world.sent, again.view().holding], [["silent", "sport", "silent"], false], "he turned it up in the night: a restart doesn't turn it down again");
});
