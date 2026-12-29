import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { doneMost, sayMost, shortMost, type Guide } from "../guides/guides.js";
import { createWalk, pieceCantWaitSay } from "../guides/walk.js";
import { boxLaidOut, platesOf3mf } from "./fixtures.js";
import { createLookCount, mostLooksADay as looksADay, readLooksDay } from "../benchcam/looks.js";
import { createStepsDesk, stepsFailureKeptMs, stepsFailureSays, stepsWaitMs, stepsWorkMs, type StepsAsk } from "./desk.js";
import { buildGuide, howWords, modelOfGuide, mostNamed, severalWords, sizeWords, stepShorts, stopName, theName, together } from "./guide.js";
import type { Builds } from "./builds.js";
import { cantTellPieceSay, goesWords, isHolding, matchesSay, noStepSay, notSureWhichSay, pieceContext, pieceSays, type PieceSeen } from "./look.js";
import type { Apart } from "./pieces.js";
import { modelNamed } from "./routes.js";
import { mostSteps, notInAnyStep, readKeptSteps, readNames, readStep, readSteps, readWritten, settled, stepWords, type KeptSteps, type PieceStep } from "./steps.js";
import { benchPieces } from "./setup.js";
import { createStepsStore, readStepsFile } from "./store.js";

const ids = ["p1", "p2", "p3"];
const step = (more: Partial<PieceStep> = {}): PieceStep => ({ say: "Stand the box on the desk.", done: "It sits flat.", pieces: ["p1"], on: null, where: "start", way: "as-printed", holds: "rest", ...more });
const lid = step({ say: "Put the lid on top, smooth side up.", done: "It lies flat all round.", pieces: ["p2"], on: "p1", where: "above", way: "upside-down", holds: "rest" });
const pin = step({ say: "Push the pin through both hinges.", done: "The lid swings.", pieces: ["p3"], on: "p1", where: "back", way: "on-its-side", holds: "push" });
const kept: KeptSteps = { by: "claude", edited: false, sure: "medium", at: "2026-12-23T10:00:00.000Z", names: { p2: "lid" }, steps: [step(), lid, pin] };
const piece = (id: string, name: string, plate: number | null = 1) => ({ id, name, size: [60, 40, 25] as [number, number, number], plate, min: [0, 0, 0] as [number, number, number], max: [60, 40, 25] as [number, number, number], yaw: 0, middle: [30, 20, 12.5] as [number, number, number] });
const apart: Apart = { pieces: [piece("p1", "box"), piece("p2", "Lid v2"), piece("p3", "Piece 3", 2)], places: "rough", joined: false, tooMany: null };

test("a step is exactly its seven fields from fixed lists, with the model's own pieces, and its words are cleaned and capped", () => {
  assert.deepEqual(readStep(step(), ids), step());
  for (const [why, bad] of Object.entries({
    "an extra field": { ...step(), link: "x" },
    "a missing field": { say: "x", done: "y" },
    "a piece it hasn't got": step({ pieces: ["p4"] }),
    "a piece twice": step({ pieces: ["p1", "p1"] }),
    "a place not on the list": { ...step(), where: "somewhere" },
    "a way up not on the list": { ...step(), way: "sideways" },
    "a hold not on the list": { ...step(), holds: "magic" },
    "no words": step({ say: " \u200b " }),
    "a wrong neighbour": step({ on: "p9" }),
    "not an object": ["a"],
  })) assert.equal(readStep(bad, ids), null, why);
  const cleaned = readStep(step({ say: `Go to https://bad.example/x now\u202e <b>and</b>\n${"word ".repeat(200)}`, done: "See www.bad.example today" }), ids);
  assert.ok(cleaned !== null && cleaned.say.length <= sayMost && !/https|<|\n|\u202e/.test(cleaned.say) && cleaned.done === "See today");
  assert.equal(stepWords("x".repeat(doneMost * 8 + 1), doneMost), null);
  assert.deepEqual([stepWords("press it down, then stop moving", 20), stepWords(stepWords("press it down, then stop moving", 20), 20), stepWords("y".repeat(30), 20)?.length], ["press it down\u2026", "press it down\u2026", 20], "too long is cut between words, and cutting it twice changes nothing");
});

test("steps are 1 to 40, the first piece is always the start, and a piece can only go on one that's there already", () => {
  assert.equal(readSteps([], ids), null);
  assert.equal(readSteps(Array.from({ length: mostSteps + 1 }, () => step()), ids), null);
  assert.equal(readSteps([step(), { ...step(), where: "x" }], ids), null, "one bad step refuses them all");
  const read = readSteps([step({ pieces: [], where: "inside" }), step({ where: "above", on: "p3" }), step({ pieces: ["p2"], where: "above", on: "p3" }), step({ pieces: ["p3"], where: "inside", on: "p1" })], ids);
  assert.deepEqual(read?.map((one) => [one.where, one.on]), [["inside", null], ["start", null], ["above", null], ["inside", "p1"]]);
  assert.deepEqual(settled(read as PieceStep[]), read, "settling twice changes nothing");
  assert.deepEqual(notInAnyStep([step(), lid], ids), ["p3"]);
});

test("what Claude answers is exactly names, steps and how sure, and anything else is refused whole", () => {
  const good = { names: [{ piece: "p2", name: "the lid" }], steps: [step(), lid], sure: "high" };
  assert.deepEqual(readWritten(good, ids), { names: [{ piece: "p2", name: "the lid" }], steps: [step(), lid], sure: "high" });
  for (const bad of [null, [], { ...good, extra: 1 }, { ...good, sure: "certain" }, { ...good, names: [{ piece: "p2", name: "a" }, { piece: "p2", name: "b" }] }, { ...good, names: [{ piece: "p7", name: "a" }] }, { ...good, steps: "none" }]) assert.equal(readWritten(bad, ids), null, JSON.stringify(bad));
  assert.equal(readNames([{ piece: "p1", name: "\u200b" }], ids), null);
});

test("steps are kept in one private file, go with their model, and a damaged file is never written over", async () => {
  const dir = await mkdtemp(join(tmpdir(), "steps-"));
  const store = createStepsStore({ dir, now: () => new Date("2026-12-23T10:00:00.000Z") });
  const { at, ...given } = kept;
  assert.deepEqual([await store.get("00000001"), await store.put("00000001", given)], [null, kept]);
  const file = join(dir, "models", "steps.json");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await createStepsStore({ dir }).get("00000001"), kept, "still there after a restart");
  assert.deepEqual((await store.held()).items, 1);
  assert.deepEqual([await store.remove("00000001"), await store.remove("00000001"), await store.get("00000001")], [true, false, null]);
  await store.put("00000002", given);
  assert.equal(await store.forget(), 1);
  assert.equal(await store.get("00000002"), null);
  await mkdir(join(dir, "models"), { recursive: true });
  await writeFile(file, '{"models":{"00000001":{"steps":[]}}}');
  const damaged = createStepsStore({ dir });
  await assert.rejects(() => damaged.put("00000003", given), /right shape/);
  assert.equal(await readFile(file, "utf8"), '{"models":{"00000001":{"steps":[]}}}');
  assert.equal(readStepsFile("nope"), null);
  assert.equal(readKeptSteps({ ...kept, names: { p99: "x" } }), null);
  assert.ok(at);
});

test("the desk hands a picture over once and drops it, takes one answer in the right shape, and says plainly what went wrong", () => {
  const ask: StepsAsk = { model: "0000000a", title: "Box", places: "rough", pieces: ids.map((id) => ({ id, name: id, size: [1, 2, 3], plate: 1 })), words: null, picture: Buffer.from([1, 2, 3]) };
  const desk = createStepsDesk();
  const work = desk.ask(ask, 0) as string;
  assert.deepEqual([desk.ask(ask, 1), desk.busy(1), desk.view("0000000a", 1), desk.view("0000000b", 1).working, desk.held()], [null, true, { working: true, failed: null }, false, { asks: 1, bytes: 3 }]);
  assert.deepEqual(desk.answer(work, {}, 2), { changed: "wrong state" }, "nobody has taken it yet");
  assert.equal(desk.take(2)?.work, work);
  assert.deepEqual([desk.take(3), desk.held()], [null, { asks: 1, bytes: 0 }]);
  assert.deepEqual(desk.answer("f".repeat(16), {}, 3), { changed: "unknown" });
  const answered = desk.answer(work, { names: [], steps: [step(), lid], sure: "low" }, 4);
  assert.deepEqual(answered.changed === "done" ? [answered.model, answered.written.steps.length] : answered, ["0000000a", 2]);
  const second = desk.ask(ask, 5) as string;
  desk.take(6);
  assert.deepEqual(desk.answer(second, { names: [], steps: [step({ pieces: ["p9"] })], sure: "low" }, 7), { changed: "bad answer" });
  assert.equal(desk.view("0000000a", 8).failed, stepsFailureSays["bad-answer"]);
  assert.equal(desk.view("0000000a", 8 + stepsFailureKeptMs).failed, null);
  desk.ask(ask, 1e6);
  assert.equal(desk.view("0000000a", 1e6 + stepsWaitMs).failed, stepsFailureSays["no-jarvis"]);
  desk.ask(ask, 2e6);
  desk.take(2e6);
  assert.equal(desk.view("0000000a", 2e6 + stepsWorkMs).failed, stepsFailureSays["too-slow"]);
  desk.ask(ask, 3e6);
  assert.deepEqual([desk.drop("guest", 3e6), desk.take(3e6), desk.view("0000000a", 3e6).failed], [true, null, stepsFailureSays.guest]);
  for (const [at, why] of [[32e5, "guest"], [34e5, "locked"]] as const) {
    desk.ask(ask, at);
    desk.take(at);
    assert.deepEqual([desk.drop(why, at), desk.view("0000000a", at)], [true, { working: false, failed: stepsFailureSays[`${why}-late`] }]);
    assert.doesNotMatch(stepsFailureSays[`${why}-late`], /nothing was sent/);
  }
  desk.ask(ask, 4e6);
  desk.gone("0000000a");
  assert.deepEqual([desk.busy(4e6), desk.view("0000000a", 4e6)], [false, { working: false, failed: null }]);
});

test("sixty pictures a day go to Claude, and the count starts again the next day", () => {
  const count = createLookCount();
  const day = Date.parse("2026-12-23T12:00:00Z");
  for (let i = 0; i < looksADay; i++) assert.equal(count.spend(day), true);
  assert.deepEqual([count.spend(day), count.today(day), count.spend(day + 86_400_000), count.today(day + 86_400_000)], [false, 60, true, 1]);
});

test("a hub that restarts doesn't hand out the day's sixty again, and a count file it can't make sense of is only a fresh start", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "looks-")), "bench-looks.json");
  const day = Date.parse("2026-12-23T12:00:00Z");
  const count = createLookCount(3, file);
  assert.deepEqual([count.spend(day), count.spend(day)], [true, true]);
  for (let tries = 0; tries < 200 && createLookCount(3, file).today(day) !== 2; tries++) await new Promise((done) => setTimeout(done, 5));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const after = createLookCount(3, file);
  assert.deepEqual([after.today(day), after.spend(day), after.spend(day), after.today(day + 86_400_000)], [2, true, false, 0]);
  for (const odd of ["", "{}", '{"date":"2026-12-23","count":-1}', '{"date":"2026-12-23","count":1,"more":1}', "[]"]) assert.deepEqual(readLooksDay(odd), { date: "", count: 0 }, odd);
});

test("the walk-through made from the steps has every one of his words, and each says which piece to pick up", () => {
  const guide = buildGuide({ id: "0000000a", title: "Hinge box" }, apart, kept);
  assert.deepEqual([guide.id, guide.title, guide.starter, modelOfGuide(guide.id), modelOfGuide("room")], ["model-0000000a", "Hinge box", null, "0000000a", null]);
  assert.deepEqual(guide.steps.map((one) => [one.id, one.kind, one.need?.kind, one.need?.name, one.need?.look]), [["s1", "piece", "piece", "box", "60 by 40 mm, 25 mm tall as printed, on plate 1"], ["s2", "piece", "piece", "lid", "60 by 40 mm, 25 mm tall as printed, on plate 1"], ["s3", "piece", "piece", "Piece 3", "60 by 40 mm, 25 mm tall as printed, on plate 2"]]);
  const walk = createWalk();
  assert.equal(walk.beginGuide(guide)?.say, "Hinge box, in 3 steps. Say next step when each is done. Step 1. Stand the box on the desk.");
  assert.equal(walk.move("next")?.say, "Step 2 of 3. Put the lid on top, smooth side up.");
  assert.equal(walk.move("again")?.say, "Put the lid on top, smooth side up.");
  assert.equal(walk.move("where")?.say, "Hinge box, step 2 of 3. Done when: It lies flat all round.");
  assert.equal(walk.show("red")?.say, "This step has no wires to show.");
  assert.deepEqual([walk.move("step", 3)?.view.step, walk.move("step", 1)?.view.step], [3, 1], "with no power in it, any step can be gone to");
  assert.equal(walk.beginGuide({ ...guide, steps: [] } as Guide), null);
});

test("a step with more pieces than he'd read out is a count of them, so the longest names still fit the TV's page", () => {
  const long = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`p${index + 1}`, `Bracket number ${index + 1} for the outer frame`.padEnd(40, "x")]));
  for (let count = 0; count <= 12; count += 1) {
    const all = step({ pieces: Object.keys(long).slice(0, count), way: "upside-down" });
    for (const one of [all, { ...all, where: "right" as const, on: "p12", holds: "push" as const }]) assert.ok(howWords(one, long).length <= 230, `${count}: ${howWords(one, long).length}`);
    assert.ok(severalWords(all.pieces.map((id) => long[id])).length <= 130);
  }
  assert.deepEqual([severalWords(["a", "b", "c"]), severalWords(["a", "b", "c", "d"]), mostNamed], ["a, b and c", "4 pieces", 3]);
  assert.deepEqual([howWords(step({ pieces: ["p1", "p2", "p3", "p4"] }), long), howWords(step({ pieces: ["p1", "p2"] }), { p1: "left side", p2: "right side" })], ["4 pieces, the way up they were printed.", "The left side and the right side, the way up they were printed."]);
  const pieces = Array.from({ length: 5 }, (_, index) => piece(`p${index + 1}`, `leg ${index + 1}`));
  const guide = buildGuide({ id: "0000000a", title: "Table" }, { ...apart, pieces }, { ...kept, names: {}, steps: [step({ pieces: pieces.map((one) => one.id) })] });
  assert.deepEqual(guide.steps[0].need, { kind: "piece", name: "5 pieces", look: "", count: 5 });
});

test("each step has a short name of its own for the wall's bar, and says where the piece goes and what holds it", () => {
  const guide = buildGuide({ id: "0000000a", title: "Hinge box" }, apart, { ...kept, steps: [...kept.steps, step({ pieces: [], holds: "glue" })] });
  assert.deepEqual(guide.steps.map((one) => one.short), ["Box", "Lid", "Piece 3", "Glue"]);
  assert.deepEqual(guide.steps.map((one) => one.facts), [[["Holds", "it just sits there"]], [["Goes", "on top of the box"], ["Which way", "upside down"]], [["Goes", "behind the box"], ["Which way", "on its side"]], []]);
  assert.deepEqual(guide.steps.map((one) => one.goes), [{ pieces: ["p1"], on: null, where: "start", way: "as-printed" }, { pieces: ["p2"], on: "p1", where: "above", way: "upside-down" }, { pieces: ["p3"], on: "p1", where: "back", way: "on-its-side" }, { pieces: [], on: null, where: "start", way: "as-printed" }]);
  assert.deepEqual(guide.model, { places: "rough", pieces: [{ id: "p1", name: "box" }, { id: "p2", name: "lid" }, { id: "p3", name: "Piece 3" }] });
  const names = { p1: "The left side panel of the frame", p2: "left side panel of the door", p3: "Supercalifragilisticexpialidocious", p4: "Threaded standoff 11", p5: "Threaded standoff 12", p6: "lid", p7: "Lid" };
  const all = [["p1"], ["p2"], ["p3"], ["p4"], ["p5"], ["p6"], ["p7"], ["p1", "p2", "p3"], ["p6", "p7"], [], []].map((pieces) => step({ pieces }));
  assert.deepEqual(stepShorts(all, names), ["Left side panel", "Left side 2", "Supercalifragili", "Threaded 11", "Threaded 12", "Lid", "Lid 2", "Left side + 2", "Lid + 1", "Check", "Check 2"]);
  assert.deepEqual(stepShorts([[], [], [], [], ["p6", "p7"], ["p6", "p7"], ["p6", "p7"]].map((pieces) => step({ pieces })), names), ["Check", "Check 2", "Check 3", "Check 4", "Lid + 1", "Lid + 1 2", "Lid + 1 3"]);
  const many = Array.from({ length: mostSteps }, () => step({ pieces: ["p3"] }));
  const shorts = stepShorts(many, names);
  assert.ok(new Set(shorts.map((one) => one.toLowerCase())).size === mostSteps && shorts.every((one) => one.length <= shortMost));
  assert.deepEqual(buildGuide({ id: "0000000a", title: "x" }, apart, { ...kept, names: { p1: "a very long name for quite a small box" } }).steps[1].facts, [["Which way", "upside down"]], "a place that won't fit whole is left to the step's own words");
});

test("another first isn't on offer for a printed model, and he's told why and what to do instead", () => {
  const walk = createWalk();
  walk.beginGuide(buildGuide({ id: "0000000a", title: "Hinge box" }, apart, kept));
  assert.deepEqual([walk.move("later")?.say, walk.open()?.step], [pieceCantWaitSay, 1]);
});

test("a finished build is told once, and putting steps right never counts as finishing", () => {
  const finished: string[] = [];
  const walk = createWalk({ finished: (guide) => finished.push(guide.id) });
  const guide = buildGuide({ id: "0000000a", title: "Hinge box" }, apart, kept);
  walk.beginGuide(guide);
  walk.move("step", 3);
  walk.drop();
  walk.beginGuide(guide, { index: 2 });
  assert.deepEqual([finished, walk.open()?.step], [[], 3]);
  walk.close();
  assert.deepEqual(finished, ["model-0000000a"]);
});

test("where a piece goes is said in plain words, a guess for a new name and all", () => {
  const names = { p1: "box", p2: "lid", p3: "Piece 3" };
  assert.deepEqual([howWords(step(), names), howWords(lid, names), howWords(step({ pieces: ["p3"], on: null, where: "inside", holds: "glue" }), names), howWords(step({ pieces: [] }), names)], ["The box, the way up it was printed.", "On top of the box, upside down from how it was printed. It just sits there.", "Inside what's done so far. Glue holds it.", ""]);
  assert.deepEqual([theName("The base"), theName("Ring 8"), theName("USB cover")], ["the base", "ring 8", "the USB cover"]);
  assert.deepEqual([stopName(step({ pieces: ["p1", "p2"] }), names), stopName(step({ pieces: ["p1", "p2"] }), { p1: "left side panel", p2: "right side panel" })], ["box and lid", "left side panel and 1 more"]);
  assert.deepEqual([theName("The base"), theName("Piece 3"), theName("lid"), together(["a", "b", "c"]), sizeWords([62.4, 40, 3.25])], ["the base", "piece 3", "the lid", "a, b and c", "62 by 40 mm, 3.3 mm tall"]);
  assert.deepEqual([stopName(lid, names), stopName(step({ pieces: ["p1", "p2", "p3"] }), names), stopName(step({ pieces: [], holds: "glue" }), names), stopName(step({ pieces: [] }), names)], ["lid", "box and 2 more", "Glue", "Check"]);
});

test("his answer to a look is one of a few fixed sentences, never says safe or right, and says so when he can't tell", () => {
  const context = pieceContext("Hinge box", apart, kept, 2, false);
  assert.deepEqual(context.step, { say: lid.say, done: lid.done, how: "On top of the box, upside down from how it was printed. It just sits there.", pieces: ["p2"] });
  const seen = (more: Partial<PieceSeen> = {}): PieceSeen => ({ verdict: "right", board: "seen", sure: "high", findings: [], piece: null, ...more });
  assert.equal(pieceSays(seen(), context), matchesSay);
  assert.equal(pieceSays(seen({ sure: "low" }), context), cantTellPieceSay);
  assert.equal(pieceSays(seen({ board: "partly" }), context), cantTellPieceSay, "half a view is never a yes");
  assert.equal(pieceSays(seen({ findings: [{ kind: "piece-missing", part: "p2" }] }), context), cantTellPieceSay, "a yes with a fault in it isn't a yes");
  assert.equal(pieceSays(seen({ verdict: "wrong", findings: [{ kind: "piece-wrong-way", part: "p2" }] }), context), "Not yet. The lid looks the wrong way round.");
  assert.equal(pieceSays(seen({ verdict: "wrong", findings: [{ kind: "piece-not-home", part: "p2" }, { kind: "piece-wrong-place", part: "p3" }, { kind: "piece-missing", part: "p1" }] }), context), "Not yet. The lid doesn't look all the way in yet. Piece 3 looks to be in the wrong place.");
  assert.equal(pieceSays(seen({ verdict: "wrong", findings: [{ kind: "wrong-hole", part: "p2" }] }), context), cantTellPieceSay, "a reason that isn't about pieces is no reason");
  const holding = { ...context, holding: true };
  assert.deepEqual([pieceSays(seen({ piece: "p3" }), holding), pieceSays(seen({ piece: "p3", sure: "low" }), holding), pieceSays(seen(), holding)], ["I think that's piece 3.", notSureWhichSay, notSureWhichSay]);
  const goes = goesWords(apart, { ...kept, steps: [step(), lid] });
  assert.deepEqual([pieceSays(seen({ piece: "p2" }), holding, goes), pieceSays(seen({ piece: "p1" }), holding, goes), pieceSays(seen({ piece: "p3" }), holding, goes)], ["I think that's the lid. That's step 2: on top of the box, upside down from how it was printed. It just sits there.", "I think that's the box. That's step 1: the box, the way up it was printed.", `I think that's piece 3. ${noStepSay}`]);
  assert.equal(pieceSays(seen({ piece: "p2", sure: "low" }), holding, goes), notSureWhichSay, "and a piece he isn't sure of is never given a place");
  for (const words of [matchesSay, cantTellPieceSay, notSureWhichSay]) assert.doesNotMatch(words, /\b(?:safe|correct|right)\b/i);
  assert.deepEqual([isHolding("part"), isHolding("where"), isHolding("piece"), isHolding("why")], [true, true, false, false]);
});

test("at the bench, a piece he holds up is given its step, and a look at a step isn't", async () => {
  const builds = { context: async (_id: string, at: number, holding: boolean) => pieceContext("Hinge box", apart, kept, at, holding), goes: async () => goesWords(apart, kept) } as unknown as Builds;
  const pieces = benchPieces(builds);
  const held = await pieces.context("model-0000000a", 1, true);
  const check = await pieces.context("model-0000000a", 1, false);
  assert.ok(held !== null && check !== null);
  const answer: PieceSeen = { verdict: "right", board: "seen", sure: "high", findings: [], piece: "p2" };
  assert.deepEqual([pieces.says(answer, held), pieces.says(answer, check)], ["I think that's the lid. That's step 2: on top of the box, upside down from how it was printed. It just sits there.", matchesSay]);
  assert.equal(await pieces.context("room", 1, true), null);
});

test("a model is found by its name as he'd say it, and two that match are a question, not a guess", () => {
  const models = [{ title: "Phone stand (5 pieces)" }, { title: "Hinge box" }, { title: "Small hinge box" }, { title: "Lamp" }];
  assert.deepEqual([modelNamed(models, "the phone stand"), modelNamed(models, "hinge box"), modelNamed(models, "box"), modelNamed(models, "bike"), modelNamed(models, "the ")], [models[0], models[1], "several", "none", "none"]);
});

test("the test models are what they say they are", () => {
  assert.ok(platesOf3mf(boxLaidOut).length > 500);
});
