import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { readConfig } from "../../config.js";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { hubSettings } from "../settings/registry.js";
import { notSwitches } from "../settings/check.js";
import { createIdeasDesk, forModel, ideasKeptMs, ideasWaitMs, ideasWorkMs, mostNodes, readChange, readTakes, readThing, takesEach } from "./ideas.js";
import { answerShape, changeShape, designMovedOn, ideasBusy, ideasDayFull, ideasForJarvis, ideasFromPhone, ideasGuest, ideasLocked, ideasOff, ideasRoutes, noSuchTake, notAPhoto, photoFromPhone, photoOff, noSuchWork, takesShape, thingShape, workNotOpen } from "./ideas-routes.js";
import { emptyDesign, type Design } from "./model.js";
import { forgeStore } from "./privacy.js";
import { createForgeStore, forgeFileBad } from "./store.js";

const start = Date.parse("2026-12-24T12:00:00.000Z");
const origin = "https://hub.example.test";
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };

function block(name: string, thick = 4): Design {
  return { ...emptyDesign(), sizes: [{ name: "thick", value: thick }], parts: [{ id: "arm", name, colour: "blue", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [40, 12, "thick"] }, does: "Example private words" }] };
}

function takes(tag = ""): { takes: { name: string; why: string; design: Design }[] } {
  return { takes: [1, 2, 3, 4].map((n) => ({ name: `Example take ${n}${tag}`, why: `Example reason ${n}`, design: { ...block(`Example arm ${n}`, n), does: undefined, note: "Example note Claude wrote", sure: "known" } as unknown as Design })) };
}

async function build(options: { on?: boolean; photoOn?: boolean; most?: number; lines?: string[] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "forge-ideas-"));
  const clock = { at: start };
  const shut = { guest: false, locked: false };
  const store = createForgeStore({ file: join(dir, "forge.json") });
  const desk = createIdeasDesk({ most: options.most ?? 20, file: join(dir, "forge-ideas.json") });
  const app = Fastify(options.lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.lines?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "login"));
  await app.register(ideasRoutes, { prefix: "/forge/ideas", desk, store, on: options.on ?? true, photoOn: options.photoOn ?? false, origins: [origin], guest: () => shut.guest, locked: () => shut.locked, now: () => clock.at, waitMs: 20 });
  const as = (caller: Caller, method: "GET" | "POST" | "DELETE", url: string, payload?: unknown, from: string | null = origin) =>
    app.inject({ method, url, headers: { "x-test-caller": caller, ...(from === null ? {} : { origin: from, "sec-fetch-site": "same-origin" }) }, ...(payload === undefined ? {} : { payload: payload as object }) });
  const photo = (payload: Buffer, more: { caller?: Caller; from?: string | null; yes?: string | null; type?: string } = {}) =>
    app.inject({ method: "POST", url: "/forge/ideas/photo", payload, headers: { "x-test-caller": more.caller ?? "login", "content-type": more.type ?? "image/jpeg", ...(more.yes === null ? {} : { "photo-yes": more.yes ?? "this-photo" }), ...(more.from === null ? {} : { origin: more.from ?? origin, "sec-fetch-site": "same-origin" }) } });
  return { app, as, clock, shut, store, desk, dir, photo };
}

test("FORGE_IDEAS is off unless on, needs logins and Jarvis's own token, and its daily cap is a setting that isn't a switch", () => {
  const on = { ...fewest, LOGIN_SESSIONS: "on", FORGE_IDEAS: "on" };
  assert.equal(readConfig(fewest).forgeIdeas, undefined);
  assert.deepEqual(readConfig(on).forgeIdeas, { on: true, most: 20 });
  assert.deepEqual(readConfig({ ...on, FORGE_IDEAS_A_DAY: "5" }).forgeIdeas, { on: true, most: 5 });
  for (const bad of ["0", "201", "five", "1.5"]) assert.throws(() => readConfig({ ...on, FORGE_IDEAS_A_DAY: bad }), /FORGE_IDEAS_A_DAY/);
  assert.throws(() => readConfig({ ...fewest, FORGE_IDEAS: "on", JARVIS_API_TOKEN: "" }), /FORGE_IDEAS \(on needs LOGIN_SESSIONS=on and Jarvis's own token/);
  assert.throws(() => readConfig({ ...on, FORGE_IDEAS: "yes" }), /FORGE_IDEAS/);
  assert.equal(hubSettings.find((entry) => entry.key === "FORGE_IDEAS")?.phone, "desk");
  assert.ok(notSwitches.includes("FORGE_IDEAS_A_DAY"));
});

test("with the saved designs' file damaged a change is refused because they can't be read, not because the design's gone, and none of the day's asks goes on it", async () => {
  const { as, desk, dir } = await build();
  await writeFile(join(dir, "forge.json"), "{ not json");
  const reply = await as("login", "POST", "/forge/ideas/change", { id: "00000001", rev: 1, request: "Example change" });
  assert.deepEqual([reply.statusCode, reply.json(), (await desk.view(start)).work], [409, forgeFileBad, null]);
});

test("switched off, every ideas route is a 404 and nothing is held", async () => {
  const { as, desk } = await build({ on: false });
  for (const [caller, method, url, body] of [["login", "GET", "/forge/ideas", undefined], ["login", "GET", "/forge/ideas/tree", undefined], ["login", "DELETE", "/forge/ideas/tree", undefined], ["login", "DELETE", `/forge/ideas/done/${"a".repeat(16)}`, undefined], ["login", "POST", "/forge/ideas/takes", { request: "Example hook", from: null }], ["login", "POST", "/forge/ideas/change", { id: "00000001", rev: 1, request: "Example" }], ["login", "POST", "/forge/ideas/thing", { request: "Example lock" }], ["jarvis", "GET", "/forge/ideas/next", undefined], ["jarvis", "POST", `/forge/ideas/${"a".repeat(16)}/answer`, { failed: "too-slow" }]] as const) {
    const reply = await as(caller, method, url, body);
    assert.deepEqual([reply.statusCode, reply.json()], [404, ideasOff], `${method} ${url}`);
  }
  assert.equal((await desk.view(start)).work, null);
});

test("only the phone's login from the hub's own page asks, only Jarvis takes and answers, and guest mode or a lockdown asks nothing", async () => {
  const { as, shut } = await build();
  const ask = { request: "Example hook for a coat", from: null };
  for (const caller of ["hub", "jarvis", "wall", "none"] as const) {
    assert.deepEqual([(await as(caller, "POST", "/forge/ideas/takes", ask)).statusCode, (await as(caller, "GET", "/forge/ideas")).json()], [403, ideasFromPhone], caller);
    assert.equal((await as(caller, "POST", "/forge/ideas/thing", { request: "Example lock" })).statusCode, 403);
    assert.equal((await as(caller, "POST", "/forge/ideas/change", { id: "00000001", rev: 1, request: "Example" })).statusCode, 403);
    assert.equal((await as(caller, "DELETE", "/forge/ideas/tree")).statusCode, 403);
  }
  assert.deepEqual((await as("login", "POST", "/forge/ideas/takes", ask, "https://elsewhere.example.test")).json(), ideasFromPhone);
  assert.deepEqual((await as("login", "POST", "/forge/ideas/takes", ask, null)).json(), ideasFromPhone);
  for (const caller of ["login", "hub", "wall", "none"] as const) {
    assert.deepEqual((await as(caller, "GET", "/forge/ideas/next")).json(), ideasForJarvis, caller);
    assert.deepEqual((await as(caller, "POST", `/forge/ideas/${"a".repeat(16)}/answer`, { failed: "too-slow" })).json(), ideasForJarvis, caller);
  }
  shut.guest = true;
  assert.deepEqual([(await as("login", "POST", "/forge/ideas/takes", ask)).statusCode, (await as("login", "POST", "/forge/ideas/takes", ask)).json()], [409, ideasGuest]);
  shut.guest = false;
  shut.locked = true;
  assert.deepEqual((await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).json(), ideasLocked);
  for (const bad of [{}, { request: "", from: null }, { request: "x".repeat(401), from: null }, { request: "Example", from: "n0" }, { request: "Example", from: null, more: 1 }, { request: 4, from: null }]) {
    shut.locked = false;
    assert.deepEqual([(await as("login", "POST", "/forge/ideas/takes", bad)).statusCode, (await as("login", "POST", "/forge/ideas/takes", bad)).json()], [400, takesShape], JSON.stringify(bad));
  }
  assert.deepEqual((await as("login", "POST", "/forge/ideas/thing", { request: "" })).json(), thingShape);
  assert.deepEqual((await as("login", "POST", "/forge/ideas/change", { id: "nope", rev: 1, request: "Example" })).json(), changeShape);
});

test("four takes come back as data through the strict reader, join a tree, and the next four grow from the one picked", async () => {
  const lines: string[] = [];
  const { as, clock, dir } = await build({ lines });
  const first = await as("login", "POST", "/forge/ideas/takes", { request: "Example hook for a coat", from: null });
  assert.equal(first.statusCode, 202);
  assert.deepEqual((await as("login", "POST", "/forge/ideas/takes", { request: "Example other", from: null })).json(), ideasBusy);
  const work = first.json().work as string;
  const next = await as("jarvis", "GET", "/forge/ideas/next");
  assert.deepEqual(next.json(), { work, kind: "takes", request: "Example hook for a coat", nudge: "", design: null, photo: null });
  assert.equal((await as("jarvis", "GET", "/forge/ideas/next")).statusCode, 204);
  assert.deepEqual((await as("login", "GET", "/forge/ideas")).json().work, { id: work, kind: "takes", state: "working" });
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${work}/answer`, { nonsense: 1 })).json(), answerShape);
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${"b".repeat(16)}/answer`, { answer: takes() })).json(), noSuchWork);
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${work}/answer`, { answer: takes() })).json(), { done: true, kept: true });
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${work}/answer`, { answer: takes() })).json(), noSuchWork);
  const view = (await as("login", "GET", "/forge/ideas")).json();
  assert.deepEqual([view.work, view.done, view.tree, view.today], [null, { id: work, kind: "takes", nodes: ["n1", "n2", "n3", "n4"] }, { request: "Example hook for a coat", nodes: 4 }, 1]);
  const tree = (await as("login", "GET", "/forge/ideas/tree")).json().tree;
  assert.deepEqual(tree.nodes.map((node: { id: string; parent: string | null; name: string; why: string }) => [node.id, node.parent, node.name, node.why]), [1, 2, 3, 4].map((n) => [`n${n}`, null, `Example take ${n}`, `Example reason ${n}`]));
  assert.deepEqual([tree.nodes[0].design.note, tree.nodes[0].design.sure, tree.nodes[0].design.parts[0].does], ["", "mine", "Example private words"]);
  assert.deepEqual((await as("login", "POST", "/forge/ideas/takes", { request: "", from: "n9" })).json(), noSuchTake);
  clock.at += 1000;
  const grow = await as("login", "POST", "/forge/ideas/takes", { request: "Example thicker", from: "n2" });
  const grown = (await as("jarvis", "GET", "/forge/ideas/next")).json();
  assert.deepEqual([grown.kind, grown.request, grown.nudge, grown.design.parts[0].name, grown.design.sizes], ["takes", "Example hook for a coat", "Example thicker", "Example arm 2", [{ name: "thick", value: 2 }]]);
  await as("jarvis", "POST", `/forge/ideas/${grow.json().work}/answer`, { answer: takes(" b") });
  const after = (await as("login", "GET", "/forge/ideas/tree")).json().tree;
  assert.deepEqual(after.nodes.slice(4).map((node: { id: string; parent: string }) => [node.id, node.parent]), [["n5", "n2"], ["n6", "n2"], ["n7", "n2"], ["n8", "n2"]]);
  assert.equal(JSON.parse(await readFile(join(dir, "forge-ideas.json"), "utf8")).nodes.length, 8);
  assert.ok(!lines.some((line) => /Example/.test(line)), "nothing asked or answered is in the log");
  assert.equal((await as("login", "DELETE", "/forge/ideas/tree")).statusCode, 200);
  assert.equal((await as("login", "GET", "/forge/ideas/tree")).json().tree, null);
});

test("an answer the strict reader refuses is thrown away whole, with the reason, and a failure word ends the work", async () => {
  const { as } = await build();
  const good = takes();
  const bads: unknown[] = [{ takes: good.takes.slice(0, 3) }, { takes: [...good.takes.slice(0, 3), { ...good.takes[3], design: { ...good.takes[3]?.design, code: "alert(1)" } }] }, { takes: [...good.takes.slice(0, 3), { ...good.takes[3], design: { ...emptyDesign() } }] }, { takes: [...good.takes.slice(0, 3), { ...good.takes[3], run: "x" }] }, "takes"];
  for (const bad of bads) {
    assert.ok("problem" in readTakes(bad));
    const asked = await as("login", "POST", "/forge/ideas/takes", { request: "Example hook", from: null });
    await as("jarvis", "GET", "/forge/ideas/next");
    const answered = (await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { answer: bad })).json();
    assert.deepEqual([answered.done, answered.kept], [true, false]);
    const view = (await as("login", "GET", "/forge/ideas")).json();
    assert.deepEqual([view.work, view.done, view.tree, view.failed.why], [null, null, null, "bad-answer"]);
    assert.doesNotMatch(view.failed.says, /[{}]|Send |A take /, "said in words for a person, never the shape Jarvis was asked for");
  }
  const asked = await as("login", "POST", "/forge/ideas/takes", { request: "Example hook", from: null });
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { failed: "claude-failed" })).json(), workNotOpen);
  await as("jarvis", "GET", "/forge/ideas/next");
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { failed: "sulking" })).json(), answerShape);
  assert.deepEqual((await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { failed: "claude-failed" })).json(), { done: true, kept: false });
  assert.equal((await as("login", "GET", "/forge/ideas")).json().failed.why, "claude-failed");
});

test("a change is asked of the saved design at the rev the phone has, comes back as checked ops, and can't write words", async () => {
  const { as, store } = await build();
  const saved = await store.add("Example bracket", block("Example arm"), "phone", new Date(start));
  assert.deepEqual((await as("login", "POST", "/forge/ideas/change", { id: saved.id, rev: 7, request: "Make that 5 mm thicker" })).json(), designMovedOn);
  const asked = await as("login", "POST", "/forge/ideas/change", { id: saved.id, rev: 1, request: "Make that 5 mm thicker" });
  const next = (await as("jarvis", "GET", "/forge/ideas/next")).json();
  assert.deepEqual([next.kind, next.request, next.design.parts[0].does, next.design.sizes], ["change", "Make that 5 mm thicker", "", [{ name: "thick", value: 4 }]]);
  await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { answer: { ops: [{ op: "size", name: "thick", value: 9 }] } });
  const done = (await as("login", "GET", "/forge/ideas")).json().done;
  assert.deepEqual([done.kind, done.id, done.design, done.rev, done.ops, done.words.length], ["change", asked.json().work, saved.id, 1, [{ op: "size", name: "thick", value: 9 }], 1]);
  assert.equal((await store.get(saved.id))?.rev, 1, "the phone applies it, so Undo is the phone's");
  assert.equal((await as("jarvis", "DELETE", `/forge/ideas/done/${done.id}`)).statusCode, 403);
  assert.deepEqual((await as("login", "DELETE", `/forge/ideas/done/${"c".repeat(16)}`)).json(), { landed: false });
  assert.deepEqual((await as("login", "DELETE", `/forge/ideas/done/${done.id}`)).json(), { landed: true });
  assert.equal((await as("login", "GET", "/forge/ideas")).json().done, null, "once the phone has it, it isn't handed out again");
  for (const bad of [{ ops: [{ op: "size", name: "thick", value: -1 }] }, { ops: [{ op: "remove", id: "nothing" }] }, { ops: [{ op: "does", id: "arm", does: "Example words" }] }, { ops: [{ op: "note", note: "Example", sure: "mine" }] }, { ops: [] }, { ops: [{ op: "size", name: "thick", value: 9 }], says: "x" }]) assert.ok("problem" in readChange(bad, saved.design), JSON.stringify(bad));
});

test("a model of a real thing must say how sure it is and what's left out", async () => {
  const { as } = await build();
  const asked = await as("login", "POST", "/forge/ideas/thing", { request: "Example pin tumbler lock" });
  const next = (await as("jarvis", "GET", "/forge/ideas/next")).json();
  assert.deepEqual([next.kind, next.request, next.design], ["thing", "Example pin tumbler lock", null]);
  const design = { ...block("Example plug"), note: "Example: one pin where a real one has five.", sure: "guess" };
  for (const bad of [{ name: "Example lock", design: { ...design, sure: "mine" } }, { name: "Example lock", design: { ...design, note: "" } }, { name: "Example lock", design: { ...design, parts: [] } }, { design }]) assert.ok("problem" in readThing(bad));
  await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { answer: { name: "Example lock", design } });
  const done = (await as("login", "GET", "/forge/ideas")).json().done;
  assert.deepEqual([done.kind, done.name, done.design.sure, done.design.note], ["thing", "Example lock", "guess", "Example: one pin where a real one has five."]);
});

test("the day's asks start again at midnight on Phil's clock, summer and winter", async () => {
  for (const [last, next] of [["2026-07-10T22:59:00.000Z", "2026-07-10T23:01:00.000Z"], ["2026-12-10T23:59:00.000Z", "2026-12-11T00:01:00.000Z"]] as const) {
    const { as, clock } = await build({ most: 1 });
    const today = async () => (await as("login", "GET", "/forge/ideas")).json().today;
    clock.at = Date.parse(last) - ideasWaitMs;
    assert.equal((await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).statusCode, 202);
    clock.at = Date.parse(last);
    assert.deepEqual([await today(), (await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).statusCode], [1, 429], last);
    clock.at = Date.parse(next);
    assert.deepEqual([await today(), (await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).statusCode], [0, 202], next);
  }
});

test("the daily cap counts every ask, waiting work ends when Jarvis never comes or is too slow, and guest mode drops it unsent", async () => {
  const { as, clock, shut, desk } = await build({ most: 2 });
  const one = await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" });
  clock.at += ideasWaitMs;
  assert.equal((await as("login", "GET", "/forge/ideas")).json().failed.why, "no-jarvis");
  await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" });
  await as("jarvis", "GET", "/forge/ideas/next");
  clock.at += ideasWorkMs;
  assert.equal((await as("login", "GET", "/forge/ideas")).json().failed.why, "too-slow");
  assert.deepEqual([(await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).statusCode, (await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" })).json()], [429, ideasDayFull(2)]);
  clock.at += 24 * 60 * 60 * 1000;
  await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" });
  shut.guest = true;
  assert.equal((await as("jarvis", "GET", "/forge/ideas/next")).statusCode, 204);
  const view = (await as("login", "GET", "/forge/ideas")).json();
  assert.deepEqual([view.work, view.failed.why, view.jarvis], [null, "guest", true]);
  clock.at += ideasKeptMs;
  assert.equal((await desk.view(clock.at)).failed, null);
  assert.equal(typeof one.json().work, "string");
});

test("the tree is full at its cap, forModel blanks the words, and forgetting designs forgets the tree", async () => {
  const { as, desk, store, dir } = await build({ most: 200 });
  for (let round = 0; round < mostNodes / takesEach; round += 1) {
    const asked = await as("login", "POST", "/forge/ideas/takes", round === 0 ? { request: "Example hook", from: null } : { request: "", from: "n1" });
    assert.equal(asked.statusCode, 202, `round ${round}`);
    await as("jarvis", "GET", "/forge/ideas/next");
    await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { answer: takes() });
  }
  assert.equal((await desk.tree())?.nodes.length, mostNodes);
  assert.equal((await as("login", "POST", "/forge/ideas/takes", { request: "", from: "n1" })).statusCode, 409);
  assert.deepEqual([forModel(block("Example arm")).parts[0]?.does, forModel({ ...block("Example arm"), note: "Example" }).note], ["", ""]);
  const personal = forgeStore(store, join(dir, "forge.json"), desk, join(dir, "forge-ideas.json"));
  assert.match(personal.holds, /tree of ideas/);
  await as("login", "POST", "/forge/ideas/thing", { request: "Example lock" });
  await personal.forget?.(new Date(start));
  assert.equal(await desk.tree(), null);
  assert.deepEqual([(await desk.view(start)).work, (await desk.view(start)).done], [null, null], "a waiting request is forgotten too");
});

test("a damaged ideas file is put to one side and the phone is told, a cleared one isn't damage, and forgetting takes both away", async () => {
  const { as, desk, store, dir } = await build();
  const file = join(dir, "forge-ideas.json");
  await writeFile(file, '{"v":1,"request":"Example hook","nodes":[{"id":"n1"');
  const view = async () => (await as("login", "GET", "/forge/ideas")).json();
  const said = await view();
  assert.equal(said.tree, null);
  assert.ok(Date.parse(said.aside) > Date.now() - 60_000, said.aside);
  const asked = await as("login", "POST", "/forge/ideas/takes", { request: "Example hook", from: null });
  await as("jarvis", "GET", "/forge/ideas/next");
  await as("jarvis", "POST", `/forge/ideas/${asked.json().work}/answer`, { answer: takes() });
  assert.equal(await readFile(`${file}.bad`, "utf8"), '{"v":1,"request":"Example hook","nodes":[{"id":"n1"', "new ideas never touch it");
  await forgeStore(store, join(dir, "forge.json"), desk, file).forget?.(new Date(start));
  assert.equal("aside" in (await view()), false);
  const after = createIdeasDesk({ file });
  assert.deepEqual([await after.tree(), await after.aside()], [null, null], "the file it writes when they're cleared reads as none, not as damaged");
});

test("FORGE_PHOTO is off unless on and needs FORGE_IDEAS; off, the photo route is a 404 and the view says so", async () => {
  const on = { ...fewest, LOGIN_SESSIONS: "on", FORGE_IDEAS: "on", FORGE_PHOTO: "on" };
  assert.equal(readConfig({ ...on, FORGE_PHOTO: "off" }).forgePhoto, undefined);
  assert.deepEqual(readConfig(on).forgePhoto, { on: true });
  assert.throws(() => readConfig({ ...fewest, LOGIN_SESSIONS: "on", FORGE_PHOTO: "on" }), /FORGE_PHOTO \(on needs FORGE_IDEAS=on too\)/);
  assert.equal(hubSettings.find((entry) => entry.key === "FORGE_PHOTO")?.phone, "desk");
  const off = await build();
  assert.deepEqual([(await off.photo(madeJpeg())).statusCode, (await off.photo(madeJpeg())).json()], [404, photoOff]);
  assert.equal((await off.as("login", "GET", "/forge/ideas")).json().photo, false);
  const both = await build({ on: false, photoOn: true });
  assert.deepEqual((await both.photo(madeJpeg())).json(), ideasOff);
  const yes = await build({ photoOn: true });
  assert.equal((await yes.as("login", "GET", "/forge/ideas")).json().photo, true);
});

test("a photo goes only from the phone's login on the hub's own page with a yes for that photo, cleaned of what the camera wrote, and never in guest mode", async () => {
  const lines: string[] = [];
  const { photo, as, shut, desk } = await build({ photoOn: true, lines });
  for (const caller of ["hub", "jarvis", "wall", "none"] as const) assert.deepEqual([(await photo(madeJpeg(), { caller })).statusCode, (await photo(madeJpeg(), { caller })).json()], [403, photoFromPhone], caller);
  assert.deepEqual((await photo(madeJpeg(), { from: "https://elsewhere.example.test" })).json(), photoFromPhone);
  assert.deepEqual((await photo(madeJpeg(), { from: null })).json(), photoFromPhone);
  assert.deepEqual((await photo(madeJpeg(), { yes: null })).json(), photoFromPhone, "no yes, no photo");
  assert.deepEqual((await photo(madeJpeg(), { yes: "yes" })).json(), photoFromPhone);
  assert.deepEqual([(await photo(Buffer.from("not a photo"))).statusCode, (await photo(Buffer.from("not a photo"))).json()], [415, notAPhoto]);
  assert.equal((await photo(madeJpeg(), { type: "image/png" })).statusCode, 415);
  assert.equal((await photo(Buffer.concat([madeJpeg().subarray(0, -2), Buffer.alloc(mostPhotoBytes), Buffer.from([0xff, 0xd9])]))).statusCode, 413);
  shut.guest = true;
  assert.equal((await photo(madeJpeg())).statusCode, 409);
  shut.guest = false;
  assert.equal(desk.held().bytes, 0, "nothing refused is held");
  const sent = await photo(madeJpeg({ comment: true }));
  assert.equal(sent.statusCode, 202);
  const clean = cleanJpeg(madeJpeg({ comment: true }))?.bytes ?? Buffer.alloc(0);
  assert.ok(clean.length < madeJpeg({ comment: true }).length && !clean.includes("GPS") && !clean.includes("a comment"));
  assert.equal(desk.held().bytes, clean.length);
  assert.equal((await photo(madeJpeg())).statusCode, 409, "one at a time");
  const next = (await as("jarvis", "GET", "/forge/ideas/next")).json();
  assert.deepEqual([next.kind, next.request, next.design, next.photo.width, next.photo.height], ["photo", "", null, 2, 3]);
  assert.ok(Buffer.from(next.photo.jpeg, "base64").equals(clean), "Jarvis gets the cleaned photo, byte for byte");
  assert.equal(desk.held().bytes, 0, "the hub lets go of it the moment Jarvis takes it");
  assert.ok(!lines.some((line) => line.includes(next.photo.jpeg.slice(0, 24))), "and it's never in the log");
  const design = { ...block("Example plug"), note: "Example: what I could see, and what I'm guessing.", sure: "known" };
  await as("jarvis", "POST", `/forge/ideas/${sent.json().work}/answer`, { answer: { name: "Example thing", design } });
  const done = (await as("login", "GET", "/forge/ideas")).json().done;
  assert.deepEqual([done.kind, done.name, done.design.sure], ["photo", "Example thing", "guess"], "from a photo the insides are always a guess, whatever Claude says");
});

test("a photo nobody takes is dropped after the wait, and a guest arriving drops it unsent", async () => {
  const { photo, as, clock, shut, desk } = await build({ photoOn: true });
  await photo(madeJpeg());
  clock.at += ideasWaitMs;
  desk.sweep(clock.at);
  assert.equal(desk.held().bytes, 0);
  assert.equal((await as("login", "GET", "/forge/ideas")).json().failed.why, "no-jarvis");
  await photo(madeJpeg());
  assert.ok(desk.held().bytes > 0);
  shut.guest = true;
  await as("jarvis", "GET", "/forge/ideas/next");
  assert.equal(desk.held().bytes, 0);
});
