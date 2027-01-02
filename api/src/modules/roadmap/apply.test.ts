import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import type { Notification } from "../notify/notifier.js";
import { proofLine } from "./apply-jobs.js";
import { applyFromPhone, applyGuest, applyKeyShape, applyLocked, applyOff, applyProofShape } from "./apply-routes.js";
import { applyWhys, buzzOf, createPhoneApply, quietMs, readApply, tellWithinMs } from "./apply.js";

const now = new Date("2026-12-31T12:00:00Z");
const code = "a1b2 c3d4 e5f6";
const ask = { kind: "put in", text: "Home Hub patches\nput in\n", until: "2026-12-31T13:00:00Z", about: { first: 42, last: 43, in: ["lights"], sent: ["batch-lights.zip, which says it's from the lights chat", "\u202e"], left: ["trains: clashes"], built: [], outside: ["host/a.sh"], data: 1 } };
const last = { what: "test", how: "in", at: "2026-12-31T11:59:00Z", about: { first: 42, last: 43, in: ["lights"] }, todo: ["sudo install a b"], said: ["Done"] };
const told = (more: Record<string, unknown> = {}) => JSON.stringify({ at: "2026-12-31T12:00:00Z", paired: "2026-12-30T12:00:00Z", code, doing: null, ask: null, last: null, ...more });
const proof = { client: "abc", authenticator: "def", signature: "ghi" };

test("what the server says is read piece by piece, and anything odd reads as off or as nothing asked", () => {
  const off = { able: true, paired: null, code: null, quiet: false, unfinished: false, ask: null, doing: null, last: null };
  for (const text of ["", "{", "[]", told({ paired: null }), told({ code: "none" }), told({ at: "now" }), "x".repeat(70_000)]) assert.deepEqual(readApply(text, now), off, text.slice(0, 60));
  const read = readApply(told({ ask, last }), now);
  assert.deepEqual(read.ask, { kind: "put in", text: ask.text, until: ask.until, zips: [], sent: ["batch-lights.zip, which says it's from the lights chat"], numbers: [42, 43], names: ["lights"], left: ["trains: clashes"], built: [], outside: ["host/a.sh"], data: 1 });
  assert.deepEqual(read.last, { what: "test", how: "in", at: last.at, numbers: [42, 43], names: ["lights"], todo: ["sudo install a b"], said: ["Done"] });
  for (const odd of [{ ...ask, kind: "anything" }, { ...ask, text: "\u202e" }, { ...ask, until: "later" }, { ...ask, until: "2026-12-31T11:59:59Z" }]) assert.equal(readApply(told({ ask: odd }), now).ask, null, JSON.stringify(odd));
  const doing = { what: "test", stage: "testing", line: "Step 1 of 9: the API's tests", since: "2026-12-31T11:58:00Z" };
  assert.equal(readApply(told({ doing }), now).quiet, false);
  assert.equal(readApply(told({ doing }), new Date(now.getTime() + quietMs + 1)).quiet, true, "a run that stopped saying anything is said to have gone quiet");
});

test("the phone buzzes once when the tests have passed and once when it's over, never for his own no or for an old run", () => {
  const view = (more: Record<string, unknown>) => readApply(told(more), now);
  assert.equal(buzzOf(null, view({ ask }), now)?.title, "Ready to go in");
  assert.equal(buzzOf(view({ ask }), view({ ask }), now), null);
  assert.match(buzzOf(view({ ask }), view({ last }), now)?.message ?? "", /They're in as 42 to 43, and running\. There's something to do on the server too/);
  assert.equal(buzzOf(view({ last }), view({ last }), now), null);
  assert.equal(buzzOf(null, view({ last: { ...last, how: "no" } }), now), null);
  assert.equal(buzzOf(null, view({ last }), new Date(Date.parse(last.at) + tellWithinMs + 1)), null);
  assert.equal(buzzOf(null, view({ last: { ...last, how: "stopped" } }), now)?.title, "Nothing changed");
  for (const [how, title, words] of [["out", "Patches taken out", /version before/], ["in without jarvis", "Patches are in", /as 42 to 43.*Jarvis didn't/], ["put back", "Patches didn't go in", /taken back out/], ["half", "The run stopped part way", /carry on/]] as const) {
    const buzz = buzzOf(null, view({ last: { ...last, how, todo: [] } }), now);
    assert.equal(buzz?.title, title);
    assert.match(buzz?.message ?? "", words);
  }
  assert.equal(buzzOf(null, view({ last: { ...last, how: "nothing" } }), now), null);
  assert.equal(view({ unfinished: true }).unfinished, true);
  assert.equal(buzzOf(null, view({ ask: { ...ask, kind: "take out" } }), now), null, "taking out is asked while he's looking");
});

async function served(t: TestContext, more: { locked?: boolean } = {}, settings: Record<string, string> = { CHORES: "on" }, runs: (job: string) => Record<string, unknown> = () => ({ state: "done", exit: 0 }), said = "") {
  const dir = await mkdtemp(join(tmpdir(), "apply-"));
  for (const folder of ["requests", "results", "keep"]) await mkdir(join(dir, folder));
  const made = await gadgetsApp(settings, { ...more, choresDir: dir, patchesKeep: join(dir, "keep") });
  const ran: string[] = [];
  let stopped = false;
  const runner = (async () => {
    while (!stopped) {
      for (const name of (await readdir(join(dir, "requests"))).filter((one) => one.endsWith(".job"))) {
        const id = name.slice(0, 16);
        const text = await readFile(join(dir, "requests", name), "utf8");
        ran.push(text);
        await writeFile(join(dir, "results", "phone-patches.json"), told({ at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), last }));
        await writeFile(join(dir, "results", `${id}.out`), said);
        await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job: text.split("\n")[0], startedAt: "2026-12-31T12:00:00Z", endedAt: "2026-12-31T12:00:01Z", limitSeconds: 60, ...runs(text.split("\n")[0]) }));
        await rm(join(dir, "requests", name));
      }
      await new Promise((done) => setTimeout(done, 5));
    }
  })();
  t.after(async () => {
    stopped = true;
    await runner;
    await made.app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const post = (path: string, payload?: object, who: object = { cookies: phone, headers: page }) => made.app.inject({ method: "POST", url: `/roadmap/apply/${path}`, ...who, ...(payload === undefined ? {} : { payload }) });
  return { ...made, dir, ran, post };
}

const taps = [["offer"], ["undo"], ["no"], ["pair", { key: "k".repeat(122) }], ["proof", proof]] as const;

test("only a tap in the app on the phone asks the server for anything, and the hub's, Jarvis's and the wall's tokens never do", async (t) => {
  const { app, ran, post, dir } = await served(t);
  for (const [path, payload] of taps) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { headers: { ...hub, ...page } }, { headers: { ...jarvis, ...page } }, { cookies: phone }, { cookies: phone, headers: { ...page, origin: "https://example.com" } }, { cookies: phone, headers: { ...page, "sec-fetch-site": "cross-site" } }]) {
      const refused = await post(path, payload, who);
      assert.deepEqual([refused.statusCode, refused.json()], [403, applyFromPhone], `${path} ${JSON.stringify(who).slice(0, 60)}`);
    }
    assert.equal((await post(path, payload, { headers: wall })).statusCode, 401);
  }
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/roadmap/apply", headers })).statusCode, 403);
  assert.deepEqual([ran, await readdir(join(dir, "keep"))], [[], []]);
});

test("each tap is one job for the server's runner, and a fingerprint's answer goes over as three lines and nothing else", async (t) => {
  const { app, ran, post } = await served(t);
  assert.deepEqual((await app.inject({ url: "/roadmap/apply", cookies: phone })).json(), { able: true, paired: null, code: null, quiet: false, unfinished: false, ask: null, doing: null, last: null }, "off until a phone is paired on the server");
  for (const path of ["offer", "undo", "no"]) assert.equal((await post(path)).json().last.how, "in");
  const sent = await post("proof", proof);
  assert.deepEqual([sent.statusCode, sent.headers["cache-control"]], [200, "no-store"]);
  assert.deepEqual(ran, ["patches-offer\n", "patches-undo\n", "patches-no\n", "patches-proof\nabc\ndef\nghi\n"]);
  for (const odd of [{}, { ...proof, more: "x" }, { ...proof, client: "a\nb" }, { ...proof, client: 4 }, { ...proof, signature: "" }, { ...proof, client: "a".repeat(701) }]) assert.deepEqual((await post("proof", odd)).json(), applyProofShape, JSON.stringify(odd).slice(0, 60));
  assert.equal(ran.length, 4);
  assert.ok(proofLine.test("a-b_9"));
});

test("a phone's key is left for the server to ask about, and never counts as paired by itself", async (t) => {
  const { app, post, dir, ran } = await served(t);
  const key = "k".repeat(122);
  assert.deepEqual((await post("pair", { key })).json(), { sent: true });
  assert.deepEqual(JSON.parse(await readFile(join(dir, "keep", "pair.json"), "utf8")), { key });
  assert.equal((await app.inject({ url: "/roadmap/apply", cookies: phone })).json().paired, null);
  for (const odd of [{}, { key: "short" }, { key: `${key}\n` }, { key, more: 1 }]) assert.deepEqual((await post("pair", odd)).json(), applyKeyShape);
  assert.deepEqual(ran, []);
});

test("in a lockdown, in guest mode or with dev chores off, nothing goes in or out", async (t) => {
  const locked = await served(t, { locked: true }, { CHORES: "on" });
  const off = await served(t, {}, {});
  const guest = await served(t);
  await guest.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const [path, payload] of taps) {
    assert.deepEqual((await locked.post(path, payload)).json(), applyLocked, path);
    assert.deepEqual([(await off.post(path, payload)).statusCode, (await off.post(path, payload)).json()], [404, applyOff], path);
    assert.deepEqual((await guest.post(path, payload)).json(), applyGuest, path);
  }
  assert.equal((await locked.app.inject({ url: "/roadmap/apply", cookies: phone })).statusCode, 423);
  assert.equal((await off.app.inject({ url: "/roadmap/apply", cookies: phone })).json().able, false);
  assert.deepEqual((await guest.app.inject({ url: "/roadmap/apply", cookies: phone })).json(), { guest: true });
  assert.deepEqual([locked.ran, off.ran, guest.ran], [[], [], []]);
});

test("when the server says no, the phone is told why in its words, and an older runner is named with the command that puts it right", async (t) => {
  const no = await served(t, {}, { CHORES: "on" }, () => ({ state: "done", exit: 65 }), "that question has run out, so ask again\n");
  const refused = await no.post("proof", proof);
  assert.deepEqual([refused.statusCode, refused.json()], [409, { error: "that question has run out, so ask again" }]);
  const old = await served(t, {}, { CHORES: "on" }, () => ({ state: "refused", why: "that job isn't on the runner's list" }));
  assert.deepEqual((await old.post("offer")).json(), { error: applyWhys.old });
  const broke = await served(t, {}, { CHORES: "on" }, () => ({ state: "done", exit: 1 }), "Traceback: /home/someone\n");
  assert.deepEqual((await broke.post("offer")).json(), { error: applyWhys.failed });
});

test("the hub buzzes his phone from what the server wrote, once", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apply-"));
  await mkdir(join(dir, "results"));
  const sent: Notification[] = [];
  const chores = { request: async () => Promise.reject(new Error("unused")), result: async () => null } as never;
  const made = createPhoneApply({ dir, chores, buzz: async (note) => void sent.push(note), now: () => now });
  await made.tell();
  await writeFile(join(dir, "results", "phone-patches.json"), told({ ask }));
  await made.tell();
  await made.tell();
  await writeFile(join(dir, "results", "phone-patches.json"), told({ last }));
  await made.tell();
  await made.tell();
  assert.deepEqual(sent.map((one) => one.title), ["Ready to go in", "Patches are in"]);
  assert.ok(sent.every((one) => one.click === "https://hub.home/#jarvis/inbox"));
  await rm(dir, { recursive: true });
});

test("a runner that never answers is said, not waited for for ever", async () => {
  let waited = 0;
  const made = createPhoneApply({ dir: "/nowhere", chores: { request: async (job: string) => ({ id: "0".repeat(16), job, requestedAt: "" }), result: async () => null } as never, now: () => now, wait: async () => void waited++ });
  assert.deepEqual(await made.ask("patches-offer"), { refused: applyWhys.lost, status: 409 });
  assert.ok(waited > 10 && waited < 1000);
});
