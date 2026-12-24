import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { emailModel, type EmailWork, type FullMail } from "./email-asks.js";
import { emailDesk, emailLine, emailLook, emailNote, emailTokenNote, laneOf, tallyNote, watchEmail, type EmailDesk, type EmailLane, type EmailLine, type EmailLooked, type EmailNext } from "./email-desk.js";
import { pricesPerMTok } from "./prices.js";
import { spentIn } from "./spend.js";

const today = "2026-12-23";
const forever = new AbortController().signal;
const secret = "marmalade";
const mail = (n: number): FullMail => ({ n, from: "Example Garage", domain: "garage.example", checked: true, subject: `Your ${secret} MOT`, date: "2026-12-12", list: false, snippet: "Your MOT is due", text: "Your MOT is due by 3 March." });
const short = (n: number) => {
  const { text: _text, ...rest } = mail(n);
  return rest;
};
const search: EmailWork = { work: "0123456789abcdef", kind: "search", today, question: `When's my ${secret}?` };
const sort: EmailWork = { work: "fedcba9876543210", kind: "sort", today, mail: [short(1), short(2)] };
const words = { words: ["MOT"], from: null, since: null };
const sorted = { mail: [{ n: 1, verdict: "rest" as const, kind: "car" as const }, { n: 2, verdict: "rest" as const, kind: "car" as const }] };

function body(incoming: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const pieces: Buffer[] = [];
    incoming.on("data", (piece: Buffer) => pieces.push(piece));
    incoming.on("end", () => resolve(Buffer.concat(pieces).toString("utf8")));
  });
}

type Reply = { status: number; json?: unknown; hangMs?: number };

async function standIn(replies: Reply[]) {
  const seen: { headers: IncomingMessage["headers"]; body: Record<string, unknown> }[] = [];
  const server = createServer(async (incoming, outgoing) => {
    seen.push({ headers: incoming.headers, body: JSON.parse(await body(incoming)) as Record<string, unknown> });
    const reply = replies.shift() ?? { status: 500 };
    if (reply.hangMs !== undefined) await new Promise((resolve) => setTimeout(resolve, reply.hangMs));
    outgoing.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.json ?? {}));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages`;
  const look = (work: EmailWork, more: { ms?: number } = {}, signal = forever) => emailLook({ apiKey: "sk-test-key", url, prices: pricesPerMTok[emailModel], againMs: 1, ...more })(work, signal);
  return { seen, look, close: () => new Promise((resolve) => server.close(resolve)) };
}

function said(answer: unknown, more: Record<string, unknown> = {}): Reply {
  return { status: 200, json: { content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 2000, output_tokens: 100 }, ...more } };
}

test("a right answer comes back with its cost, from one request that has no tools in it", async () => {
  const api = await standIn([said(words)]);
  const looked = await api.look(search);
  assert.deepEqual(looked, { answer: words, failed: null, numbers: { tries: 1, inputTokens: 2000, outputTokens: 100, costEstimateUsd: 0.00025 } });
  assert.deepEqual([api.seen.length, api.seen[0].headers["x-api-key"], "tools" in api.seen[0].body, "tool_choice" in api.seen[0].body, api.seen[0].body.model], [1, "sk-test-key", false, false, emailModel]);
  await api.close();
});

test("an answer he can't use is asked for once more, with both paid for, and then it's a bad answer", async () => {
  for (const bad of [said("Here's what I found: {}"), said({ words: ["MOT"] }), said(words, { stop_reason: "max_tokens" }), said(words, { stop_reason: "refusal" }), said(words, { content: [{ type: "tool_use", name: "bash", input: {} }] }), said(words, { content: [{ type: "text", text: JSON.stringify(words) }, { type: "text", text: "x" }] })]) {
    const twice = await standIn([bad, bad, said(words)]);
    const looked = await twice.look(search);
    assert.deepEqual([looked.failed, looked.answer, looked.numbers.tries, looked.numbers.inputTokens, twice.seen.length], ["bad-answer", null, 2, 4000, 2], JSON.stringify(bad));
    await twice.close();
    const then = await standIn([bad, said(words)]);
    assert.deepEqual([(await then.look(search)).answer, then.seen.length], [words, 2]);
    await then.close();
  }
  const markOf = (one: { body: Record<string, unknown> }) => /===== (\w+) start/.exec(JSON.stringify(one.body.messages))?.[1];
  const marks = await standIn([said("x"), said(sorted)]);
  await marks.look(sort);
  assert.notEqual(markOf(marks.seen[0]), markOf(marks.seen[1]));
  await marks.close();
});

test("a busy Claude is tried once more, a refusal isn't, and both together end after three", async () => {
  const run = async (replies: Reply[]) => {
    const api = await standIn(replies);
    const looked = await api.look(search);
    await api.close();
    return [looked.failed, looked.numbers.tries, looked.numbers.costEstimateUsd !== null];
  };
  assert.deepEqual(await run([{ status: 429 }, said(words)]), [null, 2, true]);
  assert.deepEqual(await run([{ status: 529 }, { status: 529 }, said(words)]), ["claude-failed", 2, false]);
  assert.deepEqual(await run([{ status: 400 }, said(words)]), ["claude-failed", 1, false]);
  assert.deepEqual(await run([{ status: 429 }, said("x"), said(words)]), [null, 3, true]);
  assert.deepEqual(await run([said("x"), { status: 429 }, said("x"), said(words)]), ["bad-answer", 3, true]);
});

test("a slow Claude is stopped in all, however many tries, and being shut down stops it too", async () => {
  const slow = await standIn([{ ...said(words), hangMs: 400 }]);
  assert.equal((await slow.look(search, { ms: 60 })).failed, "too-slow");
  await slow.close();
  const again = await standIn([{ status: 429 }, { ...said(words), hangMs: 400 }]);
  assert.equal((await again.look(search, { ms: 80 })).failed, "too-slow");
  await again.close();
  const stop = new AbortController();
  const gone = await standIn([{ ...said(words), hangMs: 400 }]);
  setTimeout(() => stop.abort(), 30);
  assert.equal((await gone.look(search, {}, stop.signal)).failed, "claude-failed");
  assert.equal(gone.seen.length, 1);
  await gone.close();
});

const good = (answer: EmailLooked["answer"], usd = 0.0003): EmailLooked => ({ answer: answer ?? words, failed: null, numbers: { tries: 1, inputTokens: 10, outputTokens: 5, costEstimateUsd: usd } });

function fakeDesk(script: Record<EmailLane, (() => EmailNext | Promise<EmailNext>)[]>, stop: AbortController, on: boolean[] = []) {
  const sent: { work: string; body: unknown }[] = [];
  const asked: Record<EmailLane, number> = { quick: 0, slow: 0 };
  const desk: EmailDesk = {
    on: async () => on.shift() ?? true,
    async next(lane) {
      asked[lane] += 1;
      const step = script[lane].shift();
      if (step !== undefined) return step();
      if (script.quick.length + script.slow.length === 0) setTimeout(() => stop.abort(), 5);
      await new Promise<void>((resolve) => (stop.signal.aborted ? resolve() : stop.signal.addEventListener("abort", () => resolve(), { once: true })));
      return { status: 204, asked: null };
    },
    async send(work, answer) {
      sent.push({ work, body: answer });
      return 200;
    },
  };
  return { desk, sent, asked };
}

const nothing = () => ({ status: 204, asked: null });
const quickly = { wait: async () => {}, shortestLoopMs: 0 };

test("a question is answered while the sorting is still going, since each lane has its own turn", async () => {
  const stop = new AbortController();
  let finish = () => {};
  const sorting = new Promise<void>((resolve) => (finish = resolve));
  const { desk, sent } = fakeDesk({ slow: [() => ({ status: 200, asked: sort }), nothing], quick: [() => ({ status: 200, asked: search })] }, stop);
  const order: string[] = [];
  const lines: EmailLine[] = [];
  const notes: string[] = [];
  await watchEmail({ desk, look: async (work) => {
    if (work.kind === "sort") await sorting;
    else setTimeout(finish, 5);
    order.push(work.kind);
    return good(work.kind === "sort" ? sorted : words);
  }, record: async (line) => void lines.push(line), note: (line) => void notes.push(line), signal: stop.signal, ...quickly });
  assert.deepEqual(order, ["search", "sort"]);
  assert.deepEqual(sent, [{ work: search.work, body: { answer: words, costEstimateUsd: 0.0003 } }, { work: sort.work, body: { answer: sorted, costEstimateUsd: 0.0003 } }]);
  assert.deepEqual(lines.map((line) => [line.kind, line.asked, line.mail, line.ended]), [["email", "search", 0, "answered"], ["email", "sort", 2, "answered"]]);
  assert.deepEqual(notes.map((line) => line.replace(/\d\.\d s/, "0.0 s")), ["email: worked out what to look for, 0.0 s, about $0.0003", "email: sorted 2, read 0 in full, about $0.0003"]);
});

test("nothing he notes or records has a word of an email or a question in it, and the record counts in the day's spend", async () => {
  const looked = good(words, 0.0004);
  const line = emailLine(new Date("2026-12-23T10:00:00Z"), search, "answered", looked.numbers, 1200.4, emailModel);
  assert.deepEqual(line, { v: 1, kind: "email", at: "2026-12-23T10:00:00.000Z", asked: "search", mail: 0, ended: "answered", ms: 1200, model: emailModel, tries: 1, inputTokens: 10, outputTokens: 5, costEstimateUsd: 0.0004 });
  assert.deepEqual(spentIn(line), { at: new Date("2026-12-23T10:00:00Z"), usd: 0.0004 });
  assert.equal(spentIn({ ...line, kind: "email-else" }), null);
  const stop = new AbortController();
  const { desk } = fakeDesk({ slow: [() => ({ status: 200, asked: sort }), () => ({ status: 200, asked: sort }), nothing], quick: [() => ({ status: 200, asked: search }), () => ({ status: 200, asked: null, work: search.work })] }, stop);
  const all: string[] = [];
  const answers: EmailLooked[] = [good(sorted), { answer: null, failed: "bad-answer", numbers: { tries: 2, inputTokens: 1, outputTokens: 1, costEstimateUsd: null } }];
  await watchEmail({ desk, look: async (work) => (work.kind === "sort" ? (answers.shift() as EmailLooked) : good(words)), record: async (one) => void all.push(JSON.stringify(one)), note: (one) => void all.push(one), signal: stop.signal, ...quickly });
  assert.ok(all.includes("email: sorted 2, read 0 in full, 1 batch failed, about $0.0003"), all.join("\n"));
  assert.doesNotMatch(all.join("\n"), new RegExp(`${secret}|MOT|garage`, "i"));
  assert.equal(emailNote({ ...line, asked: "answer", ended: "too-slow", costEstimateUsd: null }), "email: one failed (answer, too-slow), 1.2 s");
  assert.equal(tallyNote({ sorted: 0, read: 0, failed: 0, usd: 0 }), null);
});

test("in a guest chat or a lockdown he asks for no work, work he took just before is dropped unsent, and an answer that came back meanwhile isn't handed over", async () => {
  for (const why of ["guest", "locked"] as const) {
    const stop = new AbortController();
    let shut: "guest" | "locked" | null = null;
    const { desk, sent, asked } = fakeDesk({ slow: [], quick: [() => { shut = why; return { status: 200, asked: search }; }] }, stop);
    let looks = 0;
    let rests = 0;
    await watchEmail({ desk, look: async () => { looks += 1; return good(words); }, record: async () => {}, note: () => {}, signal: stop.signal, shut: () => shut, shortestLoopMs: 0, wait: async () => { rests += 1; if (rests > 3) stop.abort(); } });
    assert.deepEqual([looks, sent, asked.quick], [0, [{ work: search.work, body: { failed: why, costEstimateUsd: null } }], 1]);
    const later = new AbortController();
    shut = null;
    const second = fakeDesk({ slow: [], quick: [() => ({ status: 200, asked: search })] }, later);
    const lines: EmailLine[] = [];
    await watchEmail({ desk: second.desk, look: async () => { shut = why; return good(words); }, record: async (line) => void lines.push(line), note: () => {}, signal: later.signal, shut: () => shut, shortestLoopMs: 0, wait: async () => later.abort() });
    assert.deepEqual([second.sent, lines.map((line) => [line.ended, line.costEstimateUsd])], [[{ work: search.work, body: { failed: why, costEstimateUsd: 0.0003 } }], [[why, 0.0003]]]);
  }
});

test("he follows the hub's own switch, and says once when the hub wants his own token", async () => {
  const stop = new AbortController();
  const { desk, asked } = fakeDesk({ slow: [], quick: [] }, stop, [false, false, false, false]);
  const waits: number[] = [];
  await watchEmail({ desk, look: async () => good(words), record: async () => {}, note: () => {}, signal: stop.signal, wait: async (ms) => void waits.push(ms), shortestLoopMs: 0, offMs: 60_000 });
  assert.deepEqual([waits.slice(0, 4), asked], [[60_000, 60_000, 60_000, 60_000], { quick: 1, slow: 1 }]);
  const hub = new AbortController();
  const refused = () => ({ status: 403, asked: null });
  const second = fakeDesk({ slow: [refused, refused], quick: [refused, refused] }, hub);
  const notes: string[] = [];
  await watchEmail({ desk: second.desk, look: async () => good(words), record: async () => {}, note: (line) => void notes.push(line), signal: hub.signal, ...quickly });
  assert.deepEqual(notes, [emailTokenNote]);
});

test("a hub that can't be reached is no news about email while its reader has never been on", async () => {
  const stop = new AbortController();
  const { desk } = fakeDesk({ slow: [], quick: [] }, stop);
  const notes: string[] = [];
  let tries = 0;
  const down = async (): Promise<boolean> => {
    tries += 1;
    if (tries > 5) stop.abort();
    throw new Error("connect refused");
  };
  await watchEmail({ desk: { ...desk, on: down }, look: async () => good(words), record: async () => {}, note: (line) => void notes.push(line), signal: stop.signal, ...quickly });
  assert.ok(tries > 5);
  assert.deepEqual(notes, []);
});

test("work he can't read is told to the hub as a bad answer and never goes to Claude, and a hub that can't be reached is said once", async () => {
  const stop = new AbortController();
  const { desk, sent } = fakeDesk({ slow: [], quick: [() => ({ status: 200, asked: null, work: search.work }), () => Promise.reject(new Error("gone")), () => Promise.reject(new Error("gone"))] }, stop);
  const notes: string[] = [];
  let looks = 0;
  await watchEmail({ desk, look: async () => { looks += 1; return good(words); }, record: async () => {}, note: (line) => void notes.push(line), signal: stop.signal, ...quickly });
  assert.deepEqual([looks, sent], [0, [{ work: search.work, body: { failed: "bad-answer", costEstimateUsd: null } }]]);
  assert.deepEqual(notes, ["email: the hub's work couldn't be read, so nothing went to Claude", "email: couldn't ask the hub, so trying again shortly"]);
});

test("the desk asks the hub's own addresses with his token, a lane at a time, and takes only that lane's work", async () => {
  const seen: string[] = [];
  const replies: unknown[] = [{ emailReader: true }, search, sort, { ...search, extra: 1 }, { done: true, kept: true }];
  const server = createServer(async (incoming, outgoing) => {
    seen.push(`${incoming.method} ${incoming.url} ${incoming.headers.authorization} ${await body(incoming)}`);
    outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(replies.shift()));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const desk = emailDesk("jarvis-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  assert.equal(await desk.on(forever), true);
  assert.deepEqual(await desk.next("quick", forever), { status: 200, asked: search });
  assert.deepEqual(await desk.next("quick", forever), { status: 200, asked: null, work: sort.work });
  assert.deepEqual(await desk.next("slow", forever), { status: 200, asked: null, work: search.work });
  assert.equal(await desk.send(search.work, { answer: words, costEstimateUsd: 0.1 }, forever), 200);
  assert.deepEqual(seen, ["GET /system/features Bearer jarvis-token ", "GET /email/next?lane=quick Bearer jarvis-token ", "GET /email/next?lane=quick Bearer jarvis-token ", "GET /email/next?lane=slow Bearer jarvis-token ", `POST /email/work/${search.work} Bearer jarvis-token ${JSON.stringify({ answer: words, costEstimateUsd: 0.1 })}`]);
  await new Promise((resolve) => server.close(resolve));
  assert.deepEqual((["sort", "detail", "search", "answer", "reply", "pull"] as const).map(laneOf), ["slow", "slow", "quick", "quick", "quick", "quick"]);
});

test("jarvis.ts starts it with the hub's token, records it with his other asides, and counts a lockdown he hasn't heard about as one", async () => {
  const wiring = (await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8")).split("\n").filter((line) => line.includes("watchEmail({"));
  assert.equal(wiring.length, 1);
  assert.match(wiring[0], /^ {2}if \(config\.hubToken !== null\) void watchEmail\(\{ desk: emailDesk\(config\.hubToken\).*record: recordAside.*shut: \(\) => \(guestNow \? "guest" : \(lockdownWatch\?\.shut\(\) \?\? true\) \? "locked" : null\) \}\);$/);
});
