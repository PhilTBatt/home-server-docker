import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig, spendLimitNotes } from "./config.js";
import { afterWarning, createSpendBook, londonDate, readLimit, reached, rebuildFrom, spendLine, spendOffWhy, spendTimeoutMs, spendToHub, spentIn, spentInText, warnedFile, warningDue, watchSpend, weekFrom, type SpendBody, type Warned, type WarnedStore } from "./spend.js";

const key = "sk-ant-test-key";
const base = { ANTHROPIC_API_KEY: key, JARVIS_LOG: "on", JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token" };
const none: Warned = { day: null, month: null };

test("his limits are optional, in dollars, and read whenever his answer log and the hub's tools are on; a line for JARVIS_SPEND itself does nothing", () => {
  assert.equal(readConfig({ ANTHROPIC_API_KEY: key, JARVIS_LOG: "off" }).spend, null);
  assert.equal("spendLimits" in readConfig({ ...base, JARVIS_SPEND: "yes" }), false);
  assert.deepEqual(readConfig({ ...base, JARVIS_SPEND_DAY: " 5 ", JARVIS_SPEND_MONTH: "62.50" }).spendLimits, { day: 5, month: 62.5 });
  for (const without of [{ JARVIS_LOG: "off" }, { JARVIS_HUB_TOOLS: "off" }]) {
    const config = readConfig({ ...base, ...without, JARVIS_SPEND_DAY: "nonsense" });
    assert.equal("spendLimits" in config, false, "not read where he can't use it");
    assert.deepEqual(spendLimitNotes(config), ["JARVIS_SPEND_DAY is set, but spending is only counted with JARVIS_LOG=on and JARVIS_HUB_TOOLS=on, so there's no limit"], "but never ignored in silence");
  }
  for (const bad of ["0", "-1", "5.555", "1e3", "$5", "100001", "five"]) {
    const config = readConfig({ ...base, JARVIS_SPEND_DAY: bad, JARVIS_SPEND_MONTH: "60" });
    assert.deepEqual(config.spendLimits, { day: null, month: 60 }, "one he can't read is no limit, and never stops him starting");
    assert.deepEqual(spendLimitNotes(config), ["JARVIS_SPEND_DAY can't be read, so there's no limit for it: it must be a number of US dollars above 0 and at most 100000, with at most two decimal places, like 5 or 2.50"], "said by name, never with what it was set to");
  }
  assert.deepEqual(spendLimitNotes(readConfig({ ...base, JARVIS_SPEND_DAY: "5" })), []);
  assert.equal(readLimit("100000"), 100000);
});

test("London's date, the week from its Monday and British Summer Time are used for the periods", () => {
  assert.equal(londonDate(new Date("2026-07-01T23:30:00Z")), "2026-07-02");
  assert.equal(londonDate(new Date("2026-12-01T23:30:00Z")), "2026-12-01");
  assert.equal(weekFrom("2026-11-29"), "2026-11-23");
  assert.equal(weekFrom("2026-11-23"), "2026-11-23");
  assert.equal(weekFrom("2026-12-02"), "2026-11-30");
});

test("an answer's cost and an API look-up's estimate count; a look-up by Claude Code on the plan, ratings, speech lines and odd lines don't", () => {
  const at = "2026-11-29T10:00:00.000Z";
  assert.deepEqual(spentIn({ v: 1, at, chat: "c", question: 1, costUsd: 0.012 }), { at: new Date(at), usd: 0.012 });
  assert.deepEqual(spentIn({ v: 1, kind: "look-up", at, by: "api", costEstimateUsd: 0.03 }), { at: new Date(at), usd: 0.03 });
  assert.deepEqual(spentIn({ v: 1, kind: "online-voice", at, characters: 750, requests: 9, costEstimateUsd: 0.03 }), { at: new Date(at), usd: 0.03 });
  assert.deepEqual(spentIn({ v: 1, kind: "film", at, work: "0123456789abcdef", step: "drawing", costEstimateUsd: 0.4 }), { at: new Date(at), usd: 0.4 }, "a film he makes");
  for (const line of [{ v: 1, kind: "look-up", at, by: "claude", costEstimateUsd: 0.03 }, { v: 1, kind: "rating", at, costUsd: 1 }, { v: 1, kind: "speech", at }, { at, costUsd: null }, { at, costUsd: -1 }, { at, costUsd: "1" }, { at: "yesterday", costUsd: 1 }, { costUsd: 1 }, null, [1], "x"]) assert.equal(spentIn(line), null, JSON.stringify(line));
  assert.deepEqual(spentInText(`${JSON.stringify({ at, costUsd: 0.5 })}\nnot json\n\n${JSON.stringify({ at, costUsd: 0.25 })}\n`).map((one) => one.usd), [0.5, 0.25]);
});

test("the book adds up today, this week and this month, and a week that started last month still counts its days", () => {
  const book = createSpendBook();
  book.add(new Date("2026-11-30T09:00:00Z"), 1);
  book.add(new Date("2026-12-01T09:00:00Z"), 2);
  book.add(new Date("2026-12-02T09:00:00Z"), 0.5);
  book.add(new Date("2026-12-02T10:00:00Z"), 0.25);
  assert.deepEqual(book.totals(new Date("2026-12-02T12:00:00Z")), { day: { date: "2026-12-02", usd: 0.75 }, week: { from: "2026-11-30", usd: 3.75 }, month: { month: "2026-12", usd: 2.75 } });
  assert.deepEqual(book.totals(new Date("2026-12-08T12:00:00Z")), { day: { date: "2026-12-08", usd: 0 }, week: { from: "2026-12-07", usd: 0 }, month: { month: "2026-12", usd: 2.75 } });
});

test("on start the book is rebuilt from the answer log, keeping only this week's and this month's lines, and a missing log is nothing spent", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-spend-"));
  const file = join(dir, "answers.jsonl");
  const lines = [
    { at: "2026-10-31T12:00:00Z", costUsd: 9 },
    { at: "2026-11-02T12:00:00Z", costUsd: 1 },
    { at: "2026-11-29T08:00:00Z", costUsd: 0.5 },
    { kind: "look-up", at: "2026-11-29T09:00:00Z", by: "api", costEstimateUsd: 0.25 },
    { kind: "rating", at: "2026-11-29T09:00:00Z", rating: "good" },
  ];
  await writeFile(file, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n{broken\n`);
  const book = createSpendBook();
  const now = new Date("2026-11-29T12:00:00Z");
  assert.equal(await rebuildFrom(file, book, now), 3);
  assert.deepEqual(book.totals(now), { day: { date: "2026-11-29", usd: 0.75 }, week: { from: "2026-11-23", usd: 0.75 }, month: { month: "2026-11", usd: 1.75 } });
  assert.equal(await rebuildFrom(join(dir, "missing.jsonl"), createSpendBook(), now), 0);
});

test("a limit warns at 80% and at 100%, once each per period, the day before the month, and a jump straight past it warns once at 100%", () => {
  const totals = (day: number, month: number) => ({ day: { date: "2026-11-29", usd: day }, week: { from: "2026-11-23", usd: day }, month: { month: "2026-11", usd: month } });
  const limits = { day: 5, month: 50 };
  assert.deepEqual([reached(3.99, 5), reached(4, 5), reached(5, 5), reached(100, null)], [0, 80, 100, 0]);
  assert.equal(warningDue(totals(1, 10), limits, none), null);
  assert.deepEqual(warningDue(totals(4, 10), limits, none), { period: "day", percent: 80 });
  const afterDay = afterWarning(totals(4, 10), limits, none, { period: "day", percent: 80 });
  assert.deepEqual(afterDay, { day: { date: "2026-11-29", percent: 80, limit: 5 }, month: null });
  assert.equal(warningDue(totals(4.5, 10), limits, afterDay), null);
  assert.deepEqual(warningDue(totals(6, 45), limits, afterDay), { period: "day", percent: 100 });
  const both = afterWarning(totals(6, 45), limits, afterDay, { period: "day", percent: 100 });
  assert.deepEqual(warningDue(totals(6, 45), limits, both), { period: "month", percent: 80 });
  assert.deepEqual(warningDue(totals(60, 60), { day: null, month: 50 }, none), { period: "month", percent: 100 });
  assert.deepEqual(warningDue({ ...totals(4, 10), day: { date: "2026-11-30", usd: 4 } }, limits, afterDay), { period: "day", percent: 80 });
});

test("raising a limit mid-period lets a warning at the new limit go out, and a file without the limit counts as none sent", async () => {
  const totals = (day: number) => ({ day: { date: "2026-11-29", usd: day }, week: { from: "2026-11-23", usd: day }, month: { month: "2026-11", usd: day } });
  const sent = afterWarning(totals(5.5), { day: 5, month: null }, none, { period: "day", percent: 100 });
  assert.equal(warningDue(totals(8.5), { day: 5, month: null }, sent), null);
  assert.deepEqual(warningDue(totals(8.5), { day: 10, month: null }, sent), { period: "day", percent: 80 });
  assert.deepEqual(warningDue(totals(4.5), { day: 4, month: null }, sent), { period: "day", percent: 100 });
  const monthSent = afterWarning(totals(40), { day: null, month: 50 }, none, { period: "month", percent: 80 });
  assert.deepEqual(warningDue(totals(41), { day: null, month: 100 }, monthSent), null);
  assert.deepEqual(warningDue(totals(81), { day: null, month: 100 }, monthSent), { period: "month", percent: 80 });
  const dir = await mkdtemp(join(tmpdir(), "jarvis-spend-"));
  await writeFile(join(dir, "old.json"), '{"day": {"date": "2026-11-29", "percent": 80}, "month": null}');
  assert.deepEqual(await warnedFile(join(dir, "old.json")).read(), none);
});

test("the clock changes: London's day, week and month turn at local midnight on 29 March and 25 October 2026", () => {
  assert.deepEqual(
    ["2026-03-28T23:30:00Z", "2026-03-29T00:30:00Z", "2026-03-29T23:30:00Z", "2026-03-31T22:30:00Z", "2026-03-31T23:30:00Z"].map((at) => londonDate(new Date(at))),
    ["2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31", "2026-04-01"],
  );
  assert.deepEqual(
    ["2026-10-24T22:30:00Z", "2026-10-24T23:30:00Z", "2026-10-25T00:30:00Z", "2026-10-25T23:30:00Z", "2026-10-31T23:30:00Z", "2026-09-30T23:30:00Z"].map((at) => londonDate(new Date(at))),
    ["2026-10-24", "2026-10-25", "2026-10-25", "2026-10-25", "2026-10-31", "2026-10-01"],
  );
  const spring = createSpendBook();
  for (const [at, usd] of [["2026-03-29T00:30:00Z", 1], ["2026-03-29T23:30:00Z", 2], ["2026-03-31T23:30:00Z", 4]] as const) spring.add(new Date(at), usd);
  assert.deepEqual(spring.totals(new Date("2026-03-29T22:59:00Z")), { day: { date: "2026-03-29", usd: 1 }, week: { from: "2026-03-23", usd: 1 }, month: { month: "2026-03", usd: 1 } });
  assert.deepEqual(spring.totals(new Date("2026-03-29T23:30:00Z")), { day: { date: "2026-03-30", usd: 2 }, week: { from: "2026-03-30", usd: 2 }, month: { month: "2026-03", usd: 3 } });
  assert.deepEqual(spring.totals(new Date("2026-03-31T23:30:00Z")), { day: { date: "2026-04-01", usd: 4 }, week: { from: "2026-03-30", usd: 6 }, month: { month: "2026-04", usd: 4 } });
  const autumn = createSpendBook();
  for (const [at, usd] of [["2026-10-24T23:30:00Z", 1], ["2026-10-25T00:30:00Z", 2], ["2026-10-25T23:30:00Z", 4], ["2026-10-26T00:30:00Z", 8]] as const) autumn.add(new Date(at), usd);
  assert.deepEqual(autumn.totals(new Date("2026-10-25T23:59:00Z")), { day: { date: "2026-10-25", usd: 7 }, week: { from: "2026-10-19", usd: 7 }, month: { month: "2026-10", usd: 7 } });
  assert.deepEqual(autumn.totals(new Date("2026-10-26T00:30:00Z")), { day: { date: "2026-10-26", usd: 8 }, week: { from: "2026-10-26", usd: 8 }, month: { month: "2026-10", usd: 15 } });
  const sentLate = afterWarning(spring.totals(new Date("2026-03-29T22:59:00Z")), { day: 1, month: null }, none, { period: "day", percent: 100 });
  assert.deepEqual(warningDue(spring.totals(new Date("2026-03-29T23:30:00Z")), { day: 1, month: null }, sentLate), { period: "day", percent: 100 });
});

test("the hub has 20 seconds to take a post, longer than its own 10 to reach ntfy", () => {
  assert.equal(spendTimeoutMs, 20_000);
});

test("which warnings were sent is kept in a file only Jarvis can read, and a missing or broken file means none", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-spend-"));
  const store = warnedFile(join(dir, "data", "spend-warned.json"));
  assert.deepEqual(await store.read(), none);
  await store.save({ day: { date: "2026-11-29", percent: 80, limit: 5 }, month: { month: "2026-11", percent: 100, limit: 50 } });
  assert.deepEqual(await store.read(), { day: { date: "2026-11-29", percent: 80, limit: 5 }, month: { month: "2026-11", percent: 100, limit: 50 } });
  assert.equal((await stat(join(dir, "data", "spend-warned.json"))).mode & 0o777, 0o600);
  await writeFile(join(dir, "data", "spend-warned.json"), '{"day": {"date": "2026-11-29", "percent": 90}, "month": "x"}');
  assert.deepEqual(await store.read(), none);
  assert.match(await readFile(join(dir, "data", "spend-warned.json"), "utf8"), /90/);
});

function memoryWarned(start: Warned = none): WarnedStore & { saved: Warned[] } {
  let kept = start;
  const saved: Warned[] = [];
  return { saved, read: async () => kept, save: async (next) => void (saved.push(next), (kept = next)) };
}

test("the watcher tells the hub on start and after each logged answer, sends a due warning once, and keeps answering whatever the totals", async () => {
  const sent: SpendBody[] = [];
  const book = createSpendBook();
  const warned = memoryWarned();
  const notes: string[] = [];
  const now = () => new Date("2026-11-29T12:00:00Z");
  const watch = watchSpend({ book, limits: { day: 1, month: null }, send: async (body) => sent.push(body) > 0, warned, note: (line) => notes.push(line), now, everyMs: 60_000 });
  await watch.told();
  assert.deepEqual(sent, [{ day: { date: "2026-11-29", usd: 0 }, week: { from: "2026-11-23", usd: 0 }, month: { month: "2026-11", usd: 0 }, limits: { day: 1, month: null }, warn: null }]);
  watch.saw(`${JSON.stringify({ at: "2026-11-29T11:59:00Z", costUsd: 0.85 })}\n`);
  await watch.told();
  assert.deepEqual(sent.slice(1).map((body) => [body.day.usd, body.warn]), [[0.85, { period: "day", percent: 80 }], [0.85, null]]);
  watch.saw(`${JSON.stringify({ kind: "rating", at: "2026-11-29T11:59:00Z" })}\n`);
  await watch.told();
  assert.equal(sent.length, 3);
  watch.saw(`${JSON.stringify({ at: "2026-11-29T11:59:30Z", costUsd: 0.5 })}\n`);
  await watch.told();
  assert.deepEqual(sent.slice(3).map((body) => [body.day.usd, body.warn]), [[1.35, { period: "day", percent: 100 }], [1.35, null]]);
  assert.deepEqual(warned.saved, [{ day: { date: "2026-11-29", percent: 80, limit: 1 }, month: null }, { day: { date: "2026-11-29", percent: 100, limit: 1 }, month: null }]);
  assert.deepEqual(notes, []);
  watch.close();
});

test("a warning the hub didn't take is tried again and only marked sent once it's taken; one note per new reason", async () => {
  let refuse = true;
  const sent: SpendBody[] = [];
  const book = createSpendBook();
  book.add(new Date("2026-11-29T11:00:00Z"), 2);
  const warned = memoryWarned();
  const notes: string[] = [];
  const watch = watchSpend({
    book,
    limits: { day: 2, month: null },
    send: async (body) => {
      if (refuse) throw new Error("the hub couldn't send the warning to the phone");
      return sent.push(body) > 0;
    },
    warned,
    note: (line) => notes.push(line),
    now: () => new Date("2026-11-29T12:00:00Z"),
    everyMs: 60_000,
  });
  await watch.told();
  watch.saw(`${JSON.stringify({ at: "2026-11-29T11:30:00Z", costUsd: 0.01 })}\n`);
  await watch.told();
  assert.deepEqual([sent.length, warned.saved.length], [0, 0]);
  assert.deepEqual(notes, ["couldn't tell the hub his spend or send its warning: the hub couldn't send the warning to the phone; trying again every 1 minutes"]);
  refuse = false;
  watch.saw(`${JSON.stringify({ at: "2026-11-29T11:31:00Z", costUsd: 0.01 })}\n`);
  await watch.told();
  assert.deepEqual(sent.map((body) => body.warn), [{ period: "day", percent: 100 }, null]);
  assert.deepEqual(notes.slice(1), ["told the hub his spend again"]);
  watch.close();
});

test("a warning the hub answered without sending isn't marked sent, so it goes once the phone can be reached", async () => {
  let canSend = false;
  const sent: SpendBody[] = [];
  const book = createSpendBook();
  book.add(new Date("2026-11-29T11:00:00Z"), 2);
  const warned = memoryWarned();
  const watch = watchSpend({ book, limits: { day: 2, month: null }, send: async (body) => (sent.push(body), canSend && body.warn !== null), warned, note: () => {}, now: () => new Date("2026-11-29T12:00:00Z"), everyMs: 60_000 });
  await watch.told();
  assert.deepEqual([sent.map((body) => body.warn), warned.saved], [[{ period: "day", percent: 100 }], []]);
  canSend = true;
  watch.saw(`${JSON.stringify({ at: "2026-11-29T11:31:00Z", costUsd: 0.01 })}\n`);
  await watch.told();
  assert.deepEqual(sent.slice(1).map((body) => body.warn), [{ period: "day", percent: 100 }, null]);
  assert.deepEqual(warned.saved, [{ day: { date: "2026-11-29", percent: 100, limit: 2 }, month: null }]);
  watch.close();
});

test("a warning already sent before a restart isn't sent again", async () => {
  const sent: SpendBody[] = [];
  const book = createSpendBook();
  book.add(new Date("2026-11-29T11:00:00Z"), 4.5);
  const watch = watchSpend({ book, limits: { day: 5, month: null }, send: async (body) => sent.push(body) > 0, warned: memoryWarned({ day: { date: "2026-11-29", percent: 80, limit: 5 }, month: null }), note: () => {}, now: () => new Date("2026-11-29T12:00:00Z") });
  await watch.told();
  assert.deepEqual(sent.map((body) => body.warn), [null]);
  watch.close();
});

test("spendToHub posts the totals with his token, never follows a redirect, and says plainly what went wrong", async () => {
  const seen: { method?: string; url?: string; auth?: string; body: string }[] = [];
  let status = 200;
  let reply = "{}";
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push({ method: request.method, url: request.url, auth: request.headers.authorization, body });
      response.writeHead(status, status === 302 ? { location: "http://127.0.0.1:1/" } : { "content-type": "application/json" });
      response.end(reply);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const send = spendToHub("the-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const body: SpendBody = { day: { date: "2026-11-29", usd: 1 }, week: { from: "2026-11-23", usd: 1 }, month: { month: "2026-11", usd: 1 }, limits: { day: null, month: 10 }, warn: null };
  try {
    assert.equal(await send(body, AbortSignal.timeout(2000)), false);
    assert.deepEqual(seen, [{ method: "POST", url: "/spend", auth: "Bearer the-token", body: JSON.stringify(body) }]);
    for (const [said, sent] of [['{"warned":true}', true], ['{"warned":false,"repeat":true}', true], ['{"warned":false}', false], ["not json", false]] as const) {
      reply = said;
      assert.equal(await send(body, AbortSignal.timeout(2000)), sent, said);
    }
    for (const [code, why] of [[404, spendOffWhy], [401, "the hub refused his token"], [400, "the hub didn't take the totals, so the API may be older than Jarvis"], [502, "the hub couldn't send the warning to the phone"], [500, "the hub answered 500"]] as const) {
      status = code;
      await assert.rejects(send(body, AbortSignal.timeout(2000)), { message: why });
    }
    status = 302;
    await assert.rejects(send(body, AbortSignal.timeout(2000)));
  } finally {
    server.close();
  }
});

test("his start line gives the totals, the limits and that a limit never stops an answer", () => {
  const totals = { day: { date: "2026-11-29", usd: 0.4 }, week: { from: "2026-11-23", usd: 1.234 }, month: { month: "2026-11", usd: 12 } };
  assert.equal(spendLine(totals, { day: 5, month: 60 }), "Spend: $0.40 today, $1.23 this week, $12.00 this month (London time, from the answer log); warning your phone at 80% and 100% of $5.00 a day and $60.00 a month, never stopping an answer");
  assert.equal(spendLine(totals, { day: null, month: null }), "Spend: $0.40 today, $1.23 this week, $12.00 this month (London time, from the answer log); no limits set");
});

test("with a hub that doesn't count his spend and a limit set, he says once that the limit can't warn anyone", async () => {
  const notes: string[] = [];
  const watch = watchSpend({ book: createSpendBook(), limits: { day: 5, month: null }, send: async () => Promise.reject(new Error(spendOffWhy)), warned: memoryWarned(none), note: (line) => notes.push(line), everyMs: 5 });
  await watch.told();
  await new Promise((resolve) => setTimeout(resolve, 25));
  watch.close();
  assert.deepEqual(notes, [`${spendOffWhy}, so his spending limits can't warn your phone`]);
});

test("with a hub that doesn't count his spend he adds up and says nothing, and tells the hub as soon as it's on", async () => {
  const notes: string[] = [];
  let off = true;
  let down = false;
  let sent = 0;
  const watch = watchSpend({ book: createSpendBook(), limits: { day: null, month: null }, send: async () => { if (down) throw new TypeError("fetch failed"); if (off) throw new Error(spendOffWhy); return ++sent > 0; }, warned: memoryWarned(none), note: (line) => notes.push(line), everyMs: 5 });
  try {
    await watch.told();
    assert.deepEqual([sent, notes], [0, []]);
    down = true;
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.deepEqual(notes, [], "nor is the hub starting again said while it's off");
    down = false;
    off = false;
    for (let turn = 0; sent === 0 && turn < 400; turn++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.ok(sent > 0);
    assert.deepEqual(notes, []);
  } finally {
    watch.close();
  }
});
