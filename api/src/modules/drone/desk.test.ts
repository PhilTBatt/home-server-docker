import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { answerMs, createDroneDesk, nextWaitMs, pageHereMs, pickedUpMs } from "./desk.js";

const page = "page-one-1", other = "page-two-2";
const open = () => new AbortController().signal;
const soon = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

function made() {
  mock.timers.enable({ apis: ["setTimeout"] });
  let time = 1_000;
  const desk = createDroneDesk(() => time);
  return { desk, pass: async (ms: number) => ((time += ms), mock.timers.tick(ms), await soon()) };
}
test.afterEach(() => mock.timers.reset());

test("a word goes to the page that's waiting, and its answer comes back to whoever said it", async () => {
  const { desk } = made();
  const waiting = desk.next({ id: page, after: 0 }, open());
  const said = desk.say("forward 50", open());
  const next = await waiting;
  assert.ok(next !== null && "n" in next);
  assert.equal(next.word, "forward 50");
  assert.equal(desk.did({ id: page, n: next.n + 1, reply: "ok" }), false, "not that word");
  assert.equal(desk.did({ id: other, n: next.n, reply: "ok" }), false, "not that page");
  assert.equal(desk.did({ id: page, n: next.n, reply: "error battery" }), true);
  assert.deepEqual(await said, { state: "done", reply: "error battery" });
  assert.equal(desk.did({ id: page, n: next.n, reply: "ok" }), false, "only once");
});

test("with no page open it says so at once, and a word nobody picks up in three seconds never flies late", async () => {
  const { desk, pass } = made();
  assert.deepEqual(await desk.say("takeoff", open()), { state: "none" });
  const waiting = desk.next({ id: page, after: 0 }, open());
  await pass(nextWaitMs);
  assert.equal(await waiting, null);
  const said = desk.say("takeoff", open());
  await pass(pickedUpMs);
  assert.deepEqual(await said, { state: "none" });
  const again = desk.next({ id: page, after: 0 }, open());
  let heard = false;
  void again.then(() => (heard = true));
  await pass(100);
  assert.equal(heard, false, "the old word is gone");
  await pass(nextWaitMs);
  await pass(pageHereMs + 1);
  assert.deepEqual(await desk.say("land", open()), { state: "none" }, "a page that stopped asking has gone");
});

test("a stop gets through while a move is still being flown, and the move's asker is told it was stopped", async () => {
  const { desk } = made();
  const first = desk.next({ id: page, after: 0 }, open());
  const move = desk.say("up 100", open());
  const one = await first;
  assert.ok(one !== null && "n" in one);
  const second = desk.next({ id: page, after: one.n }, open());
  const stop = desk.say("stop", open());
  assert.deepEqual(await move, { state: "done", reply: "error stopped" });
  const two = await second;
  assert.ok(two !== null && "n" in two && two.word === "stop" && two.n > one.n);
  assert.equal(desk.did({ id: page, n: one.n, reply: "ok" }), false);
  assert.equal(desk.did({ id: page, n: two.n, reply: "ok" }), true);
  assert.deepEqual(await stop, { state: "done", reply: "ok" });
});

test("a page that never answers is given up on", async () => {
  const { desk, pass } = made();
  const waiting = desk.next({ id: page, after: 0 }, open());
  const said = desk.say("land", open());
  await waiting;
  await pass(answerMs);
  assert.deepEqual(await said, { state: "late" });
});

test("the newest page has the drone, and the one before is told", async () => {
  const { desk } = made();
  const first = desk.next({ id: page, after: 0 }, open());
  const second = desk.next({ id: other, after: 0 }, open());
  assert.deepEqual(await first, { gone: true });
  assert.deepEqual(await desk.next({ id: page, after: 0 }, open()), { gone: true });
  void desk.say("land", open());
  const next = await second;
  assert.ok(next !== null && "word" in next && next.word === "land");
});

test("a page that leaves isn't there any more, and a lockdown ends everything that's waiting", async () => {
  const { desk } = made();
  const left = new AbortController();
  const waiting = desk.next({ id: page, after: 0 }, left.signal);
  left.abort();
  assert.equal(await waiting, null);
  assert.deepEqual(await desk.say("takeoff", open()), { state: "none" });
  const next = desk.next({ id: page, after: 0 }, open());
  const said = desk.say("takeoff", open());
  await next;
  const more = desk.next({ id: page, after: 9e12 }, open());
  desk.clear();
  assert.deepEqual([await said, await more], [{ state: "none" }, null]);
  assert.deepEqual(await desk.say("takeoff", open()), { state: "none" });
});

test("a word whose hand-over was lost goes again only to the same page, and only for three seconds", async () => {
  const { desk, pass } = made();
  const lost = desk.next({ id: page, after: 0 }, open());
  const said = desk.say("takeoff", open());
  await lost;
  const again = await desk.next({ id: page, after: 0 }, open());
  assert.ok(again !== null && "word" in again && again.word === "takeoff");
  const heard: unknown[] = [];
  void desk.next({ id: other, after: 0 }, open()).then((next) => void heard.push(next));
  await pass(10);
  assert.equal(heard.length, 0, "never to another page");
  await pass(pickedUpMs + 1);
  void desk.next({ id: "page-three", after: 0 }, open()).then((next) => void heard.push(next));
  await pass(10);
  assert.deepEqual(heard, [{ gone: true }]);
  await pass(answerMs);
  assert.deepEqual(await said, { state: "late" });
  const first = desk.next({ id: "page-four", after: 0 }, open());
  void desk.say("land", open());
  await first;
  await pass(pickedUpMs + 1);
  let late = false;
  void desk.next({ id: "page-four", after: 0 }, open()).then(() => (late = true));
  await pass(10);
  assert.equal(late, false, "never late");
});
