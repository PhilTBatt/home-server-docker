import assert from "node:assert/strict";
import { test } from "node:test";
import { mostDayFull, mostDaySort } from "./daily.js";
import { mostLookFull, mostLookSort } from "./look.js";
import { createEmailDesk, emailLongestWaitMs, emailSeenMs, emailWaitMs, emailWorkMs, keptForQuick, mostWaiting, quickADay, slowADay, type EmailDeskSettings } from "./desk.js";
import type { SortMail } from "./types.js";

const t0 = Date.parse("2026-12-22T10:00:00Z");
const today = "2026-12-22";
const forever = new AbortController().signal;
const mail = (n: number): SortMail => ({ n, from: "Example Garage", domain: "garage.example", checked: true, subject: "Your MOT", date: "2026-12-12", list: false, snippet: "Your MOT is due" });
const sort = (...ns: number[]) => ({ kind: "sort" as const, today, mail: ns.map(mail) });
const search = { kind: "search" as const, today, question: "When's my MOT?" };
const words = { words: ["MOT"], from: null, since: null };
const rest = (...ns: number[]) => ({ mail: ns.map((n) => ({ n, verdict: "rest", kind: "car" })) });

function deskAt(settings: EmailDeskSettings = {}) {
  const clock = { at: t0 };
  return { clock, desk: createEmailDesk({ now: () => clock.at, ...settings }) };
}

test("work waits for Jarvis in its own lane, is handed over once, and its answer goes back to whoever asked with what it cost", async () => {
  const { desk } = deskAt();
  const slow = desk.ask(sort(1, 2), forever);
  const quick = desk.ask(search, forever);
  const second = desk.ask(sort(3), forever);
  assert.equal(desk.waiting(), 3);
  const question = desk.take("quick", t0 + 1);
  assert.deepEqual([question?.kind, desk.take("quick", t0 + 1)], ["search", null]);
  assert.equal(desk.answer(question?.work ?? "", words, 0.0002, t0 + 2), "done");
  assert.deepEqual(await quick, { answer: words, costEstimateUsd: 0.0002 });
  const first = desk.take("slow", t0 + 3);
  assert.deepEqual([first?.kind === "sort" ? first.mail.map(({ n }) => n) : null, Object.keys(first ?? {}).sort()], [[1, 2], ["kind", "mail", "today", "work"]]);
  assert.equal(desk.answer(first?.work ?? "", rest(1, 2), null, t0 + 4), "done");
  assert.deepEqual(await slow, { answer: rest(1, 2), costEstimateUsd: null });
  const last = desk.take("slow", t0 + 5);
  assert.equal(desk.fail(last?.work ?? "", "claude-failed", 0.001, t0 + 6), "done");
  assert.deepEqual(await second, { failed: "claude-failed", costEstimateUsd: 0.001 });
  assert.equal(desk.answer(last?.work ?? "", rest(3), null, t0 + 7), "unknown");
});

test("an answer that isn't the shape asked for is refused whole, and one for work nobody took isn't read", async () => {
  const { desk } = deskAt();
  const asked = desk.ask(sort(1, 2), forever);
  const bad = desk.take("slow", t0);
  const other = desk.ask(sort(3), forever);
  assert.equal(desk.answer(bad?.work ?? "", rest(1), 0.001, t0 + 1), "bad answer");
  assert.deepEqual(await asked, { failed: "bad-answer", costEstimateUsd: 0.001 });
  assert.equal(desk.answer("0".repeat(16), rest(3), null, t0 + 1), "unknown");
  desk.clear("locked");
  assert.deepEqual(await other, { failed: "locked", costEstimateUsd: null });
  assert.deepEqual(await desk.ask<"sort">({ ...sort(1), mail: [] }, forever), { failed: "bad-answer", costEstimateUsd: null });
});

test("with no Jarvis work fails after a minute; while he's there the slow lane may wait its turn and a question may not", async () => {
  const gone = deskAt();
  const lost = gone.desk.ask(sort(1), forever);
  gone.desk.sweep(t0 + emailWaitMs - 1);
  assert.equal(gone.desk.waiting(), 1);
  gone.desk.sweep(t0 + emailWaitMs);
  assert.deepEqual(await lost, { failed: "no-jarvis", costEstimateUsd: null });
  const { desk } = deskAt();
  const slow = desk.ask(sort(1), forever);
  const quick = desk.ask(search, forever);
  desk.polled(t0 + emailWaitMs - 1);
  desk.sweep(t0 + emailWaitMs);
  assert.deepEqual([await quick, desk.waiting()], [{ failed: "too-slow", costEstimateUsd: null }, 1]);
  desk.polled(t0 + emailLongestWaitMs - 1);
  desk.sweep(t0 + emailLongestWaitMs);
  assert.deepEqual(await slow, { failed: "too-slow", costEstimateUsd: null });
});

test("work taken and not answered in a minute and a half is too slow, and a late answer is for nobody", async () => {
  const { desk } = deskAt();
  const asked = desk.ask(search, forever);
  const taken = desk.take("quick", t0 + 1000);
  desk.sweep(t0 + 1000 + emailWorkMs - 1);
  assert.equal(desk.answer(taken?.work ?? "", words, null, t0 + 1000 + emailWorkMs), "unknown");
  assert.deepEqual(await asked, { failed: "too-slow", costEstimateUsd: null });
});

test("in guest mode or a lockdown nothing is taken in or handed over, and what was there fails at once", async () => {
  for (const why of ["guest", "locked"] as const) {
    let shut = false;
    const { desk } = deskAt({ [why]: () => shut });
    const waiting = desk.ask(sort(1), forever);
    const going = desk.ask(search, forever);
    const taken = desk.take("quick", t0);
    shut = true;
    assert.equal(desk.take("slow", t0 + 1), null);
    assert.deepEqual([await waiting, await going], [{ failed: why, costEstimateUsd: null }, { failed: why, costEstimateUsd: null }]);
    assert.equal(desk.answer(taken?.work ?? "", words, null, t0 + 2), "unknown");
    assert.deepEqual(await desk.ask(search, forever), { failed: why, costEstimateUsd: null });
    assert.deepEqual([desk.shut(), desk.waiting()], [why, 0]);
  }
});

test("a lockdown says locked even in guest mode, and clearing empties the desk whatever the state", async () => {
  const { desk } = deskAt({ guest: () => true, locked: () => true });
  assert.equal(desk.shut(), "locked");
  const open = deskAt().desk;
  const asked = [open.ask(sort(1), forever), open.ask(search, forever)];
  open.take("quick", t0);
  assert.equal(open.clear("locked"), 2);
  assert.deepEqual(await Promise.all(asked), Array(2).fill({ failed: "locked", costEstimateUsd: null }));
});

test("the day's caps count emails in the slow lane and requests in the quick one, by London's day, and work that never left isn't counted", async () => {
  const { desk, clock } = deskAt({ caps: () => ({ sort: 5, detail: 1 }) });
  const run = async (ns: number[]) => {
    const asked = desk.ask(sort(...ns), forever);
    const taken = desk.take("slow", clock.at);
    if (taken !== null) desk.answer(taken.work, rest(...ns), null, clock.at);
    return "answer" in (await asked);
  };
  assert.deepEqual([await run([1, 2, 3]), await run([4, 5, 6]), await run([4, 5]), await run([6])], [true, false, true, false]);
  assert.deepEqual(await desk.ask(sort(6), forever), { failed: "day", costEstimateUsd: null });
  clock.at = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(await run([1]), true);
  const left = desk.ask(sort(1, 2, 3, 4), forever);
  desk.clear("guest");
  await left;
  assert.equal(await run([1, 2, 3, 4]), true, "what was never handed over is given back");
  const plain = deskAt().desk;
  for (let n = 0; n < quickADay; n++) {
    const asked = plain.ask(search, forever);
    plain.fail(plain.take("quick", t0)?.work ?? "", "claude-failed", null, t0);
    await asked;
  }
  assert.deepEqual(await plain.ask(search, forever), { failed: "day", costEstimateUsd: null });
  assert.deepEqual([slowADay.sort >= mostLookSort + mostDaySort, slowADay.detail >= mostLookFull + mostDayFull], [true, true], "a whole look and a day of new email fit in one day");
});

test("forty may wait, and the slow lane leaves room for a question", async () => {
  const { desk } = deskAt();
  for (let n = 0; n < mostWaiting - keptForQuick; n++) void desk.ask(sort(n), forever);
  assert.deepEqual(await desk.ask(sort(99), forever), { failed: "too-slow", costEstimateUsd: null });
  for (let n = 0; n < keptForQuick; n++) void desk.ask(search, forever);
  assert.equal(desk.waiting(), mostWaiting);
  assert.deepEqual(await desk.ask(search, forever), { failed: "too-slow", costEstimateUsd: null });
});

test("whoever asked can give up, and the work goes with them", async () => {
  const { desk } = deskAt();
  const stop = new AbortController();
  const asked = desk.ask(search, stop.signal);
  stop.abort();
  assert.deepEqual([await asked, desk.waiting(), desk.take("quick", t0)], [{ failed: "too-slow", costEstimateUsd: null }, 0, null]);
  assert.deepEqual(await desk.ask(search, stop.signal), { failed: "too-slow", costEstimateUsd: null });
});

test("Jarvis counts as there for a little after he last asked", () => {
  const { desk } = deskAt();
  assert.equal(desk.jarvis(t0), false);
  desk.polled(t0);
  assert.deepEqual([desk.jarvis(t0 + emailSeenMs - 1), desk.jarvis(t0 + emailSeenMs)], [true, false]);
});

test("a lane waiting for work wakes for its own and not for the other's", async () => {
  const { desk } = deskAt();
  let slow = false;
  const stop = new AbortController();
  const waits = desk.waitForWork("slow", 60_000, stop.signal).then(() => (slow = true));
  const quick = desk.waitForWork("quick", 60_000, stop.signal);
  void desk.ask(search, forever);
  await quick;
  assert.equal(slow, false);
  void desk.ask(sort(1), forever);
  await waits;
  assert.equal(slow, true);
});
