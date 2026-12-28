import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { starters } from "../circuits/starters.js";
import { buildsFile, buildsStore, createBuildStore, mostBuilds, readBuild, readBuildsFile, type Build } from "./builds.js";
import { buildFrom, checkAgainFirst, checkedFirst, circuitsUnread, createGuideDesk, drawnId, inOrder, removedSince, starterGuide, wiringOf, type GuideDesk } from "./open.js";
import { guideFrom } from "./make.js";
import type { Guide } from "./guides.js";
import { createWalk, type Walk } from "./walk.js";

const circuit = { ...(starters.find((one) => one.id === "one-led") as (typeof starters)[number]).circuit };
const build = (more: Partial<Build> = {}): Build => ({ id: "circuit-0a1b2c3d", title: "Porch light", step: "led1", index: 1, of: 7, at: "2026-12-23T10:00:00.000Z", circuit, coded: false, order: null, wrong: [], ...more });
const fresh = async (): Promise<string> => join(await mkdtemp(join(tmpdir(), "bench-builds-")), "data", "bench-builds.json");

test("a half-done build is kept in one private file, newest first, one per build and five at most, and read back as it was", async () => {
  assert.equal(buildsFile, "/data/bench-builds.json");
  const file = await fresh();
  const store = createBuildStore({ file });
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.keep(build()), true);
  assert.equal(await store.keep(build({ step: "w1", index: 2, at: "2026-12-23T10:05:00.000Z", wrong: ["The black one was a hole out."] })), true);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await createBuildStore({ file }).list(), [build({ step: "w1", index: 2, at: "2026-12-23T10:05:00.000Z", wrong: ["The black one was a hole out."] })]);
  for (let count = 0; count < 7; count += 1) await store.keep(build({ id: `drawn-0000000${count}`, at: `2026-12-23T1${count + 1}:00:00.000Z` }));
  assert.deepEqual((await store.list()).map((one) => one.id), ["drawn-00000006", "drawn-00000005", "drawn-00000004", "drawn-00000003", "drawn-00000002"]);
  assert.equal((await store.list()).length, mostBuilds);
  await store.drop("drawn-00000006");
  assert.deepEqual((await createBuildStore({ file }).list()).map((one) => one.id)[0], "drawn-00000005");
  assert.deepEqual((await readdir(join(file, ".."))).filter((name) => name !== "bench-builds.json"), [], "nothing half-written is left behind");
});

test("a damaged file is kept to one side as .bad and he starts again, told once in the log, and Forget clears both", async () => {
  const file = await fresh();
  await mkdir(join(file, ".."), { recursive: true });
  const cut = JSON.stringify({ builds: [build()] }).slice(0, 300);
  await writeFile(file, cut);
  const lines: string[] = [];
  const store = createBuildStore({ file, note: (_facts, line) => void lines.push(line) });
  assert.deepEqual(await store.list(), []);
  assert.equal(await readFile(`${file}.bad`, "utf8"), cut);
  assert.ok(Date.parse((await store.aside?.()) ?? "") > Date.now() - 60_000, "and the phone is told when");
  assert.deepEqual([await store.keep(build()), (await store.list()).length, await store.damaged(), lines.length], [true, 1, false, 1], "from then on his place is kept as it always was");
  const walk = createWalk();
  walk.start("door");
  const row = buildsStore(store, walk, file);
  assert.deepEqual([(await row.count(new Date())).items, (await row.count(new Date())).bytes], [1, cut.length + (await stat(file)).size]);
  assert.equal(await row.forget?.(new Date()), "forgot");
  assert.deepEqual([await readdir(join(file, "..")), await readFile(file, "utf8"), walk.open()], [["bench-builds.json"], '{"builds":[]}\n', null]);
});

test("a file that can't be read at all is never written over: nothing is listed or kept and he's told once in the log", async () => {
  const file = await fresh();
  await mkdir(file, { recursive: true });
  const lines: string[] = [];
  const store = createBuildStore({ file, note: (_facts, line) => void lines.push(line) });
  assert.deepEqual([await store.list(), await store.keep(build()), await store.damaged(), lines.length], [[], false, true, 1]);
  await store.drop("circuit-0a1b2c3d");
  assert.deepEqual([(await stat(file)).isDirectory(), (await buildsStore(store, createWalk(), file).count(new Date())).items], [true, null]);
});

test("the reader takes only what it wrote", () => {
  const written = JSON.stringify({ builds: [build({ order: ["led1", "r1", "w1", "check", "look", "bat1", "expect"] })] });
  assert.equal(readBuildsFile(written)?.length, 1);
  for (const bad of ["", "[]", "{}", '{"builds":{}}', '{"builds":[],"more":1}', JSON.stringify({ builds: [build(), build()] }), JSON.stringify({ builds: Array.from({ length: 6 }, (_, index) => build({ id: `drawn-0000000${index}` })) })]) assert.equal(readBuildsFile(bad), null, bad.slice(0, 40));
  for (const more of [{ id: "../x" }, { id: "Circuit" }, { title: "<b>" }, { title: " x" }, { step: "a b" }, { index: 7 }, { index: -1 }, { index: 1.5 }, { of: 241 }, { at: "yesterday" }, { at: "2026-13-45T10:00:00.000Z" }, { circuit: { v: 2 } }, { circuit: { ...circuit, code: "print(1)" } }, { coded: "yes" }, { order: ["a", "a"] }, { order: "a" }, { wrong: [""] }, { wrong: ["x".repeat(161)] }, { wrong: ["\u202eabc"] }, { wrong: Array.from({ length: 13 }, () => "x") }, { extra: 1 }]) assert.equal(readBuild(JSON.parse(JSON.stringify({ ...build(), ...more }))), null, JSON.stringify(more).slice(0, 60));
});

test("a build no reader would take is not kept, so one odd title can't lose the others", async () => {
  const store = createBuildStore({ file: await fresh() });
  await store.keep(build());
  assert.equal(await store.keep(build({ id: "model-1", title: "\u0000" })), false);
  assert.deepEqual((await store.list()).map((one) => one.id), ["circuit-0a1b2c3d"]);
  const walk = createWalk();
  const odd: Guide = { ...guideFrom(circuit, { id: "model-abc", title: "Dragon \u2013 v2 \u{1f409} (fixed!)" }) };
  const view = walk.beginGuide(odd)?.view;
  assert.ok(view);
  assert.equal(buildFrom(odd, view, [], new Date(0), [], false).title, "Dragon v2 (fixed)");
  assert.equal(await store.keep(buildFrom(odd, view, [], new Date(0), odd.steps.map((step) => step.id), false)), true);
});

const deskOn = async (): Promise<{ walk: Walk; desk: GuideDesk }> => {
  const walk = createWalk();
  const saved = { id: "0a1b2c3d", name: "Porch light", circuit };
  const circuits = { opened: async () => null, get: async (id: string) => (id === saved.id ? saved : null), list: async () => ({ circuits: [], open: null, lessons: [], most: 30 }) } as unknown as Parameters<typeof createGuideDesk>[0]["circuits"];
  return { walk, desk: createGuideDesk({ walk, builds: createBuildStore({ file: await fresh() }), circuits }) };
};

test("asking where he is, or to hear it again, straight after opening a half-done build keeps the kept place; moving on doesn't", async () => {
  for (const ask of ["where", "again"] as const) {
    const { walk, desk } = await deskOn();
    await desk.open({ circuit: "0a1b2c3d" }, "phone");
    for (const _ of [1, 2, 3]) walk.move("next");
    walk.close();
    const again = await desk.open({ circuit: "0a1b2c3d" }, "phone");
    assert.ok("moved" in again && /You got to step 4 last time/.test(again.moved.say));
    walk.move(ask, undefined, undefined, "voice");
    walk.move(ask, undefined, undefined, "voice");
    assert.deepEqual((await desk.builds()).map((one) => one.step), [4], ask);
    const back = await desk.open({ resume: true }, "voice");
    assert.ok("moved" in back);
    assert.equal(back.moved.view.step, 4, ask);
    walk.close();
    await desk.open({ circuit: "0a1b2c3d" }, "phone");
    walk.move("next");
    assert.deepEqual((await desk.builds()).map((one) => one.step), [2], "he's started again and moved on");
  }
});

test("a build picked up at the power, or after it, goes back through the meter check first; one picked up before it doesn't", async () => {
  for (const [left, at] of [["w1", "w1"], ["check", "check"], ["look", "look"], ["bat1", "check"]] as const) {
    const { walk, desk } = await deskOn();
    await desk.open({ circuit: "0a1b2c3d" }, "phone");
    while (walk.open()?.id !== left) walk.move("next");
    walk.close();
    const back = await desk.open({ resume: true }, "voice");
    assert.ok("moved" in back);
    assert.equal(back.moved.view.id, at, left);
    assert.equal(back.moved.say.includes(checkAgainFirst), left === "bat1");
    if (left === "bat1") assert.match(back.moved.view.say, /^If the power's in, take it out first\. Then put the meter on continuity/, "on the TV and the phone too, not only out loud");
  }
  const guide = starterGuide("one-led") as Guide;
  const last = guide.steps.length - 1;
  assert.equal(checkedFirst(guide, last).guide.steps[checkedFirst(guide, last).index]?.id, "check", "after the power as well");
});

test("only the wiring counts as a change: turning a knob, the light, the room's temperature or the code don't; a value, a hole or a wire does", () => {
  const night = (starters.find((one) => one.id === "night-light") as (typeof starters)[number]).circuit;
  const same = { ...night, code: "", parts: [...night.parts].reverse().map((part) => (part.kind === "ldr" ? { ...part, set: 0.1 } : part)) };
  assert.equal(wiringOf(same), wiringOf(night));
  assert.equal(drawnId(same), drawnId(night));
  for (const changed of [{ ...night, wires: night.wires.slice(1) }, { ...night, parts: night.parts.map((part) => (part.id === "r1" ? { ...part, value: 220 } : part)) }, { ...night, wires: night.wires.map((wire, index) => (index === 0 ? { ...wire, colour: "white" as const } : wire)) }]) assert.notEqual(wiringOf(changed), wiringOf(night));
});

test("an order he chose is used only when it's the same steps", () => {
  const guide = starterGuide("one-led") as Guide;
  const ids = guide.steps.map((step) => step.id);
  assert.deepEqual(inOrder(guide, [...ids].reverse()).steps.map((step) => step.id), [...ids].reverse());
  for (const order of [null, ids.slice(1), [...ids.slice(1), "nope"], [...ids.slice(1), ids[1] as string]]) assert.equal(inOrder(guide, order), guide);
});

test("a model's guide comes from the pieces' own code, its refusal is passed on, and it's found again tomorrow by its id; the practice board is opened but never kept", async () => {
  const walk = createWalk();
  const builds = createBuildStore({ file: await fresh() });
  const guideOf = (id: string): Guide => ({ ...guideFrom(circuit, { id, title: "Phone stand" }), circuit: undefined });
  const asked: string[] = [];
  const desk = createGuideDesk({ walk, builds, circuits: { opened: async () => null, get: async () => null, list: async () => ({ circuits: [], open: null, lessons: [], most: 30 }) }, model: async (id) => (asked.push(id), id === "one" ? { code: 409, error: "It's all one piece", why: "one piece" } : { guide: guideOf(id === "practice" ? "starter-practice" : `model-${id}`) }) });
  assert.deepEqual(await desk.open({ model: "one" }, "phone"), { code: 409, error: "It's all one piece", why: "one piece" });
  assert.ok("moved" in (await desk.open({ model: "practice" }, "phone")));
  walk.move("next");
  assert.deepEqual(await desk.builds(), []);
  assert.ok("moved" in (await desk.open({ model: "abc" }, "phone")));
  walk.move("next");
  walk.wrong("The arm was upside down.");
  walk.close();
  assert.deepEqual((await desk.builds()).map((one) => [one.id, one.step]), [["model-abc", 2]]);
  const again = await desk.open({ resume: true }, "voice");
  assert.ok("moved" in again);
  assert.deepEqual([again.moved.view.guide, again.moved.view.step, walk.wrongSoFar(), asked], ["model-abc", 2, ["The arm was upside down."], ["one", "practice", "abc", "abc"]]);
  await desk.finished("model-abc");
  assert.deepEqual(await desk.builds(), []);
});

test("sliding the newer parts about in the studio isn't a change to the wiring either: the stick, the air, how far away something is; a dial's own address is", () => {
  const of = (id: string) => (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
  const slid = (id: string, kind: string, more: object) => ({ ...of(id), parts: of(id).parts.map((part) => (part.kind === kind ? { ...part, ...more } : part)) });
  for (const [id, kind, more] of [["joystick", "joystick", { value: 0.1, set: 0.9 }], ["weather-sensor", "bme", { value: 4, set: 0.1, count: 12 }], ["distance-sensor", "sonar", { value: 300 }]] as const) assert.equal(wiringOf(slid(id, kind, more)), wiringOf(of(id)), id);
  assert.notEqual(wiringOf(slid("dial-board", "dial", { value: 50 })), wiringOf(of("dial-board")));
});

test("carrying on with a build whose circuit can't be read doesn't say it's been removed; one that has been does", async () => {
  for (const damaged of [true, false]) {
    let there = true;
    const saved = { id: "0a1b2c3d", name: "Porch light", circuit };
    const circuits = { opened: async () => null, get: async () => (there ? saved : null), list: async () => ({ circuits: [], open: null, lessons: [], most: 30 }), damaged: async () => !there && damaged } as unknown as Parameters<typeof createGuideDesk>[0]["circuits"];
    const walk = createWalk();
    const desk = createGuideDesk({ walk, builds: createBuildStore({ file: await fresh() }), circuits });
    await desk.open({ circuit: "0a1b2c3d" }, "phone");
    for (const _ of [1, 2, 3]) walk.move("next");
    walk.close();
    there = false;
    const back = await desk.open({ resume: true }, "voice");
    assert.ok("moved" in back);
    assert.equal(back.moved.say.includes(removedSince), !damaged);
  }
});

test("with the saved circuits' file damaged, a circuit is said to be unreadable, never gone or not open", async () => {
  const circuits = { opened: async () => null, get: async () => null, list: async () => ({ circuits: [], open: null, lessons: [], most: 30 }), damaged: async () => true };
  const desk = createGuideDesk({ walk: createWalk(), builds: createBuildStore({ file: await fresh() }), circuits });
  for (const ask of [{ circuit: "open" }, { circuit: "0000000a" }, { guide: "my example circuit" }]) assert.deepEqual(await desk.open(ask, "voice"), { code: 409, error: circuitsUnread }, JSON.stringify(ask));
  assert.ok("moved" in (await desk.open({ starter: "one-led" }, "voice")), "a starter needs nothing saved");
});
