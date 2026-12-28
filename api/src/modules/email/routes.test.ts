import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { strictValidation } from "../../validation.js";
import { createEmailBox } from "./gmail-box.js";
import { mailboxOf200, pretendClaude } from "./look-stand-in.js";
import { questionOf, timeOf } from "./routes.js";
import { setUpEmail, type EmailWiring } from "./setup.js";
import { standInGmail, standInMail } from "./stand-in.js";

const origin = "https://hub.home";
const page = { origin, "sec-fetch-site": "same-origin", "content-type": "application/json" };
const start = Date.parse("2026-12-23T10:00:00.000Z");

const phoneReads = ["GET /email", "GET /email/lately", "GET /email/told", "GET /email/reminded/0a1b2c3d"];
const phoneChanges = ["POST /email/look/count", "POST /email/look/start", "POST /email/look/stop", "POST /email/item/a-mot1/done", "POST /email/item/a-mot1/not-important", "POST /email/item/a-mot1/remind"];
const jarvisOnly = ["GET /email/aloud", "GET /email/morning", "POST /email/morning/said", "POST /email/question"];

async function hub(options: { on?: boolean; reminders?: EmailWiring["reminders"] } = {}) {
  let at = start;
  const flags = { guest: false, locked: false };
  const lockListeners: (() => void)[] = [];
  const now = () => at;
  const wait = async (ms: number, signal: AbortSignal) => {
    signal.throwIfAborted();
    at += ms;
    await new Promise((resolve) => setImmediate(resolve));
  };
  const gmail = standInGmail({ mail: mailboxOf200(at), now });
  const app = Fastify({ ajv: { customOptions: strictValidation } });
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "none"));
  const set = setUpEmail(app, {
    prefix: "/email",
    on: options.on ?? true,
    parts: { box: createEmailBox({ auth: gmail.auth, fetcher: gmail.fetcher, now, wait, random: () => 0 }), now, wait },
    dir: mkdtempSync(join(tmpdir(), "email-routes-")),
    guest: () => flags.guest,
    locked: () => flags.locked,
    whenLocked: (listener) => lockListeners.push(listener),
    mode: () => "normal",
    reminders: options.reminders,
    origins: [origin],
  });
  await app.ready();
  const ask = (caller: Caller, route: string, payload?: object, headers: Record<string, string> = page) => {
    const [method, url] = route.split(" ") as ["GET" | "POST", string];
    return app.inject({ method, url, headers: { ...headers, "x-test-caller": caller }, ...(method === "POST" ? { payload: payload ?? {} } : {}) });
  };
  return { app, ask, flags, set, gmail, move: (ms: number) => (at += ms), lock: () => { flags.locked = true; for (const listener of lockListeners) listener(); } };
}

test("switched off, every route is a 404 that says so and nothing's asked of Gmail", async () => {
  const { ask, gmail, set } = await hub({ on: false });
  for (const route of [...phoneReads, ...phoneChanges, ...jarvisOnly]) for (const caller of ["login", "jarvis", "hub", "wall", "none"] as const) assert.equal((await ask(caller, route)).statusCode, 404, `${route} by ${caller}`);
  assert.equal(gmail.seen.length, 0);
  assert.equal(set.email, undefined);
  assert.deepEqual(set.stores, []);
});

test("only the phone's login reads and changes email, only Jarvis's own token asks his, and nobody else gets anything", async () => {
  const { ask } = await hub();
  for (const caller of ["jarvis", "hub", "wall", "deckbuilder", "location", "board", "none"] as const) for (const route of [...phoneReads, ...phoneChanges]) assert.equal((await ask(caller, route)).statusCode, 403, `${route} by ${caller}`);
  for (const caller of ["login", "hub", "wall", "deckbuilder", "location", "board", "none"] as const) for (const route of jarvisOnly) assert.equal((await ask(caller, route)).statusCode, 403, `${route} by ${caller}`);
  for (const route of phoneChanges) for (const headers of [{}, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }] as Record<string, string>[]) assert.equal((await ask("login", route, {}, headers)).statusCode, 403, `${route} from elsewhere`);
  assert.equal((await ask("login", "GET /email", undefined, { "sec-fetch-site": "cross-site" })).statusCode, 403);
  assert.equal((await ask("login", "GET /email", undefined, {})).statusCode, 200);
});

test("guest mode is a 409 and a lockdown a 423 on every route, with nothing asked of Gmail", async () => {
  const { ask, flags, gmail } = await hub();
  for (const [flag, status] of [["guest", 409], ["locked", 423]] as const) {
    flags[flag] = true;
    for (const route of [...phoneReads, ...phoneChanges]) assert.equal((await ask("login", route)).statusCode, status, route);
    for (const route of jarvisOnly) assert.equal((await ask("jarvis", route)).statusCode, status, route);
    flags[flag] = false;
  }
  assert.equal(gmail.seen.length, 0);
});

test("the whole way round over the routes: count, start with Jarvis answering, read the list, done and undo, not important, remind", async () => {
  const reminded: string[] = [];
  const kit = await hub({ reminders: { add: async (asked) => { reminded.push(asked.text); return { added: { id: "0a1b2c3d" } as never }; }, list: () => [] } });
  const { ask, set, app } = kit;
  assert.equal((await ask("login", "POST /email/look/start")).statusCode, 409);
  assert.equal((await ask("login", "POST /email/look/count")).statusCode, 202);
  await set.email?.look.settled();
  assert.equal((await ask("login", "GET /email")).json().look.state, "counted");
  assert.match((await ask("login", "POST /email/look/start")).json().error, /Jarvis isn't running/);
  const claude = pretendClaude();
  let stop = false;
  const jarvis = (async () => {
    while (!stop) {
      const got = set.desk?.take("slow", start) ?? null;
      if (got === null) {
        await new Promise((resolve) => setImmediate(resolve));
        continue;
      }
      const answered = await claude.ask(got as never, new AbortController().signal);
      assert.ok("answer" in answered);
      const { work } = got;
      assert.equal((await ask("jarvis", `POST /email/work/${work}`, { answer: answered.answer, costEstimateUsd: 0.001 })).statusCode, 200);
    }
  })();
  await new Promise((resolve) => setImmediate(resolve));
  set.desk?.polled(start + 60 * 60_000);
  assert.equal((await ask("login", "POST /email/look/start")).statusCode, 202);
  await set.email?.look.settled();
  stop = true;
  await jarvis;
  const reply = await ask("login", "GET /email");
  assert.equal(reply.headers["cache-control"], "no-store");
  const view = reply.json();
  assert.deepEqual(Object.keys(view).sort(), ["accounts", "aside", "drafts", "forClaude", "important", "importantOf", "jarvis", "late", "lately", "look", "missed", "on", "signedOut", "undo", "undoMore", "unread", "warned"]);
  assert.equal(view.look.state, "done");
  assert.ok(view.look.spentUsd > 0);
  assert.deepEqual(Object.keys(view.important[0]).sort(), ["address", "at", "doBy", "from", "key", "kind", "line", "proved", "remindAt", "secret", "stopped", "subject", "waiting", "warn"]);
  const listed = async () => ((await ask("login", "GET /email")).json().important as { key: string }[]).map((one) => one.key);
  assert.ok((await listed()).includes("a-mot1"));
  const done = (await ask("login", "POST /email/item/a-mot1/done")).json();
  assert.ok(!(await listed()).includes("a-mot1"));
  assert.equal((await ask("login", `POST /email/undo/${done.undo}`)).statusCode, 200);
  assert.ok((await listed()).includes("a-mot1"));
  const no = (await ask("login", "POST /email/item/a-dentist1/not-important")).json();
  assert.equal(no.ok, true);
  assert.match(no.says, /pressing it on another/);
  const undo = (await ask("login", "GET /email")).json().undo as { id: string; what: string; name: string | null }[];
  assert.deepEqual(undo.map((one) => [one.id, one.what, one.name]), [[no.undo, "not-important", "Mill Road Dentist"]]);
  assert.equal((await ask("login", `POST /email/undo/${no.undo}`)).statusCode, 200);
  assert.ok((await listed()).includes("a-dentist1"));
  assert.equal((await ask("login", "POST /email/item/a-mot1/remind", { at: new Date(start + 5 * 86_400_000).toISOString() })).statusCode, 200);
  assert.deepEqual(reminded, ["An email to deal with: the car one"]);
  assert.deepEqual((await ask("login", "GET /email/reminded/0a1b2c3d")).json(), { key: "a-mot1" });
  for (const id of ["0a1b2c3e", "a-mot1", "x"]) assert.equal((await ask("login", `GET /email/reminded/${id}`)).statusCode, 404, id);
  assert.deepEqual((await ask("login", "GET /email/lately")).json(), { mail: [] });
  assert.equal((await ask("login", "POST /email/item/a-mot1/remind", { at: "tomorrow" })).statusCode, 400);
  assert.equal((await ask("login", "POST /email/item/a-mot1/remind", { at: new Date(start - 1).toISOString() })).statusCode, 409);
  assert.equal((await ask("login", "POST /email/item/a-nothere/done")).statusCode, 404);
  assert.equal((await ask("login", "POST /email/item/..%2Fx/done")).statusCode, 404);
  assert.equal((await ask("login", "POST /email/item/a-mot1/done", { more: 1 })).statusCode, 400);
  const aloud = (await ask("jarvis", "GET /email/aloud")).json();
  assert.ok(aloud.count > 3 && aloud.lines.length === 3 && !JSON.stringify(aloud).includes("@"));
  const senders = (await ask("login", "GET /email/senders")).json();
  assert.equal(senders.ready, true);
  assert.ok(senders.senders.length > 3);
  await app.close();
});

test("a lockdown empties what's in memory and stops the look at once", async () => {
  const kit = await hub();
  assert.equal((await kit.ask("login", "POST /email/look/count")).statusCode, 202);
  kit.lock();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(kit.set.email?.look.view().why, "Paused while the hub's locked down");
  kit.flags.locked = false;
  await kit.set.email?.look.settled();
  assert.equal(kit.set.email?.look.view().state, "counted");
  await kit.app.close();
});

test("a lockdown forgets the senders and subjects it was holding, and drops what was waiting for Claude", async () => {
  const kit = await hub();
  const email = kit.set.email;
  assert.ok(email !== undefined && kit.set.desk !== undefined);
  await email.daily.tick();
  kit.move(60_000);
  kit.gmail.deliver(standInMail({ id: "alert", at: start, from: "Cloud Files <security@cloudfiles.example>", subject: "New sign-in to your account", text: "There was a new sign-in to your account from a new device." }));
  await email.daily.tick();
  const reads = () => kit.gmail.seen.filter((one) => one.url.pathname.endsWith("/messages/alert")).length;
  await kit.ask("login", "GET /email");
  const before = reads();
  assert.equal((await kit.ask("login", "GET /email")).json().important[0].from, "Cloud Files");
  assert.equal(reads(), before);
  const waiting = kit.set.desk.ask({ kind: "search", today: "2026-12-23", question: "When's my MOT?" } as never, new AbortController().signal);
  kit.lock();
  assert.deepEqual(await waiting, { failed: "locked", costEstimateUsd: null });
  kit.flags.locked = false;
  await kit.ask("login", "GET /email");
  assert.equal(reads(), before + 1, "it had to be read again");
  await kit.app.close();
});

test("a change takes nothing but {}, except a reminder's time and a question", async () => {
  const { ask, app } = await hub();
  for (const route of phoneChanges) assert.equal((await ask("login", route, { more: 1 })).statusCode, 400, route);
  assert.equal((await ask("jarvis", "POST /email/morning/said", { more: 1 })).statusCode, 400);
  assert.equal((await ask("jarvis", "POST /email/question", {})).statusCode, 400);
  await app.close();
});

test("a question and a time are read strictly", () => {
  assert.equal(questionOf({ question: "  When's my\nMOT? " }), "When's my MOT?");
  for (const wrong of [null, {}, { question: "" }, { question: "ab" }, { question: 3 }, { question: "x".repeat(201) }, { question: "When?", more: 1 }]) assert.equal(questionOf(wrong), null);
  assert.equal(timeOf({ at: "2027-01-05T09:00:00Z" })?.toISOString(), "2027-01-05T09:00:00.000Z");
  for (const wrong of [null, {}, { at: "2027-01-05" }, { at: "2027-13-05T09:00:00Z" }, { at: 5 }, { at: "2027-01-05T09:00:00Z", more: 1 }]) assert.equal(timeOf(wrong), null);
});
