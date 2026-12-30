import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { EventKind, Facts } from "../events/feed.js";
import { goesStraight } from "../notify/batch.js";
import type { Notification } from "../notify/notifier.js";
import { notSent, spendByJarvis, spendOff, spendRoutes } from "./routes.js";
import { createSpend, readSentFile, readSpend, spendNotification, spendShape, staleMs, type Spend, type SpendTotals } from "./spend.js";

const totals: SpendTotals = { day: { date: "2026-11-29", usd: 4.1 }, week: { from: "2026-11-23", usd: 9.5 }, month: { month: "2026-11", usd: 40.25 }, limits: { day: 5, month: 50 } };
const body = (more: Record<string, unknown> = {}) => ({ ...totals, warn: null, ...more });
const at = new Date("2026-11-29T12:00:00.000Z");

test("readSpend takes exactly the totals Jarvis sends, with an optional warning for a period that has a limit", () => {
  assert.deepEqual(readSpend(body()), { totals, warn: null });
  assert.deepEqual(readSpend(body({ warn: { period: "day", percent: 80 } })), { totals, warn: { period: "day", percent: 80 } });
  assert.deepEqual(readSpend(body({ limits: { day: null, month: null } }))?.totals.limits, { day: null, month: null });
  assert.equal(readSpend(body({ day: { date: "2026-11-29", usd: 0.123456789 } }))?.totals.day.usd, 0.123457);
});

test("readSpend refuses anything else: extra or missing keys, odd dates, negative, huge or unreadable dollars, zero limits, and a warning without its limit", () => {
  const refused: unknown[] = [
    null,
    [],
    "spend",
    body({ extra: 1 }),
    { ...totals },
    body({ day: { date: "2026-13-01", usd: 1 } }),
    body({ day: { date: "29/11/2026", usd: 1 } }),
    body({ day: { date: "2026-11-29", usd: -1 } }),
    body({ day: { date: "2026-11-29", usd: Number.NaN } }),
    body({ day: { date: "2026-11-29", usd: "1" } }),
    body({ day: { date: "2026-11-29", usd: 1, words: "hi" } }),
    body({ week: { from: "2026-11-23", usd: 2_000_000 } }),
    body({ month: { month: "2026-11-01", usd: 1 } }),
    body({ limits: { day: 0, month: 50 } }),
    body({ limits: { day: 5 } }),
    body({ warn: { period: "week", percent: 80 } }),
    body({ warn: { period: "day", percent: 90 } }),
    body({ warn: { period: "day", percent: 80, words: "x" } }),
    body({ limits: { day: null, month: 50 }, warn: { period: "day", percent: 100 } }),
  ];
  for (const one of refused) assert.equal(readSpend(one), null, JSON.stringify(one));
});

test("the phone's words come from the numbers alone, say the limit only warns, and replace the period's last warning", () => {
  assert.deepEqual(spendNotification(totals, { period: "day", percent: 80 }), { title: "What Jarvis costs", message: "Jarvis has cost $4.10 today, 80% of the $5.00 limit. That counts his thinking, and his online voice if he uses one. He keeps answering: the limit only warns.", tags: "moneybag", sequence: "spend-day", unbatched: true });
  assert.deepEqual(spendNotification({ ...totals, month: { month: "2026-11", usd: 51 } }, { period: "month", percent: 100 }), { title: "What Jarvis costs", message: "Jarvis has cost $51.00 this month, past the $50.00 limit. That counts his thinking, and his online voice if he uses one. He keeps answering: the limit only warns.", tags: "moneybag", sequence: "spend-month", unbatched: true });
  assert.ok(!("urgent" in spendNotification(totals, { period: "day", percent: 100 })));
});

test("the store keeps the latest totals in memory and calls them stale after 15 minutes", () => {
  const spend = createSpend();
  assert.deepEqual(spend.view(at), { spend: null, toldAt: null, stale: false });
  spend.tell({ totals, warn: null }, at);
  assert.deepEqual(spend.view(new Date(at.getTime() + staleMs)), { spend: totals, toldAt: at.toISOString(), stale: false });
  assert.equal(spend.view(new Date(at.getTime() + staleMs + 1)).stale, true);
});

async function sentFile(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "hub-spend-")), "spend", "sent.json");
}

async function setUp(options: { topic?: boolean; on?: boolean; fail?: boolean; file?: string; spend?: Spend } = {}) {
  const file = options.file ?? (await sentFile());
  const fails = { now: options.fail === true };
  const sent: Notification[] = [];
  const posts: { kind: EventKind; facts?: Facts }[] = [];
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await app.register(spendRoutes, {
    prefix: "/spend",
    spend: options.on === false ? undefined : (options.spend ?? createSpend({ file })),
    send: options.topic === false ? undefined : async (notification) => {
      if (fails.now) throw new Error("ntfy replied 500");
      sent.push(notification);
    },
    events: { post: (kind, facts) => (posts.push({ kind, facts }), null) },
    now: () => at,
  });
  return { app, sent, posts, file, fails };
}

test("with no ntfy topic to send to, the totals are kept and a warning is taken without being sent, told or remembered", async () => {
  const { app, sent, posts, file } = await setUp({ topic: false });
  const reply = await app.inject({ method: "POST", url: "/spend", payload: body({ warn: { period: "day", percent: 80 } }) });
  assert.deepEqual([reply.statusCode, reply.json(), sent, posts], [200, { warned: false }, [], []]);
  assert.equal((await app.inject({ method: "GET", url: "/spend" })).statusCode, 200);
  await assert.rejects(readFile(file, "utf8"));
  await app.close();
});

test("off, both routes are 404s saying it's switched off, and nothing is sent", async () => {
  const { app, sent, posts } = await setUp({ on: false });
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/spend", payload: method === "POST" ? body({ warn: { period: "day", percent: 80 } }) : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, spendOff]);
  }
  assert.deepEqual([sent, posts], [[], []]);
});

test("POST keeps the totals for GET, and a warning goes to the phone and the events feed as spend.warned with its percent only", async () => {
  const { app, sent, posts } = await setUp();
  const quiet = await app.inject({ method: "POST", url: "/spend", payload: body() });
  assert.deepEqual([quiet.statusCode, quiet.json(), sent.length, posts.length], [200, { warned: false }, 0, 0]);
  const warned = await app.inject({ method: "POST", url: "/spend", payload: body({ warn: { period: "day", percent: 80 } }) });
  assert.deepEqual([warned.statusCode, warned.json()], [200, { warned: true }]);
  assert.deepEqual(sent, [spendNotification(totals, { period: "day", percent: 80 })]);
  assert.deepEqual(posts, [{ kind: "spend.warned", facts: { percent: 80 } }]);
  const read = await app.inject({ method: "GET", url: "/spend" });
  assert.deepEqual([read.statusCode, read.json(), read.headers["cache-control"]], [200, { spend: totals, toldAt: at.toISOString(), stale: false }, "no-store"]);
});

test("a warning the phone didn't get is a 502, so Jarvis tries again, and posts no event; the totals are still kept", async () => {
  const { app, posts } = await setUp({ fail: true });
  const reply = await app.inject({ method: "POST", url: "/spend", payload: body({ warn: { period: "month", percent: 100 } }) });
  assert.deepEqual([reply.statusCode, reply.json(), posts.length], [502, notSent, 0]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/spend" })).json().spend, totals);
});

test("a body that isn't the shape is a 400 naming the shape, and isn't kept", async () => {
  const { app } = await setUp();
  const reply = await app.inject({ method: "POST", url: "/spend", payload: body({ note: "spend more" }) });
  assert.deepEqual([reply.statusCode, reply.json()], [400, { error: spendShape }]);
  assert.equal((await app.inject({ method: "GET", url: "/spend" })).json().spend, null);
});

const warnDay = (percent: 80 | 100, more: Record<string, unknown> = {}) => body({ warn: { period: "day", percent }, ...more });

test("a repeated warning is a 200 that sends nothing and posts no event, even from a new store reading the same file, which is mode 600", async () => {
  const { app, sent, posts, file } = await setUp();
  assert.deepEqual((await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) })).json(), { warned: true });
  const again = await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) });
  assert.deepEqual([again.statusCode, again.json(), sent.length, posts.length], [200, { warned: false, repeat: true }, 1, 1]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { day: { date: "2026-11-29", percent: 80, limit: 5 }, month: null });
  const restarted = await setUp({ file });
  const after = await restarted.app.inject({ method: "POST", url: "/spend", payload: warnDay(80) });
  assert.deepEqual([after.statusCode, after.json(), restarted.sent.length, restarted.posts.length], [200, { warned: false, repeat: true }, 0, 0]);
});

test("two of the same warning at once reach the phone once", async () => {
  const { app, sent } = await setUp();
  const replies = await Promise.all([app.inject({ method: "POST", url: "/spend", payload: warnDay(100) }), app.inject({ method: "POST", url: "/spend", payload: warnDay(100) })]);
  assert.deepEqual(replies.map((one) => one.statusCode), [200, 200]);
  assert.equal(sent.length, 1);
});

test("80 then 100 both go, 80 after 100 is a repeat, a new day or month goes again, and the day and month are kept apart", async () => {
  const { app, sent } = await setUp();
  const post = async (payload: Record<string, unknown>) => (await app.inject({ method: "POST", url: "/spend", payload })).json();
  assert.deepEqual(await post(warnDay(80)), { warned: true });
  assert.deepEqual(await post(warnDay(100)), { warned: true });
  assert.deepEqual(await post(warnDay(80)), { warned: false, repeat: true });
  assert.deepEqual(await post(body({ warn: { period: "month", percent: 80 } })), { warned: true });
  assert.deepEqual(await post(warnDay(80, { day: { date: "2026-11-30", usd: 4.1 } })), { warned: true });
  assert.deepEqual(await post(body({ month: { month: "2026-12", usd: 41 }, warn: { period: "month", percent: 80 } })), { warned: true });
  assert.equal(sent.length, 5);
});

test("raising a limit mid-period lets a warning at the new limit go out, and it's then a repeat at that limit", async () => {
  const { app, sent } = await setUp();
  const post = async (payload: Record<string, unknown>) => (await app.inject({ method: "POST", url: "/spend", payload })).json();
  assert.deepEqual(await post(warnDay(100)), { warned: true });
  const raised = { limits: { day: 10, month: 50 }, day: { date: "2026-11-29", usd: 8.5 } };
  assert.deepEqual(await post(warnDay(80, raised)), { warned: true });
  assert.deepEqual(await post(warnDay(80, raised)), { warned: false, repeat: true });
  assert.match(sent[1]?.message ?? "", /80% of the \$10\.00 limit/);
});

test("a warning that couldn't be sent isn't remembered, so Jarvis's next try sends it", async () => {
  const { app, sent, fails, file } = await setUp({ fail: true });
  assert.equal((await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) })).statusCode, 502);
  await assert.rejects(readFile(file, "utf8"));
  fails.now = false;
  assert.deepEqual((await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) })).json(), { warned: true });
  assert.equal(sent.length, 1);
});

test("a sent-warnings file that isn't the shape is said once and read as nothing sent, and a save that fails still answers 200", async () => {
  const file = await sentFile();
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, "not json");
  const logged: string[] = [];
  const { app, sent } = await setUp({ spend: createSpend({ file, log: (facts) => logged.push(String(facts.event)), save: async () => Promise.reject(new Error("disk full")) }) });
  assert.deepEqual((await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) })).json(), { warned: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/spend", payload: warnDay(80) })).json(), { warned: false, repeat: true });
  assert.deepEqual([sent.length, logged], [1, ["bad file", "not saved"]]);
});

test("readSentFile takes only the shape it writes", () => {
  assert.deepEqual(readSentFile('{"day":null,"month":{"month":"2026-11","percent":100,"limit":50}}'), { day: null, month: { month: "2026-11", percent: 100, limit: 50 } });
  for (const text of ["{}", "[]", '{"day":null}', '{"day":{"date":"2026-11-29","percent":90,"limit":5},"month":null}', '{"day":{"date":"2026-11-29","percent":80,"limit":0},"month":null}', '{"day":{"date":"2026-11-29","percent":80},"month":null}', `{"day":null,"month":null,"x":"${"a".repeat(2000)}"}`]) assert.equal(readSentFile(text), null, text);
});

test("both spend warnings are marked unbatched, and their sequence ID alone would already send them straight", () => {
  for (const warn of [{ period: "day", percent: 80 }, { period: "day", percent: 100 }, { period: "month", percent: 80 }, { period: "month", percent: 100 }] as const) {
    const notification = spendNotification(totals, warn);
    assert.equal(notification.unbatched, true);
    assert.ok(goesStraight(notification));
    assert.ok(goesStraight({ ...notification, unbatched: undefined }));
    assert.ok(!("urgent" in notification));
  }
});

test("only Jarvis, or the hub's token he uses without his own, says what he spent: the phone's login and the wall's token are refused, nothing is kept and no warning goes", async () => {
  const { app, sent, posts } = await setUp();
  const tell = (caller: Caller) => app.inject({ method: "POST", url: "/spend", headers: { "x-test-caller": caller }, payload: body({ warn: { period: "day", percent: 80 } }) });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const refused = await tell(caller);
    assert.deepEqual([refused.statusCode, refused.json()], [403, spendByJarvis], caller);
  }
  assert.deepEqual([sent, posts], [[], []]);
  assert.equal((await app.inject({ method: "GET", url: "/spend", headers: { "x-test-caller": "login" } })).json().spend, null, "the phone still reads it, and nothing was told");
  assert.deepEqual((await tell("jarvis")).json(), { warned: true });
  assert.deepEqual((await tell("hub")).json(), { warned: false, repeat: true });
});
