import assert from "node:assert/strict";
import { test } from "node:test";
import { buzzHours, mostDayFull, mostDaySort, morningWords, worthReadingNote } from "./daily.js";
import { EmailBoxProblem } from "./gmail-box.js";
import { emailKit, secretWords } from "./look-stand-in.js";
import { standInMail } from "./stand-in.js";

const dayMs = 86_400_000;
const hourMs = 3_600_000;
const day = (at: number, days: number) => new Date(at + days * dayMs).toISOString().slice(0, 10);

const invoice = (id: string, at: number, more: Parameters<typeof standInMail>[0] | object = {}) => standInMail({ id, at, from: `Firm ${id} <bills@${id}.example>`, subject: `Invoice from ${id}`, text: `Pay by ${day(at, 9)}.`, ...more });

async function begun(options: Parameters<typeof emailKit>[0] = {}) {
  const kit = emailKit({ mail: [], ...options });
  await kit.email.ready();
  await kit.email.daily.tick();
  kit.clock.at += 60_000;
  return kit;
}

test("new email is gone through, what matters is added, and he's told once with a number and nothing else", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("riverco", kit.clock.at), standInMail({ id: "sale", at: kit.clock.at, from: "Shoes <o@shoes.example>", subject: "50% off", text: "Sale", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] }));
  await kit.email.daily.tick();
  assert.deepEqual(kit.email.important.ranked().map((one) => one.key), ["a-riverco"]);
  assert.deepEqual(kit.notes, [worthReadingNote(1)]);
  assert.deepEqual([kit.notes[0].priority, kit.notes[0].message], [1, "Something in your email looks worth reading"]);
  await kit.email.daily.tick();
  assert.equal(kit.notes.length, 1, "told once");
  assert.equal(kit.email.daily.morning(), null, "and not again in the morning");
});

test("at most one buzz every two hours, and it says how many are waiting by then", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("one", kit.clock.at));
  await kit.email.daily.tick();
  for (const id of ["two", "three"]) kit.gmail.deliver(invoice(id, kit.clock.at));
  kit.clock.at += hourMs;
  await kit.email.daily.tick();
  assert.equal(kit.notes.length, 1);
  kit.clock.at += hourMs + 60_000;
  await kit.email.daily.tick();
  assert.deepEqual(kit.notes[1], worthReadingNote(2));
});

test("at night, at bedtime, away or with no phone alerts it waits for the morning line instead, said once", async () => {
  for (const [name, options, set] of [["night", { start: Date.parse("2026-12-23T23:30:00.000Z") }, null], ["bedtime", {}, "bedtime"], ["away", {}, "away"], ["no phone", { notify: undefined }, null]] as const) {
    const kit = await begun(options);
    if (set !== null) kit.flags.mode = set;
    kit.gmail.deliver(invoice("one", kit.clock.at), standInMail({ id: "gar", at: kit.clock.at, from: "Hill Garage <service@hillgarage.example>", subject: "Your MOT", text: `Book by ${day(kit.clock.at, 9)}.` }), standInMail({ id: "code", at: kit.clock.at, from: "Cloud Files <security@cloudfiles.example>", subject: "New sign-in to your account", text: `Your code ${secretWords}` }));
    await kit.email.daily.tick();
    assert.equal(kit.notes.length, 0, name);
    kit.flags.mode = "normal";
    if (name === "night") kit.clock.at += 8 * hourMs;
    await kit.email.daily.tick();
    assert.equal(kit.notes.length, 0, `${name}: not buzzed late either`);
    assert.match(kit.email.daily.morning() ?? "", /^Two emails worth reading: one about (?:a bill|your car), one about (?:a bill|your car)\.$/, name);
    await kit.email.daily.morningSaid();
    assert.equal(kit.email.daily.morning(), null, name);
  }
});

test("a security message is never told, even if it were marked to be", async () => {
  const kit = await begun();
  kit.gmail.deliver(standInMail({ id: "new", at: kit.clock.at, from: "Cloud Files <security@cloudfiles.example>", subject: "New sign-in to your account", text: "There was a new sign-in to your account from a new device." }));
  await kit.email.daily.tick();
  const mail = kit.store.data().judged.get("a-new");
  assert.deepEqual([mail?.secret, mail?.verdict, kit.notes.length], [true, "matters", 0]);
  for (const tell of ["buzz", "morning"] as const) {
    Object.assign(mail ?? {}, { tell });
    assert.equal(kit.email.daily.morning(), null);
    await kit.email.daily.tick();
    assert.equal(kit.notes.length, 0);
  }
});

test("the morning line is made of kinds and counts only", () => {
  const of = (kind: Parameters<typeof morningWords>[0][number]["kind"], waiting = false) => ({ kind, waiting });
  assert.equal(morningWords([]), null);
  assert.equal(morningWords([of("car")]), "One email worth reading: one about your car.");
  assert.equal(morningWords([of("car"), of("home", true)]), "Two emails worth reading: one about your car, one from someone waiting for a reply.");
  assert.equal(morningWords([of("bill"), of("bill"), of("bill")]), "Three emails worth reading: three about bills.");
  assert.equal(morningWords([of("bill"), of("car"), of("tax"), of("health"), of("home")]), "Five emails worth reading: one about a bill, one about your car, one about tax, and some about other things.");
});

test("with Jarvis away a doubtful one waits for him, however many days he's gone, and he's asked about it when he's back", async () => {
  const kit = await begun();
  kit.flags.jarvis = false;
  kit.gmail.deliver(invoice("one", kit.clock.at));
  await kit.email.daily.tick();
  assert.deepEqual([kit.claude.works.length, kit.store.data().waiting.size], [0, 1]);
  kit.clock.at += 2 * dayMs;
  kit.flags.jarvis = true;
  await kit.email.daily.tick();
  assert.equal(kit.store.data().waiting.size, 0);
  assert.deepEqual(kit.email.important.ranked().map((one) => one.key), ["a-one"]);
  kit.flags.jarvis = false;
  kit.gmail.deliver(invoice("two", kit.clock.at));
  await kit.email.daily.tick();
  const asked = kit.claude.works.length;
  for (let i = 0; i < 9 * 48; i += 1) {
    kit.clock.at += 30 * 60_000;
    await kit.email.daily.tick();
  }
  assert.deepEqual([kit.claude.works.length, kit.store.data().waiting.size, kit.notes.length], [asked, 1, 2]);
  assert.ok(kit.email.important.ranked().some((one) => one.key === "a-two"), "a likely one is listed after three days all the same");
  kit.flags.jarvis = true;
  await kit.email.daily.tick();
  assert.deepEqual([kit.claude.works.length > asked, kit.store.data().waiting.size, kit.store.data().judged.get("a-two")?.by], [true, 0, "claude"]);
  kit.clock.at += 3 * hourMs;
  await kit.email.daily.tick();
  assert.equal(kit.notes.length, 2, "and told about once");
});

test("no more than 200 are sorted and 40 read in full in a day, and the rest wait for tomorrow", async () => {
  const kit = await begun();
  kit.gmail.deliver(...Array.from({ length: 230 }, (_, i) => invoice(`x${i}`, kit.clock.at)));
  await kit.email.daily.tick();
  await kit.email.daily.tick();
  const count = (kind: string) => kit.claude.works.reduce((sum, work) => sum + (work.kind === kind && "mail" in work && Array.isArray(work.mail) ? work.mail.length : 0), 0);
  assert.deepEqual([count("sort"), count("detail")], [mostDaySort, mostDayFull]);
  kit.clock.at += dayMs;
  await kit.email.daily.tick();
  assert.equal(count("sort"), 230);
});

test("email a filter keeps out of the inbox isn't gone through", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("filed", kit.clock.at, { labels: ["UNREAD"] }), invoice("one", kit.clock.at));
  await kit.email.daily.tick();
  assert.deepEqual([...kit.store.data().judged.keys()], ["a-one"]);
});

test("a history that's too old reads the last three days instead, and nothing's gone through twice", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("one", kit.clock.at));
  await kit.email.daily.tick();
  kit.clock.at += hourMs;
  kit.gmail.deliver(invoice("two", kit.clock.at), invoice("older", kit.clock.at - 10 * dayMs));
  kit.gmail.forgetHistory("a");
  const reads = () => kit.gmail.seen.filter((one) => one.url.pathname.endsWith("/messages/one")).length;
  const before = reads();
  await kit.email.daily.tick();
  assert.equal(reads(), before, "one that's been judged isn't read again");
  const judged = [...kit.store.data().judged.keys()].sort();
  assert.deepEqual(judged, ["a-one", "a-two"]);
  assert.equal(kit.store.data().senders.get(kit.store.senderOf("bills@one.example"))?.total, 1);
});

test("writing back takes an email off the list, and makes that person someone he's written to", async () => {
  const kit = await begun();
  kit.gmail.deliver(standInMail({ id: "agent", threadId: "flat", at: kit.clock.at, from: "Harbour Lettings <office@harbourlettings.example>", subject: "The boiler at your flat", text: "Let me know." }));
  await kit.email.daily.tick();
  assert.equal(kit.email.important.ranked().length, 1);
  kit.clock.at += hourMs;
  kit.gmail.deliver(standInMail({ id: "back", threadId: "flat", at: kit.clock.at, from: "Me <first@example.com>", to: "office@harbourlettings.example", subject: "Re: The boiler at your flat", text: "Fine.", labels: ["SENT"] }));
  await kit.email.daily.tick();
  assert.equal(kit.email.important.ranked().length, 0);
  assert.ok(kit.store.data().wrote.has(kit.store.senderOf("office@harbourlettings.example")));
});

test("guest mode and a lockdown stop it before anything's asked", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("one", kit.clock.at));
  const asked = kit.gmail.seen.length;
  for (const flag of ["guest", "locked"] as const) {
    kit.flags[flag] = true;
    await kit.email.daily.tick();
    kit.flags[flag] = false;
  }
  assert.equal(kit.gmail.seen.length, asked);
  await kit.email.daily.tick();
  assert.deepEqual([...kit.store.data().judged.keys()], ["a-one"]);
});

test("what a stopped sender sends next is archived but still judged, one that matters is listed and says so, and one Undo brings it back", async () => {
  const kit = await begun();
  kit.gmail.deliver(invoice("stopit", kit.clock.at));
  await kit.email.daily.tick();
  const sender = kit.store.senderOf("bills@stopit.example");
  const stopped = await kit.email.opening.senders.stop(sender, false, AbortSignal.timeout(5_000));
  assert.ok(typeof stopped === "object" && "how" in stopped && stopped.how === "archive-only");
  kit.clock.at += hourMs;
  kit.gmail.deliver(invoice("more", kit.clock.at, { from: "Firm <bills@stopit.example>" }), invoice("one", kit.clock.at));
  const asked = kit.claude.works.length;
  await kit.email.daily.tick();
  assert.deepEqual([kit.gmail.labels("a", "more"), kit.gmail.labels("a", "one")], [["UNREAD"], ["INBOX", "UNREAD"]]);
  assert.equal(kit.store.data().judged.get("a-more")?.verdict, "matters");
  assert.ok(JSON.stringify(kit.claude.works.slice(asked)).includes("stopit"));
  const listed = (await kit.email.view()).important;
  assert.deepEqual([listed.find((one) => one.key === "a-more")?.stopped, listed.find((one) => one.key === "a-one")?.stopped], [true, false]);
  assert.deepEqual(await kit.undo.run(stopped.undo ?? "", AbortSignal.timeout(5_000)), { count: 1 });
  assert.ok(kit.gmail.labels("a", "more").includes("INBOX"));
  assert.equal((await kit.email.view()).important.find((one) => one.key === "a-more")?.stopped, false);
});

test("one account in trouble doesn't stop the other", async () => {
  const kit = await begun();
  kit.gmail.fault("no-scope", { times: 1_000, account: "a" });
  kit.gmail.deliver(invoice("one", kit.clock.at, { account: "b" }));
  await kit.email.daily.tick();
  assert.deepEqual([...kit.store.data().judged.keys()], ["b-one"]);
});

test("a phone alert that couldn't be sent is tried again", async () => {
  let fails = 1;
  const sent: string[] = [];
  const kit = await begun({
    notify: async (note) => {
      if (fails > 0) {
        fails -= 1;
        throw new Error("ntfy replied 500");
      }
      sent.push(note.message);
    },
  });
  kit.gmail.deliver(invoice("one", kit.clock.at));
  await kit.email.daily.tick();
  assert.equal(sent.length, 0);
  await kit.email.daily.tick();
  assert.equal(sent.length, 1);
});

test("the phone is only buzzed between 7am and 10pm, London time", () => {
  assert.deepEqual(["2026-12-23T06:59:00Z", "2026-12-23T07:00:00Z", "2026-12-23T21:59:00Z", "2026-12-23T22:00:00Z", "2026-07-01T06:00:00Z", "2026-07-01T21:30:00Z"].map((at) => buzzHours(new Date(at))), [false, true, true, false, true, false]);
});

test("one email Gmail can't give doesn't hold up the rest for long", async () => {
  let broken = true;
  const kit = await begun({ box: (box) => ({ ...box, head: async (account, id, signal) => { if (broken && id === "odd") throw new EmailBoxProblem(500, "Gmail did not answer", true); return box.head(account, id, signal); } }) });
  kit.gmail.deliver(invoice("odd", kit.clock.at), invoice("one", kit.clock.at));
  for (let i = 0; i < 3; i += 1) await kit.email.daily.tick();
  assert.ok(kit.store.data().judged.has("a-one"));
  assert.ok(!kit.store.data().judged.has("a-odd"));
  broken = false;
});

test("a body that couldn't be read for its buried sentence is read at the next round, not forgotten", async () => {
  let broken = true;
  const kit = await begun({ box: (box) => ({ ...box, whole: async (account, id, signal) => { if (broken) throw new EmailBoxProblem(503, "Gmail did not answer", true); return box.whole(account, id, signal); } }) });
  const long = "Here's a lovely recipe for the winter. ".repeat(20);
  kit.gmail.deliver(standInMail({ id: "news", at: kit.clock.at, from: "Hall News <news@hall.example>", subject: "Our winter newsletter", text: `${long} Your booking will be cancelled unless you pay by 2 January.`, headers: [{ name: "List-Unsubscribe", value: "<https://hall.example/stop>" }] }));
  await kit.email.daily.tick();
  assert.equal(kit.claude.works.length, 0);
  broken = false;
  await kit.email.daily.tick();
  assert.equal(kit.claude.works[0]?.kind, "sort");
});

test("he's told about one email once, even when Jarvis only read it in full later", async () => {
  const kit = await begun();
  kit.gmail.deliver(standInMail({ id: "sentone", at: kit.clock.at, from: "Me <first@example.com>", to: "robin@hills.example", subject: "Hello", text: "Hi", labels: ["SENT"] }));
  await kit.email.daily.tick();
  kit.flags.jarvis = false;
  kit.gmail.deliver(standInMail({ id: "robin", at: kit.clock.at, from: "Robin Hill <robin@hills.example>", subject: "Sunday", text: "Let me know." }));
  await kit.email.daily.tick();
  kit.clock.at += 3 * hourMs;
  await kit.email.daily.tick();
  assert.equal(kit.notes.length, 1);
  kit.flags.jarvis = true;
  await kit.email.daily.tick();
  kit.clock.at += 3 * hourMs;
  await kit.email.daily.tick();
  assert.equal(kit.notes.length, 1);
});

test("one he's answered since isn't in the morning's line", async () => {
  const kit = await begun({ start: Date.parse("2026-12-23T22:30:00.000Z") });
  kit.gmail.deliver(standInMail({ id: "agent", threadId: "flat", at: kit.clock.at, from: "Harbour Lettings <office@harbourlettings.example>", subject: "The boiler at your flat", text: "Let me know." }));
  await kit.email.daily.tick();
  assert.notEqual(kit.email.daily.morning(), null);
  kit.gmail.deliver(standInMail({ id: "back", threadId: "flat", at: kit.clock.at + 60_000, from: "Me <first@example.com>", to: "office@harbourlettings.example", subject: "Re: The boiler at your flat", text: "Fine.", labels: ["SENT"] }));
  kit.clock.at += 120_000;
  await kit.email.daily.tick();
  assert.equal(kit.email.daily.morning(), null);
});

test("after a long gap everything since it last looked is gone through, not just three days", async () => {
  const kit = await begun();
  const left = kit.clock.at;
  kit.clock.at += 10 * dayMs;
  kit.gmail.deliver(invoice("fivedays", left + 5 * dayMs), invoice("before", left - 5 * dayMs));
  kit.gmail.forgetHistory("a");
  await kit.email.daily.tick();
  assert.deepEqual([...kit.store.data().judged.keys()], ["a-fivedays"]);
});

test("a stumble on the first round after a long gap doesn't shorten how far back it looks", async () => {
  let stumbles = 0;
  const kit = await begun({ box: (box) => ({ ...box, latest: async (account, signal) => { if (stumbles > 0) { stumbles -= 1; throw new EmailBoxProblem(503, "Gmail did not answer", true); } return box.latest(account, signal); } }) });
  const left = kit.clock.at;
  kit.clock.at += 10 * dayMs;
  kit.gmail.deliver(invoice("fivedays", left + 5 * dayMs), invoice("recent", left + 9 * dayMs));
  kit.gmail.forgetHistory("a");
  stumbles = 1;
  await kit.email.daily.tick();
  assert.equal(kit.store.data().judged.size, 0);
  kit.clock.at += 300_000;
  await kit.email.daily.tick();
  assert.deepEqual([...kit.store.data().judged.keys()].sort(), ["a-fivedays", "a-recent"]);
});

test("when a later lot of new email can't be read, the lot before it still has its bodies gone through", async () => {
  let broken = true;
  const kit = await begun({ box: (box) => ({ ...box, head: async (account, id, signal) => { if (broken && id === "dull24") throw new EmailBoxProblem(503, "Gmail did not answer", true); return box.head(account, id, signal); } }) });
  const headers = [{ name: "List-Unsubscribe", value: "<https://hall.example/stop>" }];
  const long = "Here's a lovely recipe for the winter. ".repeat(20);
  kit.gmail.deliver(standInMail({ id: "news", at: kit.clock.at, from: "Hall News <news@hall.example>", subject: "Our winter newsletter", text: `${long} Your booking will be cancelled unless you pay by 2 January.`, headers }), ...Array.from({ length: 25 }, (_, i) => standInMail({ id: `dull${i}`, at: kit.clock.at, from: `Club ${i} <news@club${i}.example>`, subject: "Our newsletter", text: "Hello from the club.", headers })));
  await kit.email.daily.tick();
  assert.ok(kit.store.data().judged.has("a-news"));
  broken = false;
  await kit.email.daily.tick();
  assert.match(JSON.stringify(kit.claude.works[0] ?? null), /cancelled unless you pay by 2 January/);
});
