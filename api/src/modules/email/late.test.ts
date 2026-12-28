import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { lateNote, mostNewAtOnce, stuckEveryMs } from "./daily.js";
import { emailKit, type KitOptions } from "./look-stand-in.js";
import { standInAccounts, standInMail } from "./stand-in.js";

const dayMs = 86_400_000;
const hourMs = 3_600_000;
const roundMs = 5 * 60_000;
const start = Date.parse("2026-12-23T09:00:00.000Z");
const signal = new AbortController().signal;

async function begun(options: KitOptions = {}) {
  const kit = emailKit({ mail: [standInMail({ id: "old", at: start - 20 * dayMs, subject: "Newsletter" })], start, ...options });
  await kit.looked();
  await kit.email.daily.tick();
  kit.notes.length = 0;
  const hours = async (many: number) => {
    for (let i = 0; i < many * 12; i += 1) {
      kit.clock.at += roundMs;
      await kit.email.daily.tick();
    }
  };
  return { ...kit, hours };
}

test("email that can't be read for six hours is said on the page, by Jarvis and in one quiet note with no words from any email, and goes away once it can", async () => {
  const kit = await begun();
  const readAt = kit.store.data().readAt.a;
  kit.gmail.fault("api-off", { times: 1_000_000 });
  await kit.hours(5.5);
  assert.deepEqual([(await kit.email.view()).late, kit.notes.length, (await kit.email.aloud()).why], [[], 0, undefined]);
  await kit.hours(1);
  const { late } = await kit.email.view();
  assert.deepEqual(late.map((one) => [one.id, one.label, one.since]), [["a", "Home", new Date(readAt ?? 0).toISOString()], ["b", "Work", new Date(kit.store.data().readAt.b ?? 0).toISOString()]]);
  assert.match(late[0].why ?? "", /Gmail API/);
  assert.equal((await kit.email.aloud()).why, "late");
  await kit.hours(3);
  assert.deepEqual(kit.notes, [lateNote], "once, not every round");
  assert.equal(lateNote.priority, 1);
  kit.gmail.mend();
  await kit.hours(0.5);
  assert.deepEqual([(await kit.email.view()).late, (await kit.email.aloud()).why], [[], undefined]);
});

test("time the hub was off, a guest was here or it was locked down isn't counted as not being read", async () => {
  const kit = await begun();
  kit.gmail.fault("broken", { times: 1_000_000 });
  await kit.hours(1);
  kit.clock.at += 9 * hourMs;
  await kit.hours(1);
  for (const flag of ["guest", "locked"] as const) {
    kit.flags[flag] = true;
    await kit.hours(8);
    kit.flags[flag] = false;
  }
  await kit.hours(1);
  assert.deepEqual([kit.email.daily.late(), kit.notes.length], [[], 0]);
});

test("one account of two that's signed out is noticed too, and Jarvis says which half he can't answer for", async () => {
  const kit = await begun();
  await kit.gmail.auth.signOut("b");
  await kit.hours(6.5);
  assert.deepEqual([kit.email.daily.late().map((one) => one.id), (await kit.email.aloud()).why, kit.notes.length], [["b"], "late-one", 1]);
  for (let i = 0; i < 31; i += 1) {
    kit.clock.at += dayMs;
    await kit.email.daily.tick();
  }
  assert.deepEqual([kit.email.daily.late(), (await kit.email.aloud()).why], [[], undefined], "after a month it's taken as meant");
});

test("at night it waits for the morning to say so", async () => {
  const kit = await begun();
  kit.clock.at = Date.parse("2026-12-23T20:00:00.000Z");
  kit.gmail.fault("broken", { times: 1_000_000 });
  await kit.hours(9);
  assert.equal(kit.notes.length, 0);
  await kit.hours(3);
  assert.deepEqual(kit.notes, [lateNote]);
});

test("a sent email Gmail never gives doesn't stop new email being read, and is passed over", async () => {
  const kit = await begun();
  kit.gmail.fault("broken", { times: 1_000_000, id: "sentbad" });
  kit.gmail.deliver(standInMail({ id: "sentbad", at: kit.clock.at, from: "Me <first@example.com>", to: "x@y.example", labels: ["SENT"] }));
  const since = kit.store.data().sentSince.a;
  const bill = (id: string) => standInMail({ id, at: kit.clock.at, from: `Firm <bills@${id}.example>`, subject: "Your invoice", text: "Please pay." });
  kit.gmail.deliver(bill("one"));
  await kit.email.daily.tick();
  assert.ok(kit.store.data().judged.has("a-one"));
  assert.equal(kit.store.data().sentSince.a, since, "what was sent is asked for again");
  kit.gmail.deliver(standInMail({ id: "sentgood", at: kit.clock.at, from: "Me <first@example.com>", to: "x@y.example", labels: ["SENT"] }));
  await kit.hours(1);
  assert.ok(kit.store.data().sentSince.a !== since && kit.store.data().wrote.has(kit.store.senderOf("x@y.example")));
  assert.deepEqual([kit.store.data().failing.a, kit.email.daily.late()], [null, []]);
});

test("a long gap is worked through newest first over several rounds, over a restart too, and the place in Gmail's history moves only once it's all been seen", async () => {
  const kit = await begun();
  const place = kit.store.data().history.a;
  const many = 2 * mostNewAtOnce + 50;
  kit.clock.at += 9 * dayMs;
  kit.gmail.deliver(...Array.from({ length: many }, (_, i) => standInMail({ id: `x${i}`, at: kit.clock.at - (many - i) * 60_000, from: `Shop ${i} <o@shop${i}.example>`, subject: i < 3 ? "Your invoice is overdue" : "50% off", text: "Now", labels: ["INBOX", "UNREAD", ...(i < 3 ? [] : ["CATEGORY_PROMOTIONS"])] })));
  await kit.email.daily.tick();
  const seen = (one: typeof kit) => Array.from({ length: many }, (_, i) => i).filter((i) => one.store.data().judged.has(`a-x${i}`));
  assert.deepEqual([seen(kit).length, seen(kit)[0], kit.store.data().history.a], [mostNewAtOnce, many - mostNewAtOnce, place], "the newest first, and the place hasn't moved");
  await kit.store.save();
  await kit.email.close();
  const next = { ...emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at + roundMs }), hours: kit.hours };
  Object.defineProperty(kit.clock, "at", { get: () => next.clock.at });
  await next.email.ready();
  next.gmail.deliver(standInMail({ id: "fresh", at: next.clock.at, subject: "Your payment is overdue", text: "Now" }));
  await next.email.daily.tick();
  assert.ok(next.store.data().judged.has("a-fresh"), "today's isn't kept waiting behind the old ones");
  assert.equal(next.store.data().history.a, place);
  next.clock.at += roundMs;
  await next.email.daily.tick();
  assert.equal(seen(next).length, many);
  assert.ok(next.store.data().history.a !== place && next.store.data().behind.a === null);
  assert.ok([0, 1, 2].every((i) => next.store.data().judged.get(`a-x${i}`)?.verdict === "matters"));
});

test("a gap of over 60 days says which email was missed, until a look has been through it", async () => {
  const kit = await begun();
  const last = kit.store.data().readAt.a ?? 0;
  kit.clock.at += 150 * dayMs;
  kit.gmail.deliver(standInMail({ id: "missed", at: last + 20 * dayMs }), standInMail({ id: "found", at: last + 120 * dayMs }), ...Array.from({ length: mostNewAtOnce + 10 }, (_, i) => standInMail({ id: `x${i}`, at: last + 130 * dayMs + i * 60_000, from: `Shop ${i % 5} <o@shop${i % 5}.example>`, subject: "50% off", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] })));
  kit.gmail.forgetHistory("a");
  const first = kit.clock.at;
  await kit.email.daily.tick();
  assert.ok(!kit.store.data().judged.has("a-found"), "the newest go first");
  kit.clock.at += roundMs;
  await kit.email.daily.tick();
  assert.deepEqual([kit.store.data().judged.has("a-found"), kit.store.data().judged.has("a-missed")], [true, false]);
  assert.deepEqual((await kit.email.view()).missed, [{ id: "a", label: "Home", from: new Date(last).toISOString(), until: new Date(first - 60 * dayMs).toISOString() }]);
  await kit.looked();
  assert.deepEqual([(await kit.email.view()).missed, kit.store.data().judged.has("a-missed")], [[], true]);
});

test("a stopped sender's email that couldn't be archived is still archived after a restart", async () => {
  const kit = await begun();
  kit.gmail.deliver(standInMail({ id: "first", at: kit.clock.at, from: "News <n@news.example>" }));
  await kit.email.daily.tick();
  await kit.email.opening.senders.stop(kit.store.senderOf("n@news.example"), true, signal);
  kit.gmail.fault("broken", { times: 50, on: "modify" });
  kit.gmail.deliver(standInMail({ id: "next", at: kit.clock.at, from: "News <n@news.example>" }));
  await kit.email.daily.tick();
  assert.ok(kit.gmail.labels("a", "next").includes("INBOX"));
  await kit.store.save();
  await kit.email.close();
  kit.gmail.mend();
  const next = emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at + roundMs });
  await next.email.ready();
  await next.email.daily.tick();
  assert.ok(!next.gmail.labels("a", "next").includes("INBOX"));
});

test("a damaged file is set aside and the page is told which one and when, and a look clears what a look can rebuild", async () => {
  const kit = await begun();
  const sender = kit.store.senderOf("hello@shop.example");
  await kit.email.opening.senders.stop(sender, true, signal);
  await kit.store.save();
  await kit.email.close();
  for (const name of ["judged.json", "undo.json", "stopped.json"]) writeFileSync(join(kit.dir, name), "{");
  const next = emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at });
  const at = new Date(next.clock.at).toISOString();
  assert.deepEqual((await next.email.view()).aside, [{ what: "judged", at }, { what: "undo", at }, { what: "stopped", at }]);
  await next.store.save();
  const again = emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at + dayMs });
  assert.equal((await again.email.view()).aside.length, 3, "still said after another restart");
  await again.looked();
  assert.deepEqual((await again.email.view()).aside.map((one) => one.what), ["undo", "stopped"]);
});

test("signed out for longer than the page goes on about it, then in again: everything since it was last read is gone through", async () => {
  for (const [away, missed] of [[29, 0], [45, 0], [70, 1]]) {
    const kit = await begun();
    await kit.gmail.auth.signOut("a");
    const from = kit.clock.at;
    const daily = Array.from({ length: away }, (_, i) => standInMail({ id: `d${i}`, at: from + (i + 0.5) * dayMs, from: `Firm ${i} <bills@firm${i}.example>`, subject: "Your bill is overdue", text: "Please pay it." }));
    kit.gmail.deliver(...daily);
    kit.gmail.forgetHistory("a");
    for (let i = 0; i < away; i += 1) {
      kit.clock.at += dayMs;
      await kit.email.daily.tick();
    }
    await kit.gmail.fetcher("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: "stand-in-code-a" }).toString() });
    await kit.hours(1);
    const seen = daily.filter((one) => kit.store.data().judged.has(`a-${one.id}`)).length;
    assert.ok(seen >= Math.min(away, 59) && seen <= Math.min(away, 60), `${away} days: ${seen}`);
    assert.deepEqual([(await kit.email.view()).missed.length, kit.email.daily.late()], [missed, []], `${away} days`);
  }
});

test("one new email Google can't give is asked for until it can, over a restart too, holds nothing else up, and after three days the page says one couldn't be read and roughly when it came", async () => {
  for (const [on, days] of [["get", 0.1], ["get", 5], ["whole", 5]] as const) {
    const kit = await begun();
    const came = kit.clock.at;
    const bill = (id: string) => standInMail({ id, at: kit.clock.at, from: `Firm ${id} <bills@${id}.example>`, subject: "Your bill is overdue", text: "Please pay it." });
    const buried = standInMail({ id: "bad", at: came, from: "Hall News <news@hall.example>", subject: "Our winter newsletter", text: `${"Here's a lovely recipe for the winter. ".repeat(20)} Your booking will be cancelled unless you pay by 2 January.`, headers: [{ name: "List-Unsubscribe", value: "<https://hall.example/stop>" }] });
    kit.gmail.fault("unavailable", { times: 1_000_000, id: "bad", on });
    kit.gmail.deliver(on === "get" ? bill("bad") : buried, bill("one"), bill("two"));
    await kit.hours(0.5);
    assert.ok(kit.store.data().judged.has("a-one") && kit.store.data().judged.has("a-two"), on);
    assert.deepEqual([kit.store.data().behind.a, kit.store.data().stuck.a.map((one) => one.id), (await kit.email.view()).unread], [null, ["bad"], []], on);
    await kit.store.save();
    await kit.email.close();
    const next = emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at });
    Object.defineProperty(kit.clock, "at", { get: () => next.clock.at });
    next.claude.judge(() => true);
    await next.email.ready();
    for (let i = 0; i < days * 48; i += 1) {
      next.clock.at += 30 * 60_000;
      if (i % 20 === 0) next.gmail.deliver(standInMail({ id: `more${i}`, at: next.clock.at, from: `Firm ${i} <bills@firm${i}.example>`, subject: "Your bill is overdue", text: "Please pay it." }));
      await next.email.daily.tick();
    }
    assert.deepEqual([next.email.daily.late(), next.store.data().stuck.a.map((one) => one.id)], [[], ["bad"]], `${on} ${days}`);
    const { unread } = await next.email.view();
    assert.deepEqual(unread.map(({ since, ...one }) => [one, Date.parse(since) >= came && Date.parse(since) < came + hourMs]), days < 3 ? [] : [[{ id: "a", label: "Home", count: 1 }, true]], `${on} ${days}`);
    next.gmail.mend();
    next.clock.at += stuckEveryMs;
    await next.email.daily.tick();
    assert.deepEqual([next.store.data().judged.get("a-bad")?.verdict, next.store.data().stuck.a, (await next.email.view()).unread], ["matters", [], []], `${on} ${days}`);
  }
});

test("an account that was being read and is now signed out is named for the phone, for thirty days, and one there never was isn't", async () => {
  const kit = await begun();
  assert.deepEqual((await kit.email.view()).signedOut, []);
  await kit.gmail.auth.signOut("b");
  assert.deepEqual((await kit.email.view()).signedOut, ["b"]);
  kit.clock.at += 31 * dayMs;
  assert.deepEqual((await kit.email.view()).signedOut, []);
  const only = await begun({ accounts: { a: standInAccounts.a } });
  assert.deepEqual([(await only.email.view()).accounts.length, (await only.email.view()).signedOut], [1, []]);
});
