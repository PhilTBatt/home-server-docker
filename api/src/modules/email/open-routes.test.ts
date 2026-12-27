import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { after, test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { strictValidation } from "../../validation.js";
import { createOpening, openRoutes, voiceReady, type FindEmail } from "./open-routes.js";
import { openRig, rigFolder, rigNow, RigProblem, type RigMail } from "./open-stand-in.js";
import { standInSite } from "./outside-stand-in.js";
import type { AskClaude, EmailFailure, Pulled } from "./types.js";
import { createUndo } from "./undo.js";

const origin = "https://hub.home";
const own = { origin, "sec-fetch-site": "same-origin" };
const senderOf = (address: string) => createHash("sha256").update(address.toLowerCase()).digest("hex").slice(0, 16);
const shop = senderOf("hello@shop.example");
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

const open = new Set<() => Promise<void>>();
after(async () => {
  for (const close of open) await close();
});

type More = { off?: boolean; pull?: Pulled[] | { failed: EmailFailure }; find?: FindEmail };

async function made(mail: readonly RigMail[], more: More = {}) {
  const rig = openRig(mail);
  const dir = await rigFolder();
  const state = { at: rigNow, guest: false, locked: false, jarvis: true, caller: "login" as Caller };
  const asked: { kind: string }[] = [];
  const logged: string[] = [];
  const site = await standInSite("shop.example", (one, reply) => void reply.writeHead(200).end(one.method === "GET" ? jpeg : ""));
  const ask = (async (work: { kind: string }) => {
    asked.push(work);
    if (work.kind === "reply") return { answer: { text: "Yes, that's fine." } };
    const pull = more.pull ?? [];
    return Array.isArray(pull) ? { answer: { items: pull } } : pull;
  }) as unknown as AskClaude;
  const guest = () => state.guest;
  const locked = () => state.locked;
  const undo = createUndo({ box: rig.box, file: join(dir, "undo.json"), now: () => state.at });
  const opening = createOpening({ box: rig.box, ask, readers: rig.readers, undo, source: { why: () => null, tallies: () => [{ sender: shop, total: 9, unopened: 8, aMonth: 3, sample: "a-m1" }], senderOf, wroteTo: () => false }, guest, locked, jarvisThere: () => state.jarvis, find: more.find, stoppedFile: join(dir, "stopped.json"), lookup: async () => ["93.184.215.14"], request: site.request, now: () => state.at, wait: async () => undefined, log: (facts, line) => logged.push(JSON.stringify([facts, line])) });
  const app = Fastify({ ajv: { customOptions: strictValidation }, logger: { level: "info", stream: { write: (line: string) => void logged.push(line) } } });
  app.addHook("onRequest", async (request) => {
    request.caller = state.caller;
  });
  await app.register(openRoutes, { prefix: "/email", ...(more.off === true ? {} : { opening }), guest, locked, origins: [origin] });
  const get = (path: string, headers: Record<string, string> = {}) => app.inject({ method: "GET", url: `/email${path}`, headers });
  const post = (path: string, body: object = {}, headers: Record<string, string> = own) => app.inject({ method: "POST", url: `/email${path}`, payload: body, headers });
  const close = async () => {
    open.delete(close);
    await app.close();
    await site.close();
  };
  open.add(close);
  return { rig, state, asked, logged, site, opening, undo, app, get, post, close };
}

const zero = "0".repeat(16);
const reads = ["/message/a-m1", `/picture/${"0".repeat(32)}`, "/senders", "/undo", `/draft/${zero}`];
const changes: [string, object][] = [["/message/a-m1/pulled", {}], ["/message/a-m1/pictures", {}], ["/message/a-m1/archive", {}], [`/senders/${shop}/stop`, {}], [`/senders/${shop}/start`, {}], [`/senders/${shop}/archive`, {}], [`/undo/${zero}`, {}], ["/message/a-m1/reply", { want: "yes" }], [`/draft/${zero}/ready`, { text: "yes" }], [`/draft/${zero}/send`, { yes: zero }], [`/draft/${zero}/went`, { yes: zero }], [`/draft/${zero}/drop`, {}]];
const others: Caller[] = ["jarvis", "hub", "wall", "deckbuilder", "location", "board", "none"];

test("only the phone's login gets in, a change only from the hub's own page, and nothing's asked, changed or sent for anyone else", async () => {
  const { rig, state, get, post, site, asked, close } = await made([{ id: "m1", oneClick: "https://shop.example/u", pictures: [{ address: "https://shop.example/a", alt: "" }] }]);
  for (const caller of others) {
    state.caller = caller;
    for (const path of reads) assert.equal((await get(path)).statusCode, 403, `${caller} ${path}`);
    for (const [path, body] of changes) assert.equal((await post(path, body)).statusCode, 403, `${caller} ${path}`);
    if (caller !== "jarvis") assert.equal((await post("/reply", { who: "shop", want: "yes" })).statusCode, 403, caller);
  }
  state.caller = "login";
  assert.equal((await post("/reply", { who: "shop", want: "yes" })).statusCode, 403);
  for (const headers of [{}, { origin: "https://evil.example" }, { origin, "sec-fetch-site": "cross-site" }] as Record<string, string>[]) for (const [path, body] of changes) assert.equal((await post(path, body, headers)).statusCode, 403, path);
  for (const path of reads) assert.equal((await get(path, { "sec-fetch-site": "cross-site" })).statusCode, 403, path);
  assert.deepEqual([rig.calls.length, rig.sent.length, site.asked.length, asked.length], [0, 0, 0, 0]);
  await close();
});

test("switched off it's a 404, locked a 423 and with a guest a 409, and nothing's asked", async () => {
  const off = await made([{ id: "m1" }], { off: true });
  const on = await made([{ id: "m1" }]);
  for (const [path, body] of [...changes, ["/reply", { who: "a", want: "b" }] as [string, object]]) assert.equal((await off.post(path, body)).statusCode, 404, path);
  for (const path of reads) assert.equal((await off.get(path)).statusCode, 404, path);
  for (const [why, code] of [["locked", 423], ["guest", 409]] as const) {
    on.state[why] = true;
    on.state.caller = "login";
    for (const [path, body] of changes) assert.equal((await on.post(path, body)).statusCode, code, path);
    for (const path of reads) assert.equal((await on.get(path)).statusCode, code, path);
    on.state.caller = "jarvis";
    assert.equal((await on.post("/reply", { who: "a", want: "b" })).statusCode, code);
    on.state[why] = false;
  }
  assert.equal(on.rig.calls.length, 0);
  await off.close();
  await on.close();
});

test("an email read as the hub locks isn't shown", async () => {
  const { rig, state, get, close, opening } = await made([{ id: "m1", text: "quince" }]);
  const label = rig.box.label;
  rig.box.label = async (...given) => {
    state.locked = true;
    await label(...given);
  };
  const reply = await get("/message/a-m1");
  assert.equal(reply.statusCode, 423);
  assert.doesNotMatch(reply.body, /quince/);
  opening.tidy();
  assert.equal(opening.opened.held().mails, 0);
  await close();
});

test("opening, archiving and undoing through the routes, with nothing kept by the phone's cache", async () => {
  const { rig, get, post, close, opening } = await made([{ id: "m1", threadId: "t1", replyTo: "x@elsewhere.example" }]);
  const shown = await get("/message/a-m1");
  assert.equal(shown.statusCode, 200);
  assert.equal(shown.headers["cache-control"], "no-store");
  const view = shown.json() as Record<string, unknown>;
  assert.deepEqual([view.from, view.address, view.inbox, view.replyTo, view.replyNote], ["Corner Shop", "hello@shop.example", true, "x@elsewhere.example", "It came from shop.example, but a reply goes to elsewhere.example"]);
  const archived = await post("/message/a-m1/archive");
  const { ok, undo } = archived.json() as { ok: boolean; undo: string };
  assert.equal(ok, true);
  assert.ok(!rig.labels("a-m1").includes("INBOX"));
  assert.equal(((await get("/message/a-m1")).json() as Record<string, unknown>).inbox, false);
  assert.deepEqual((await post("/message/a-m1/archive")).json(), { ok: true, undo: null });
  assert.deepEqual((await opening.undoRows(new AbortController().signal)).rows.map((one) => [one.id, one.what, one.name, one.count]), [[undo, "archived", "Corner Shop", 1]]);
  assert.deepEqual((await post(`/undo/${undo}`)).json(), { count: 1 });
  assert.ok(rig.labels("a-m1").includes("INBOX"));
  assert.equal(((await get("/message/a-m1")).json() as Record<string, unknown>).inbox, true, "opened again once it's put back, it has Archive again");
  assert.equal((await post(`/undo/${undo}`)).statusCode, 404);
  for (const path of ["/message/a-gone", "/message/nonsense", "/message/a-..%2Fx", `/draft/${zero}`, `/picture/${"0".repeat(32)}`]) assert.equal((await get(path)).statusCode, 404, path);
  await close();
});

test("dates and codes: Claude's answer is held to the email's own words, asked for once, and a security message isn't sent at all", async () => {
  const pulled = (more: Partial<Pulled>): Pulled => ({ what: "booking", title: "Dentist", date: "2027-01-14", time: "09:30", until: null, place: null, amount: null, code: null, ...more });
  const text = "See you on 14 January at 9.30am. Collection code KX42.";
  const all = await made([{ id: "m1", text }, { id: "m2", secret: true }], { pull: [pulled({ code: "KX42" }), pulled({ code: "KX43" }), pulled({ date: "2027-01-15" })] });
  const first = (await all.post("/message/a-m1/pulled")).json() as { items: { code: string; remind: string; calendar: string }[] };
  assert.deepEqual(first.items.map((one) => [one.code, one.remind]), [["KX42", "2027-01-14T07:30:00.000Z"]]);
  assert.match(first.items[0].calendar, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  assert.deepEqual((await all.post("/message/a-m1/pulled")).json(), first);
  assert.equal(all.asked.length, 1);
  assert.equal((await all.post("/message/a-m2/pulled")).statusCode, 409);
  assert.equal(all.asked.length, 1);
  all.state.at += 11 * 60_000;
  all.state.jarvis = false;
  assert.equal((await all.post("/message/a-m1/pulled")).statusCode, 409);
  assert.equal(all.asked.length, 1);
  await all.close();
  for (const [failed, code] of [["too-slow", 502], ["bad-answer", 502], ["no-jarvis", 409], ["day", 409], ["locked", 423]] as const) {
    const one = await made([{ id: "m1" }], { pull: { failed } });
    assert.equal((await one.post("/message/a-m1/pulled")).statusCode, code, failed);
    await one.close();
  }
});

test("a booking over several days keeps its end in the calendar link, and the phone gets only a time as an end", async () => {
  const { post, close } = await made([{ id: "m1", text: "From 14 January 2027 to 17 January 2027" }], { pull: [{ what: "booking", title: "Hotel", date: "2027-01-14", time: null, until: "2027-01-17", place: null, amount: null, code: null }] });
  const { items } = (await post("/message/a-m1/pulled")).json() as { items: { until: null; calendar: string }[] };
  assert.equal(items[0].until, null);
  assert.match(items[0].calendar, /dates=20270114%2F20270118/);
  await close();
});

test("pictures are fetched only when he presses, and come from the hub as plain pictures", async () => {
  const { get, post, site, close } = await made([{ id: "m1", pictures: [{ address: "https://shop.example/a.svg", alt: "a hat" }] }]);
  await get("/message/a-m1");
  assert.equal(site.asked.length, 0);
  const { pictures } = (await post("/message/a-m1/pictures")).json() as { pictures: { id: string; alt: string }[] };
  assert.equal(pictures[0].alt, "a hat");
  const reply = await get(`/picture/${pictures[0].id}`, { "sec-fetch-site": "same-origin" });
  assert.deepEqual([reply.statusCode, reply.headers["content-type"], reply.headers["x-content-type-options"], reply.headers["cache-control"], reply.headers["content-security-policy"]], [200, "image/jpeg", "nosniff", "no-store", "default-src 'none'; sandbox"]);
  assert.deepEqual(reply.rawPayload, jpeg);
  await close();
});

test("every undo inside 30 days is there to ask for, newest first, each sender's name asked for once", async () => {
  const mail = Array.from({ length: 14 }, (_, i): RigMail => ({ id: `m${i}`, name: i < 12 ? "Corner Shop" : "Hill Garage", address: i < 12 ? "hello@shop.example" : "service@garage.example" }));
  const { get, post, state, rig, opening, close } = await made(mail);
  for (const one of mail) {
    state.at += 60_000;
    await post(`/message/a-${one.id}/archive`);
  }
  const short = await opening.undoRows(new AbortController().signal, 10);
  assert.deepEqual([short.rows.length, short.more], [10, 4]);
  opening.opened.clear();
  const before = rig.count("head");
  const { undo } = (await get("/undo")).json() as { undo: { name: string; count: number }[] };
  assert.deepEqual([undo.length, undo[0].name, undo[13].name], [14, "Hill Garage", "Corner Shop"]);
  assert.equal(rig.count("head") - before, 2);
  await close();
});

test("stopping, starting and archiving a sender through the routes", async () => {
  const { get, post, site, rig, close } = await made([{ id: "m1", oneClick: "https://shop.example/u?1" }]);
  assert.equal((await post(`/senders/${shop}/stop`, { confirm: "yes" })).statusCode, 400);
  const stopped = (await post(`/senders/${shop}/stop`)).json() as { how: string; why: null; undo: string };
  assert.deepEqual([stopped.how, stopped.why, site.asked[0].body], ["asked", null, "List-Unsubscribe=One-Click"]);
  assert.equal(((await get("/senders")).json() as { stopped: unknown[] }).stopped.length, 1);
  assert.deepEqual((await post(`/senders/${shop}/start`)).json(), { ok: true });
  assert.equal((await post(`/senders/${shop}/start`)).statusCode, 404);
  const archived = (await post(`/senders/${shop}/archive`)).json() as { count: number };
  assert.equal(archived.count, 1);
  assert.ok(!rig.labels("a-m1").includes("INBOX"));
  assert.deepEqual((await post(`/senders/${shop}/archive`)).json(), { count: 0, undo: null });
  assert.equal((await post(`/senders/${zero}/archive`)).statusCode, 404);
  await close();
});

test("a reply goes from what he wants, to words he can change, to the exact message, to sent, once", async () => {
  const { get, post, rig, close, opening } = await made([{ id: "m1" }]);
  const begun = await post("/message/a-m1/reply", { want: "yes" });
  assert.equal(begun.statusCode, 202);
  const { draft } = begun.json() as { draft: string };
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual((await get(`/draft/${draft}`)).json(), { id: draft, key: "a-m1", state: "ready", why: null, to: "hello@shop.example", toNote: null, subject: "Re: Hello", text: "Yes, that's fine.", notes: [] });
  assert.equal(opening.drafts().length, 1);
  assert.equal((await post(`/draft/${draft}/send`, { yes: zero })).statusCode, 409);
  assert.equal((await post(`/draft/${draft}/send`, {})).statusCode, 400);
  assert.equal((await post(`/draft/${draft}/ready`, { text: "" })).statusCode, 400);
  assert.equal((await post(`/draft/${draft}/ready`, { text: "Hi", to: "thief@evil.example" })).statusCode, 400);
  const ready = (await post(`/draft/${draft}/ready`, { text: "Yes. Thanks" })).json() as { yes: string };
  assert.deepEqual({ ...ready, yes: "" }, { yes: "", account: "me@home.example", to: "hello@shop.example", subject: "Re: Hello", text: "Yes. Thanks" });
  assert.equal(rig.sent.length, 0);
  assert.deepEqual((await post(`/draft/${draft}/went`, { yes: ready.yes })).json(), { went: "no" });
  assert.equal(rig.sent.length, 0);
  assert.equal((await post(`/draft/${draft}/went`, { yes: "yes" })).statusCode, 400);
  assert.deepEqual((await post(`/draft/${draft}/send`, { yes: ready.yes })).json(), { sent: true });
  assert.deepEqual((await post(`/draft/${draft}/send`, { yes: ready.yes })).json(), { sent: true });
  assert.equal(rig.sent.length, 1);
  assert.equal((await get(`/draft/${draft}`)).statusCode, 404);
  assert.deepEqual((await post(`/draft/${draft}/went`, { yes: ready.yes })).json(), { went: "yes" });
  const again = await post(`/draft/${draft}/ready`, { text: "Yes. Thanks" });
  assert.deepEqual([again.statusCode, again.json().error], [409, "That reply's been sent: it's in Sent"]);
  await close();
});

test("when an earlier version turns out to have gone, the phone is told that one went and this one isn't in Sent", async () => {
  const { post, opening, close } = await made([{ id: "m1" }]);
  opening.replies.send = async () => "older";
  const older = await post(`/draft/${zero}/send`, { yes: zero });
  assert.deepEqual([older.statusCode, older.json()], [409, { error: "The version you sent before this one went: it's in Sent. This one isn't there, so press Check it again if you still want to send it" }]);
  await close();
});

test("by voice he can have one written, and Jarvis can go no further with it", async () => {
  const { post, get, state, rig, opening, close } = await made([{ id: "m1", subject: "quince" }], { find: async (who) => (who === "the shop" ? { key: "a-m1" } : { say: "I can't find one from them." }) });
  state.caller = "jarvis";
  assert.deepEqual((await post("/reply", { who: "the shop", want: "yes please" }, {})).json(), { say: voiceReady });
  assert.deepEqual((await post("/reply", { who: "nobody", want: "yes please" }, {})).json(), { say: "I can't find one from them." });
  for (const body of [{ who: "the shop" }, { who: "", want: "x" }, { who: "a\nb", want: "x" }, { who: "x".repeat(81), want: "x" }, { who: "a", want: "b", to: "c" }]) assert.equal((await post("/reply", body, {})).statusCode, 400);
  await new Promise((resolve) => setTimeout(resolve, 10));
  const [draft] = opening.drafts();
  const ready = opening.replies.ready(draft.id, "Yes");
  assert.ok(typeof ready === "object");
  for (const path of [`/draft/${draft.id}`]) assert.equal((await get(path)).statusCode, 403);
  for (const [path, body] of [[`/draft/${draft.id}/ready`, { text: "Yes" }], [`/draft/${draft.id}/send`, { yes: ready.yes }]] as const) for (const headers of [{}, own]) assert.equal((await post(path, body, headers)).statusCode, 403);
  assert.equal(rig.sent.length, 0);
  state.jarvis = false;
  assert.match(((await post("/reply", { who: "the shop", want: "yes" }, {})).json() as { say: string }).say, /^Jarvis isn't running/);
  await close();
});

test("Google's trouble is a 502 in plain words, and the logs hold no id, name, address or word from an email", async () => {
  const { rig, get, post, logged, close } = await made([{ id: "zq17", name: "Zebedee", address: "zebedee@quince.example", subject: "Marrow", text: "Parsnip" }]);
  rig.fail("whole", () => new RigProblem(503, true));
  const failed = await get("/message/a-zq17");
  assert.deepEqual([failed.statusCode, failed.json()], [502, { error: "Gmail answered 503" }]);
  rig.fail("whole", () => new Error("Zebedee broke it"));
  const odd = await get("/message/a-zq17");
  assert.equal(odd.statusCode, 500);
  assert.doesNotMatch(odd.body, /zebedee/i);
  await get("/message/a-zq17");
  await post("/message/a-zq17/archive");
  await post("/message/a-zq17/reply", { want: "Turnip" });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(logged.length > 0);
  assert.doesNotMatch(logged.join("\n"), /zebedee|quince|marrow|parsnip|turnip|zq17/i);
  await close();
});

test("Forget clears the undos, the stopped senders and everything in memory", async () => {
  const { opening, post, undo, close } = await made([{ id: "m1", oneClick: "https://shop.example/u" }]);
  await post(`/senders/${shop}/stop`);
  await post("/message/a-m1/archive");
  await post("/message/a-m1/reply", { want: "yes" });
  assert.equal((await undo.list()).length, 2);
  await opening.forget();
  assert.deepEqual([(await undo.list()).length, (await opening.senders.kept()).items, opening.drafts().length, opening.opened.held().mails], [0, 0, 0, 0]);
  await close();
});
