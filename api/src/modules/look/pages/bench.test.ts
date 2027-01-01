import assert from "node:assert/strict";
import { test } from "node:test";
import type { Circuit } from "../../circuits/model.js";
import { starters } from "../../circuits/starters.js";
import { guides } from "../../guides/guides.js";
import { lessonGuide, lessonSteps } from "../../guides/lessons.js";
import { guideFrom } from "../../guides/make.js";
import { createWalk } from "../../guides/walk.js";
import { fromCircuit } from "../../bench/from-circuit.js";
import { caseById, caseSource, fromCase } from "../../bench/cases.js";
import { fromPicture } from "../../bench/from-picture.js";
import { fromPc } from "../../bench/from-pc.js";
import { fromWalk, type Adapted } from "../../bench/from-walk.js";
import type { Bench } from "../../bench/types.js";
import { nullFacts, type Build } from "../../pc/model.js";
import { bigMost, kickMost, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookBody, LookPage } from "../types.js";
import { mostSteps } from "../../guides/routes.js";
import { benchBody, benchLook, benchTabs, endLabel, fitted, stepTab, tabsMost } from "./bench.js";

const now = new Date("2026-12-20T18:24:00Z");
const walks = guides.map((guide) => ({ title: guide.title, steps: guide.steps.length }));
const circuit: Circuit = { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }, { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 }, { id: "led1", kind: "led", at: ["b9", "b10"], colour: "red" }], wires: [{ id: "w1", from: "tp5", to: "b5", colour: "red" }], code: "" };

function made(adapted: Adapted, more: Partial<Bench> = {}): Bench {
  return { kind: "bench", guest: false, ...adapted, rev: "x", stops: [], key: 1, can: { move: true, listening: false, heardAt: null }, heard: null, ...more };
}

function walkAt(name: string, step: number, more: Partial<Bench> = {}): Bench {
  const walk = createWalk();
  walk.start(name);
  if (step === 0) walk.move("apart");
  while (step > 0 && walk.open()?.step !== step) walk.move("next");
  return made(fromWalk(walk.place() as NonNullable<ReturnType<typeof walk.place>>) as Adapted, more);
}

const none = made({ what: "none" as never, id: null, title: "The workbench", draw: { by: "words" }, parts: [], joins: [], steps: [], at: 0, flash: null, notes: [] });

async function page(bench: Bench | null, more: { turned?: boolean; guest?: boolean } = {}): Promise<LookPage> {
  const look = benchLook({ read: async () => { if (bench === null) throw new Error("gone"); return bench; }, phoneTurns: () => more.turned === true, walks: () => walks });
  assert.ok(look);
  return look({ tab: null, guest: more.guest === true, now, picked: null });
}

function fits(body: LookBody, where: string): void {
  assert.ok(body.kick.length >= 1 && body.kick.length <= kickMost && body.big.length >= 1 && body.big.length <= bigMost && body.sub.length <= subMost && body.rows.length <= 3, `${where}: ${body.kick} / ${body.big} / ${body.sub}`);
  for (const [name, value] of body.rows) assert.ok(name.length <= rowNameMost && value.length <= rowValueMost, `${where}: ${name}: ${value}`);
}

test("every position of every walk-through has whole words that fit the panel, none cut short, and what doesn't fit goes under the drawing", async () => {
  for (const guide of guides) {
    for (let step = 0; step <= guide.steps.length; step += 1) {
      const bench = walkAt(guide.id, step);
      const shown = await page(bench);
      const body = shown.tabs[step]?.body;
      const where = `${guide.id} ${step}`;
      assert.ok(body, where);
      fits(body, where);
      assert.deepEqual([shown.bar, shown.opens, shown.tabs.length, shown.tabs[step]?.id, shown.tabs.filter((tab) => tab.body !== null).length], ["steps", "bench", guide.steps.length + 1, "bench", 1], where);
      assert.equal(JSON.stringify(body).includes("…"), false, `${where} is said whole`);
      const said = guide.steps[step - 1];
      const plain = (text: string) => text.replace(/’/g, "'").replace(/\u2011/g, "-");
      if (said === undefined) continue;
      assert.equal(body.kick, `Step ${step} of ${guide.steps.length}`);
      const draw = body.draw as { thing: string; say?: string; foot: string[] };
      const all = plain([body.sub, draw.say ?? "", ...draw.foot].join(" "));
      assert.ok(all.includes(said.done), `${where} says when it's done`);
      for (const sentence of said.say.split(/(?<=[.?]) /)) assert.ok(all.includes(sentence), `${where}: ${sentence}`);
    }
  }
});

test("a lesson's step fits the panel whole, says no Done when, and draws every part it has", async () => {
  for (const lesson of lessonSteps) {
    for (const [index, step] of lesson.steps.entries()) {
      const walk = createWalk();
      walk.beginGuide(lessonGuide(`lesson-${lesson.number}`) as NonNullable<ReturnType<typeof lessonGuide>>, { index });
      const shown = await page(made(fromWalk(walk.place() as NonNullable<ReturnType<typeof walk.place>>) as Adapted));
      const body = shown.tabs[index + 1]?.body as LookBody;
      const where = `lesson ${lesson.number} step ${index + 1}`;
      fits(body, where);
      const draw = body.draw as { foot: string[]; placed: unknown; circuit?: Circuit };
      const all = [body.sub, ...draw.foot].join(" ").replace(/’/g, "'").replace(/\u2011/g, "-").replace(/[“”]/g, '"');
      for (const sentence of step.say.split(/(?<=[.?]) /)) assert.ok(all.includes(sentence.replace(/’/g, "'").replace(/\u2011/g, "-").replace(/[“”]/g, '"')), `${where}: ${sentence}`);
      assert.doesNotMatch(all, /Done when/, where);
      const board = lesson.boards[step.board];
      assert.deepEqual(draw.placed, { parts: board?.parts.map((part) => part.id), joins: board?.wires.map((wire) => wire.id) }, `${where}: nothing is left off the board`);
      assert.equal(shown.under.startsWith(`Lesson ${lesson.number}: `), true, shown.under);
    }
  }
});

test("the parts come first, then a wire's step takes the wire's colour, its pins and its two ends", async () => {
  const parts = await page(walkAt("room", 0), { turned: true });
  assert.deepEqual([parts.title, parts.under, parts.tabs[0]?.name, parts.tabs[4]?.name], ["The workbench", "Building the room board. Your phone turns it.", "The parts", "Red: power"]);
  const first = parts.tabs[0]?.body as LookBody;
  assert.deepEqual([first.kick, first.big, first.sub, first.rows], ["Room board", "4 parts", "Pico, light sensor, temperature sensor and motion sensor. Say “next step” to start.", [["Steps", "32"]]]);
  const red = (await page(walkAt("room", 4))).tabs[4]?.body as LookBody;
  assert.deepEqual([red.kick, red.big, red.tone, red.rows], ["Step 4 of 32", "Red: power", "bad", [["Pin 36", "3.3 volts"], ["Not", "pin 40, that’s 5 volts"], ["Find it", "fifth from the USB, j side"]]]);
  const draw = red.draw as { ends: string[]; lit: { joins: string[] }; placed: { parts: string[]; joins: string[] }; foot: string[] };
  assert.deepEqual([draw.ends, draw.lit.joins, draw.placed, draw.foot], [["Pin 36", "+ rail"], ["w1"], { parts: ["pico1"], joins: ["w1"] }, ["If the rails’ printed lines have a gap half way, join each rail’s two halves with a short wire.", "Done when: Red is at the fifth pin from the USB on the far side, and on the red line. The first two pins are 5 volts, and nothing is on those."]]);
  assert.deepEqual((((await page(walkAt("room", 2))).tabs[2]?.body as LookBody).draw as { thing: string; placed: unknown }).placed, { parts: [], joins: [] }, "the breadboard's own step draws it bare");
  assert.equal(((await page(walkAt("room", 5))).tabs[5]?.body as LookBody).tone, "stone", "a black wire isn't drawn in black words");
  assert.equal((await page(walkAt("room", 4))).under, "Building the room board.", "and it only says the phone turns it when it has");
  const room = (walkAt("room", 2).draw as { circuit: Circuit }).circuit;
  assert.deepEqual([endLabel(room, "b31"), endLabel(room, "bn3"), endLabel(room, "a60")], ["SCL", "− rail", "a60"]);
});

test("a wire asked for by its colour is lit instead of the step's own, even one that isn't in yet", () => {
  const bench = walkAt("room", 4, { flash: { what: "join", id: "w13" } });
  const draw = benchBody(bench, walks).draw as { lit: { joins: string[] }; placed: { joins: string[] }; ends: string[] };
  assert.deepEqual([draw.lit.joins, draw.placed.joins, draw.ends], [["w13"], ["w1", "w13"], ["Pin 20", "OUT"]]);
});

test("a step with nothing to draw says its words large and never borrows a board, and a long one keeps its warning", () => {
  const swing = benchBody(walkAt("door-opener", 1), walks);
  assert.deepEqual([(swing.draw as { thing: string }).thing, swing.sub], ["words", "Done when: The door moves freely over its whole swing."]);
  const relay = benchBody(walkAt("door-opener", (guides.find((guide) => guide.id === "door-opener")?.steps.findIndex((step) => step.id === "relay") ?? 0) + 1), walks);
  assert.equal((relay.draw as { thing: string }).thing, "diagram");
  assert.match(((relay.draw as { foot: string[] }).foot[0] ?? ""), /^Never its normally open one/);
  assert.deepEqual(fitted("Short."), { sub: "Short.", over: "" });
});

test("on the last steps it says when the board was heard, or that it hasn't been, and nothing at all when it can't listen", () => {
  const at = (can: Partial<Bench["can"]>) => benchBody(walkAt("door", 7, { can: { move: true, listening: false, heardAt: null, ...can } }), walks);
  assert.deepEqual(at({ listening: true, heardAt: "2026-12-20T18:24:00.000Z" }).rows[0], ["Heard from it", "at 18:24"]);
  assert.equal((at({ listening: true, heardAt: "2026-12-20T18:24:00.000Z" }).draw as { heard: string }).heard, "18:24");
  assert.deepEqual(at({ listening: true }).rows[0], ["Heard from it", "not yet"]);
  assert.equal(JSON.stringify(at({})).includes("Heard"), false);
});

test("a circuit says whether it's running, what's wrong with it in words, and how long ago the phone was heard", () => {
  const frame = { id: "0123abcd", rev: 1, running: true, speed: 1, parts: [], wires: [], faults: [{ part: "led1", kind: "led-burnt" as const }], pins: [] };
  const stops = [{ id: "together", name: "Together" }, { id: "apart", name: "Apart" }, { id: "bat1", name: "9 V battery" }, { id: "r1", name: "330 ohm resistor" }, { id: "led1", name: "Red LED" }];
  const saved = { id: "0123abcd", name: "Example lamp", circuit };
  const plain = benchBody(made(fromCircuit(saved, null), { stops }), walks);
  assert.deepEqual([plain.kick, plain.big, plain.sub, plain.tone], ["Example lamp", "3 parts", "9 V battery, 330 ohm resistor and red LED.", "jarvis"]);
  const broken = benchBody(made(fromCircuit(saved, frame), { stops, heard: 400 }), walks);
  assert.deepEqual([broken.kick, broken.tone, broken.sub], ["Running", "bad", "The red LED burnt out: too much current went through it."]);
  const quiet = benchBody(made(fromCircuit(saved, { ...frame, faults: [] }), { stops, heard: 8_000 }), walks);
  assert.match(quiet.sub, /^Last heard from your phone 8 s ago\./);
  assert.equal((quiet.draw as { stale: boolean }).stale, true);
  const part = benchBody(made(fromCircuit(saved, null), { stops, at: 3 }), walks);
  assert.deepEqual([part.big, part.sub, (part.draw as { lit: { parts: string[] } }).lit.parts], ["330 ohm resistor", "1 wire goes to it.", ["r1"]]);
});

test("a PC and a case each have their steps, a guest's PC has no name, and a model says its pieces or why it can't be drawn", async () => {
  const build: Build = { v: 1, parts: [{ id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: nullFacts("case") }], plugs: [], standoffs: false, budget: null };
  const pc = await page(made(fromPc({ id: "0123abcd", name: "Example desk PC", build }, 0, false)));
  assert.deepEqual([pc.under, pc.tabs[1]?.name, pc.tabs[0]?.body?.big], ["Building Example desk PC.", "Clear a table", "1 part"]);
  const guest = await page(made(fromPc({ id: "0123abcd", name: "Example desk PC", build }, 1, true), { guest: true }), { guest: true });
  assert.equal(JSON.stringify(guest).includes("Example"), false);
  const one = caseById("room") as NonNullable<ReturnType<typeof caseById>>;
  assert.equal(caseSource(one).steps.length, 5);
  const lid = (await page(made(fromCase(one, 4)))).tabs[4]?.body as LookBody;
  assert.deepEqual([lid.kick, lid.big], ["Step 4 of 5", "Lid on"]);
  const model = made({ what: "model", id: "00000001", title: "Example hook", draw: { by: "words" }, parts: [], joins: [], steps: [], at: 0, flash: null, notes: [["By", "maker_one"]] }, { problem: "It’s too big to draw here. It opens on your phone." });
  const shown = await page(model);
  assert.deepEqual([shown.tabs.length, shown.tabs[0]?.body?.sub, (shown.tabs[0]?.body?.draw as { say: string }).say], [1, "It’s too big to draw here. It opens on your phone.", "It’s under Your models on your phone."]);
  const long = await page(made({ what: "model", id: "00000001", title: "Example shelf", draw: { by: "words" }, parts: [{ id: "p1", name: "One piece", facts: [] }], joins: [], steps: [], at: 0, flash: null, notes: [["Size", "300 × 24 × 80 mm"], ["On the bed", "Fits corner to corner only"]] }));
  assert.equal(long.tabs[0]?.body?.sub, "Fits corner to corner only. One piece.");
});

test("a Blender picture or film is drawn from its own id, says what it is, when it was made and how long it took, and never that the phone turns it", async () => {
  for (const [kind, film, kick] of [["still", false, "A Blender picture"], ["turn", true, "A Blender film"]] as const) {
    const bench = made(fromPicture({ id: "0000be11", model: "00000001", title: "Example hook", kind, made: "2026-12-20T18:24:00.000Z", seconds: 190 }));
    const shown = await page(bench, { turned: true });
    assert.deepEqual([shown.under, shown.tabs.length], [`${kick} of Example hook.`, 1]);
    const body = shown.tabs[0]?.body as LookBody;
    fits(body, kind);
    assert.deepEqual([body.kick, body.big, body.sub, body.tone, body.rows], [kick, "Example hook", "", "media", [["Made", "20 December, 18:24"], ["Took", "3 min"]]]);
    assert.deepEqual(body.draw, { thing: "picture", id: "picture 0000be11", film, key: 1, apart: false, lit: { parts: [], joins: [] }, placed: { parts: [], joins: [] }, names: {}, ends: null, foot: [], listening: false, heard: null, steps: [], at: 0 });
    assert.doesNotMatch(JSON.stringify(shown), /phone/);
  }
});

test("nothing on it says what to say and lists what can be built; a hub that can't read it says so and draws nothing", async () => {
  const empty = await page(none);
  const body = empty.tabs[0]?.body as LookBody;
  assert.deepEqual([body.state, body.big, body.sub, body.rows[0], empty.tabs.length], ["empty", "Nothing on it", "Say “walk me through the door board”, or open a circuit on your phone.", ["Things to build", "14"], 1]);
  assert.equal((body.draw as { walks: unknown[] }).walks.length, 14);
  fits(body, "none");
  const failed = (await page(null)).tabs[0]?.body as LookBody;
  assert.deepEqual([failed.state, failed.big, failed.draw], ["failed", "From the workbench", null]);
  assert.equal(benchLook({}), undefined);
});

test("the place on the bar is always the tab called bench, and the others' ids are ones the wall may ask for", () => {
  const ids = Array.from({ length: 40 }, (_, index) => stepTab(index, 7));
  assert.equal(new Set(ids).size, 40);
  assert.equal(ids[7], "bench");
  for (const id of ids) assert.match(id, /^[a-z]{2,20}$/);
});

test("a long build sends the wall the 41 places round where he is, each with its own number and id, which is as many as it takes", () => {
  const bench = walkAt("door-opener", 1);
  const longAt = (at: number, count: number): Bench => ({ ...bench, at, steps: Array.from({ length: count }, (_, index) => ({ ...(bench.steps[0] as Bench["steps"][number]), short: `Step ${index + 1}` })) });
  for (const [at, count, first, last] of [[1, mostSteps, 0, 40], [40, 40, 0, 40], [100, mostSteps, 80, 120], [mostSteps, mostSteps, mostSteps - 40, mostSteps]] as const) {
    const tabs = benchTabs(longAt(at, count), benchBody(bench, walks));
    assert.deepEqual([tabs.length, new Set(tabs.map((tab) => tab.id)).size, tabs.filter((tab) => tab.body !== null).map((tab) => tab.id)], [tabsMost, tabsMost, ["bench"]], `${at} of ${count}`);
    assert.deepEqual([tabs[0]?.chip, tabs[tabs.length - 1]?.chip, tabs.find((tab) => tab.id === "bench")?.chip], [first === 0 ? "•" : String(first), String(last), String(at)]);
    assert.equal(tabs[1]?.id, stepTab(first + 1, at), "the id says which step it is, wherever the bar starts");
    assert.ok(tabs.every((tab) => tab.id.length <= 20 && tab.name.length <= 60 && (tab.chip ?? "").length <= 12));
  }
});

test("a build made from a circuit is drawn like a written one: every position fits the panel, the board stays up for the meter check, and each wire's step lights its own", async () => {
  for (const starter of starters) {
    const guide = guideFrom(starter.circuit, { id: `starter-${starter.id}`, title: starter.name });
    const walk = createWalk();
    walk.beginGuide(guide);
    for (const [index, step] of guide.steps.entries()) {
      const where = `${starter.id} ${step.id}`;
      const bench = made(fromWalk(walk.place() as NonNullable<ReturnType<typeof walk.place>>) as Adapted);
      const shown = await page(bench);
      const tab = shown.tabs.find((one) => one.id === "bench");
      const body = tab?.body as LookBody;
      fits(body, where);
      assert.equal(JSON.stringify(body).includes("…"), false, `${where} is said whole`);
      assert.deepEqual([body.kick, tab?.name, bench.id], [`Step ${index + 1} of ${guide.steps.length}`, step.short, guide.id], where);
      const draw = body.draw as { thing: string; lit: { parts: string[]; joins: string[] } };
      if (step.kind !== "words" && step.kind !== "power") assert.equal(draw.thing, "circuit", where);
      if (step.wire !== undefined) assert.deepEqual(draw.lit, { parts: [], joins: [step.wire] }, where);
      walk.move("next");
    }
  }
});

test("the drawing says what a guide's step picks up, and a page that isn't a guide's never does, whatever else is open", async () => {
  const build = { kind: "part" as const, need: null, mark: null, live: null, note: null, saw: null };
  const asked: boolean[] = [];
  const read = async (bench: Bench, guest: boolean) => {
    const look = benchLook({ read: async () => bench, build: (to) => { asked.push(to); return build; } });
    const shown = await look?.({ tab: null, guest, now, picked: null });
    return (shown?.tabs.find((tab) => tab.id === "bench")?.body?.draw as { build?: unknown }).build;
  };
  assert.deepEqual([await read(walkAt("door", 1), false), await read(walkAt("door", 1), true)], [build, build]);
  assert.deepEqual(asked, [false, true]);
  assert.equal(await read(none, true), undefined, "a guest whose page is empty isn't told what his guide needs");
  assert.equal(asked.length, 2);
});

test("a step whose first sentence is longer than the panel is broken between words and carried on under the drawing, never lost", () => {
  const long = `Turn the lid over ${"and round again ".repeat(14)}until it clicks.`;
  const { sub, over } = fitted(long);
  assert.ok(sub.length <= subMost && sub.endsWith("…") && over.startsWith("…"));
  assert.equal(`${sub.slice(0, -1)} ${over.slice(1)}`, long);
  assert.deepEqual(fitted("x".repeat(subMost + 20)).over, "", "one word that long is only cut");
});
