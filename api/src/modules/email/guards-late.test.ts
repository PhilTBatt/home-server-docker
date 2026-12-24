import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test, type TestContext } from "node:test";
import Fastify, { type RouteOptions } from "fastify";
import type { Caller } from "../../caller.js";
import { strictValidation } from "../../validation.js";
import { createEmailBox } from "./gmail-box.js";
import { standInSite, type OutsideSite } from "./outside-stand-in.js";
import { setUpEmail } from "./setup.js";
import { standInGmail, standInMail, type StandInMail } from "./stand-in.js";

const origin = "https://hub.home";
const page = { origin, "sec-fetch-site": "same-origin" };
const start = Date.parse("2026-12-23T10:00:00.000Z");
const dayMs = 86_400_000;
const canary = /quillfeather|sprocket|hollyhock/i;
const why = { locked: 423, guest: 409 } as const;
type Why = keyof typeof why;

const mail = () => [
  standInMail({ id: "agent", at: start - dayMs, from: "Quillfeather Homes <office@quillfeather.example>", subject: "The sprocket in your flat", html: '<p>Can you do 14 January for the hollyhock? Let me know.</p><img src="https://quillfeather.example/hollyhock.jpg" width="300" height="200" alt="Hollyhock">', headers: [{ name: "List-Unsubscribe", value: "<https://quillfeather.example/stop>" }, { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" }] }),
  ...[2, 3, 4].map((days) => standInMail({ id: `agent${days}`, at: start - days * dayMs, from: "Quillfeather Homes <office@quillfeather.example>", subject: "The sprocket in your flat", text: "Can the engineer come on Thursday for the hollyhock? Let me know." })),
];

async function hub(site: OutsideSite, more: readonly StandInMail[] = []) {
  const flags = { guest: false, locked: false };
  const locks: (() => void)[] = [];
  const logged: string[] = [];
  const routes: string[] = [];
  const reminded: string[] = [];
  const notes: string[] = [];
  let at = start;
  let shutting: { why: Why; when: "let in" | "Gmail's asked" } | null = null;
  const shut = (when: "let in" | "Gmail's asked") => {
    if (shutting?.when !== when) return;
    flags[shutting.why] = true;
    if (shutting.why === "locked") for (const listener of locks) listener();
    shutting = null;
  };
  const wait = async (ms: number, signal: AbortSignal) => {
    signal.throwIfAborted();
    at += ms;
    await new Promise((resolve) => setImmediate(resolve));
  };
  const now = () => at;
  const gmail = standInGmail({ mail: [...mail(), ...more], now });
  const fetcher: typeof gmail.fetcher = async (...given) => {
    const reply = await gmail.fetcher(...given);
    shut("Gmail's asked");
    return reply;
  };
  const app = Fastify({ ajv: { customOptions: strictValidation }, logger: { level: "info", stream: { write: (line: string) => void logged.push(line) } } });
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "none"));
  app.addHook("onRoute", (route: RouteOptions) => {
    if (route.method !== "HEAD") routes.push(`${String(route.method)} ${route.url.replace(/(.)\/$/, "$1")}`);
    route.preHandler = async () => shut("let in");
  });
  const set = setUpEmail(app, {
    prefix: "/email",
    on: true,
    parts: { box: createEmailBox({ auth: gmail.auth, fetcher, now, wait, random: () => 0 }), now, wait, lookup: async () => ["93.184.215.14"], request: site.request },
    dir: mkdtempSync(join(tmpdir(), "email-late-")),
    guest: () => flags.guest,
    locked: () => flags.locked,
    whenLocked: (listener) => locks.push(listener),
    mode: () => "normal",
    reminders: { add: async (given: { text: string }) => (reminded.push(given.text), { added: { id: "0a1b2c3d" } }), list: () => reminded.map(() => ({ id: "0a1b2c3d" })) } as never,
    send: async (note) => void notes.push(note.message),
    origins: [origin],
  });
  await app.ready();
  await set.email?.ready();
  const ask = (route: string, payload: object = {}) => {
    const [method, url] = route.split(" ") as ["GET" | "POST", string];
    const caller = /\/(?:aloud|morning|morning\/said|question|reply|next|work\/\w+)(?:\?|$)/.test(url) && !url.includes("/message/") ? "jarvis" : "login";
    return app.inject({ method, url, headers: { ...page, "x-test-caller": caller }, ...(method === "POST" ? { payload } : {}) });
  };
  const jarvis = async (answer: (work: { kind: string; mail: { n: number }[] | { n: number } }) => unknown) => {
    set.desk?.polled(now());
    for (const lane of ["quick", "slow"] as const) {
      const work = set.desk?.take(lane, now()) as { work: string; kind: string; mail: { n: number }[] } | null;
      if (work !== null) set.desk?.answer(work.work, answer(work), 0.001, now());
    }
  };
  const settle = async (done: () => boolean) => {
    for (let turn = 0; turn < 10_000 && !done(); turn += 1) await new Promise((resolve) => setTimeout(resolve, 1));
    assert.ok(done(), "it never got there");
  };
  return { app, ask, jarvis, settle, flags, set, gmail, logged, routes, reminded, notes, move: (ms: number) => (at += ms), shutWhen: (one: Why, when: "let in" | "Gmail's asked") => (shutting = { why: one, when }) };
}

type Hub = Awaited<ReturnType<typeof hub>>;
type Asked = { route: string; payload?: object };

const sorted = (work: { mail: { n: number }[] | { n: number } }) => ({ mail: [work.mail].flat().map(({ n }) => ({ n, verdict: "matters", kind: "home" })) });
const detailed = (work: { mail: { n: number }[] | { n: number } }) => ({ mail: [work.mail].flat().map(({ n }) => ({ n, verdict: "matters", kind: "home", line: "The hollyhock needs a day", doBy: null, waiting: true })) });

async function looked({ ask, jarvis, settle, set, move }: Hub): Promise<void> {
  await ask("GET /email/aloud");
  set.desk?.polled(start);
  assert.equal((await ask("POST /email/look/count")).statusCode, 202);
  await set.email?.look.settled();
  set.desk?.polled(start);
  assert.equal((await ask("POST /email/look/start")).statusCode, 202);
  await settle(() => {
    move(1);
    void jarvis((work) => (work.kind === "sort" ? sorted(work) : detailed(work)));
    return set.email?.look.view().state === "done";
  });
}

async function drafted(one: Hub): Promise<string> {
  const { ask, jarvis, settle, set } = one;
  set.desk?.polled(start);
  const { draft } = (await ask("POST /email/message/a-agent/reply", { want: "Yes to the hollyhock" })).json() as { draft: string };
  await jarvis(() => ({ text: "Yes to the hollyhock." }));
  await settle(() => set.email?.opening.replies.view(draft)?.state === "ready");
  return draft;
}

const senderIn = async ({ ask }: Hub) => ((await ask("GET /email/senders")).json() as { senders: { id: string }[] }).senders[0].id;
const archivedOne = async ({ ask }: Hub) => ((await ask("POST /email/message/a-agent2/archive")).json() as { undo: string }).undo;

const tries: Record<string, (one: Hub) => Promise<Asked>> = {
  "GET /email": async (one) => (await looked(one), one.set.email?.clear(), { route: "GET /email" }),
  "GET /email/lately": async (one) => (await one.ask("GET /email/message/a-agent"), one.set.email?.clear(), { route: "GET /email/lately" }),
  "GET /email/told": async (one) => {
    one.set.desk?.polled(start);
    await answerTo(one, "POST /email/question", { route: "POST /email/question", payload: { question: "what about the sprocket?" } });
    return { route: "GET /email/told" };
  },
  "GET /email/reminded/:id": async (one) => {
    await looked(one);
    await one.ask("POST /email/item/a-agent/remind", { at: new Date(start + dayMs).toISOString() });
    return { route: "GET /email/reminded/0a1b2c3d" };
  },
  "POST /email/look/count": async () => ({ route: "POST /email/look/count" }),
  "POST /email/look/start": async (one) => (await one.ask("POST /email/look/count"), await one.set.email?.look.settled(), one.set.desk?.polled(start), { route: "POST /email/look/start" }),
  "POST /email/look/stop": async () => ({ route: "POST /email/look/stop" }),
  "POST /email/item/:key/done": async (one) => (await looked(one), { route: "POST /email/item/a-agent/done" }),
  "POST /email/item/:key/not-important": async (one) => (await looked(one), { route: "POST /email/item/a-agent/not-important" }),
  "POST /email/item/:key/remind": async (one) => (await looked(one), { route: "POST /email/item/a-agent/remind", payload: { at: new Date(start + dayMs).toISOString() } }),
  "GET /email/aloud": async (one) => (await looked(one), one.set.email?.clear(), { route: "GET /email/aloud" }),
  "GET /email/morning": async (one) => (await looked(one), { route: "GET /email/morning" }),
  "POST /email/morning/said": async () => ({ route: "POST /email/morning/said" }),
  "POST /email/question": async (one) => (one.set.desk?.polled(start), { route: "POST /email/question", payload: { question: "what about the sprocket?" } }),
  "GET /email/message/:key": async () => ({ route: "GET /email/message/a-agent" }),
  "POST /email/message/:key/pulled": async (one) => (one.set.desk?.polled(start), { route: "POST /email/message/a-agent/pulled" }),
  "POST /email/message/:key/pictures": async () => ({ route: "POST /email/message/a-agent/pictures" }),
  "GET /email/picture/:id": async ({ ask }) => ({ route: `GET /email/picture/${((await ask("POST /email/message/a-agent/pictures")).json() as { pictures: { id: string }[] }).pictures[0].id}` }),
  "POST /email/message/:key/archive": async () => ({ route: "POST /email/message/a-agent/archive" }),
  "GET /email/senders": async (one) => (await looked(one), one.set.email?.clear(), { route: "GET /email/senders" }),
  "POST /email/senders/:id/stop": async (one) => (await looked(one), { route: `POST /email/senders/${await senderIn(one)}/stop` }),
  "POST /email/senders/:id/start": async (one) => {
    await looked(one);
    const sender = await senderIn(one);
    await one.ask(`POST /email/senders/${sender}/stop`);
    return { route: `POST /email/senders/${sender}/start` };
  },
  "POST /email/senders/:id/archive": async (one) => (await looked(one), { route: `POST /email/senders/${await senderIn(one)}/archive` }),
  "GET /email/undo": async (one) => (await archivedOne(one), one.set.email?.clear(), { route: "GET /email/undo" }),
  "POST /email/undo/:id": async (one) => ({ route: `POST /email/undo/${await archivedOne(one)}` }),
  "POST /email/message/:key/reply": async (one) => (one.set.desk?.polled(start), { route: "POST /email/message/a-agent/reply", payload: { want: "Yes to the hollyhock" } }),
  "GET /email/draft/:id": async (one) => ({ route: `GET /email/draft/${await drafted(one)}` }),
  "POST /email/draft/:id/ready": async (one) => ({ route: `POST /email/draft/${await drafted(one)}/ready`, payload: { text: "Yes to the hollyhock." } }),
  "POST /email/draft/:id/send": async (one) => {
    const draft = await drafted(one);
    const { yes } = (await one.ask(`POST /email/draft/${draft}/ready`, { text: "Yes to the hollyhock." })).json() as { yes: string };
    return { route: `POST /email/draft/${draft}/send`, payload: { yes } };
  },
  "POST /email/draft/:id/went": async (one) => {
    const draft = await drafted(one);
    const { yes } = (await one.ask(`POST /email/draft/${draft}/ready`, { text: "Yes to the hollyhock." })).json() as { yes: string };
    return { route: `POST /email/draft/${draft}/went`, payload: { yes } };
  },
  "POST /email/draft/:id/drop": async (one) => ({ route: `POST /email/draft/${await drafted(one)}/drop` }),
  "POST /email/reply": async (one) => (one.set.desk?.polled(start), { route: "POST /email/reply", payload: { who: "the letting agent", want: "Yes to the hollyhock" } }),
  "GET /email/next": async (one) => (one.set.desk?.polled(start), void one.ask("POST /email/message/a-agent/pulled"), await one.settle(() => (one.set.desk?.waiting() ?? 0) > 0), { route: "GET /email/next?lane=quick" }),
  "POST /email/work/:id": async (one) => {
    one.set.desk?.polled(start);
    void one.ask("POST /email/message/a-agent/pulled");
    await one.settle(() => (one.set.desk?.waiting() ?? 0) > 0);
    return { route: `POST /email/work/${one.set.desk?.take("quick", start)?.work}`, payload: { answer: { items: [] }, costEstimateUsd: 0.001 } };
  },
};

const shows = new Set(["GET /email", "GET /email/lately", "GET /email/told", "GET /email/reminded/:id", "GET /email/aloud", "GET /email/morning", "POST /email/question", "GET /email/message/:key", "POST /email/message/:key/pulled", "GET /email/picture/:id", "GET /email/senders", "GET /email/undo", "GET /email/draft/:id"]);
const wordless = new Set(["GET /email/reminded/:id", "GET /email/picture/:id", "GET /email/morning"]);
const afterwards = new Set(["POST /email/look/count", "POST /email/look/start"]);
const waitsForClaude = new Set(["POST /email/question", "POST /email/message/:key/pulled", "POST /email/reply"]);
const heldInMemory = new Set(["GET /email/picture/:id", "GET /email/draft/:id"]);
const sendingIt = "POST /email/draft/:id/send";
const hisOwnWords = "POST /email/draft/:id/ready";
const claudeSays = (work: { kind: string }) => (work.kind === "search" ? { words: ["sprocket"], from: null, since: null } : work.kind === "answer" ? { n: 1, say: "They'd like a day for the hollyhock." } : work.kind === "reply" ? { text: "Yes to the hollyhock." } : { items: [] });

const site = await standInSite("quillfeather.example", (asked, reply) => void reply.writeHead(200).end(asked.method === "GET" ? Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]) : ""));
after(() => site.close());

async function hubFor(t: TestContext, more: readonly StandInMail[] = []): Promise<Hub> {
  const one = await hub(site, more);
  t.after(() => one.app.close());
  return one;
}

test("every email route there is has its row here, so a new one can't be added without saying what a lockdown or a guest does to it", async (t) => {
  const one = await hubFor(t);
  assert.deepEqual([...new Set(one.routes)].sort(), Object.keys(tries).sort());
});

async function answerTo(one: Hub, name: string, { route, payload }: Asked) {
  const asking = one.ask(route, payload);
  let answered = false;
  void asking.finally(() => (answered = true));
  if (waitsForClaude.has(name)) await one.settle(() => (void one.jarvis(claudeSays), answered));
  return asking;
}

async function withNothingInTheWay(t: TestContext, name: string): Promise<boolean> {
  const one = await hubFor(t);
  const asked = await tries[name](one);
  const seen = one.gmail.seen.length;
  const got = await answerTo(one, name, asked);
  assert.ok(got.statusCode < 300, `with nothing in the way: ${got.statusCode} ${got.body.slice(0, 200)}`);
  if (shows.has(name) && !wordless.has(name) && name !== "POST /email/message/:key/pulled") assert.match(got.body, canary);
  if (afterwards.has(name)) await one.settle(() => one.gmail.seen.length > seen);
  assert.doesNotMatch(one.logged.join(""), /quillfeather|sprocket|hollyhock|a-agent/i, "the log");
  return one.gmail.seen.length > seen;
}

for (const name of Object.keys(tries))
  test(`${name}: a lockdown or a guest arriving once it's been let in, or while Gmail's asked, gets no word of an email out, sends nothing and asks nobody`, async (t) => {
    const whens = (await withNothingInTheWay(t, name)) ? (["let in", "Gmail's asked"] as const) : (["let in"] as const);
    for (const which of ["locked", "guest"] as const) {
      for (const when of whens) {
        const what = `${which} once ${when}`;
        const one = await hubFor(t);
        const asked = await tries[name](one);
        const before = site.asked.length;
        one.shutWhen(which, when);
        const got = await answerTo(one, name, asked);
        if (afterwards.has(name)) await one.settle(() => one.flags[which]);
        assert.equal(one.flags[which], true, `${what}: it did arrive`);
        if (name !== hisOwnWords) assert.doesNotMatch(got.body, canary, what);
        if (shows.has(name)) assert.ok(got.statusCode === why[which] || (heldInMemory.has(name) && got.statusCode === 404), `${what}: ${got.statusCode}`);
        assert.ok(one.gmail.outbox.length === 0 || (name === sendingIt && when === "Gmail's asked"), `${what}: something was sent`);
        assert.equal(site.asked.length, before, what);
        assert.deepEqual([one.set.desk?.take("quick", start), one.set.desk?.take("slow", start)], [null, null], what);
      }
    }
  });

test("thirty emails archived one by one in a day are all on the phone's Undo, the newest ten first, and every one comes back", async (t) => {
  const ids = Array.from({ length: 30 }, (_, n) => `day${n}`);
  const one = await hubFor(t, ids.map((id, n) => standInMail({ id, at: start - n * 60_000, from: `Firm ${n} <hello@firm${n}.example>`, subject: "Hello", text: "A note." })));
  const inbox = () => ids.filter((id) => one.gmail.labels("a", id).includes("INBOX")).length;
  for (const id of ids) {
    assert.equal((await one.ask(`POST /email/message/a-${id}/archive`)).statusCode, 200);
    one.move(20 * 60_000);
  }
  assert.equal(inbox(), 0);
  const view = (await one.ask("GET /email")).json() as { undo: { id: string }[]; undoMore: number };
  assert.deepEqual([view.undo.length, view.undoMore], [10, 20]);
  const { undo } = (await one.ask("GET /email/undo")).json() as { undo: { id: string; name: string }[] };
  assert.deepEqual([undo.length, undo[0].name, undo[29].name], [30, "Firm 29", "Firm 0"]);
  assert.deepEqual(undo.slice(0, 10).map((row) => row.id), view.undo.map((row) => row.id));
  one.move(28 * dayMs);
  for (const row of undo) assert.deepEqual((await one.ask(`POST /email/undo/${row.id}`)).json(), { count: 1 });
  assert.equal(inbox(), 30);
});
