import assert from "node:assert/strict";
import { test } from "node:test";
import { mostDaySort, mostDayStrangers, waitAtMostMs, waitForClaudeMs } from "./daily.js";
import { EmailBoxProblem } from "./gmail-box.js";
import { emailKit, pretendClaude, type KitOptions } from "./look-stand-in.js";
import { lookWhy } from "./look.js";
import { standInMail, type StandInMail } from "./stand-in.js";

const dayMs = 86_400_000;
const hourMs = 3_600_000;
const roundMs = 5 * 60_000;
const start = Date.parse("2026-12-23T10:00:00.000Z");

const booking = (i: number, at: number, more: object = {}): StandInMail => standInMail({ id: `m${i}`, at, from: `Venue ${i} <desk@venue${i}.example>`, subject: `About your booking ${i}`, text: "Could you let me know if the 9 January still works for you?", ...more });
const bookings = (count: number, at: number, more: object = {}) => Array.from({ length: count }, (_, i) => booking(i, at - i * 60_000, more));

async function begun(options: KitOptions = {}) {
  const kit = emailKit({ mail: [], start, ...options });
  await kit.email.ready();
  await kit.email.daily.tick();
  kit.clock.at += 60_000;
  const judgedBy = (who: "rules" | "claude") => [...kit.store.data().judged.values()].filter((one) => one.by === who).length;
  const rounds = async (many: number) => {
    for (let i = 0; i < many; i += 1) {
      kit.clock.at += roundMs;
      await kit.email.daily.tick();
    }
  };
  const halfHours = async (many: number) => {
    for (let i = 0; i < many; i += 1) {
      kit.clock.at += 30 * 60_000;
      await kit.email.daily.tick();
    }
  };
  return { ...kit, judgedBy, rounds, halfHours };
}

test("when Google refuses an account while its emails wait for Claude they go on waiting, the other account carries on, and they're asked about once it's back", async () => {
  for (const fault of ["no-scope", "api-off", "signed-out"] as const) {
    const kit = await begun();
    kit.flags.jarvis = false;
    kit.gmail.deliver(...bookings(20, kit.clock.at));
    await kit.email.daily.tick();
    kit.flags.jarvis = true;
    kit.gmail.fault(fault, { times: 100_000, account: "a" });
    kit.gmail.deliver(booking(99, kit.clock.at, { account: "b" }));
    kit.email.clear();
    await kit.rounds(3);
    assert.deepEqual([kit.store.data().waiting.size, kit.store.data().judged.get("b-m99")?.by], [20, "claude"], fault);
    kit.gmail.mend();
    await kit.rounds(1);
    assert.deepEqual([kit.store.data().waiting.size, kit.judgedBy("claude")], [0, 21], fault);
  }
});

test("a look whose only account is refused half way says why and loses nothing: Start judges the rest", async () => {
  const kit = emailKit({ mail: bookings(200, start - dayMs), start });
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.claude.before(() => {
    if (kit.claude.works.length === 3) kit.gmail.fault("no-scope", { times: 100_000, account: "a" });
  });
  kit.email.look.start();
  await kit.email.look.settled();
  assert.deepEqual([kit.email.look.view().state, kit.store.data().waiting.size], ["failed", 200]);
  assert.match(kit.email.look.view().why ?? "", /^Google refused to share the first Google account's email/);
  kit.gmail.mend();
  assert.equal(kit.email.look.start(), "started");
  await kit.email.look.settled();
  assert.equal(kit.email.look.view().state, "done");
  assert.equal([...kit.store.data().judged.values()].filter((one) => one.by === "claude").length, 200);
});

test("Claude being down for hours uses up nothing: every email's asked about when he's back", async () => {
  for (const failed of ["claude-failed", "too-slow"] as const) {
    const kit = await begun();
    kit.gmail.deliver(...bookings(30, kit.clock.at));
    kit.claude.fail(failed, 60);
    await kit.rounds(60);
    assert.deepEqual([kit.store.data().waiting.size, kit.judgedBy("claude")], [30, 0], failed);
    await kit.rounds(1);
    assert.deepEqual([kit.store.data().waiting.size, kit.judgedBy("claude")], [0, 30], failed);
  }
});

test("a look Claude stops answering in ends politely, and Start still asks about every one", async () => {
  const kit = emailKit({ mail: bookings(40, start - dayMs), start });
  kit.claude.fail("claude-failed", 12);
  await kit.looked();
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["failed", lookWhy.stoppedClaude]);
  kit.email.look.start();
  await kit.email.look.settled();
  assert.deepEqual([kit.email.look.view().state, [...kit.store.data().judged.values()].filter((one) => one.by === "claude").length], ["done", 40]);
});

test("one email Claude never gets through doesn't hold up the others, and the hub's rules judge it in the end", async () => {
  const claude = pretendClaude();
  const ask = claude.ask;
  claude.ask = (async (work: Parameters<typeof ask>[0], signal: AbortSignal) => (JSON.stringify(work).includes("Venue 0") ? { failed: "too-slow", costEstimateUsd: null } : ask(work, signal))) as typeof ask;
  const kit = await begun({ claude });
  kit.gmail.deliver(...bookings(25, kit.clock.at));
  await kit.rounds(40);
  const { judged, waiting } = kit.store.data();
  assert.deepEqual([kit.judgedBy("claude"), waiting.size, judged.get("a-m0")?.by], [24, 0, "rules"]);
});

test("one waiting email Gmail can't give doesn't hold up the ones behind it", async () => {
  const kit = await begun({ box: (box) => ({ ...box, whole: async (account, id, signal) => { if (id === "m0") throw new EmailBoxProblem(502, "Gmail is having trouble (500)", true); return box.whole(account, id, signal); } }) });
  kit.gmail.deliver(...bookings(9, kit.clock.at));
  await kit.rounds(10);
  const { judged, waiting } = kit.store.data();
  assert.deepEqual([[...judged.values()].filter((one) => one.line !== null).length, [...waiting.keys()]], [8, ["a-m0"]]);
  for (let i = 0; i < 6; i += 1) {
    kit.gmail.deliver(booking(20 + i, kit.clock.at));
    await kit.rounds(1);
  }
  assert.deepEqual([waiting.size, judged.get("a-m0")?.verdict, judged.get("a-m0")?.line], [0, "matters", null], "it's given up on once others have been read since, and stays on the list without its line");
});

test("after three days of Claude having no room for one, or a month in all, the hub's own rules decide: a likely one from a proved sender is listed, the rest are kept as judged, none vanish", async () => {
  for (const why of ["no room", "a month"]) {
  const kit = await begun();
  if (why === "a month") kit.flags.jarvis = false;
  else kit.claude.fail("day", 100_000);
  const bill = (id: string, checks: "passed" | "none") => standInMail({ id, at: kit.clock.at, from: `Firm ${id} <bills@${id}.example>`, subject: "Your payment is overdue", text: "Please pay it.", checks });
  kit.gmail.deliver(bill("proved", "passed"), bill("unproved", "none"), booking(1, kit.clock.at, { from: "Sam <sam@sam.example>", subject: "Hello again", text: "Nice to see you." }));
  await kit.email.daily.tick();
  assert.deepEqual([kit.store.data().waiting.size, kit.email.important.ranked().length], [3, 0]);
  const most = why === "a month" ? waitAtMostMs : waitForClaudeMs;
  await kit.halfHours((most - hourMs) / (30 * 60_000));
  assert.equal(kit.store.data().waiting.size, 3, why);
  await kit.halfHours(3);
  assert.equal(kit.store.data().waiting.size, 0, why);
  assert.deepEqual(kit.email.important.ranked().map((one) => one.key), ["a-proved"]);
  assert.deepEqual([...kit.store.data().judged.values()].map((one) => [one.key, one.verdict, one.by]).sort(), [["a-m1", "rest", "rules"], ["a-proved", "matters", "rules"], ["a-unproved", "rest", "rules"]]);
  }
});

test("days with Jarvis off or Claude failing aren't counted: everything's still waiting when he's back, the page says how many, and he's asked about them all", async () => {
  for (const how of ["off", "claude-failed", "too-slow"] as const) {
    const claude = pretendClaude();
    const ask = claude.ask;
    let down = false;
    claude.ask = (async (work: Parameters<typeof ask>[0], signal: AbortSignal) => (down ? { failed: how, costEstimateUsd: null } : ask(work, signal))) as typeof ask;
    const kit = await begun({ claude });
    kit.gmail.deliver(booking(50, kit.clock.at));
    await kit.rounds(1);
    assert.equal(kit.judgedBy("claude"), 1);
    if (how === "off") kit.flags.jarvis = false;
    else down = true;
    kit.gmail.deliver(...bookings(12, kit.clock.at), standInMail({ id: "sam", at: kit.clock.at, from: "Sam Hill <sam.hill@hills.example>", subject: "Viewing on Friday?", text: "Can you still come and see it on Friday? Let me know." }));
    await kit.halfHours(40);
    assert.equal((await kit.email.view()).forClaude, 0, `${how}: not in the first day`);
    await kit.halfHours(9 * 48);
    assert.deepEqual([kit.store.data().waiting.size, (await kit.email.view()).forClaude], [13, 13], how);
    down = false;
    kit.flags.jarvis = true;
    await kit.rounds(1);
    const { judged, waiting } = kit.store.data();
    assert.deepEqual([waiting.size, judged.get("a-sam")?.verdict, judged.get("a-sam")?.by, (await kit.email.view()).forClaude], [0, "matters", "claude", 0], how);
  }
});

test("a day full of unproved final notices can't use up all the day's sorting: a proved sender's still gets asked about", async () => {
  const kit = await begun();
  const fakes = Array.from({ length: mostDaySort + 40 }, (_, i) => standInMail({ id: `fake${i}`, at: kit.clock.at, from: `Notice ${i} <n@notice${i}.example>`, subject: "Final notice: your payment is overdue", text: "Pay now.", checks: "none" }));
  kit.gmail.deliver(...fakes);
  await kit.rounds(4);
  const sorted = (word: string) => kit.claude.works.reduce((sum, work) => sum + (work.kind === "sort" ? work.mail.filter((one) => one.from.startsWith(word)).length : 0), 0);
  assert.equal(sorted("Notice"), mostDayStrangers);
  kit.gmail.deliver(...bookings(30, kit.clock.at));
  await kit.rounds(2);
  assert.deepEqual([sorted("Notice"), sorted("Venue"), kit.store.data().day.sorted], [mostDayStrangers, 30, mostDayStrangers + 30]);
});

test("the look says how many of the least likely never went to Claude, and why", async () => {
  const kit = emailKit({ mail: bookings(60, start - dayMs), start });
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.store.data().look.sorted = 1_500 - 40;
  kit.email.look.start();
  await kit.email.look.settled();
  const view = kit.email.look.view();
  assert.deepEqual([view.state, view.skipped, view.skippedWhy, kit.store.data().waiting.size, kit.store.data().judged.size], ["done", 20, "most", 0, 60]);
});
