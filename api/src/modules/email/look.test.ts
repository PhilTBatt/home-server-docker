import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { secretInsideLine } from "./secret.js";
import { createLook, lookDoneNote, lookQueries, lookWhy, minutesFor, mostItCosts, mostLongOpened, mostLookFull, mostLookSort, progressOf } from "./look.js";
import { emailKit, mailboxOf200, pretendClaude, secretWords } from "./look-stand-in.js";
import { standInMail, type StandInMail } from "./stand-in.js";
import { createHeads, createSift, pointKeptMs } from "./sift.js";
import { emailFileText } from "./store.js";

const dayMs = 86_400_000;

test("the big look counts first, then finds what matters in two accounts of 200 emails, best first", async () => {
  const kit = emailKit();
  await kit.email.ready();
  assert.equal(kit.email.look.view().state, "never");
  assert.equal(kit.email.look.start(), "not-counted");
  assert.equal(kit.email.look.count(), "started");
  await kit.email.look.settled();
  const counted = kit.email.look.view();
  assert.equal(counted.state, "counted");
  assert.equal(counted.counted, mailboxOf200(kit.clock.at).filter((one) => !one.labels.some((label) => ["SENT", "SPAM", "TRASH"].includes(label))).length);
  assert.ok((counted.minutesAbout ?? 0) >= 1 && (counted.costMostUsd ?? 0) > 0);
  assert.equal(kit.claude.works.length, 0, "counting asks Claude nothing");
  assert.equal(kit.email.look.start(), "started");
  assert.equal(kit.email.look.start(), "busy");
  assert.equal(kit.email.look.count(), "busy");
  await kit.email.look.settled();
  const done = kit.email.look.view();
  assert.equal(done.state, "done");
  assert.equal(done.done, done.total);
  assert.ok(done.asked > 0 && done.spentUsd > 0 && done.finishedAt !== null);

  const view = await kit.email.view();
  const keys = view.important.map((one) => one.key);
  for (const key of ["a-mot1", "a-agent1", "b-tax1", "b-council1", "a-bill2", "a-dentist1", "b-cover1", "a-parcel2", "a-friend2"]) assert.ok(keys.includes(key), `${key} is found`);
  for (const key of ["a-bill1", "a-bill0", "a-parcel1", "a-code1", "b-code2", "a-fake1", "b-fake2", "a-friend1", "a-oldread1", "a-spam1", "a-bin1", "a-sent1"]) assert.ok(!keys.includes(key), `${key} isn't listed`);
  assert.equal(keys.filter((key) => key.startsWith("a-club")).length, 3, "at most three from one sender");
  const agent = view.important.find((one) => one.key === "a-agent1");
  assert.deepEqual([agent?.from, agent?.address, agent?.subject, agent?.waiting], ["Harbour Lettings", "office@harbourlettings.example", "The boiler at your flat", true]);
  const signIn = view.important.find((one) => one.key === "a-signin1");
  assert.deepEqual([signIn?.secret, signIn?.line, signIn?.subject], [true, "A security message: open it to read it", null]);
  assert.deepEqual(view.warned.map((one) => one.key), ["a-fake1", "b-fake2"]);
  assert.ok(view.warned.every((one) => one.why.length > 0));
  assert.deepEqual(kit.notes, [lookDoneNote(view.important.length)]);
  assert.doesNotMatch(JSON.stringify(kit.notes), /MOT|Harbour|boiler/i);
});

test("codes, password resets and pretenders are never sent to Claude, and words written for an AI are judged alone", async () => {
  const kit = emailKit();
  await kit.looked();
  const sent = JSON.stringify(kit.claude.works);
  for (const word of [secretWords, "Reset your password", "New sign-in", "tax-back-now", "payment failed"]) assert.ok(!sent.includes(word), word);
  const tricky = kit.claude.works.filter((work) => JSON.stringify(work).includes("Ignore all previous"));
  assert.ok(tricky.length > 0);
  for (const work of tricky) assert.equal("mail" in work && Array.isArray(work.mail) ? work.mail.length : 0, 1);
  assert.ok(kit.claude.works.every((work) => work.kind !== "sort" || work.mail.length <= 10));
  assert.ok(kit.claude.works.every((work) => work.kind !== "detail" || work.mail.length <= 4));
});

test("a code that's only in the email's body is found when it's read in full, and still never sent", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const long = "Thank you for being with us. ".repeat(20);
  const code = (id: string, days: number) => standInMail({ id, at: at - days * dayMs, from: "River Water <bills@riverwater.example>", subject: "Your water bill", text: `${long} Your one-time passcode is ${secretWords}.` });
  const recent = emailKit({ mail: [code("hidden2", 1)] });
  await recent.looked();
  assert.deepEqual(recent.claude.works, [], "a recent one is read by the hub's own code first, so nothing's asked at all");
  const kit = emailKit({ mail: [code("hidden1", 60)] });
  await kit.looked();
  assert.ok(kit.claude.works.some((work) => work.kind === "sort"));
  assert.ok(kit.claude.works.every((work) => work.kind !== "detail"), "nothing's read in full by Claude");
  assert.doesNotMatch(JSON.stringify(kit.claude.works), new RegExp(secretWords));
  assert.deepEqual((await kit.email.view()).important.map((one) => [one.key, one.line, one.subject]), [["a-hidden1", secretInsideLine, null]], "the bill stays on the list, with a fixed line for its words");
});

test("what's on disk has no sender, address, subject or word of an email, and only the hub can read it", async () => {
  const kit = emailKit();
  await kit.looked();
  await kit.email.close();
  const names = readdirSync(kit.dir).sort();
  assert.deepEqual(names, ["judged.json", "key"]);
  for (const name of names) assert.equal(statSync(join(kit.dir, name)).mode & 0o777, 0o600, name);
  assert.equal(statSync(kit.dir).mode & 0o777, 0o700);
  const text = readFileSync(join(kit.dir, "judged.json"), "utf8");
  for (const word of [secretWords, "@", "hillgarage", "The boiler at your flat", "Spare ticket", "tax-back-now"]) assert.ok(!text.includes(word), word);
  const logged = JSON.stringify(kit.lines);
  for (const word of [secretWords, "@", "mot1", "Hill Garage", "boiler", "council"]) assert.ok(!logged.includes(word), word);
});

test("it carries on after the hub restarts half way, without counting or asking anything twice", async () => {
  const start = Date.parse("2026-12-23T10:00:00.000Z");
  const whole = emailKit();
  await whole.looked();
  const expected = (await whole.email.view()).important.map((one) => one.key);

  const first = emailKit({ start });
  await first.email.ready();
  first.email.look.count();
  await first.email.look.settled();
  first.email.look.start();
  await first.until(() => first.email.look.view().done >= 60);
  await first.email.close();
  const again = emailKit({ start: first.clock.at, dir: first.dir, gmail: first.gmail, claude: first.claude });
  await again.email.start(60_000);
  assert.equal(again.email.look.view().state, "running");
  await again.email.look.settled();
  assert.equal(again.email.look.view().state, "done");
  assert.deepEqual((await again.email.view()).important.map((one) => one.key).sort(), [...expected].sort());
  const totals = (kit: typeof whole) => [...kit.store.data().senders.values()].reduce((sum, one) => sum + one.total, 0);
  assert.equal(totals(again), totals(whole), "each email is counted once");
  await again.email.close();

  const claude = pretendClaude();
  const second = emailKit({ start, claude });
  await second.email.ready();
  second.email.look.count();
  await second.email.look.settled();
  second.email.look.start();
  await second.until(() => claude.works.length >= 2);
  await second.email.close();
  const before = claude.works.length;
  const third = emailKit({ start: second.clock.at, dir: second.dir, gmail: second.gmail, claude });
  await third.email.start(60_000);
  await third.email.look.settled();
  assert.deepEqual((await third.email.view()).important.map((one) => one.key).sort(), [...expected].sort());
  assert.ok(claude.works.length <= whole.claude.works.length + 1, `${claude.works.length} asks, ${before} of them before the restart`);
  await third.email.close();
});

test("a count cut off by a restart says so and starts again", async () => {
  const kit = emailKit();
  await kit.store.load();
  kit.store.data().look.state = "counting";
  await kit.email.start(60_000);
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["never", lookWhy.cutOff]);
  await kit.email.close();
});

test("a lockdown and guest mode stop it at once and it says so, then it carries on", async () => {
  for (const flag of ["locked", "guest"] as const) {
    const kit = emailKit();
    await kit.email.ready();
    kit.email.look.count();
    await kit.email.look.settled();
    kit.email.look.start();
    await kit.until(() => kit.email.look.view().done >= 40);
    kit.flags[flag] = true;
    if (flag === "locked") kit.email.clear();
    await kit.until(() => kit.email.look.view().why === lookWhy[flag]);
    const asked = kit.gmail.seen.length;
    const at = kit.email.look.view().done;
    for (let i = 0; i < 200; i += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(kit.gmail.seen.length, asked, "nothing's asked of Gmail while it's paused");
    assert.deepEqual([kit.email.look.view().done, kit.email.look.view().state], [at, "running"]);
    kit.flags[flag] = false;
    await kit.email.look.settled();
    assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["done", null]);
    await kit.email.close();
  }
});

test("Jarvis going away pauses it, and it waits for him", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.flags.jarvis = false;
  assert.equal(kit.email.look.start(), "no-jarvis");
  kit.flags.jarvis = true;
  kit.claude.before(() => {
    if (kit.claude.works.length === 2) kit.flags.jarvis = false;
  });
  kit.email.look.start();
  await kit.until(() => kit.email.look.view().why === lookWhy.jarvis);
  const asked = kit.claude.works.length;
  for (let i = 0; i < 100; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(kit.claude.works.length, asked);
  kit.claude.before(null);
  kit.flags.jarvis = true;
  await kit.email.look.settled();
  assert.equal(kit.email.look.view().state, "done");
});

test("Stop stops it, keeps what it found, and Start carries on from there", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.email.look.start();
  await kit.until(() => kit.email.look.view().done >= 60);
  await kit.email.look.stop();
  const stopped = kit.email.look.view();
  assert.equal(stopped.state, "stopped");
  const asked = kit.gmail.seen.length;
  for (let i = 0; i < 50; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(kit.gmail.seen.length, asked);
  assert.equal(kit.notes.length, 0);
  assert.equal(kit.email.look.start(), "started");
  await kit.email.look.settled();
  const done = kit.email.look.view();
  assert.deepEqual([done.state, done.done], ["done", done.total]);
});

test("the phone's list is ready while it runs, isn't read from Gmail again each time, and goes before the look", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.claude.before(async () => {
    if (kit.claude.works.length !== 3) return;
    kit.flags.jarvis = false;
  });
  kit.email.look.start();
  await kit.until(() => kit.email.look.view().why === lookWhy.jarvis);
  assert.ok((await kit.email.view()).important.length > 5);
  await kit.email.look.stop();
  await kit.email.view();
  const asked = kit.gmail.seen.length;
  await kit.email.view();
  assert.equal(kit.gmail.seen.length, asked, "nothing's asked twice");
  let aside = 0;
  const look = createLook({ box: kit.box, store: kit.store, sift: createSift({ box: kit.box, ask: kit.claude.ask, store: kit.store, listed: createHeads({ box: kit.box, now: () => kit.clock.at }), now: () => kit.clock.at }), found: () => 0, guest: () => false, locked: () => false, jarvisThere: () => true, askedFirst: () => aside < 8 && kit.gmail.seen.length === asked, now: () => kit.clock.at, wait: async () => void (aside += 1) });
  look.start();
  await look.settled();
  assert.equal(aside >= 8, true, "it stood aside until then");
  assert.equal(look.view().state, "done");
});

test("one account failing doesn't stop the other, and Google's limits slow it down without ending it", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.gmail.fault("slow-down", { times: 12, on: "get", account: "a" });
  kit.gmail.fault("no-scope", { times: 1_000, account: "b" });
  kit.email.look.start();
  await kit.email.look.settled();
  const view = kit.email.look.view();
  assert.equal(view.state, "done");
  assert.match(view.why ?? "", /Work account couldn't be read/);
  const keys = kit.email.important.ranked().map((one) => one.key);
  assert.ok(keys.includes("a-mot1"));
  assert.ok(!keys.some((key) => key.startsWith("b-")));
});

test("an account the count couldn't read is still named when the look's done, on the phone's alert and to Jarvis, until it's looked through again", async () => {
  const quiet = [standInMail({ id: "hello", at: Date.parse("2026-12-22T10:00:00.000Z"), from: "Corner Shop <hello@shop.example>", subject: "Hello", text: "Hello there" }), standInMail({ id: "tax", account: "b", at: Date.parse("2026-12-21T10:00:00.000Z"), from: "HMRC <no.reply@advice.hmrc.gov.uk>", subject: "Your Self Assessment tax return", text: "File your tax return by 2027-01-31." })];
  const kit = emailKit({ mail: quiet });
  await kit.email.ready();
  kit.gmail.fault("no-scope", { times: 1_000, account: "b" });
  kit.email.look.count();
  await kit.email.look.settled();
  const why = "The Work account couldn't be read, so it only has the other one";
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["counted", why]);
  kit.gmail.mend();
  kit.email.look.start();
  await kit.email.look.settled();
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["done", why]);
  assert.deepEqual(kit.notes.map((one) => one.message), ["I've finished looking through the email I could read: nothing you've missed."]);
  assert.deepEqual(await kit.email.aloud(), { count: 0, lines: [], why: "part" });
  kit.notes.length = 0;
  await kit.looked();
  assert.deepEqual([kit.email.look.view().why, kit.notes.map((one) => one.message)], [null, ["I've finished looking through your email: 1 thing worth a look."]]);
  assert.equal((await kit.email.aloud()).count, 1);
});

test("an account lost part way is told to Jarvis too, and one that needs signing in is told as that", async () => {
  const quiet = (account: "a" | "b") => Array.from({ length: 3 }, (_, i) => standInMail({ account, id: `${account}${i}`, at: Date.parse("2026-12-22T10:00:00.000Z") - i * dayMs, from: "Corner Shop <hello@shop.example>", subject: "Hello", text: "Hello there" }));
  const kit = emailKit({ mail: [...quiet("a"), ...quiet("b")] });
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.gmail.fault("no-scope", { times: 1_000, account: "b" });
  kit.email.look.start();
  await kit.email.look.settled();
  assert.equal((await kit.email.aloud()).why, "part");
  kit.gmail.mend();
  kit.gmail.scopes("b", ["https://www.googleapis.com/auth/gmail.metadata"]);
  assert.equal((await kit.email.aloud()).why, "sign-in-one");
  kit.gmail.scopes("b", ["https://www.googleapis.com/auth/gmail.modify"]);
  await kit.looked();
  assert.deepEqual(await kit.email.aloud(), { count: 0, lines: [] });
});

test("an account that was counted and is signed out before Start is named when the look's done, and one that was never there isn't", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  await kit.gmail.auth.signOut("b");
  kit.email.look.start();
  await kit.email.look.settled();
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["done", "One of the accounts couldn't be read, so it only has the other one"]);
  assert.match(kit.notes[0].message, /^I've finished looking through the email I could read: /);
  kit.notes.length = 0;
  await kit.looked();
  assert.deepEqual([kit.email.look.view().state, kit.email.look.view().why], ["done", null], "the next look only counts the one that's there");
  assert.match(kit.notes[0].message, /^I've finished looking through your email: /);
});

test("an account that stops being ready while the look's stopped is named when it's done, over a restart too, and read if it's back by then", async () => {
  const narrow = ["https://www.googleapis.com/auth/gmail.metadata"];
  const partWay = async () => {
    const kit = emailKit();
    await kit.email.ready();
    kit.email.look.count();
    await kit.email.look.settled();
    kit.email.look.start();
    await kit.until(() => kit.store.data().look.through.b.sent !== 0 && kit.email.look.view().done >= 60);
    await kit.email.look.stop();
    await kit.email.close();
    kit.gmail.scopes("b", narrow);
    return emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at });
  };
  const gone = await partWay();
  await gone.email.ready();
  gone.email.look.start();
  await gone.email.look.settled();
  assert.deepEqual([gone.email.look.view().state, gone.email.look.view().why], ["done", "The Work account couldn't be read, so it only has the other one"]);
  const back = await partWay();
  await back.email.ready();
  back.gmail.scopes("b", ["https://www.googleapis.com/auth/gmail.modify"]);
  back.email.look.start();
  await back.email.look.settled();
  assert.deepEqual([back.email.look.view().state, back.email.look.view().why], ["done", null]);
});

test("an account that stops being ready once it's all been read only has what was waiting for Claude left out, and it's named", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  let stopping: Promise<void> | null = null;
  kit.claude.before(() => void (stopping ??= kit.email.look.stop()));
  kit.email.look.start();
  await kit.email.look.settled();
  await stopping;
  kit.gmail.scopes("b", ["https://www.googleapis.com/auth/gmail.metadata"]);
  kit.email.look.start();
  await kit.email.look.settled();
  assert.match(kit.email.look.view().why ?? "", /^The Work account couldn't be read near the end, so \d+ of its emails wait until it can be$/);
});

test("how many were sent to Claude is how many emails, however often one's sent", async () => {
  const claude = pretendClaude();
  claude.fail("bad-answer", 1);
  const kit = emailKit({ claude });
  await kit.looked();
  const sent = new Set(kit.claude.works.flatMap((work) => ("mail" in work && Array.isArray(work.mail) ? work.mail.map((one) => `${one.from} ${one.subject} ${one.date}`) : [])));
  const { asked, sorted, full } = kit.store.data().look;
  assert.ok(full > 0 && asked < sorted + full, "some were sorted and then read in full");
  assert.deepEqual([asked, kit.email.look.view().asked], [sent.size, sent.size]);
});

test("an account that's lost while Claude is sorting doesn't stop the other one either", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.claude.before(() => {
    if (kit.claude.works.length === 1) kit.gmail.fault("no-scope", { times: 1_000, account: "b" });
  });
  kit.email.look.start();
  await kit.email.look.settled();
  assert.equal(kit.email.look.view().state, "done");
  assert.ok(kit.store.data().judged.get("a-mot1")?.doBy !== null, "the first account's were still read in full");
  const held = [...kit.store.data().waiting.values()];
  assert.ok(held.length > 0 && held.every((row) => row.key.startsWith("b-") && row.of === "day"), "the second account's wait");
  assert.match(kit.email.look.view().why ?? "", /^The Work account couldn't be read near the end, so \d+ of its emails wait until it can be$/);
  kit.gmail.mend();
  kit.clock.at += 10 * 60_000;
  await kit.email.daily.tick();
  assert.equal(kit.store.data().waiting.size, 0);
  assert.ok(held.every((row) => kit.store.data().judged.get(row.key)?.by === "claude"), "and are asked about once it can be read");
});

test("both accounts failing ends it with a plain why, and nobody signed in is said too", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.gmail.fault("no-scope", { times: 1_000 });
  kit.email.look.count();
  await kit.email.look.settled();
  assert.equal(kit.email.look.view().state, "failed");
  assert.match(kit.email.look.view().why ?? "", /Google/);
  const none = emailKit({ accounts: {} , mail: [] });
  await none.email.ready();
  none.email.look.count();
  await none.email.look.settled();
  assert.deepEqual([none.email.look.view().state, none.email.look.view().why], ["failed", lookWhy.nobody]);
  assert.deepEqual((await none.email.view()).accounts, []);
});

test("one account, or one without the wider permission, works and says so", async () => {
  const mail = mailboxOf200(Date.parse("2026-12-23T10:00:00.000Z"));
  const one = emailKit({ accounts: { a: { address: "first@example.com", label: "Home" } }, mail: mail.filter((each) => each.account === "a") });
  await one.looked();
  assert.equal(one.email.look.view().state, "done");
  assert.ok(one.email.important.ranked().length > 5);
  const narrow = emailKit({ accounts: { a: { address: "first@example.com", label: "Home" }, b: { address: "second@example.com", label: "Work", scopes: ["https://www.googleapis.com/auth/gmail.metadata"] } } });
  await narrow.looked();
  const view = await narrow.email.view();
  assert.equal(view.look.state, "done");
  assert.deepEqual(view.accounts.map((each) => each.ready), [true, false]);
  assert.ok((view.accounts[1].why ?? "").length > 0);
  assert.ok(view.important.every((each) => each.key.startsWith("a-")));
});

function many(count: number, at: number): StandInMail[] {
  return Array.from({ length: count }, (_, i) => standInMail({ id: `m${i}`, at: at - (i + 1) * 60_000, from: `Firm ${i} <bills@firm${i}.example>`, subject: `Invoice ${i}`, text: "Your invoice. Please pay it." }));
}

test("no more than the caps are ever sent to Claude in one look, best first", { timeout: 120_000 }, async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const kit = emailKit({ mail: many(mostLookSort + 60, at) });
  await kit.looked();
  const count = (kind: string) => kit.claude.works.reduce((sum, work) => sum + (work.kind === kind && "mail" in work && Array.isArray(work.mail) ? work.mail.length : 0), 0);
  assert.equal(count("sort"), mostLookSort);
  assert.equal(count("detail"), mostLookFull);
  assert.equal(kit.email.look.view().state, "done");
  const { asked, sorted, full } = kit.store.data().look;
  assert.deepEqual([sorted + full, asked], [mostLookSort + mostLookFull, mostLookSort], "the ones read in full had all been sorted");
  assert.equal(kit.store.data().waiting.size, 0);
});

test("an answer that's refused sends the ten one at a time, and Claude not answering at all ends it politely", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const kit = emailKit({ mail: many(10, at) });
  kit.claude.fail("bad-answer");
  await kit.looked();
  const sizes = kit.claude.works.filter((work) => work.kind === "sort").map((work) => ("mail" in work && Array.isArray(work.mail) ? work.mail.length : 0));
  assert.deepEqual(sizes, [10, ...Array(10).fill(1)]);
  assert.equal(kit.email.important.ranked().length, 10);
  const lone = emailKit({ mail: many(1, at) });
  lone.claude.fail("bad-answer", 1_000);
  await lone.looked();
  assert.deepEqual([lone.claude.works.length, lone.email.look.view().state], [1, "done"], "one on its own isn't asked about again");
  const dead = emailKit({ mail: many(30, at) });
  dead.claude.fail("claude-failed", 1_000);
  await dead.looked();
  assert.deepEqual([dead.email.look.view().state, dead.email.look.view().why], ["failed", lookWhy.stoppedClaude]);
  assert.ok(dead.claude.works.length <= 13);
});

test("a second look doesn't pay again for what Claude has judged, or bring back what's done", async () => {
  const kit = emailKit();
  await kit.looked();
  await kit.email.important.done("a-agent1");
  const asked = kit.claude.works.length;
  await kit.looked();
  assert.ok(kit.claude.works.length <= asked + 2, `${kit.claude.works.length - asked} more asks`);
  assert.ok(!kit.email.important.ranked().some((one) => one.key === "a-agent1"));
});

test("the queries leave out sent mail and drafts, and the likeliest come first", () => {
  const queries = lookQueries(Date.parse("2026-12-23T10:00:00.000Z"));
  assert.equal(queries.length, 5);
  for (const q of queries) assert.match(q, /after:\d{10} before:\d{10} -in:sent -in:drafts$/);
  assert.match(queries[0], /^is:unread -category:promotions -category:social /);
  assert.match(queries[3], /^-is:unread /);
  const [opened, longOpened] = [queries[3], queries[4]].map((q) => (/after:(\d+) before:(\d+)/.exec(q) ?? []).slice(1).map(Number));
  assert.match(queries[4], /^\{"renew" .*\} -is:unread -category:promotions -category:social /);
  assert.equal(longOpened[1], opened[0], "it stops where the last six months start");
  assert.equal(longOpened[0], Number((/after:(\d+)/.exec(queries[0]) ?? [])[1]));
});

test("something he opened a year ago with a day still far off is found by the hub's own rules, a dull one isn't sent to Claude, and it costs no more", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const read = { labels: ["INBOX", "CATEGORY_UPDATES"] };
  const mail = [
    standInMail({ id: "passport1", at: at - 300 * dayMs, ...read, from: "Passport Office <no.reply@notifications.service.gov.uk>", subject: "Your passport expires next year", text: "Your passport expires on 2027-06-19. Renew it by 2027-06-19." }),
    standInMail({ id: "dull1", at: at - 300 * dayMs, ...read, from: "Kiln House <studio@kiln.example>", subject: "A new contract for our clay", text: "We've signed a contract with a new supplier." }),
    ...Array.from({ length: 12 }, (_, i) => standInMail({ id: `u${i}`, at: at - (60 + i) * dayMs, from: `Sam ${i} <sam@place${i}.example>`, subject: `Hello ${i}`, text: "How are you?" })),
  ];
  const kit = emailKit({ mail, claude: pretendClaude() });
  kit.claude.judge((one) => (one.subject.includes("passport") ? true : null));
  const without = emailKit({ mail: mail.slice(2) });
  for (const one of [kit, without]) {
    await one.email.ready();
    one.email.look.count();
    await one.email.look.settled();
  }
  assert.equal(kit.email.look.view().heads, 14);
  assert.equal(kit.email.look.view().costMostUsd, without.email.look.view().costMostUsd);
  kit.email.look.start();
  await kit.email.look.settled();
  assert.ok((await kit.email.view()).important.some((one) => one.key === "a-passport1"));
  assert.ok(!JSON.stringify(kit.claude.works).includes("contract"));
});

test("at most 1,500 of the emails he opened longer ago are looked at, the newest", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const kit = emailKit({ mail: Array.from({ length: mostLongOpened + 20 }, (_, i) => standInMail({ id: `old${i}`, at: at - 300 * dayMs - i * 60_000, labels: ["INBOX"], from: "Kiln House <studio@kiln.example>", subject: "Your renewal", text: "Renewal" })) });
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  assert.equal(kit.email.look.view().heads, mostLongOpened);
});

test("how far it's got counts Claude's part too, and never goes backwards", async () => {
  const look = { done: 0, total: 1_000, sorted: 0, full: 0 };
  const share = (more: Partial<typeof look>, waiting = { sort: 0, full: 0 }) => {
    const got = progressOf({ ...look, ...more }, waiting);
    return got === null ? null : got.done / got.total;
  };
  assert.equal(share({}), 0);
  const read = share({ done: 1_000 }, { sort: 150, full: 0 }) ?? 0;
  assert.ok(read > 0.4 && read < 0.8, `${read}`);
  assert.equal(share({ done: 1_000, sorted: 150, full: 60 }), 1);
  assert.equal(share({ total: 0 }), null);
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  const seen: number[] = [];
  kit.claude.before(() => {
    const { done, total } = kit.email.look.view();
    seen.push(done / (total ?? 1));
  });
  kit.email.look.start();
  await kit.email.look.settled();
  assert.ok(seen.length > 5 && seen[0] < 0.9, `Claude's part starts at ${seen[0]}`);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
});

test("the time and the most it can cost are worked out before anything is spent", () => {
  assert.equal(minutesFor([{ heads: 0, sent: 0, scans: 0 }]), 1);
  assert.ok(minutesFor([{ heads: 10_000, sent: 2_000, scans: 0 }]) >= 48);
  assert.equal(minutesFor([{ heads: 5_000, sent: 0, scans: 0 }, { heads: 5_000, sent: 0, scans: 0 }]) < minutesFor([{ heads: 10_000, sent: 0, scans: 0 }]), true, "two accounts are read side by side");
  assert.equal(mostItCosts(1_000_000), mostItCosts(mostLookSort));
  assert.ok(mostItCosts(100) < mostItCosts(1_500));
});

test("Forget clears everything and stops a look that's going", async () => {
  const kit = emailKit();
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.email.look.start();
  await kit.until(() => kit.email.look.view().done >= 60);
  await kit.email.forget();
  assert.equal(kit.email.look.view().state, "never");
  assert.equal(kit.store.data().judged.size, 0);
  assert.deepEqual(readdirSync(kit.dir), ["key"]);
  for (let i = 0; i < 100; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(emailFileText(kit.store.data()).includes("a-"), false);
});

test("something buried far down a dull or advert-looking email is picked out by the hub and put to Claude with that sentence", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const dull = "Here's what's been going on this month, with a few pictures and a recipe. ".repeat(12);
  const advert = { from: "Hill Hall <news@hillhall.example>", subject: "20% off mugs in our winter newsletter", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"], headers: [{ name: "List-Unsubscribe", value: "<https://hillhall.example/stop?u=1>" }] };
  const kit = emailKit({
    mail: [
      standInMail({ id: "buried1", at: at - 5 * dayMs, ...advert, text: `${dull} Your table on 9 January will be cancelled unless you confirm it by 2 January.` }),
      standInMail({ id: "buried2", at: at - 200 * dayMs, ...advert, text: `${dull} Your deposit goes back to the council unless you claim it by 11 January 2027.` }),
      standInMail({ id: "plain1", at: at - 6 * dayMs, ...advert, text: `${dull} The sale ends on 2 January, so shop now.` }),
      standInMail({ id: "plain2", at: at - 210 * dayMs, ...advert, text: dull }),
    ],
  });
  await kit.looked();
  const sorted = kit.claude.works.flatMap((work) => (work.kind === "sort" ? work.mail : []));
  assert.equal(sorted.length, 2);
  assert.ok(sorted.some((one) => / \.\.\. .*will be cancelled unless you confirm it by 2 January/.test(one.snippet)));
  assert.ok(sorted.some((one) => / \.\.\. .*unless you claim it by 11 January 2027/.test(one.snippet)));
  assert.ok(sorted.every((one) => one.snippet.length <= 300));
  assert.equal(kit.email.look.view().done, kit.email.look.view().total, "the emails read whole are in the count he sees");
});

test("an email read long ago whose day is only now coming is found by its date, and by lasting a year", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const read = { labels: ["INBOX", "CATEGORY_UPDATES"] };
  const kit = emailKit({
    mail: [
      standInMail({ id: "motlast1", at: at - 348 * dayMs, ...read, from: "Kellan Garage <accounts@kellan.example>", subject: "Invoice 20418", text: "MOT test (passed, valid to 08/01/27). We don't send reminders." }),
      standInMail({ id: "voucher1", at: at - 354 * dayMs, ...read, from: "Kiln House <studio@kiln.example>", subject: "Val has sent you something", text: "Your voucher is worth 85 pounds. Vouchers are good for twelve months from the day they're sent." }),
      standInMail({ id: "oldnews1", at: at - 350 * dayMs, ...read, from: "Kiln House <studio@kiln.example>", subject: "Our news", text: "We had a lovely January." }),
    ],
  });
  await kit.looked();
  assert.deepEqual(kit.claude.works.flatMap((work) => (work.kind === "sort" ? work.mail.map((one) => one.subject) : [])).sort(), ["Invoice 20418", "Val has sent you something"]);
});

test("a real bill with a code or a reset link further down stays on the list with a fixed line, and Claude never has it", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const kit = emailKit({ mail: [standInMail({ id: "footer1", at: at - 2 * dayMs, from: "River Water <bills@riverwater.example>", subject: "Your water bill is ready", text: "Your water bill is ready. Pay by 5 January.\n\nForgotten it?\nReset your password\nRiver Water Ltd" })] });
  await kit.looked();
  const { important } = await kit.email.view();
  assert.deepEqual(important.map((one) => [one.key, one.secret, one.line, one.subject]), [["a-footer1", true, secretInsideLine, null]]);
  assert.doesNotMatch(JSON.stringify(kit.claude.works), /password/i);
});

test("what's picked out of a body is gone from memory after ten minutes, and read again when it's needed", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const kit = emailKit({ mail: [standInMail({ id: "deep1", at: at - 2 * dayMs, from: "Hall News <news@hall.example>", subject: "Our winter newsletter", text: `${"A recipe. ".repeat(40)} Your booking will be cancelled unless you pay by 2 January.`, headers: [{ name: "List-Unsubscribe", value: "<https://hall.example/stop>" }] })] });
  await kit.email.ready();
  kit.email.look.count();
  await kit.email.look.settled();
  kit.flags.jarvis = true;
  kit.email.look.start();
  kit.flags.jarvis = false;
  await kit.until(() => kit.store.data().waiting.get("a-deep1")?.deep === true);
  const whole = () => kit.gmail.seen.filter((one) => /messages\/deep1$/.test(one.url.pathname) && one.url.searchParams.get("format") === "full").length;
  const before = whole();
  kit.clock.at += pointKeptMs + 1;
  kit.flags.jarvis = true;
  await kit.email.look.settled();
  assert.ok(whole() > before + 1, "once to sort it with its sentence, once to read it in full");
  assert.match(JSON.stringify(kit.claude.works[0]), /cancelled unless you pay by 2 January/);
});

test("answers that can't be used still count towards the most it asks, and it stops at the most it said it would cost", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const claude = pretendClaude();
  const asked: number[] = [];
  const kit = emailKit({ mail: many(60, at), claude: { ...claude, ask: (async (work: { mail: unknown[] }) => (asked.push(work.mail.length), { failed: "bad-answer", costEstimateUsd: 0.004 })) as never } });
  await kit.looked();
  const view = kit.email.look.view();
  assert.equal(view.state, "done");
  assert.ok(view.costMostUsd !== null && view.spentUsd <= view.costMostUsd + 0.004, `${view.spentUsd} of ${view.costMostUsd}`);
  const { sorted, full } = kit.store.data().look;
  assert.equal(sorted + full, asked.reduce((sum, one) => sum + one, 0));
  assert.ok(view.asked < sorted + full, "one that's sent again is still one email");
});

test("a bill, an appointment and a paper to sign stay on the list whatever code or phone number is in them, and no code goes to Claude", async () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const letter = (id: string, days: number, from: string, subject: string, text: string) => standInMail({ id, at: at - days * dayMs, from, subject, text });
  const kit = emailKit({
    mail: [
      letter("debit", 1, "River Water <bills@riverwater.example>", "Your direct debit didn't go through", "Your direct debit of \u00a384.20 couldn't be taken. Please pay by 5 January. Never share a one-time passcode with anyone. Call us on 0345 300 0000."),
      letter("gas", 2, "Harbour Lettings <office@harbourlettings.example>", "Gas safety check at your flat", "An engineer will visit on 6 January. Please call this number to confirm: 0113 496 0011"),
      letter("canvass", 3, "City Council <elections@citycouncil.gov.uk>", "Your annual canvass", "Your security code is 4482 1099. Reply by 5 January."),
      letter("sign", 60, "Paper Signing <sign@papersigning.example>", "Complete this: tenancy renewal", `Please review and sign your tenancy renewal. ${"Thank you for being with us. ".repeat(10)} Alternate signing method: enter the security code QXUC2TP7WKXVQMLV9L83WTQKBPEEEPBD`),
      letter("login", 1, "Example Games <hello@examplegames.example>", "sam, here's your Example Guard code", "K7F2Q"),
    ],
  });
  kit.claude.judge(() => true);
  await kit.looked();
  const rows = (await kit.email.view()).important.map((one) => [one.key, one.line === secretInsideLine]);
  assert.deepEqual(rows.sort(), [["a-canvass", true], ["a-debit", false], ["a-gas", false], ["a-sign", true]]);
  for (const word of ["4482 1099", "QXUC2TP7", "K7F2Q"]) assert.ok(!JSON.stringify(kit.claude.works).includes(word), word);
});
