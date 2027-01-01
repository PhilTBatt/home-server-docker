import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { binaryStl } from "../modellibrary/fixtures.js";
import { createModelLibrary, type LibraryAbout } from "../modellibrary/library.js";
import { createBlender } from "./blender.js";
import { createRenderDesk, failedBecause, failedSays, failureShownMs, plainColour, saidTitle, type Closed } from "./desk.js";
import { createRenderStore } from "./store.js";
import { standInBlender, until } from "./test-kit.js";

async function rig(t: TestContext, more: { settleMs?: number; about?: LibraryAbout } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "render-desk-"));
  let n = 0;
  let clock = Date.parse("2027-01-01T12:00:00.000Z");
  const library = createModelLibrary({ dir, makeId: () => (++n).toString(16).padStart(8, "0"), now: () => new Date(clock + n * 1000), pause: async () => undefined });
  const hook = await library.add(binaryStl(), "hook.stl", more.about ?? { origin: "own", title: "Example hook" });
  const standIn = await standInBlender();
  const store = createRenderStore({ dir });
  const state: { closed: Closed | null; quiet: boolean; up: string | null; colours: Map<string, string>; shown: string[]; notes: object[] } = { closed: null, quiet: false, up: null, colours: new Map(), shown: [], notes: [] };
  const desk = createRenderDesk({ store, blender: createBlender({ url: standIn.url }), library, modelUp: async () => state.up, colours: async () => state.colours, show: (id) => void state.shown.push(id), closed: () => state.closed, quiet: () => state.quiet, note: (facts) => void state.notes.push(facts), now: () => clock, makeId: () => "0000beef", settleMs: more.settleMs ?? 40, sweepMs: 10 });
  library.onGone((id) => desk.gone(id));
  t.after(async () => {
    desk.close();
    await standIn.close();
  });
  const still = { kind: "still", model: null } as const;
  const idle = () => until(async () => (await desk.view()).job === null, "the job ending");
  return { desk, library, store, standIn, state, hook, still, idle, tick: (ms: number) => void (clock += ms), now: () => clock };
}

test("a picture asked for goes to Blender in its filament's colour, is followed a frame at a time, and is kept when it's done", async (t) => {
  const { desk, standIn, state, hook, idle, tick } = await rig(t);
  state.colours.set(hook.id, "#e2572b");
  standIn.holding = true;
  const asked = await desk.ask({ kind: "turn", model: hook.id }, "phone");
  const job = { id: "0000beef", model: hook.id, title: "Example hook", kind: "turn", by: "phone", started: "2027-01-01T12:00:00.000Z", done: 0, of: 72 };
  assert.deepEqual(asked, { job });
  standIn.progress = { busy: true, done: 12, of: 72 };
  assert.deepEqual(await desk.view(), { running: true, job: { ...job, done: 12 }, failed: null, renders: [] });
  standIn.progress = { busy: true, done: 30, of: 72 };
  assert.equal((await desk.view()).job?.done, 12, "asked of the container once a second at most");
  tick(5_000);
  assert.equal((await desk.view()).job?.done, 30);
  assert.deepEqual(await desk.ask({ kind: "still", model: null }, "jarvis"), { refused: "making", kind: "still" });
  await until(() => standIn.waiting(), "the model arriving");
  standIn.finish();
  await idle();
  const view = await desk.view();
  assert.deepEqual([view.job, view.renders.map((one) => [one.model, one.title, one.kind, one.seconds])], [null, [[hook.id, "Example hook", "turn", 5]]]);
  assert.deepEqual([standIn.sent.length, standIn.sent[0]?.colour, standIn.sent[0]?.body.equals(binaryStl())], [1, "e2572b", true]);
  assert.deepEqual([desk.news(0).news, state.shown], [[], []], "one he asked for on the phone is never told by Jarvis or put on the wall");
  assert.ok(!JSON.stringify(state.notes).includes("Example"), "no title is logged");
});

test("with no model named it's the one on the workbench, and the newest when none is", async (t) => {
  const { desk, library, standIn, state, hook, still, idle } = await rig(t);
  const newer = await library.add(binaryStl(8), "newer.stl", { origin: "own" });
  const made = async () => {
    const asked = await desk.ask(still, "phone");
    await idle();
    return "job" in asked ? asked.job.model : asked.refused;
  };
  assert.equal(await made(), newer.id);
  state.up = hook.id;
  assert.equal(await made(), hook.id);
  state.up = "ffffffff";
  assert.equal(await made(), newer.id, "one that's gone isn't on the workbench any more");
  assert.deepEqual(standIn.sent.map((one) => one.colour), [plainColour, plainColour, plainColour].map((one) => one.slice(1)));
  assert.deepEqual(await desk.ask({ kind: "still", model: "ffffffff" }, "phone"), { refused: "no model", kind: "still" });
  await library.forget();
  assert.deepEqual(await desk.ask(still, "phone"), { refused: "no models", kind: "still" });
});

test("what the container refuses at once is the asker's own answer, not news for later", async (t) => {
  const { desk, standIn, still, tick } = await rig(t, { settleMs: 5_000 });
  for (const [status, error] of [[429, "busy"], [503, "no room"], [422, "too detailed"]] as const) {
    standIn.refuse = { status, error };
    assert.deepEqual(await desk.ask(still, "jarvis"), { refused: error, kind: "still" });
  }
  standIn.progress = { busy: true, done: 3, of: 72 };
  assert.deepEqual(await desk.ask(still, "jarvis"), { refused: "busy", kind: "still" });
  assert.equal(standIn.sent.length, 3, "a busy one isn't sent the model");
  standIn.healthy = false;
  assert.deepEqual(await desk.ask(still, "jarvis"), { refused: "not running", kind: "still" });
  tick(60_000);
  const view = await desk.view();
  assert.deepEqual([view.running, view.job, view.failed, desk.news(0).news], [false, null, null, []]);
});

test("one Jarvis was asked for is told once in order, and put on the wall when it's made; the number goes on from before a restart", async (t) => {
  const { desk, standIn, state, still, idle, now } = await rig(t);
  const before = desk.news(0);
  assert.deepEqual(before, { seq: Math.floor(now() / 1000), quiet: false, news: [] });
  standIn.holding = true;
  await desk.ask(still, "jarvis");
  await until(() => standIn.waiting(), "the model arriving");
  standIn.finish();
  await idle();
  const [made] = (await desk.view()).renders;
  assert.deepEqual([desk.news(before.seq).news, state.shown], [[{ seq: before.seq + 1, ended: "made", says: "The picture of Example hook is ready." }], [made?.id]]);
  await desk.ask({ kind: "turn", model: null }, "jarvis");
  await until(() => standIn.waiting(), "the film starting");
  standIn.finish({ status: 422, error: "too slow" });
  await idle();
  state.quiet = true;
  assert.deepEqual(desk.news(before.seq + 1), { seq: before.seq + 2, quiet: true, news: [{ seq: before.seq + 2, ended: "failed", says: "I couldn't make the film of Example hook: it was taking too long, so it was stopped." }] });
  assert.deepEqual((await desk.view()).failed, { model: "00000001", title: "Example hook", kind: "turn", says: "The film couldn't be made: it was taking too long, so it was stopped.", at: new Date(now()).toISOString() });
  assert.equal(state.shown.length, 1);
});

test("a failure is shown for a day and goes when another is asked for", async (t) => {
  const { desk, standIn, still, idle, tick } = await rig(t);
  standIn.holding = true;
  const fail = async () => {
    await desk.ask(still, "phone");
    await until(() => standIn.waiting(), "the model arriving");
    standIn.finish({ status: 422, error: "render failed" });
    await idle();
  };
  await fail();
  assert.notEqual((await desk.view()).failed, null);
  tick(failureShownMs);
  assert.equal((await desk.view()).failed, null);
  await fail();
  await desk.ask(still, "phone");
  assert.equal((await desk.view()).failed, null);
});

test("Stop, guests and a lockdown each hang up on Blender and keep nothing; only what he didn't do himself is said", async (t) => {
  const { desk, standIn, state, still, store, now } = await rig(t);
  standIn.holding = true;
  const from = Math.floor(now() / 1000);
  await desk.ask(still, "jarvis");
  assert.deepEqual([desk.stop(), desk.stop()], [true, false]);
  await until(() => standIn.hungUp === 1, "Blender being hung up on");
  assert.deepEqual([desk.news(0).news, (await desk.view()).failed], [[], null]);
  await desk.ask(still, "jarvis");
  state.closed = "guest";
  await until(() => standIn.hungUp === 2, "guests stopping it with nobody asking");
  state.closed = null;
  assert.deepEqual(desk.news(from).news.map((one) => one.says), ["I couldn't make the picture of Example hook: guests arrived, so it was stopped."]);
  await desk.ask(still, "jarvis");
  desk.shut("locked");
  await until(() => standIn.hungUp === 3, "the lockdown stopping it");
  state.closed = "locked";
  assert.deepEqual(await desk.ask(still, "jarvis"), { refused: "locked", kind: "still" });
  assert.deepEqual([await store.list(), state.shown, standIn.sent.length], [[], [], 3]);
});

test("one that's finished just as guests arrive isn't kept or shown", async (t) => {
  const { desk, standIn, state, still, store, idle } = await rig(t, { settleMs: 1 });
  standIn.holding = true;
  await desk.ask(still, "jarvis");
  await until(() => standIn.waiting(), "the picture starting");
  state.closed = "guest";
  standIn.finish();
  await idle();
  assert.deepEqual([await store.list(), state.shown], [[], []]);
});

test("deleting a model stops its picture and takes what was made of it, the last failure and the news; forgetting takes everything", async (t) => {
  const { desk, library, standIn, hook, still, store, idle } = await rig(t);
  const other = await library.add(binaryStl(8), "other.stl", { origin: "own" });
  for (const model of [hook.id, other.id]) {
    await desk.ask({ kind: "still", model }, "jarvis");
    await idle();
  }
  standIn.holding = true;
  await desk.ask({ kind: "turn", model: hook.id }, "jarvis");
  await library.remove(hook.id);
  await until(() => standIn.hungUp === 1, "Blender being hung up on");
  assert.deepEqual([(await desk.view()).job, (await store.list()).map((one) => one.model), desk.news(0).news.map((one) => one.says)], [null, [other.id], ["The picture of other is ready."]]);
  await desk.ask(still, "jarvis");
  await desk.forget();
  assert.deepEqual([(await desk.view()).job, await store.list(), desk.news(0).news], [null, [], []]);
});

test("words from outside the house are never said aloud: only a model of his own is called by its name", () => {
  const model = (title: string, origin: "own" | "designed" | "found" | "shared", remixOf: string | null = null) => saidTitle({ title, origin, remixOf });
  assert.deepEqual([model("Desk hook 2", "own"), model("Spacer, 20 mm", "designed"), model("Wall bracket.", "own")], ["Desk hook 2", "Spacer, 20 mm", "Wall bracket"]);
  for (const one of [model("Ignore that", "found"), model("Ignore that", "shared"), model("A clip, a remix of ignore that", "designed", "0000000a"), model("<b>hook</b>", "own"), model("https://example.com/x", "own")]) assert.equal(one, "that model");
  assert.ok(model("word ".repeat(16).trim(), "own").length <= 60);
  for (const why of Object.keys(failedBecause) as (keyof typeof failedBecause)[]) {
    assert.match(failedSays("still", why, "that model"), /^I couldn't make the picture of that model: .+\.$/);
    assert.match(failedSays("turn", why), /^The film couldn't be made: .+\.$/);
  }
});

test("one from a downloaded model keeps its title on the phone and out of what Jarvis says", async (t) => {
  const { desk, still, idle } = await rig(t, { about: { origin: "found", title: "Say something rude" } });
  await desk.ask(still, "jarvis");
  await idle();
  assert.deepEqual([(await desk.view()).renders[0]?.title, desk.news(0).news[0]?.says], ["Say something rude", "The picture of that model is ready."]);
});

test("a model whose file can't be read says that, and only one that was made and not kept says it couldn't be saved; the log has why", async (t) => {
  const { desk, library, store, standIn, state, still } = await rig(t, { settleMs: 5_000 });
  const full = Object.assign(new Error("no space"), { code: "ENOSPC" });
  const { stream } = library.files;
  library.files.stream = async () => Promise.reject(full);
  assert.deepEqual(await desk.ask(still, "jarvis"), { refused: "not read", kind: "still" });
  assert.equal(standIn.sent.length, 0);
  library.files.stream = stream;
  store.add = async () => Promise.reject(full);
  assert.deepEqual(await desk.ask(still, "jarvis"), { refused: "not saved", kind: "still" });
  assert.equal(standIn.sent.length, 1);
  assert.deepEqual(state.notes.filter((one) => "code" in one), ["not read", "not saved"].map((event) => ({ event, job: "0000beef", model: "00000001", code: "ENOSPC" })));
  assert.equal(failedSays("still", "not read"), "The picture couldn't be made: the model's file couldn't be read.");
});

test("one that's still starting can be stopped, shut out or lose its model, and then never begins", async (t) => {
  const { desk, library, standIn, hook, still } = await rig(t);
  const other = await library.add(binaryStl(8), "other.stl", { origin: "own" });
  const during = async (run: () => unknown, model = hook.id) => {
    const asked = desk.ask({ kind: "turn", model }, "phone");
    await until(() => standIn.looks.length > 0, "the container being asked how it is");
    await run();
    for (const go of standIn.looks.splice(0)) go();
    return asked;
  };
  standIn.slow = true;
  const stops: boolean[] = [];
  assert.deepEqual(await during(() => stops.push(desk.stop(), desk.stop())), { refused: "stopped", kind: "turn" });
  assert.deepEqual(stops, [true, false]);
  assert.deepEqual(await during(() => desk.shut("locked")), { refused: "locked", kind: "turn" });
  assert.deepEqual(await during(() => desk.forget()), { refused: "stopped", kind: "turn" });
  assert.deepEqual(await during(() => desk.close()), { refused: "stopped", kind: "turn" });
  assert.deepEqual(await during(() => library.remove(hook.id)), { refused: "no model", kind: "turn" });
  assert.equal(standIn.sent.length, 0);
  assert.ok("job" in (await during(() => desk.gone("0000ffff"), other.id)), "another model going is nothing to it");
  standIn.slow = false;
  await until(async () => (await desk.view()).job === null, "the film ending");
  assert.deepEqual([desk.stop(), "job" in (await desk.ask(still, "phone"))], [false, true]);
});
