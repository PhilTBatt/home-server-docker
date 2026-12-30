import assert from "node:assert/strict";
import { test } from "node:test";
import { kinds, type Kind } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { plainName } from "../guides/looks.js";
import { guideFrom } from "../guides/make.js";
import { benchCircuit, benchGuide, nothingWrong } from "./test-rig.js";
import { asks, dangers, sures, troubleKinds, unsureKinds } from "./read.js";
import type { BenchAsk, Ended, LookAnswer, LookFailure, LookFinding, StepNow } from "./types.js";
import * as words from "./words.js";

const wire: StepNow = { key: 1, id: "w3", step: 5, of: 8, title: "A bench build", say: "Green wire from f20 to f24.", done: "Both ends are in.", kind: "wire", need: { kind: "wire", name: "green wire", look: "", colour: "green" }, mark: { holes: ["f20", "f24"], wire: { from: "f20", to: "f24", colour: "green" }, part: null }, board: "half" };
const led: StepNow = { ...wire, id: "led1", step: 2, say: "The red LED goes in b9 and b12.", kind: "part", need: { kind: "led", name: "red LED", look: "", colour: "red" }, mark: { holes: ["b9", "b12"], wire: null, part: "led1" } };
const rail: StepNow = { ...wire, id: "w2", mark: { holes: ["c12", "tn12"], wire: { from: "c12", to: "tn12", colour: "blue" }, part: null } };
const power: StepNow = { ...wire, id: "power", kind: "power", need: null, mark: null, say: "Now clip the battery on." };
const steps = [wire, led, rail, power];
const holes = ["a1", "c12", "e13", "f20", "g13", "j30", "tp5", "tn12", "bp1", "bn30"];
const failures: LookFailure[] = ["claude-failed", "bad-answer", "too-slow", "no-jarvis", "guest", "locked"];
const ends: Ended[] = ["stopped", "idle", "quiet", "taken", "guest", "locked", "none"];
const findingKinds: LookFinding["kind"][] = ["missing-part", "extra-part", "wrong-hole", "wrong-way-round", "missing-wire", "extra-wire", "wrong-value", "cant-see", "dull-joint", "bridged-joint", "no-solder", "piece-missing", "piece-wrong", "piece-wrong-way", "piece-wrong-place", "piece-not-home"];

function* findings(): Generator<LookFinding> {
  for (const kind of findingKinds) for (const sure of sures) for (const more of [{}, { part: "r1" }, { part: "led1" }, { part: "gone9" }, { wire: "w1" }, { wire: "w3", hole: "f21" }, { wire: "w3", hole: "f23" }, { part: "led1", hole: "b11" }, { hole: "c14" }, { hole: "tp5" }, { row: "12" }, { row: "c" }, { row: "tp" }]) yield { kind, sure, ...more };
}

function* answers(): Generator<LookAnswer> {
  const things: LookAnswer["thing"][] = [null, { kind: "unknown", value: null, colour: null }, { kind: "wire", value: null, colour: "green" }, { kind: "wire", value: null, colour: null }, { kind: "wire", value: null, colour: "purple" }, { kind: "led", value: null, colour: "blue" }, { kind: "resistor", value: 220, colour: null }, { kind: "resistor", value: 470, colour: null }, ...kinds.map((kind) => ({ kind, value: null, colour: null }))];
  for (const sure of sures) {
    for (const thing of things) yield { ...nothingWrong, sure, thing };
    for (const board of ["seen", "partly", "not-seen"] as const) for (const verdict of ["right", "wrong", "cant-tell"] as const) for (const danger of [null, ...dangers]) yield { ...nothingWrong, sure, board, verdict, danger };
    for (const finding of findings()) yield { ...nothingWrong, sure, verdict: "wrong", findings: [finding, { kind: "cant-see", row: "12", sure: "high" }, { ...finding, sure: "low" }, { kind: "missing-wire", wire: "w2", sure: "medium" }] };
    for (const finding of findings()) yield { ...nothingWrong, sure, findings: [finding] };
  }
}

const everyOne: Record<string, () => unknown[]> = {
  counted: () => [0, 1, 7, 40].map(words.counted),
  capital: () => ["the red wire"].map(words.capital),
  placeWords: () => holes.map(words.placeWords),
  holesWords: () => [[], ["a1"], ["tp5", "a1"], holes].map(words.holesWords),
  rowWords: () => ["a", "12", "tp"].map(words.rowWords),
  valueWords: () => kinds.flatMap((kind) => [null, 1e-10, 1e-8, 1e-5, 220, 4700, 2e6].map((value) => words.valueWords(kind, value))),
  thingWords: () => kinds.flatMap((kind) => [words.thingWords({ kind }), words.thingWords({ kind, value: 9, colour: "red" })]),
  an: () => ["LED", "resistor", "8 volt battery"].map(words.an),
  partWords: () => ["r1", "led1", "gone9"].flatMap((id) => [words.partWords(benchCircuit, id), words.partWords(null, id)]),
  wireWords: () => ["w1", "gone9"].flatMap((id) => [words.wireWords(benchCircuit, id), words.wireWords(null, id)]),
  wayRound: () => [null, ...kinds].flatMap((kind) => [words.wayRound(kind, ["a1", "a2"]), words.wayRound(kind, [])]),
  briefStep: () => steps.map(words.briefStep),
  openedWith: () => [words.openedWith(wire.say)],
  tickedThen: () => [words.tickedThen(wire.say)],
  stoppedAt: () => ends.flatMap((why) => [words.stoppedAt(why, wire), words.stoppedAt(why, null)]),
  wrongNote: () => [words.wrongNote(3, "That looks like it's in d5, and it wants e5. Check it.")],
  outWords: () => [null, ...holes].flatMap((hole) => [null, ...holes].map((want) => words.outWords("the blue wire", hole, want))),
  verdictWrong: () => steps.flatMap((step) => (["end", "part", "way-round"] as const).flatMap((what) => ([null, "blue"] as const).flatMap((colour) => [words.verdictWrong({ kind: "wrong", what, hole: "f14", want: "f15", colour }, step), words.verdictWrong({ kind: "wrong", what, hole: null, want: null, colour }, null)]))),
  doItYourself: () => [null, ...steps].map(words.doItYourself),
  stepThing: () => [null, ...steps].map(words.stepThing),
  stepMatches: () => steps.map(words.stepMatches),
  verdictLater: () => [null, ...steps].flatMap((step) => (["end", "part", "way-round"] as const).map((what) => words.verdictLater({ kind: "wrong", what, hole: "f14", want: "f15", colour: null }, step))),
  wrongsIn: () => [],
  hiddenWords: () => [["12"], ["12", "12", "c"], ["12", "15", "tp"], ["1", "2", "3", "4", "5"], Array.from({ length: 20 }, (_, at) => String(at + 1))].map((rows) => words.hiddenWords(rows.map((row) => ({ kind: "cant-see", row, sure: "high" })))),
  notPowerYet: () => [1, 2, 3, 9].map((count) => words.notPowerYet(Array.from({ length: count }, (_, at) => `The blue wire's in c1${at}, it wants d12.`))),
  stillHeld: () => [words.sayNext, words.doItYourself(wire)].map(words.stillHeld),
  byTouch: () => [words.sayNext, words.holdOn, words.sortedNow, words.doItYourself(wire), words.stillHeld(words.doItYourself(wire)), "Red wire."].map(words.byTouch),
  unsureWords: () => unsureKinds.flatMap((why) => [null, ...steps].map((step) => words.unsureWords(why, step))),
  cannotWords: () => [...unsureKinds, "anything else he typed"].map(words.cannotWords),
  pointedWords: () => [null, ...steps].flatMap((step) => [words.pointedWords({ holes: [], sure: false }, step), ...holes.flatMap((hole) => [words.pointedWords({ holes: [hole], sure: true }, step), words.pointedWords({ holes: [hole], sure: false }, step), ...holes.map((other) => words.pointedWords({ holes: [hole, other], sure: false }, step))])]),
  joinedAnyway: () => [],
  findingWords: () => [...findings()].flatMap((finding) => [words.findingWords(finding, benchCircuit), words.findingWords(finding, null)]),
  dangerWords: () => dangers.flatMap((danger) => sures.map((sure) => words.dangerWords(danger, sure))),
  thingSeen: () => [...answers()].map(words.thingSeen),
  whereItGoes: () => [...answers()].flatMap((answer) => [words.whereItGoes(answer, benchCircuit, null), words.whereItGoes(answer, null, wire), ...steps.map((step) => words.whereItGoes(answer, benchCircuit, step))]),
  lookedWords: () => [...answers()].flatMap((answer) => asks.filter((ask): ask is Exclude<BenchAsk, "point"> => ask !== "point").flatMap((ask) => [words.lookedWords(answer, { ask, step: null, circuit: null }), words.lookedWords(answer, { ask, step: wire, circuit: benchCircuit }), words.lookedWords(answer, { ask, step: wire, circuit: benchCircuit, past: true })]).flatMap((told) => (told.wrong === null ? [told.say] : [told.say, told.wrong]))),
  notPowered: () => [words.notPowered(14)],
  lightWords: () => (["lit", "button", "code", "never"] as const).flatMap((found) => [words.lightWords(["the red LED"], found), words.lightWords(["the red LED", "the blue LED"], found)]),
  tryFirst: () => [words.tryFirst(benchCircuit), words.tryFirst({ ...benchCircuit, parts: [] })],
};

function every(): string[] {
  const said: string[] = [];
  for (const [name, value] of Object.entries(words)) {
    if (typeof value === "string") said.push(value);
    else if (typeof value === "object") said.push(...Object.values(value as Record<string, string>));
    else {
      const make = everyOne[name];
      assert.ok(make !== undefined, `words.ts has a new function, ${name}: add it here so its sentences are read too`);
      for (const one of make()) said.push(one as string);
    }
  }
  return said;
}

test("nothing he can say at the bench calls a circuit safe, correct or definite, whatever was found", () => {
  const said = every();
  assert.ok(new Set(said).size > 500, `only ${new Set(said).size} different sentences were made`);
  for (const one of said) {
    assert.equal(typeof one, "string");
    assert.doesNotMatch(one, /\b(?:safe|safely|safety|correct|correctly|definitely|certainly|guaranteed?)\b/i, one);
    assert.doesNotMatch(one, /undefined|null|NaN|\[object|  |\{|\}/, one);
    assert.ok(one.length <= 330, `${one.length} characters: ${one}`);
  }
});

test("a short step is just the thing and its holes, and a step about the meter, a look or power is never cut short", () => {
  assert.equal(words.briefStep(wire), "Green wire: f20 to f24.");
  assert.equal(words.briefStep(rail), "Blue wire: c12 to the bottom minus rail.");
  assert.equal(words.briefStep(led), "Red LED: b9 and b12. The long leg goes in b9.");
  for (const kind of ["check", "look", "power", "words", "piece", "solder"] as const) assert.equal(words.briefStep({ ...wire, kind }), wire.say, kind);
});

test("pointing at a hole says which way to go as the board looks on the TV", () => {
  const at = (step: StepNow, sure: boolean, ...pointed: string[]) => words.pointedWords({ holes: pointed, sure }, step);
  const one: StepNow = { ...wire, mark: { holes: ["e13", "tp5"], wire: { from: "e13", to: "tp5", colour: "green" }, part: null } };
  assert.equal(at(one, true, "e12"), "That's column 12, you want column 13, one to the right.");
  assert.equal(at(one, true, "b16"), "That's column 16, you want column 13, three to the left.");
  assert.equal(at(one, true, "e13"), "Yes, that's e13. The other end goes in the bottom plus rail.");
  assert.equal(at(one, true, "tp5"), "Yes, that's the bottom plus rail. The other end goes in e13.");
  assert.equal(at(one, true, "tp9"), "Yes, that's the bottom plus rail, and any hole along it works.");
  assert.equal(at(one, true, "c13"), "That's the right column. The drawing uses e13, and c13 is joined to it, so either works.");
  assert.equal(at(one, true, "g13"), "That's g13, the wrong side of the middle gap. You want e13, across the gap.");
  assert.equal(at(one, true, "g11"), "That's g11, the wrong side of the middle gap. You want e13, across the gap and two to the right.");
  assert.equal(at(one, true, "tn5"), "That's the bottom minus rail. You want the bottom plus rail, one down.");
  assert.equal(at(one, false, "e12"), "I think that's column 12, you want column 13, one to the right.");
  assert.equal(at(one, false, "e12", "e13"), "It could be e12 or e13: move your finger off a touch.");
  assert.equal(at(one, false, "d13", "e13"), "That's column 13, and it's the one you want.");
  assert.equal(at(one, false), words.noFinger);
  assert.equal(at(led, true, "b9"), "Yes, that's b9. The long leg goes in b9.");
  assert.equal(at(power, true, "e12"), "That's e12.");
  assert.equal(words.pointedWords({ holes: ["tp3"], sure: true }, null), "That's the bottom plus rail.");
});

test("what the look found is said worst first, with where it is and where it goes", () => {
  const told = (answer: Partial<LookAnswer>, ask: Exclude<BenchAsk, "point"> = "step", step: StepNow | null = wire) => words.lookedWords({ ...nothingWrong, ...answer }, { ask, step, circuit: benchCircuit });
  assert.deepEqual(told({ verdict: "wrong", findings: [{ kind: "wrong-hole", wire: "w3", hole: "f23", sure: "high" }] }), { say: "The green wire looks like it's in f23, and it wants f24. Check it.", kind: "wrong", wrong: "The green wire looks like it's in f23, and it wants f24. Check it." });
  assert.equal(told({ verdict: "wrong", findings: [{ kind: "wrong-hole", wire: "w3", hole: "g21", sure: "medium" }] }).say, "The green wire looks like it's in g21, and it wants f20. Check it.");
  assert.equal(told({ findings: [{ kind: "cant-see", row: "12", sure: "high" }] }).say, "I can't see column 12, something's in the way. The rest matches the drawing, as far as I can see.");
  const cant = (row: string): LookFinding => ({ kind: "cant-see", row, sure: "medium" });
  assert.equal(told({ findings: [cant("12"), cant("15")] }).say, "I can't see column 12 or column 15, something's in the way. The rest matches the drawing, as far as I can see.");
  assert.equal(told({ findings: [cant("12"), cant("15"), cant("c")] }).say, "I can't see column 12, column 15 or row c, something's in the way. The rest matches the drawing, as far as I can see.", "every place he couldn't see is named");
  assert.equal(told({ findings: ["1", "2", "3", "4", "5", "6", "7"].map(cant) }).say, "I can't see column 1, column 2 or five other places, something's in the way. The rest matches the drawing, as far as I can see.", "or counted");
  assert.equal(told({ sure: "low", findings: [cant("12")] }).say, "I can't see column 12, something's in the way. Clear it and ask me again.", "nothing matches on a guess");
  assert.equal(told({}).say, words.matchesDrawing);
  assert.equal(told({}, "board").say, `${words.matchesDrawing} ${words.meterFirst}`);
  assert.equal(told({}, "see", power).say, `${words.matchesDrawing} ${words.meterFirst}`);
  assert.equal(told({ board: "partly" }).say, words.partlyMatches);
  assert.equal(told({ sure: "low" }).say, "I can't tell from here. Check it goes from f20 to f24, then say next step.");
  assert.equal(told({ board: "not-seen", verdict: "cant-tell" }).say, words.noBoardInPicture);
  assert.equal(told({ verdict: "wrong" }).say, words.somethingOff);
  const low = told({ verdict: "wrong", findings: [{ kind: "missing-wire", wire: "w1", sure: "low" }, { kind: "extra-part", hole: "c14", sure: "low" }] });
  assert.deepEqual([low.say, low.wrong], ["I'm not sure, but I can't see the red wire from the bottom plus rail to e5. I'm not sure, but there's a part at c14 that isn't in the drawing.", null]);
  const shorted = told({ verdict: "wrong", danger: "short", findings: [{ kind: "extra-wire", hole: "tn5", sure: "high" }] }, "part");
  assert.deepEqual([shorted.kind, shorted.say], ["danger", "Stop, take the power off. Something's joining plus straight to minus. There's a wire at the bottom minus rail that isn't in the drawing."]);
  for (const danger of dangers) for (const sure of sures) assert.match(words.dangerWords(danger, sure), /^Stop, /);
});

test("a look at a step he's gone past says which part it means, and is never said about the one he's on", () => {
  const told = (answer: Partial<LookAnswer>, step: StepNow, ask: Exclude<BenchAsk, "point"> = "step") => words.lookedWords({ ...nothingWrong, ...answer }, { ask, step, circuit: benchCircuit, past: true });
  assert.deepEqual([told({}, wire).say, told({}, led).say], ["Back on step 5. The green wire matches the drawing, as far as I can see.", `Back on step ${led.step}. The red LED matches the drawing, as far as I can see.`], "or the same part again sounds like the one in his hand");
  assert.equal(told({ board: "partly" }, led).say, `Back on step ${led.step}. What I can see of the red LED matches the drawing, but I can't see all of it.`);
  for (const unsure of [{ sure: "low" }, { verdict: "cant-tell" }, { board: "not-seen", verdict: "cant-tell" }, { findings: [{ kind: "cant-see", row: "12", sure: "high" }] }] as Partial<LookAnswer>[]) assert.equal(told(unsure, led).say, `Back on step ${led.step}. I couldn't tell about the red LED, so check that one against the drawing.`, JSON.stringify(unsure));
  assert.equal(told({ verdict: "wrong", findings: [{ kind: "wrong-hole", wire: "w3", hole: "f23", sure: "high" }] }, wire).say, "Back on step 5. The green wire looks like it's in f23, and it wants f24. Check it.");
  assert.equal(told({}, wire, "board").say, `${words.matchesDrawing} ${words.meterFirst}`, "the whole board is still the whole board");
});

test("with no drawing nothing is said to match one, and joints are only ever not seen to be wrong", () => {
  for (const ask of ["step", "board", "why", "see", "piece"] as const) for (const findings of [[], [{ kind: "cant-see", row: "12", sure: "high" }]] as LookFinding[][]) assert.equal(words.lookedWords({ ...nothingWrong, findings }, { ask, step: null, circuit: null }).say, words.noDrawing, ask);
  assert.equal(words.lookedWords(nothingWrong, { ask: "joint", step: null, circuit: null }).say, words.jointsLook);
  assert.doesNotMatch(words.lookedWords({ ...nothingWrong, findings: [{ kind: "cant-see", row: "12", sure: "high" }] }, { ask: "joint", step: null, circuit: null }).say, /matches/);
});

test("the right column on a part whose way round matters says which leg goes there", () => {
  const at = (...pointed: string[]) => words.pointedWords({ holes: pointed, sure: true }, led);
  assert.equal(at("c12"), "That's the right column. The drawing uses b12, and c12 is joined to it, so either works. The short leg goes there, and the long leg goes in b9.");
  assert.equal(at("a9"), "That's the right column. The drawing uses b9, and a9 is joined to it, so either works. The long leg goes there.");
  assert.equal(at("b9", "c9"), "That's column 9, and it's the one you want. The long leg goes there.");
});

test("with the microphone off he says which button, never what to say", () => {
  assert.equal(words.byTouch(`${words.matchesDrawing} ${words.sayNext}`), `${words.matchesDrawing} Tap Done when you're ready.`);
  assert.equal(words.byTouch(words.notPowerYet(["The blue wire's in c11, it wants c12."])), "Not the power yet: I haven't seen this put right. The blue wire's in c11, it wants c12. Tap Carry on when it's sorted.");
  assert.equal(words.byTouch(words.doItYourself(wire)), "Check it goes from f20 to f24, then tap Done.");
});

test("a leg in another hole of the same joined five isn't called wrong", () => {
  const finding: LookFinding = { kind: "wrong-hole", wire: "w3", hole: "h24", sure: "high" };
  assert.equal(words.joinedAnyway(finding, benchCircuit), true);
  assert.equal(words.joinedAnyway({ ...finding, hole: "e24" }, benchCircuit), false);
  assert.equal(words.lookedWords({ ...nothingWrong, verdict: "wrong", findings: [finding] }, { ask: "step", step: wire, circuit: benchCircuit }).kind, "unsure");
});

test("holding something up says what it looks like and where this build uses it", () => {
  const where = (thing: NonNullable<LookAnswer["thing"]>, step: StepNow | null = null) => words.whereItGoes({ ...nothingWrong, thing }, benchCircuit, step);
  assert.equal(where({ kind: "led", value: null, colour: "red" }), "That looks like a red LED. It goes in b9 and b12. The long leg goes in b9.");
  assert.equal(where({ kind: "led", value: null, colour: "blue" }), "That looks like a blue LED. This build wants a red LED instead.");
  assert.equal(where({ kind: "buzzer", value: null, colour: null }), "That looks like a buzzer. This build doesn't use one.");
  assert.equal(where({ kind: "wire", value: null, colour: "green" }, wire), "That looks like a green wire. It goes from f20 to f24.");
  assert.equal(where({ kind: "wire", value: null, colour: null }), "That looks like a wire. I can't tell its colour, but any colour works: go by the holes.");
  assert.equal(where({ kind: "resistor", value: 220, colour: null }), "That looks like a 220 ohm resistor. This build wants a 470 ohm resistor instead.");
  assert.equal(words.thingSeen({ ...nothingWrong, thing: { kind: "resistor", value: 4700, colour: null } }), "That looks like a 4.7 kilohm resistor. Check it with the meter, the stripes are easy to misread.");
  assert.equal(words.thingSeen({ ...nothingWrong, thing: { kind: "unknown", value: null, colour: null } }), words.unknownThing);
});

test("every part the studio knows has a plain name here, and every trouble says what to do about it", () => {
  assert.deepEqual(Object.keys(words.nouns).sort(), [...kinds].sort());
  for (const kind of kinds) assert.match(words.nouns[kind as Kind], /^[A-Za-z5 -]{3,30}$/);
  for (const kind of kinds) assert.equal(words.nouns[kind as Kind], plainName(kind as Kind), `${kind} has one name, in a step and in what's said about it`);
  for (const trouble of troubleKinds) assert.ok(words.troubles[trouble].split(/[.,] /).length > 1, trouble);
  for (const why of failures) assert.ok(words.failures[why].length > 10);
  assert.equal(benchGuide.steps.length, 8);
});

test("a part on leads spread over the board isn't called one hole to another: its step is said whole, and a check says to go by the drawing", () => {
  const spread = ["a24", "a25", "tp3", "b9", "c12"];
  assert.deepEqual([words.holesWords(["a24", "a25", "a26", "a27", "a28"]), words.holesWords(["a28", "a27", "a26", "a25", "a24"]), words.holesWords(spread)], ["a24 to a28", "a28 to a24", "the holes in the drawing"]);
  const stick = { kind: "part" as const, need: { kind: "joystick" as const, name: "joystick", look: "A thumb stick." }, say: "The joystick stays off the board.", mark: { holes: spread, wire: null, part: "joy1" } };
  assert.equal(words.briefStep(stick), stick.say);
  assert.equal(words.doItYourself(stick), "Check it's in the holes in the drawing, then say next step.");
  assert.equal(words.wayRound("servo", ["a24", "a25", "a26"]), "Its brown lead goes in a24.");
});

test("which way round is said by something he can see on the part, never by a first leg he can't", () => {
  assert.deepEqual([words.wayRound("npn", ["h16", "h17", "h18"]), words.wayRound("npn", ["h18", "h17", "h16"]), words.wayRound("nmos", ["c30", "c31", "c32"])], ["Its flat face goes towards the bottom rails.", "Its flat face goes towards the top rails.", "Its printed face goes towards the bottom rails."]);
  assert.deepEqual([words.wayRound("imu", ["a37", "a36"]), words.wayRound("sht", ["a34", "a33"]), words.wayRound("oled", ["a31", "a30", "a32", "a33"]), words.wayRound("oled", ["a30", "a31", "a32", "a33"]), words.wayRound("pico", ["c1", "c2"]), words.wayRound("keypad", ["j24", "j25"]), words.wayRound("strip", ["tp1", "a1", "a5"])], ["Its VCC pin goes in a37.", "Its VIN pin goes in a34.", "Read its four letters first: VCC goes in a30 and GND in a31.", "Read its four letters first: GND goes in a30 and VCC in a31.", "Pin 1 goes in c1.", "Its row 1 lead goes in j24.", "Its 5 volt lead goes in the bottom plus rail."]);
  assert.deepEqual([words.wayRound("switch", ["c10", "c11", "c12"]), words.wayRound("pot", ["d8", "d9", "d10"])], ["", ""], "either way round");
  for (const kind of kinds) assert.doesNotMatch(words.wayRound(kind as Kind, ["a10", "a11", "a12"]), /first leg/, kind);
  const step = guideFrom((starters.find((one) => one.id === "transistor-switch") as (typeof starters)[number]).circuit, { id: "starter-transistor-switch", title: "Switch" }).steps.find((one) => one.part === "q1");
  assert.equal(words.briefStep({ kind: "part", mark: step?.mark ?? null, need: step?.need ?? null, say: step?.say ?? "" }), step?.say, "the print and the flat face are said every time");
  const screen = guideFrom((starters.find((one) => one.id === "small-screen") as (typeof starters)[number]).circuit, { id: "starter-small-screen", title: "Screen" }).steps.find((one) => one.part === "oled1");
  assert.equal(words.briefStep({ kind: "part", mark: screen?.mark ?? null, need: screen?.need ?? null, say: screen?.say ?? "" }), "Small screen: a30, a31, a32 and a33. Read its four letters first: VCC goes in a30 and GND in a31.");
});
