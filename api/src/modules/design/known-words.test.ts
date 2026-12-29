import assert from "node:assert/strict";
import { test } from "node:test";
import { knownPart, knownParts, type KnownPart, type KnownSize } from "./known.js";
import { droppedSays, leftOutSays, madeSays, oneOnlySays, partOf, questionOf, readAnswer, readChange, readMake, realSizes, screwsKnownSays, toAsk, tokensOf, vagueSays, type Draft } from "./known-words.js";

const size = (name: string, way: KnownSize["way"], words: string[], value: number, min: number, max: number, more: Partial<KnownSize> = {}): KnownSize => ({ name, label: name.replace(/^./, (first) => first.toUpperCase()), value, min, max, step: 0.5, unit: "mm", way, words, ask: null, ...more });
const part = (id: string, names: string[], sizes: KnownSize[]): KnownPart => ({ id, title: names[0].replace(/^./, (first) => first.toUpperCase()), names, group: "gadget", about: "", print: "", scad: `${id} = 1;\ncube(${id});\n`, sizes });
const spacer = part("spacer", ["spacer", "stand off"], [size("height", "height", ["tall", "high", "height", "long", "thick"], 10, 2, 80), size("hole", "hole", ["hole", "screw"], 3.4, 1.6, 12, { step: 0.1, screw: true }), size("wall", "thickness", ["wall", "walls"], 2.4, 1.2, 10, { step: 0.2 })]);
const hook = part("hook", ["hook", "wall hook"], [size("reach", "length", ["reach", "long"], 30, 10, 80), size("width", "width", ["wide", "width"], 18, 8, 60)]);
const tray = part("tray", ["tray"], [size("length", "length", ["long", "length"], 120, 10, 250), size("width", "width", ["wide", "width"], 80, 10, 250), size("height", "height", ["tall", "high", "deep"], 20, 5, 100), size("sections", "count", ["sections", "slots"], 1, 1, 6, { unit: "", step: 1 })]);
const box = part("box", ["box"], [size("length", "length", ["long"], 80, 15, 200), size("width", "width", ["wide"], 50, 15, 110)]);
const stand = part("stand", ["phone stand", "phone holder"], [size("phone", "gap", ["phone", "thick"], 12, 6, 25, { ask: "How thick is your phone in its case?", fits: true }), size("angle", "angle", ["angle", "lean"], 65, 45, 80, { unit: "deg", step: 1 }), size("cable", "gap", ["cable"], 5, 2, 9, { ask: "How thick is its cable?", fits: true })]);
const rail = part("rail", ["rail"], [size("hole", "hole", ["hole"], 3, 2, 8), size("holes", "count", ["holes"], 2, 1, 6, { unit: "", step: 1 })]);
const parts = [spacer, hook, tray, box, stand, rail];

const made = (said: string): Draft => {
  const read = readMake(said, parts);
  assert.equal(read.read, "make", `${said}: ${JSON.stringify(read)}`);
  return (read as { draft: Draft }).draft;
};
const makes = (said: string): [string, Record<string, number>] => [made(said).part.id, made(said).values];
const usual = (one: KnownPart) => ({ part: one, values: Object.fromEntries(one.sizes.map((each) => [each.name, each.value])) });
const change = (said: string, one: KnownPart = spacer) => {
  const read = readChange(said, usual(one));
  return read.read === "change" ? read.values : read.read;
};

test("numbers are read as people say them: in words, with halves, points and every unit", () => {
  const heard = (said: string) => tokensOf(said).flatMap((token) => (token.kind === "num" ? [[token.value, token.unit]] : token.kind === "screw" ? [[token.name, token.hole]] : []));
  const cases: [string, unknown[]][] = [
    ["12 mm", [[12, "mm"]]], ["12mm", [[12, "mm"]]], ["thirty mil", [[30, "mm"]]], ["five mill", [[5, "mm"]]], ["two centimetres", [[20, "mm"]]], ["2.5cm", [[25, "mm"]]],
    ["5 and a half mm", [[5.5, "mm"]]], ["nine and a half", [[9.5, null]]], ["one point five", [[1.5, null]]], ["two point two five", [[2.25, null]]], ["9 and three quarters mm", [[9.75, "mm"]]],
    ["a hundred and twenty mm", [[120, "mm"]]], ["one hundred", [[100, null]]], ["two hundred and five", [[205, null]]], ["one twenty", [[120, null]]], ["forty five", [[45, null]]],
    ["an inch", [[25.4, "mm"]]], ["half an inch", [[12.7, "mm"]]], ["an inch and a half", [[38.1, "mm"]]], ["2 inches", [[50.8, "mm"]]], ["1/2 inch", [[12.7, "mm"]]], ["half a centimetre", [[5, "mm"]]],
    ["2 by 4 cm", [[20, "mm"], [40, "mm"]]], ["20x40x10mm", [[20, "mm"], [40, "mm"], [10, "mm"]]], ["60 degrees", [[60, "deg"]]], ["-5 mm", [[-5, "mm"]]], ["1,000 mm", [[1000, "mm"]]],
    ["M3", [["M3", 3.4]]], ["m 4", [["M4", 4.5]]], ["em three", [["M3", 3.4]]], ["M2.5", [["M2.5", 2.9]]], ["a 4 mm screw", [["M4", 4.5]]], ["a 4 mm screw hole", [[4, "mm"]]], ["M8", [["M8", null]]],
  ];
  for (const [said, wanted] of cases) assert.deepEqual(heard(said), wanted, said);
});

test("a spoken part is read with its sizes on the right ones", () => {
  const cases: [string, string, Record<string, number>][] = [
    ["a spacer 12 mm tall for an M3 screw", "spacer", { height: 12, hole: 3.4 }],
    ["make me a hook thirty mil wide please", "hook", { width: 30 }],
    ["make me a 20 by 40 by 10 tray", "tray", { width: 20, length: 40, height: 10 }],
    ["a tray 100 long, 50 wide and 2 cm deep", "tray", { length: 100, width: 50, height: 20 }],
    ["a tray with 4 sections", "tray", { sections: 4 }],
    ["could you print me some stand-offs with a 5 mm hole and walls 3 mm thick", "spacer", { hole: 5, wall: 3 }],
    ["a spacer with a wall of 3 and a height of 20", "spacer", { wall: 3, height: 20 }],
    ["a spacer height 12 hole 4", "spacer", { height: 12, hole: 4 }],
    ["a 40 mm hook", "hook", { reach: 40 }],
    ["a 200 by 100 box", "box", { length: 200, width: 100 }],
    ["a stand for my phone, 11 mm thick", "stand", { phone: 11 }],
    ["a phone stand with a 60 degree lean", "stand", { angle: 60 }],
    ["a rail with 3 holes", "rail", { holes: 3 }],
    ["a rail with 5 mm holes", "rail", { hole: 5 }],
  ];
  for (const [said, id, values] of cases) assert.deepEqual(makes(said), [id, values], said);
});

test("the part is the thing asked for, not one that's only mentioned", () => {
  assert.equal(made("a hook for my box").part.id, "hook");
  assert.equal(made("a box for my hooks").part.id, "box");
  assert.equal(made("a wall hook").part.id, "hook");
  assert.equal(made("a stand for my iPhone 15").part.id, "stand");
  assert.deepEqual(made("a stand for my iPhone 15").values, {}, "the phone's model number isn't its size");
  for (const said of ["a playlist for the tray", "a song about hooks", "a tray playlist", "a hook box office", "where's my tray", "is the tray clean", "don't make a hook", "play hooks", "find me a hook", "i have a tray", "a picture of a hook", "make it louder", "a tray 5 mm taller", "", "make me a sandwich", "book a table for the hook"]) assert.deepEqual(readMake(said, parts), { read: "unknown" }, said);
});

test("a number is never dropped in silence: it's on a size, said, or left out out loud", () => {
  assert.deepEqual(made("a 20 mm spacer").notes, ["I took 20 mm as the height."]);
  assert.match(madeSays(made("a hook with 2 screws")), /what the 2 was for, so I've left it out/);
  assert.match(madeSays(made("a hook for a 20 mm wide shelf")), /what the 20 mm was for/);
  assert.match(madeSays(made("a hook at 45 degrees")), /what the 45 degrees was for/);
  assert.match(madeSays(made("a hook with an M3 screw")), /has no screw hole to set/);
  assert.match(madeSays(made("a spacer 10 mm tall, actually 12 mm tall")), /height 12 mm.*height twice, so I used the last one/);
  assert.deepEqual(made("three hooks").notes, [oneOnlySays]);
  assert.deepEqual(made("a pair of hooks").notes, [oneOnlySays]);
});

test("what the part can't do is said in the hub's own words, and a request that's mostly something else isn't made", () => {
  for (const said of ["a hook with a skull on it", "a spacer without a hole", "a red hook"]) assert.deepEqual(made(said).notes, [leftOutSays], said);
  assert.deepEqual(made("a big hook").notes, [vagueSays]);
  assert.doesNotMatch(madeSays(made("a hook with a skull on it")), /skull/);
  assert.deepEqual(made("a hook for the coats in the hallway").notes, [], "where it's going isn't something left out");
  assert.deepEqual(readMake("a hook shaped like a dragon breathing fire over hills", parts), { read: "unknown" });
});

test("a size out of range fails with the range, and an unknown screw with the ones it knows", () => {
  const tall = readMake("a spacer 200 mm tall with a 5 mm hole", parts);
  assert.deepEqual(tall, { read: "failed", says: "The height can be from 2 to 80 mm, so 200 mm won't work. Say another size.", retry: { draft: { ...made("a spacer with a 5 mm hole") }, size: spacer.sizes[0], pointed: false } });
  assert.deepEqual((readMake("a 200 mm spacer", parts) as { retry: { draft: Draft } }).retry.draft.notes, [], "the size that won't work isn't said later as one that was used");
  assert.equal((readMake("a spacer 200 mm tall with a 90 mm hole", parts) as { retry: unknown }).retry, null, "two that won't work are said again whole");
  assert.equal(readMake("a spacer -5 mm tall", parts).read, "failed");
  assert.equal(readMake("a tray with 2.5 slots", parts).read, "failed");
  assert.deepEqual(readMake("a spacer for an M8 bolt", parts), { read: "failed", says: screwsKnownSays, retry: null });
});

test("a change adds, sets, steps, doubles and halves the size that was named", () => {
  const cases: [string, unknown][] = [
    ["make it 5 mm taller", { height: 15 }], ["make it 5 mm shorter", { height: 5 }], ["make it 40 tall", { height: 40 }], ["make it a bit thicker", { height: 11.5 }], ["make it a lot taller", { height: 13 }],
    ["make the hole bigger", { hole: 3.9 }], ["make the walls thicker", { wall: 2.8 }], ["for an M4", { hole: 4.5 }], ["make it fit an M4 screw", { hole: 4.5 }], ["twice as tall", { height: 20 }], ["half the height", { height: 5 }],
    ["increase the height by 5", { height: 15 }], ["reduce the height to 5 mm", { height: 5 }], ["take 2 mm off the height", { height: 8 }], ["add 5 mm to the height", { height: 15 }], ["10 percent taller", { height: 11 }], ["make it 3 times as tall", { height: 30 }],
    ["make it 12 tall and the hole 4 mm", { height: 12, hole: 4 }], ["make the spacer taller", { height: 11.5 }], ["make it a bit less tall", { height: 8.5 }], ["make it an inch and a half tall", { height: 38.1 }],
  ];
  for (const [said, wanted] of cases) assert.deepEqual(change(said), wanted, said);
  assert.deepEqual(change("make it 40 wide", hook), { width: 40 });
  assert.deepEqual(change("half the width", hook), { width: 9 });
  assert.deepEqual(change("make it 100 by 50", tray), { length: 100, width: 50 });
  assert.deepEqual(change("give it 4 sections", tray), { sections: 4 });
  assert.deepEqual(change("make the holes bigger", rail), { hole: 3.5 }, "bigger holes aren't more holes");
  assert.equal((readChange("make it 40 wide", usual(hook)) as { says: string }).says, "The width is now 40 mm.");
});

test("a change that isn't understood whole changes nothing", () => {
  for (const said of ["make it louder", "make it 20", "make it warmer", "make it 10 louder", "make it 20 degrees", "make it 5 minutes longer", "turn it up", "make it higher", "make it 10 percent brighter", "change the light to 40", "how tall is it", "never mind", "make it 40 tall and red", "add a hole", "make it a double", "make the text bigger", "make it half past ten", "make it for 7", "yes", ""]) assert.equal(change(said), "unknown", said);
  assert.deepEqual(readChange("make it 5 mm wider", usual(spacer)), { read: "failed", says: "The spacer hasn't got that size. It has height, hole and wall." });
  assert.deepEqual(readChange("make it 20 mm", usual(spacer)), { read: "failed", says: "Which size should be 20 mm? The spacer has height, hole and wall." });
  assert.equal(change("make it 500 mm tall"), "failed");
  assert.equal(change("twice as tall and M8"), "failed");
  assert.deepEqual(readChange("make it taller", { part: spacer, values: { height: 80 } }), { read: "failed", says: "The height is already as big as it goes, at 80 mm." });
});

test("every size with a question is asked for, in order, and the whole rule is one setting", () => {
  assert.equal(toAsk(made("a spacer")), null);
  assert.equal(toAsk(made("a phone stand"))?.name, "phone");
  assert.equal(toAsk(made("a stand for a phone 11 mm thick"))?.name, "cable");
  assert.equal(toAsk(made("a phone stand, just guess")), null);
  assert.equal(toAsk(made("a phone stand, guess the rest")), null);
  assert.deepEqual(made("a phone stand, guess the rest").notes, []);
  const knob = readMake("a knob for a 6 mm shaft with a 4.5 mm flat") as { draft: Draft };
  assert.deepEqual([toAsk(knob.draft)?.name, toAsk(knob.draft, "fit")], ["width", null], "a size that only matters is asked too");
  assert.equal(toAsk(made("a spacer 12 tall"), "all")?.name, "hole");
  assert.equal(questionOf(spacer.sizes[1]), "What should the hole be?");
  assert.equal(toAsk(made("a phone stand"), "never"), null);
});

test("a bare size answers the question, a guess takes the usual one and says so, and anything else leaves it", () => {
  const draft = made("a phone stand");
  const answer = (said: string) => readAnswer(said, draft, stand.sizes[0]);
  for (const [said, value] of [["12", 12], ["about 12 mm", 12], ["it's 9 and a half", 9.5], ["1.2 cm", 12], ["erm, twelve I think", 12], ["ten please", 10]] as const) assert.deepEqual((answer(said) as { draft: Draft }).draft?.values, { phone: value }, said);
  assert.deepEqual((answer("12 and a 60 degree lean") as { draft: Draft }).draft.values, { phone: 12, angle: 60 });
  for (const said of ["I don't know", "just guess", "not sure", "you choose"]) {
    const read = answer(said);
    assert.equal(read.read, "answer", said);
    assert.equal(toAsk((read as { draft: Draft }).draft)?.name, "cable", said);
    assert.match(madeSays((read as { draft: Draft }).draft), /I guessed the phone at 12 mm and cable at 5 mm, so measure them before you print/);
  }
  for (const said of ["never mind", "cancel that", "forget it"]) assert.deepEqual(answer(said), { read: "dropped" }, said);
  for (const said of ["set a timer for 12 minutes", "what time is it", "at 12", "make it louder", "12 degrees", "yes", "turn it to 12"]) assert.deepEqual(answer(said), { read: "unknown" }, said);
  assert.equal(answer("10 or 12").read, "again");
  assert.deepEqual(answer("99"), { read: "failed", says: "The phone can be from 6 to 25 mm, so 99 mm won't work. Say another size.", retry: { draft, size: stand.sizes[0] } });
  const flat = { ...stand.sizes[0], min: 0 };
  assert.deepEqual((readAnswer("it's round", draft, flat) as { draft: Draft }).draft.values, { phone: 0 });
  assert.ok(droppedSays.length > 0);
});

test("a bare number to a screw's question is that screw, and one with a unit is the hole's own size", () => {
  const draft = made("a spacer 12 mm tall");
  const hole = { ...spacer.sizes[1], ask: "What screw goes through it, like M3?" };
  const answer = (said: string) => {
    const read = readAnswer(said, draft, hole);
    return read.read === "answer" ? [read.draft.values.hole, read.draft.screw] : read.read;
  };
  for (const said of ["3", "3.", "three", "M3", "em three", "it's a 3 I think", "a 3 please", "3 screw", "3 mm screw"]) assert.deepEqual(answer(said), [3.4, "M3"], said);
  for (const said of ["2.5", "two point five"]) assert.deepEqual(answer(said), [2.9, "M2.5"], said);
  for (const said of ["3 mm", "3mm", "three millimetres", "a 3 mm hole", "a hole of 3"]) assert.deepEqual(answer(said), [3, null], said);
  assert.deepEqual(answer("3.4"), [3.4, null]);
  assert.deepEqual(readAnswer("6", draft, hole), { read: "failed", says: screwsKnownSays, retry: null }, "an M6 isn't a 6 mm hole");
  assert.equal(answer("3 or 4"), "again");
  assert.deepEqual((readAnswer("3 and walls of 4", draft, hole) as { draft: Draft }).draft.values, { height: 12, hole: 3.4, wall: 4 });
  assert.match(madeSays((readAnswer("three", draft, hole) as { draft: Draft }).draft), /hole 3\.4 mm for an M3/);
});

test("the rest guessed answers every question left, and more than one to measure is them", () => {
  const draft = made("a phone stand");
  for (const said of ["guess the rest", "just guess the rest", "you choose the rest", "guess them all", "guess everything else please"]) {
    const read = readAnswer(said, draft, stand.sizes[0]) as { read: string; draft: Draft };
    assert.equal(read.read, "answer", said);
    assert.equal(toAsk(read.draft), null, said);
    assert.match(madeSays(read.draft), /I guessed the phone at 12 mm and cable at 5 mm, so measure them before you print/, said);
  }
  assert.match(madeSays({ ...draft, values: { cable: 5 } }), /I guessed the phone at 12 mm, so measure that before you print/);
});

test("several sizes said at once answer several questions, on the ones not said yet, and one that won't work keeps the others", () => {
  const box = readMake("a box") as { draft: Draft };
  const asking = (draft: Draft) => toAsk(draft) as KnownSize;
  const answer = (said: string, draft = box.draft) => readAnswer(said, draft, asking(draft)) as { read: string; says: string; draft: Draft; retry: { draft: Draft; size: KnownSize } };
  for (const said of ["80 by 50 by 30", "80x50x30 mm", "eighty by fifty by thirty", "it's 80 by 50 by 30"]) {
    assert.deepEqual(answer(said).draft?.values, { length: 80, width: 50, height: 30 }, said);
    assert.equal(toAsk(answer(said).draft), null, said);
  }
  assert.equal(asking(answer("80 by 50").draft).name, "height");
  const long = answer("100").draft;
  assert.deepEqual(answer("50 by 30", long).draft.values, { length: 100, width: 50, height: 30 }, "the length said before isn't written over");
  assert.deepEqual(answer("80 by 50 by 30", long).draft.values, { length: 80, width: 50, height: 30 }, "all three again replace it");
  const deep = answer("80 by 50 by 900");
  assert.deepEqual([deep.read, deep.retry.size.name, deep.retry.draft.values], ["failed", "height", { length: 80, width: 50 }]);
  assert.match(deep.says, /^The height inside can be from 8 to 150 mm, so 900 mm won't work/);
  const wide = answer("80 long and 500 wide");
  assert.deepEqual([wide.read, wide.retry.size.name, wide.retry.draft.values], ["failed", "width", { length: 80 }]);
});

test("a design is a known part only while its file is that part's own", () => {
  assert.equal(partOf({ title: "x", scad: hook.scad }, parts)?.id, "hook");
  assert.equal(partOf({ title: "Hook", scad: `${hook.scad}cube(1);` }, parts), null);
});

const real = (said: string): Draft => {
  const read = readMake(said);
  assert.equal(read.read, "make", `${said}: ${JSON.stringify(read)}`);
  return (read as { draft: Draft }).draft;
};
const realChange = (id: string, said: string) => readChange(said, usual(knownPart(id) as KnownPart));

test("how many, a name's number and a screen's inches never land on a size", () => {
  const cases: [string, Record<string, number>][] = [
    ["four 20 mm spacers", { height: 20 }], ["a cable clip for two 5 mil cables", { count: 2, cable: 5 }], ["a cable tidy with six 8 mil slots", { count: 6, gap: 8 }], ["a hook with two 4 mm holes", { hole: 4 }], ["a hook with 2 M4 screws", { hole: 4.5 }],
    ["a box that fits 4 AA batteries", {}], ["a cable clip for a usb 3 cable", {}], ["a screen frame for a 1.3 inch screen", {}], ["a phone stand for a 6.1 inch phone 12 mm thick", { phone: 12 }], ["a box 60 60 30", { length: 60, width: 60, height: 30 }],
  ];
  for (const [said, values] of cases) assert.deepEqual(real(said).values, values, said);
  assert.deepEqual(real("four 20 mm spacers").notes.at(-1), oneOnlySays);
  assert.match(madeSays(real("a hook with two 4 mm holes")), /what the 2 was for/);
  for (const said of ["a spacer for a number 8 screw", "a spacer for a no. 6 screw"]) assert.deepEqual(readMake(said), { read: "failed", says: screwsKnownSays, retry: null }, said);
  assert.equal(realChange("wall-hook", "make it 3 screws").read, "unknown", "3 screws isn't a 3 mm hole");
  assert.equal(realChange("cable-tidy", "make it 2 slots wider").read, "unknown");
  assert.deepEqual((realChange("cable-tidy", "make it 8 slots") as { values: unknown }).values, { count: 8 });
});

test("a screw's length, a range, a correction, a decimal comma and of between a size and its number are read as they're meant", () => {
  const cases: [string, Record<string, number>][] = [
    ["an M3x10 standoff", { hole: 3.4, height: 10 }], ["an M3 by 10 standoff", { hole: 3.4, height: 10 }], ["a spacer for an M3 by 20 bolt", { hole: 3.4 }], ["a box 50 to 60 mm long", { length: 60 }], ["a box 50-60 mm long", { length: 60 }],
    ["a spacer 20 mm tall not 10 mm", { height: 20 }], ["a box with 1,5 mm walls", { wall: 1.5 }], ["a box 12,5 cm long", { length: 125 }], ["a box 100,60,30 mm", { length: 100, width: 60, height: 30 }], ["a box width of 50 mm length of 80 mm", { width: 50, length: 80 }],
  ];
  for (const [said, values] of cases) assert.deepEqual(real(said).values, values, said);
  for (const [said, number] of [["a spacer for an M3 by 20 bolt", "20"], ["a box 50 to 60 mm long", "50"], ["a spacer 20 mm tall not 10 mm", "10 mm"]]) assert.ok(madeSays(real(said)).includes(`what the ${number} was for`), said);
});

test("a second part's sizes stay off the first one, and a phone's own thickness isn't a vague word", () => {
  assert.deepEqual([real("a spacer 20 mm and a hook 30 mm").values, real("a spacer 20 mm and a hook 30 mm").notes], [{ height: 20 }, ["I took 20 mm as the height.", leftOutSays]]);
  assert.deepEqual(real("a phone stand for my pixel 7 in a case 12 mm thick"), { ...real("a phone stand"), values: { phone: 12 } });
  const stand = real("a phone stand");
  assert.deepEqual((readAnswer("12 mm thick in its case", stand, toAsk(stand) as KnownSize) as { draft: Draft }).draft.values, { phone: 12 }, "said back in the question's own words");
});

test("a size the part's own file has to move is said as it came out", () => {
  assert.match(madeSays(real("a spacer 8 mm wide with an 8 mm hole")), /At those sizes the width had to come out at 10\.4 mm\./);
  assert.match((realChange("spacer", "make the hole 8 mm") as { says: string }).says, /now 8 mm\. At those sizes the width had to come out at 10\.4 mm\./);
  assert.match(madeSays(real("an L bracket 20 mm tall with 5 holes")), /holes in each side had to come out at 2\./);
  for (const part of knownParts) {
    assert.doesNotMatch(madeSays({ part, values: {}, guessed: [], screw: null, notes: [], noAsk: true }), /had to come out/, part.id);
    const moved = [...part.scad.matchAll(/= max\((\w+),|\bmin\((\w+), (?:min|floor)\(/g)].map((found) => found[1] ?? found[2]).filter((name) => part.sizes.some((size) => size.name === name));
    for (const name of new Set(moved)) assert.ok(realSizes[part.id]?.[name] !== undefined, `${part.id}: ${name}`);
  }
});
