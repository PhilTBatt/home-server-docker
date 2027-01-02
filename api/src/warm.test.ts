import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { keptWarm, type WarmTimes } from "./warm.js";

const times: WarmTimes = { everyMs: 2_000, leadMs: 400, goodMs: 1_000 };

function bench(t: TestContext, how: WarmTimes = times, answer: (nth: number) => Promise<string> = async (nth) => `read ${nth}`, keep?: (value: string) => boolean) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 50_000 });
  const clock = { wrong: 0 };
  const reads: number[] = [];
  const warm = keptWarm(() => {
    reads.push(Date.now() - 50_000);
    return answer(reads.length);
  }, how, () => Date.now() + clock.wrong, keep);
  const pass = (ms: number) => {
    const steps = Math.min(Math.floor(ms / 100), 6_000);
    for (let step = 0; step < steps; step += 1) t.mock.timers.tick(100);
    t.mock.timers.tick(ms - steps * 100);
  };
  return { warm, reads, clock, pass };
}

test("a second ask while the answer is still good gets the very same answer, and nothing is read again", async (t) => {
  const { warm, reads, pass } = bench(t);
  const first = warm.get();
  pass(999);
  const second = warm.get();
  assert.equal(second, first);
  assert.deepEqual([await first, await second, reads], ["read 1", "read 1", [0]]);
});

test("asks that arrive together share one read, even before it has answered", async (t) => {
  let answer: (value: string) => void = () => undefined;
  const { warm, reads } = bench(t, times, () => new Promise<string>((done) => (answer = done)));
  const asks = [warm.get(), warm.get(), warm.get()];
  assert.deepEqual(reads, [0]);
  answer("slow one");
  assert.deepEqual(await Promise.all(asks), ["slow one", "slow one", "slow one"]);
});

test("an answer as old as it may be kept is read again", async (t) => {
  const { warm, reads, pass } = bench(t);
  assert.equal(await warm.get(), "read 1");
  pass(1_000);
  assert.equal(await warm.get(), "read 2");
  assert.deepEqual(reads, [0, 1_000]);
});

test("a clock that has gone back never makes an old answer look new: it is read again", async (t) => {
  const { warm, reads, clock } = bench(t);
  assert.equal(await warm.get(), "read 1");
  clock.wrong -= 1;
  assert.equal(await warm.get(), "read 2");
  clock.wrong -= 60_000;
  assert.equal(await warm.get(), "read 3");
  assert.equal(reads.length, 3);
});

test("it reads once more on its own just before the page's next ask, which finds an answer only the lead old", async (t) => {
  const { warm, reads, pass } = bench(t);
  assert.equal(await warm.get(), "read 1");
  pass(1_599);
  assert.deepEqual(reads, [0], "not before its time");
  pass(1);
  assert.deepEqual(reads, [0, 1_600]);
  pass(400);
  assert.equal(await warm.get(), "read 2");
  assert.deepEqual(reads, [0, 1_600], "the ask itself read nothing");
});

test("left alone it reads exactly once more and then nothing, however long it waits", async (t) => {
  const { warm, reads, pass } = bench(t);
  await warm.get();
  pass(10 * 60_000);
  assert.deepEqual(reads, [0, 1_600]);
  pass(24 * 60 * 60_000);
  assert.deepEqual(reads, [0, 1_600]);
});

test("a page that keeps asking on time is only ever made to wait for its first answer", async (t) => {
  const { warm, reads, pass } = bench(t);
  const got = [await warm.get()];
  for (let ask = 0; ask < 4; ask += 1) {
    pass(2_000);
    got.push(await warm.get());
  }
  assert.deepEqual(got, ["read 1", "read 2", "read 3", "read 4", "read 5"]);
  assert.deepEqual(reads, [0, 1_600, 3_600, 5_600, 7_600]);
  pass(60_000);
  assert.deepEqual(reads, [0, 1_600, 3_600, 5_600, 7_600, 9_600], "and one last read after the page has gone");
});

test("every ask sets the one timer again, so two pages asking never start two reads of their own", async (t) => {
  const { warm, reads, pass } = bench(t);
  await warm.get();
  pass(500);
  await warm.get();
  pass(1_100);
  assert.deepEqual(reads, [0], "the first ask's timer was dropped");
  pass(499);
  assert.deepEqual(reads, [0]);
  pass(1);
  assert.deepEqual(reads, [0, 2_100]);
  pass(60_000);
  assert.deepEqual(reads, [0, 2_100]);
});

test("an ask that is answered from what's kept still sets the timer again", async (t) => {
  const { warm, reads, pass } = bench(t, { everyMs: 60_000, leadMs: 4_000, goodMs: 10_000 });
  await warm.get();
  pass(9_000);
  assert.equal(await warm.get(), "read 1");
  pass(47_000);
  assert.deepEqual(reads, [0], "56 seconds after the first ask nothing is read");
  pass(9_000);
  assert.deepEqual(reads, [0, 65_000]);
});

test("a read that fails isn't kept: whoever asked hears of it, and the next ask reads again", async (t) => {
  const { warm, reads } = bench(t, times, async (nth) => {
    if (nth === 1) throw new Error("qBittorrent isn't answering");
    return `read ${nth}`;
  });
  await assert.rejects(warm.get(), /qBittorrent isn't answering/);
  assert.equal(await warm.get(), "read 2");
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});

test("a read of its own that fails is dropped quietly, and the next ask reads again", async (t) => {
  const { warm, reads, pass } = bench(t, times, async (nth) => {
    if (nth === 2) throw new Error("gone away");
    return `read ${nth}`;
  });
  assert.equal(await warm.get(), "read 1");
  pass(1_600);
  await new Promise((done) => setImmediate(done));
  pass(100);
  assert.equal(await warm.get(), "read 3");
  assert.deepEqual(reads, [0, 1_600, 1_700]);
});

test("forget drops the kept answer, so the next ask reads again at once", async (t) => {
  const { warm, reads, pass } = bench(t);
  assert.equal(await warm.get(), "read 1");
  pass(10);
  warm.forget();
  assert.equal(await warm.get(), "read 2");
  assert.equal(await warm.get(), "read 2");
  assert.deepEqual(reads, [0, 10]);
});

test("forget with nothing kept does no harm, and forgetting twice is the same as once", async (t) => {
  const { warm, reads } = bench(t);
  warm.forget();
  warm.forget();
  assert.deepEqual(reads, []);
  assert.equal(await warm.get(), "read 1");
  warm.forget();
  warm.forget();
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});

test("an old read that fails late never throws away the newer answer kept after a forget", async (t) => {
  const fails: ((error: Error) => void)[] = [];
  const { warm, reads } = bench(t, times, (nth) => (nth === 1 ? new Promise<string>((_done, fail) => fails.push(fail)) : Promise.resolve(`read ${nth}`)));
  const slow = warm.get();
  warm.forget();
  assert.equal(await warm.get(), "read 2");
  fails[0](new Error("too late"));
  await assert.rejects(slow, /too late/);
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});

test("an answer that is forgotten is still read once more on its own, ready for the next ask", async (t) => {
  const { warm, reads, pass } = bench(t);
  await warm.get();
  warm.forget();
  pass(1_600);
  assert.deepEqual(reads, [0, 1_600]);
  pass(400);
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});

test("a lead longer than the gap between asks never waits a negative time: it reads again straight away, once", async (t) => {
  const { warm, reads, pass } = bench(t, { everyMs: 1_000, leadMs: 5_000, goodMs: 500 });
  await warm.get();
  pass(0);
  assert.deepEqual(reads, [0, 0]);
  pass(60_000);
  assert.deepEqual(reads, [0, 0]);
});

test("with no clock handed in it goes by the real one", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 });
  let reads = 0;
  const warm = keptWarm(async () => (reads += 1), times);
  assert.equal(await warm.get(), 1);
  t.mock.timers.tick(999);
  assert.equal(await warm.get(), 1);
  t.mock.timers.tick(1);
  assert.equal(await warm.get(), 2);
  t.mock.timers.tick(1_600);
  assert.equal(reads, 3);
});

test("an answer that isn't worth keeping goes to whoever asked for it, and the next ask reads again", async (t) => {
  const judged: string[] = [];
  const { warm, reads, pass } = bench(t, times, async (nth) => (nth === 1 ? "half a report" : `read ${nth}`), (value) => {
    judged.push(value);
    return value !== "half a report";
  });
  assert.equal(await warm.get(), "half a report");
  pass(1);
  assert.equal(await warm.get(), "read 2");
  pass(998);
  assert.equal(await warm.get(), "read 2", "the whole one that followed is kept as usual");
  assert.deepEqual(reads, [0, 1]);
  assert.deepEqual(judged, ["half a report", "read 2"], "each read is judged once, by its own value");
});

test("an answer that is worth keeping is served again while it is good, just as with nothing to judge it", async (t) => {
  const { warm, reads, pass } = bench(t, times, undefined, (value) => value.startsWith("read"));
  const first = warm.get();
  pass(999);
  const second = warm.get();
  assert.equal(second, first);
  assert.deepEqual([await first, await second, reads], ["read 1", "read 1", [0]]);
  pass(1);
  assert.equal(await warm.get(), "read 2");
  assert.deepEqual(reads, [0, 1_000]);
});

test("asks already waiting on a read all get its answer even when it isn't kept, and only the ask after it reads again", async (t) => {
  let answer: (value: string) => void = () => undefined;
  const { warm, reads } = bench(t, times, (nth) => (nth === 1 ? new Promise<string>((done) => (answer = done)) : Promise.resolve(`read ${nth}`)), (value) => value !== "half a report");
  const asks = [warm.get(), warm.get(), warm.get()];
  assert.deepEqual(reads, [0], "they share the one read while it is out");
  answer("half a report");
  assert.deepEqual(await Promise.all(asks), ["half a report", "half a report", "half a report"]);
  assert.equal(await warm.get(), "read 2");
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});

test("a read of its own that isn't worth keeping is dropped too, so the page's next ask reads again rather than being handed it", async (t) => {
  const { warm, reads, pass } = bench(t, times, async (nth) => (nth === 2 ? "half a report" : `read ${nth}`), (value) => value !== "half a report");
  assert.equal(await warm.get(), "read 1");
  pass(1_600);
  await new Promise((done) => setImmediate(done));
  pass(400);
  assert.equal(await warm.get(), "read 3");
  assert.deepEqual(reads, [0, 1_600, 2_000]);
});

test("an old read that turns out not worth keeping never throws away the newer answer kept after a forget", async (t) => {
  const answers: ((value: string) => void)[] = [];
  const { warm, reads } = bench(t, times, (nth) => (nth === 1 ? new Promise<string>((done) => answers.push(done)) : Promise.resolve(`read ${nth}`)), (value) => value !== "half a report");
  const slow = warm.get();
  warm.forget();
  assert.equal(await warm.get(), "read 2");
  answers[0]("half a report");
  assert.equal(await slow, "half a report");
  assert.equal(await warm.get(), "read 2");
  assert.equal(reads.length, 2);
});
