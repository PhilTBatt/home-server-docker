import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { movedOpens, goneOpens, openCards, openIds, openPlaces, openSheets } from "./ids.js";
import { createOpens, mostEach, mostInBatch, mostInDay, opensStore, opensView, readBatch, readOpensFile, type OpenCounts } from "./opens.js";
import { opensGuest, opensPhoneOnly, opensReaders, opensRoutes, opensShape, opensUnread } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const first = new Date("2026-12-14T08:05:00.000Z");

async function appWith(options: { guest?: boolean; file?: string } = {}) {
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = options.file ?? join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  const app = await buildApp({ logger: false, config, modes, opens: createOpens({ file }), opensFile: file });
  const send = (opens: unknown, more: { headers?: Record<string, string>; cookies?: Record<string, string> } = {}) => app.inject({ method: "POST", url: "/opens", headers: more.headers ?? own, cookies: more.cookies ?? phone, payload: { opens } as object });
  return { app, file, send };
}

test("the phone's own page counts what's opened, and the phone, Claude Code and Jarvis read it back", async () => {
  const { app, file, send } = await appWith();
  assert.equal((await send({ home: 1, "tile:train": 1, travel: 1, "travel/now": 1 })).statusCode, 204);
  assert.equal((await send({ home: 2, "again:bins-card": 1 })).statusCode, 204);
  for (const asker of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) {
    const read = await app.inject({ url: "/opens", ...asker });
    assert.equal(read.statusCode, 200);
    assert.equal(read.headers["cache-control"], "no-store");
    const view = read.json();
    assert.deepEqual(view.opened.map((row: { id: string; total: number; last30: number }) => [row.id, row.total, row.last30]), [["home", 3, 3], ["again:bins-card", 1, 1], ["tile:train", 1, 1], ["travel", 1, 1], ["travel/now", 1, 1]]);
    assert.equal(view.days, 1);
    assert.ok(view.never.includes("wall/trackpad") && !view.never.includes("home"));
    assert.ok(!view.never.some((id: string) => /^(sheet|again):/.test(id)), "only places he could go are listed as never opened");
  }
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const kept = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(Object.values(kept.days), [{ home: 3, "tile:train": 1, travel: 1, "travel/now": 1, "again:bins-card": 1 }], "a count a day and nothing else: no time, no words");
});

test("only the phone's login on the hub's own page can count: not the wall, a token, Jarvis, another site or nobody", async () => {
  const { app, file, send } = await appWith();
  const refused = async (more: { headers?: Record<string, string>; cookies?: Record<string, string> }, status: number) => {
    const reply = await send({ home: 1 }, more);
    assert.equal(reply.statusCode, status, JSON.stringify(more));
    return reply.json();
  };
  for (const headers of [{ ...hub, ...own }, { ...jarvis, ...own }]) assert.deepEqual(await refused({ headers, cookies: {} }, 403), opensPhoneOnly);
  await refused({ headers: { ...wall, ...own }, cookies: {} }, 401);
  await refused({ headers: own, cookies: { wall_token: fewest.WALL_TOKEN } }, 401);
  await refused({ headers: own, cookies: {} }, 401);
  const elsewhere: Record<string, string>[] = [{ origin: "https://example.com" }, { origin: "https://sandbox.home", "sec-fetch-site": "same-site" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }, { "x-nothing": "no origin at all" }];
  for (const headers of elsewhere) assert.deepEqual(await refused({ headers }, 403), opensPhoneOnly);
  assert.equal((await app.inject({ url: "/opens", headers: wall })).statusCode, 401);
  await assert.rejects(stat(file), "nothing was written");
});

test("counting, refusing and reading write nothing to the API's log", async () => {
  const lines: string[] = [];
  const app = await buildApp({ logger: { level: "info", stream: { write: (line: string) => lines.push(line) } } as never, config: readConfig({ ...fewest, MODES: "off" }), opens: createOpens({ file: join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json") }) });
  for (const opens of [{ home: 1 }, { "a search someone typed": 1 }]) await app.inject({ method: "POST", url: "/opens", headers: own, cookies: phone, payload: { opens } });
  await app.inject({ url: "/opens", headers: hub });
  assert.deepEqual(lines.filter((line) => line.includes("opens") || line.includes("searched") || line.includes("typed")), []);
  await app.inject({ url: "/nothing-here", headers: hub });
  assert.ok(lines.some((line) => line.includes("/nothing-here")), "other requests are logged here, so the check means something");
});

test("the route itself reads only to the phone, Claude Code and Jarvis, whatever the login let through", async () => {
  for (const [caller, status] of [["login", 200], ["hub", 200], ["jarvis", 200], ["wall", 403], ["deckbuilder", 403], ["location", 403], ["none", 403]] as const) {
    const app = Fastify();
    app.decorateRequest("caller", caller);
    await app.register(opensRoutes, { prefix: "/opens", opens: createOpens({ file: join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json") }), origins: [], guest: () => false });
    const reply = await app.inject({ url: "/opens" });
    assert.equal(reply.statusCode, status, String(caller));
    if (status === 403) assert.deepEqual(reply.json(), opensReaders);
    await app.close();
  }
});

test("an id that isn't on the list, a batch that's too big and anything else that isn't counts are refused whole", async () => {
  const { app, send } = await appWith();
  const many = Object.fromEntries([...openIds].slice(0, mostInBatch + 1).map((id) => [id, 1]));
  for (const bad of [{}, { home: 1, "my bank": 1 }, { "travel/nowhere": 1 }, { "sheet:settings": 1 }, { __proto__: 1, constructor: 1 }, { home: 0 }, { home: -1 }, { home: 1.5 }, { home: "1" }, { home: mostEach + 1 }, many, [], "home", null]) {
    const reply = await send(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, opensShape], JSON.stringify(bad));
  }
  assert.equal((await app.inject({ method: "POST", url: "/opens", headers: own, cookies: phone, payload: { opens: { home: 1 }, at: "08:05" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/opens", headers: { ...own, "content-type": "application/json" }, cookies: phone, payload: `{"opens":{"home":1${" ".repeat(5000)}}}` })).statusCode, 413);
  assert.deepEqual((await app.inject({ url: "/opens", headers: hub })).json().opened, []);
  assert.deepEqual(readBatch({ opens: Object.fromEntries([...openIds].slice(0, mostInBatch).map((id) => [id, mostEach])) }) !== null, true);
});

test("in guest mode nothing is counted and nothing is read", async () => {
  const { app, file, send } = await appWith({ guest: true });
  const sent = await send({ home: 1 });
  assert.deepEqual([sent.statusCode, sent.json()], [409, opensGuest]);
  for (const asker of [{ cookies: phone }, { headers: hub }, { headers: jarvis }]) assert.deepEqual([(await app.inject({ url: "/opens", ...asker })).statusCode], [409]);
  await assert.rejects(stat(file));
});

test("the counts survive a restart, go by London's day, and batches at the same moment all count", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "data", "app-opens.json");
  const before = createOpens({ file });
  await Promise.all(Array.from({ length: 20 }, () => before.add({ home: 1, "lists/reminders": 2 }, first)));
  await before.add({ home: 1 }, new Date("2026-07-01T23:30:00.000Z"));
  const after = createOpens({ file });
  await after.add({ home: 5 }, new Date("2026-12-15T09:00:00.000Z"));
  const view = await createOpens({ file }).view(new Date("2026-12-15T09:00:00.000Z"));
  assert.deepEqual([view.today, view.since, view.days], ["2026-12-15", "2026-07-02", 3]);
  assert.deepEqual(view.opened, [{ id: "lists/reminders", total: 40, last30: 40, days: 1, last: "2026-12-14" }, { id: "home", total: 26, last30: 25, days: 3, last: "2026-12-15" }]);
  assert.deepEqual(await after.kept(), { items: 3, oldest: "2026-07-02T00:00:00.000Z" });
});

test("what was counted for a page that's since moved counts for where it is now, in the list and between two days, and the file isn't rewritten", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  const text = JSON.stringify({ days: { "2026-12-12": { notebook: 4 }, "2026-12-13": { notebook: 2, "workshop/log": 3 } } });
  await writeFile(file, text);
  const opens = createOpens({ file });
  const view = await opens.view(first);
  assert.deepEqual(view.opened, [{ id: "workshop/log", total: 9, last30: 9, days: 2, last: "2026-12-13" }]);
  assert.ok(!view.never.includes("workshop/log") && !view.never.includes("notebook"));
  assert.deepEqual(await opens.between("2026-12-13", "2026-12-14"), { "workshop/log": 5 });
  assert.equal(await readFile(file, "utf8"), text);
  for (const [from, to] of Object.entries(movedOpens)) assert.deepEqual([openIds.has(from), openIds.has(to)], [false, true], from);
});

test("a day's count stops at the most, and what can't be saved isn't counted, so it isn't told twice", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  await writeFile(file, JSON.stringify({ days: { "2026-12-14": { home: mostInDay - 1 } } }));
  const opens = createOpens({ file });
  await opens.add({ home: 5 }, first);
  assert.equal((await opens.view(first)).opened[0].total, mostInDay);
  let failing = true;
  const unsaved = createOpens({ file: join(await mkdtemp(join(tmpdir(), "opens-")), "x.json"), save: async () => { if (failing) throw new Error("disk full"); } });
  await assert.rejects(unsaved.add({ home: 1 }, first));
  assert.deepEqual((await unsaved.view(first)).opened, []);
  failing = false;
  await unsaved.add({ home: 1 }, first);
  assert.equal((await unsaved.view(first)).opened[0].total, 1);
});

test("a file that isn't the right shape is kept aside, not written over; one that can't be read stops the counting", async () => {
  const folder = await mkdtemp(join(tmpdir(), "opens-"));
  const file = join(folder, "app-opens.json");
  for (const bad of ["", "[]", "{}", '{"days":[]}', '{"days":{"yesterday":{"home":1}}}', '{"days":{"2026-12-14":{"home":"1"}}}', '{"days":{"2026-12-14":{"Not an id":1}}}', '{"days":{},"more":1}']) assert.equal(readOpensFile(bad), null, bad);
  assert.deepEqual([...(readOpensFile('{"days":{"2026-12-14":{"a-page-since-gone/view":4}}}') ?? [])], [["2026-12-14", { "a-page-since-gone/view": 4 }]], "a page that's since gone keeps its history");
  await writeFile(file, "not counts");
  const lines: string[] = [];
  await createOpens({ file, log: (_facts, line) => void lines.push(line) }).add({ home: 1 }, first);
  assert.equal(await readFile(`${file}.bad`, "utf8"), "not counts");
  assert.equal(lines.length, 1);
  const unreadable = await appWith({ file: folder });
  assert.deepEqual([(await unreadable.send({ home: 1 })).statusCode, (await unreadable.app.inject({ url: "/opens", headers: hub })).json()], [500, opensUnread]);
});

test("it's on what the hub knows about me, and forgetting it there empties the file and anything kept aside", async () => {
  const { app, file, send } = await appWith();
  await send({ home: 1 });
  await writeFile(`${file}.bad`, "older counts");
  const row = (await app.inject({ url: "/privacy", cookies: phone })).json().stores.find((one: { id: string }) => one.id === "app-opens");
  assert.deepEqual([row.items, row.unit, row.forget, row.place, row.read], [1, "days", "yes", "disk", "ok"]);
  const forgot = await app.inject({ method: "POST", url: "/privacy/app-opens/forget", cookies: phone, payload: { yes: "app-opens" } });
  assert.equal(forgot.statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/opens", headers: hub })).json().opened, []);
  assert.deepEqual(await readdir(join(file, "..")), ["app-opens.json"]);
  assert.equal(await readFile(file, "utf8"), '{"days":{}}\n');
  assert.equal((await createOpens({ file }).view(first)).since, null);
  const unread = opensStore(createOpens({ file: tmpdir() }), tmpdir());
  assert.equal((await unread.count(first)).items, null);
});

test("last30 is the last 30 days with today, and the rows go by it first", () => {
  const days = new Map<string, OpenCounts>([["2026-11-15", { deals: 1, home: 1 }], ["2026-11-14", { bins: 50 }], ["2026-12-14", { home: 1 }]]);
  const view = opensView(days, "2026-12-14");
  assert.deepEqual(view.opened.map((row) => [row.id, row.last30, row.total, row.last]), [["home", 2, 2, "2026-12-14"], ["deals", 1, 1, "2026-11-15"], ["bins", 0, 50, "2026-11-14"]]);
  assert.equal(view.never.length, openPlaces.length - 3);
  assert.equal(openIds.size, openPlaces.length + openSheets.length + openCards.length + goneOpens.length, "no id stands for two things");
});

test("half a year of days is added up once for the pages that ask, again after a press or midnight, and what one page was given is its own", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  const dayOf = (back: number) => new Date(Date.parse("2026-12-14T12:00:00.000Z") - back * 86_400_000).toISOString().slice(0, 10);
  await writeFile(file, JSON.stringify({ days: Object.fromEntries(Array.from({ length: 183 }, (_, back) => [dayOf(back), { trains: 2, home: 1 }])) }));
  const opens = createOpens({ file });
  await opens.view(first);
  const real = Object.entries;
  let walked = 0;
  Object.entries = ((...given: Parameters<typeof real>) => {
    walked += 1;
    return real(...given);
  }) as typeof real;
  const taken = () => {
    const now = walked;
    walked = 0;
    return now;
  };
  try {
    const held = await opens.view(first);
    assert.deepEqual([held.days, held.opened.find((one) => one.id === "trains")?.total, taken()], [183, 366, 0], "nothing changed, so no day is walked");
    (held.opened[0] as { total: number }).total = -1;
    assert.notEqual((await opens.view(first)).opened[0].total, -1);
    await opens.add({ trains: 3 }, first);
    taken();
    assert.equal((await opens.view(first)).opened.find((one) => one.id === "trains")?.total, 369, "a press shows on the very next look");
    assert.ok(taken() >= 183);
    const tomorrow = await opens.view(new Date(first.getTime() + 86_400_000));
    assert.deepEqual([tomorrow.today, tomorrow.opened.find((one) => one.id === "home")?.last30], ["2026-12-15", 29], "the last 30 days move on at midnight");
    await opens.forget();
    assert.equal((await opens.view(first)).days, 0);
  } finally {
    Object.entries = real;
  }
});
