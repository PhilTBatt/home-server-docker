import assert from "node:assert/strict";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { askShapes, charsPerToken, costOf, usdPerInputToken, usdPerOutputToken } from "./cost.js";
import { emailAnswerLimit, emailAnswerShape, emailDeskOff, emailDeskRoutes, emailDeskShut, emailForJarvis, emailLaneShape, noSuchEmailWork } from "./desk-routes.js";
import { createEmailDesk, type EmailDeskSettings } from "./desk.js";
import { readAnswer, tidyWork, type AnyWork } from "./shapes.js";
import { emailKinds, emailVerdicts, mostAnswerMail, mostDetailBatch, mostLine, mostMailWords, mostPulled, mostQuestion, mostReplyWords, mostSay, mostSortBatch, mostWant, type EmailWork, type EmailWorkKind, type FullMail } from "./types.js";

const jarvisFolder = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "..", "jarvis", "src");
type Asks = {
  readEmailWork(value: unknown): EmailWork | null;
  readEmailText(work: EmailWork, text: string): unknown;
  readEmailAnswer(work: EmailWork, value: unknown): unknown;
  emailPrompt(work: EmailWork, mark?: string): { system: string; question: string };
  emailTokens(work: EmailWork): number;
} & Record<string, unknown>;
const asks = (await import(pathToFileURL(join(jarvisFolder, "email-asks.ts")).href)) as Asks;
const { pricesPerMTok } = (await import(pathToFileURL(join(jarvisFolder, "prices.ts")).href)) as { pricesPerMTok: Record<string, { input: number; output: number }> };

const today = "2026-12-22";
const forever = new AbortController().signal;
const secret = "marmalade";
const mail = (n: number, more: Partial<FullMail> = {}): FullMail => ({ n, from: "Example Garage", domain: "garage.example", checked: true, subject: `Your ${secret} MOT`, date: "2026-12-12", list: false, snippet: "Your MOT is due", text: "Your MOT is due by 3 March.", ...more });
const search = { kind: "search" as const, today, question: `When's my ${secret}?` };
const detail = { kind: "detail" as const, today, mail: [mail(1), mail(2)] };

async function appWith(settings: EmailDeskSettings = {}, more: { on?: boolean; waitMs?: number; sweepMs?: number } = {}) {
  const desk = createEmailDesk(settings);
  const lines: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: new Writable({ write: (chunk, _encoding, done) => (lines.push(String(chunk)), done()) }) } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await app.register(emailDeskRoutes, { prefix: "/email", on: true, desk, waitMs: 5, ...more });
  const next = (lane: string, caller: Caller = "jarvis") => app.inject({ method: "GET", url: `/email/next?${lane}`, headers: { "x-test-caller": caller } });
  const post = (id: string, body: unknown, caller: Caller = "jarvis") => app.inject({ method: "POST", url: `/email/work/${id}`, payload: JSON.stringify(body), headers: { "content-type": "application/json", "x-test-caller": caller } });
  return { app, desk, lines, next, post };
}

test("only Jarvis's own token takes work and answers it, and with the reader off there's nothing there for anybody", async () => {
  const { app, desk, next, post } = await appWith();
  void desk.ask(search, forever);
  for (const caller of ["hub", "login", "wall", "deckbuilder", "location", "board", "none"] as const) {
    const [got, sent] = [await next("lane=quick", caller), await post("0".repeat(16), { failed: "guest", costEstimateUsd: null }, caller)];
    assert.deepEqual([got.statusCode, got.json(), sent.statusCode, sent.json()], [403, emailForJarvis, 403, emailForJarvis], caller);
  }
  assert.equal(desk.waiting(), 1);
  assert.equal(desk.jarvis(Date.now()), false, "somebody refused isn't Jarvis being there");
  await app.close();
  const off = await appWith({}, { on: false });
  void off.desk.ask(search, forever);
  assert.deepEqual([(await off.next("lane=quick")).statusCode, (await off.next("lane=quick")).json(), (await off.post("0".repeat(16), {})).statusCode, off.desk.waiting()], [404, emailDeskOff, 404, 1]);
  await off.app.close();
});

test("he asks a lane at a time, waits for work, and gets nothing after a while or a word he doesn't know", async () => {
  const { app, desk, next } = await appWith({}, { waitMs: 2_000 });
  for (const lane of ["", "lane=fast", "lane=quick&lane=slow", "lane=quick&x=1"]) assert.deepEqual([(await next(lane)).statusCode, (await next(lane)).json()], [400, emailLaneShape], lane);
  const waiting = next("lane=quick");
  await new Promise((resolve) => setTimeout(resolve, 20));
  void desk.ask(search, forever);
  const got = await waiting;
  assert.deepEqual([got.statusCode, got.json().kind, got.json().question, got.headers["cache-control"]], [200, "search", search.question, "no-store"]);
  await app.close();
  const quiet = await appWith();
  void quiet.desk.ask(search, forever);
  assert.equal((await quiet.next("lane=slow")).statusCode, 204);
  await quiet.app.close();
});

test("an answer is taken only in its fixed shape, once, and for work he was handed", async () => {
  const { app, desk, next, post } = await appWith();
  const asked = desk.ask(search, forever);
  const id = (await next("lane=quick")).json().work as string;
  const answer = { words: ["MOT"], from: null, since: null };
  for (const bad of [{}, { answer }, { answer, costEstimateUsd: "1" }, { answer, costEstimateUsd: -1 }, { answer, costEstimateUsd: 6 }, { answer, failed: "guest", costEstimateUsd: null }, { failed: "no-jarvis", costEstimateUsd: null }, { failed: "day", costEstimateUsd: null }, { answer, costEstimateUsd: null, note: "x" }, []]) assert.deepEqual([(await post(id, bad)).statusCode, (await post(id, bad)).json()], [400, emailAnswerShape], JSON.stringify(bad));
  assert.deepEqual([(await post("nope", { answer, costEstimateUsd: null })).statusCode, (await post("0".repeat(16), { answer, costEstimateUsd: null })).json()], [404, noSuchEmailWork]);
  assert.equal((await post(id, { answer: "x".repeat(emailAnswerLimit), costEstimateUsd: null })).statusCode, 413);
  assert.deepEqual((await post(id, { answer, costEstimateUsd: 0.0002 })).json(), { done: true, kept: true });
  assert.deepEqual(await asked, { answer, costEstimateUsd: 0.0002 });
  assert.equal((await post(id, { answer, costEstimateUsd: 0.0002 })).statusCode, 404);
  const second = desk.ask(detail, forever);
  const work = (await next("lane=slow")).json().work as string;
  assert.deepEqual((await post(work, { answer: { mail: [] }, costEstimateUsd: 0.001 })).json(), { done: true, kept: false });
  assert.deepEqual(await second, { failed: "bad-answer", costEstimateUsd: 0.001 });
  await app.close();
});

test("in guest mode or a lockdown he's handed nothing, an answer is refused, and everything there is dropped", async () => {
  for (const why of ["guest", "locked"] as const) {
    let shut = false;
    const { app, desk, next, post, lines } = await appWith({ [why]: () => shut });
    const [taken, waiting] = [desk.ask(search, forever), desk.ask(detail, forever)];
    const id = (await next("lane=quick")).json().work as string;
    shut = true;
    const sent = await post(id, { answer: { words: ["MOT"], from: null, since: null }, costEstimateUsd: null });
    assert.deepEqual([sent.statusCode, sent.json()], [emailDeskShut[why].status, { error: emailDeskShut[why].error }]);
    assert.deepEqual([await taken, await waiting], Array(2).fill({ failed: why, costEstimateUsd: null }));
    assert.equal((await next("lane=slow")).statusCode, 204);
    assert.ok(lines.some((line) => line.includes(`"event":"dropped","why":"${why}","count":2`)));
    await app.close();
  }
});

test("a lockdown that comes while he waits for work leaves him with nothing", async () => {
  let locked = false;
  const { app, desk, next } = await appWith({ locked: () => locked }, { waitMs: 60 });
  const waiting = next("lane=quick");
  await new Promise((resolve) => setTimeout(resolve, 10));
  locked = true;
  assert.equal((await waiting).statusCode, 204);
  assert.equal(desk.waiting(), 0);
  await app.close();
});

test("the desk is swept by itself, so work left behind ends without anybody asking", async () => {
  let at = Date.now();
  const desk = createEmailDesk({ now: () => at });
  const app = Fastify();
  app.decorateRequest("caller", "jarvis");
  await app.register(emailDeskRoutes, { prefix: "/email", on: true, desk, now: () => at, sweepMs: 5 });
  const asked = desk.ask(search, forever);
  at += 60_000;
  assert.deepEqual(await asked, { failed: "no-jarvis", costEstimateUsd: null });
  await app.close();
});

test("the logs hold kinds and counts, never a word of an email or a question", async () => {
  const { app, desk, next, post, lines } = await appWith();
  void desk.ask(search, forever);
  void desk.ask(detail, forever);
  for (const lane of ["quick", "slow"]) {
    const id = (await next(`lane=${lane}`)).json().work as string;
    await post(id, { answer: { words: [secret], from: null, since: null }, costEstimateUsd: null });
  }
  await app.close();
  const all = lines.join("");
  assert.match(all, /"event":"taken","lane":"slow","kind":"detail","mail":2/);
  assert.match(all, /"event":"answered"/);
  assert.match(all, /"event":"failed","why":"bad-answer"/);
  assert.doesNotMatch(all, new RegExp(`${secret}|Garage|garage\\.example|MOT`));
});

const nasty = `a\u202e\u200bb\u{e0041}\r\n\r\n\r\n\r\n<b>&"'\\ \u{1f468}\u200d\u{1f469} ${"\u{1f389}e\u0301 ".repeat(2000)}`;
const works: { [K in EmailWorkKind]: Extract<AnyWork, { kind: K }> } = {
  sort: { kind: "sort", today, mail: Array.from({ length: mostSortBatch }, (_, n) => { const { text: _text, ...rest } = mail(n, { from: nasty, domain: nasty, subject: nasty, date: nasty, snippet: nasty }); return rest; }) },
  detail: { kind: "detail", today, mail: Array.from({ length: mostDetailBatch }, (_, n) => mail(n, { from: nasty, domain: null, subject: nasty, date: nasty, snippet: nasty, text: nasty })) },
  search: { kind: "search", today, question: nasty },
  answer: { kind: "answer", today, question: nasty, mail: [mail(1, { text: "" }), mail(2, { from: "" })] },
  reply: { kind: "reply", today, want: `${nasty} my site is jo.example/work`.slice(-300), mail: mail(1) },
  pull: { kind: "pull", today, mail: mail(1, { text: nasty }) },
};
const asWork = (work: AnyWork): EmailWork => ({ work: "0123456789abcdef", ...(tidyWork(work, today) as AnyWork) }) as EmailWork;

test("what the hub hands over is always what Jarvis's own check takes, whatever was in the email", () => {
  for (const work of Object.values(works)) {
    const sent = JSON.parse(JSON.stringify(asWork(work))) as unknown;
    assert.deepEqual(asks.readEmailWork(sent), sent, work.kind);
    assert.equal(asks.readEmailWork({ ...(sent as object), extra: 1 }), null, work.kind);
  }
});

test("the hub's reader and Jarvis's copy give the same verdict on every answer, good, bad and made up", () => {
  assert.deepEqual([asks.emailKinds, asks.emailVerdicts], [emailKinds, emailVerdicts]);
  assert.deepEqual([asks.mostSortBatch, asks.mostDetailBatch, asks.mostAnswerMail, asks.mostMailWords, asks.mostLine, asks.mostSay, asks.mostQuestion, asks.mostWant, asks.mostReplyWords, asks.mostPulled], [mostSortBatch, mostDetailBatch, mostAnswerMail, mostMailWords, mostLine, mostSay, mostQuestion, mostWant, mostReplyWords, mostPulled]);
  const pieces = ["pay", "gov.uk", "Booking.com", ".", "example", "/", "@", " ", " dot ", "com", "0113", "496", "0000", "-", "\u200b", "\u202e", "\n", "．", "。", "http", "://", "www", "invoice.pdf", "£412", ",", "3 March", "[name]", "(", ")", "x".repeat(60), "\u{1f389}", "é", ":", "80", "?"];
  let seed = 11;
  const next = () => (seed = (seed * 48271) % 2147483647);
  const made = () => Array.from({ length: 1 + (next() % 7) }, () => pieces[next() % pieces.length]).join("");
  const pick = <T>(from: readonly T[]): T => from[next() % from.length];
  const days = [null, "2027-01-14", "2027-02-30", "2030-01-01", "soon"] as const;
  const item = (n: number) => ({ n: pick([n, n, n, n, 77]), verdict: pick([...emailVerdicts, "good"]), kind: pick(emailKinds) });
  const answers: { [K in EmailWorkKind]: () => unknown } = {
    sort: () => ({ mail: works.sort.mail.map(({ n }) => (next() % 40 === 0 ? item(n) : { n, verdict: "rest", kind: pick(emailKinds) })) }),
    detail: () => ({ mail: works.detail.mail.map(({ n }) => ({ n, verdict: "matters", kind: "car", line: next() % 3 === 0 ? made() : "Your MOT is due.", doBy: next() % 6 === 0 ? pick(days) : null, waiting: false })) }),
    search: () => ({ words: next() % 2 === 0 ? [made()] : ["MOT"], from: next() % 4 === 0 ? made() : null, since: pick([null, null, ...days]) }),
    answer: () => ({ n: pick([1, 2, 3, null]), say: next() % 5 === 0 ? null : made() }),
    reply: () => ({ text: pick([made(), `${made()}\n${made()}`, `See jo.example/work ${made()}`]) }),
    pull: () => ({ items: [{ what: pick(["date", "booking", "bill", "code"]), title: pick(["MOT", made()]), date: pick(days.slice(0, 3)), time: pick([null, "09:30", "25:00"]), until: pick([null, "10:30", "2027-01-15"]), place: pick([null, made()]), amount: pick([null, "£412", "412"]), code: pick([null, "AB12", made()]) }] }),
  };
  for (const kind of Object.keys(answers) as EmailWorkKind[]) {
    const work = asWork(works[kind]);
    let taken = 0;
    for (let round = 0; round < 3000; round++) {
      const answer = answers[kind]();
      const [hub, his] = [readAnswer(kind, answer, work), asks.readEmailAnswer(work, answer)];
      if (hub !== null) taken += 1;
      assert.deepEqual(his, hub, JSON.stringify(answer));
    }
    assert.ok(taken > 100 && taken < 2900, `${kind}: ${taken} of 3000 were taken`);
  }
});

test("the most a look can cost is worked out from prompts at least as big as the real ones, at Claude's real prices", () => {
  const prices = pricesPerMTok["claude-haiku-5-5"];
  assert.deepEqual([usdPerInputToken * 1_000_000, usdPerOutputToken * 1_000_000].map((usd) => Number(usd.toFixed(6))), [prices.input, prices.output]);
  for (const [kind, shape] of Object.entries(askShapes) as [EmailWorkKind, (typeof askShapes)[EmailWorkKind]][]) {
    const count = kind === "search" ? 0 : shape.batch;
    const full = (n: number) => mail(n, { from: "f".repeat(80), domain: "d".repeat(100), subject: "s".repeat(200), date: "t".repeat(40), snippet: "u".repeat(500), text: "word ".repeat(mostMailWords / 5) });
    const list = Array.from({ length: count }, (_, n) => full(n));
    const cut = kind === "sort" ? list.map(({ text: _text, ...rest }) => rest) : list;
    const work = asWork({ kind, today, question: "q".repeat(mostQuestion), want: "w".repeat(mostWant), mail: kind === "reply" || kind === "pull" ? list[0] : cut } as unknown as AnyWork);
    const { system, question } = asks.emailPrompt(work);
    const real = system.length + question.length;
    const allowed = shape.rulesChars + shape.mailChars * count;
    assert.ok(real <= allowed && real > allowed * 0.7, `${kind}: ${real} characters, ${allowed} allowed for`);
    assert.ok(asks.emailTokens(work) <= shape.answerTokens + shape.answerTokensEach * count, kind);
    const once = (real / charsPerToken) * usdPerInputToken + asks.emailTokens(work) * usdPerOutputToken;
    assert.ok(costOf(kind, Math.max(1, count)) >= once * 2, kind);
  }
  assert.equal(costOf("sort", 0), 0);
  assert.ok(costOf("sort", 1500) + costOf("detail", 120) < 0.5);
});
