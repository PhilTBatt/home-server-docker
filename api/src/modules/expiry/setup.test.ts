import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, mock, test } from "node:test";
import Fastify from "fastify";
import { expiryCheckerFor, expiryLogOf, listProblemLine } from "./setup.js";

afterEach(() => {
  mock.restoreAll();
});

test("the checker reads items.json from its folder, sends through ntfy to the topic, and keeps what it sent in sent.json beside it", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const dir = await mkdtemp(join(tmpdir(), "expiry-"));
  await writeFile(join(dir, "items.json"), JSON.stringify({ items: [{ name: "Alpha", date: "2026-12-03" }] }));
  const checker = expiryCheckerFor({ ntfyTopic: "test-topic" }, {}, dir);
  assert.equal(await checker.run(new Date("2026-11-26T08:00:00Z")), "sent");
  assert.equal(String(fetchMock.mock.calls[0].arguments[0]), "https://ntfy.sh/test-topic");
  assert.equal(fetchMock.mock.calls[0].arguments[1]?.body, "Alpha expires in 7 days, on 3 Dec 2026.");
  assert.equal(await readFile(join(dir, "sent.json"), "utf8"), '{"sent":{"Alpha":{"date":"2026-12-03","stage":7}}}');
  assert.equal(await expiryCheckerFor({ ntfyTopic: "test-topic" }, {}, dir).run(new Date("2026-11-26T09:00:00Z")), "nothing due");
});

test("a missing list is passed to the log's hook, naming the file, and nothing is sent", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const dir = await mkdtemp(join(tmpdir(), "expiry-"));
  const reported: (string | null)[] = [];
  const checker = expiryCheckerFor({ ntfyTopic: "test-topic" }, { listProblem: (message) => reported.push(message) }, dir);
  assert.equal(await checker.run(new Date("2026-11-26T08:00:00Z")), "list problem");
  assert.deepEqual(reported, ["The expiry list has a problem: there's no expiry/items.json yet: copy api/src/modules/expiry/items.example.json there to start"]);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("without a folder given, the checker looks in /expiry", async () => {
  const reported: (string | null)[] = [];
  await expiryCheckerFor({ ntfyTopic: "test-topic" }, { listProblem: (message) => reported.push(message) }).run(new Date("2026-11-26T08:00:00Z"));
  assert.equal(reported.length, 1);
  assert.match(String(reported[0]), /^The expiry list has a problem: /);
});

test("the log's lines for a list with a problem hold fixed words and how many problems, never an item's name, while the checker's own problem keeps the wording for the doctor and the alerts", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const dir = await mkdtemp(join(tmpdir(), "expiry-"));
  const lines: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  const log = expiryLogOf({ info: (line) => app.log.info(line), warn: (line) => app.log.warn(line), error: (facts, line) => app.log.error(facts, line) });
  const checker = expiryCheckerFor({ ntfyTopic: "test-topic" }, log, dir);
  await writeFile(join(dir, "items.json"), JSON.stringify({ items: [{ name: "Plantedname", date: "soon" }, { name: "Alpha", date: "2026-12-03" }, { name: "plantedname", date: "2026-12-04" }] }));
  assert.equal(await checker.run(new Date("2026-11-26T08:00:00Z")), "list problem");
  assert.equal(await checker.run(new Date("2026-11-26T08:05:00Z")), "list problem");
  const wording = "The expiry list has a problem: expiry/items.json: entry 1 (Plantedname)'s date must be a real date written YYYY-MM-DD, like 2027-03-31; entry 3 (plantedname) has the same name as entry 1";
  assert.deepEqual(checker.problems(), [{ code: "expiry-list", message: `${wording}.` }]);
  await assert.rejects(checker.list(new Date("2026-11-26T08:06:00Z")), { message: wording });
  await writeFile(join(dir, "items.json"), "{");
  assert.equal(await checker.run(new Date("2026-11-26T08:10:00Z")), "list problem");
  await writeFile(join(dir, "items.json"), JSON.stringify({ items: [{ name: "Alpha", date: "2026-12-03" }] }));
  assert.equal(await checker.run(new Date("2026-11-26T08:15:00Z")), "sent");
  await app.close();
  const logged = lines.map((line) => JSON.parse(line) as { level: number; msg: string; expiry?: unknown });
  assert.deepEqual(logged.map((line) => [line.level, line.msg, line.expiry]), [[50, listProblemLine, { problems: 2 }], [50, listProblemLine, { problems: 1 }], [30, "the expiry list can be read again", undefined]]);
  assert.equal(listProblemLine, "the expiry list has a problem: GET /expiry and the server doctor say what");
  assert.ok(!/plantedname|entry|Alpha/i.test(lines.join("")), lines.join(""));
});

test("the log's hook passes a warning's fixed words on as they are", () => {
  const said: string[] = [];
  expiryLogOf({ info: () => undefined, warn: (line) => said.push(line), error: () => undefined }).warn("The expiry warnings already sent couldn't be read, so one may be sent again");
  assert.deepEqual(said, ["The expiry warnings already sent couldn't be read, so one may be sent again"]);
});
