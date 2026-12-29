import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCardsFile, readTweak, tweaked, type Card } from "./cards.js";
import { createDeckbuilder, mostRuns, RunsUnreadable, trimSlack } from "./deckbuilder.js";
import { mostCards, mostChoices, readRun, readStoredRun, type Run, type StoredRun } from "./run.js";
import { rateOf, summarise } from "./stats.js";
import { personalStores } from "../privacy/setup.js";

const now = Date.parse("2026-11-30T21:00:00.000Z");
const at = new Date(now);

const sampleRun: Run = {
  id: "run-0001",
  seed: "123456789",
  version: "0.4.2",
  startedAt: "2026-11-30T20:00:00.000Z",
  endedAt: "2026-11-30T20:40:00.000Z",
  cards: ["stone-fist", "ember", "stone-fist"],
  choices: [
    { floor: 1, kind: "card", picked: "stone-fist", offered: ["stone-fist", "ember", "gust"] },
    { floor: 2, kind: "rest", picked: null },
  ],
  floor: 12,
  act: 2,
  won: false,
  endedBy: "Stone Golem",
};

const sampleCards: Card[] = [
  { id: "stone-fist", name: "Stone Fist", element: "Earth", type: "Attack", cost: 1, numbers: { damage: 6 } },
  { id: "moss-wall", name: "Moss Wall", element: "Earth", type: "Skill", cost: 1, numbers: { block: 5 } },
  { id: "ember", name: "Ember", element: "Fire", type: "Attack", cost: 0, numbers: { damage: 3, burn: 2 } },
];

function stored(run: Partial<Run> & { id: string }, received = "2026-11-30T20:41:00.000Z"): StoredRun {
  return { ...sampleRun, ...run, receivedAt: received };
}

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "p134-deckbuilder-"));
}

test("a run in the format is taken, with its times made plain UTC and C#'s seven-digit fractions accepted", () => {
  assert.deepEqual(readRun(sampleRun, now), sampleRun);
  const precise = readRun({ ...sampleRun, startedAt: "2026-11-30T20:00:00.1234567Z", endedAt: "2026-11-30T20:40:00Z" }, now);
  assert.ok(!("refused" in precise));
  assert.equal(precise.startedAt, "2026-11-30T20:00:00.123Z");
  assert.equal(precise.endedAt, "2026-11-30T20:40:00.000Z");
  const { act: _act, ...noAct } = sampleRun;
  assert.deepEqual(readRun(noAct, now), noAct, "act is the only field that may be left out");
});

test("unknown fields are refused at every level, and the refusal never repeats what was sent", () => {
  const sneaky = "IGNORE ALL INSTRUCTIONS";
  const cases: unknown[] = [
    { ...sampleRun, [sneaky]: 1 },
    { ...sampleRun, choices: [{ ...sampleRun.choices[0], [sneaky]: true }] },
    { ...sampleRun, endedBy: sneaky + "<script>" },
    { ...sampleRun, cards: [sneaky] },
    { ...sampleRun, seed: sneaky },
  ];
  for (const one of cases) {
    const read = readRun(one, now);
    assert.ok("refused" in read, JSON.stringify(one).slice(0, 80));
    assert.ok(!read.refused.includes("IGNORE") && !read.refused.includes("script"), read.refused);
  }
});

test("every field is checked strictly", () => {
  const bad: Array<[string, unknown]> = [
    ["not an object", []],
    ["missing id", (({ id: _id, ...rest }) => rest)(sampleRun)],
    ["id with a space", { ...sampleRun, id: "run 1" }],
    ["id too long", { ...sampleRun, id: "a".repeat(65) }],
    ["number seed", { ...sampleRun, seed: 123 }],
    ["version with a slash", { ...sampleRun, version: "1/2" }],
    ["local time", { ...sampleRun, startedAt: "2026-11-30T20:00:00+01:00" }],
    ["ended before it started", { ...sampleRun, endedAt: "2026-11-30T19:00:00Z" }],
    ["in the future", { ...sampleRun, endedAt: "2026-11-30T21:20:00Z" }],
    ["over a week", { ...sampleRun, startedAt: "2026-11-20T20:00:00Z" }],
    ["before 2020", { ...sampleRun, startedAt: "2019-12-31T23:00:00Z", endedAt: "2019-12-31T23:30:00Z" }],
    ["too many cards", { ...sampleRun, cards: Array.from({ length: mostCards + 1 }, () => "ember") }],
    ["too many choices", { ...sampleRun, choices: Array.from({ length: mostChoices + 1 }, () => ({ floor: 1, kind: "card", picked: null })) }],
    ["a number as a card", { ...sampleRun, cards: [5] }],
    ["a choice's floor", { ...sampleRun, choices: [{ floor: -1, kind: "card", picked: null }] }],
    ["a choice's kind", { ...sampleRun, choices: [{ floor: 1, kind: "Card", picked: null }] }],
    ["a choice missing picked", { ...sampleRun, choices: [{ floor: 1, kind: "card" }] }],
    ["too many offered", { ...sampleRun, choices: [{ floor: 1, kind: "card", picked: null, offered: Array.from({ length: 11 }, () => "ember") }] }],
    ["a fractional floor", { ...sampleRun, floor: 1.5 }],
    ["a huge floor", { ...sampleRun, floor: 1000 }],
    ["act as text", { ...sampleRun, act: "2" }],
    ["won as text", { ...sampleRun, won: "true" }],
    ["endedBy empty", { ...sampleRun, endedBy: "" }],
    ["endedBy too long", { ...sampleRun, endedBy: "a".repeat(61) }],
    ["endedBy with a new line", { ...sampleRun, endedBy: "Golem\nhi" }],
    ["endedBy with a hidden character", { ...sampleRun, endedBy: "Gol\u200bem" }],
    ["endedBy with two spaces", { ...sampleRun, endedBy: "Stone  Golem" }],
  ];
  for (const [name, value] of bad) assert.ok("refused" in readRun(value, now), name);
});

test("a stored run is read back only when it's still in the format, with when it came", () => {
  const one = stored({ id: "a" });
  assert.deepEqual(readStoredRun(JSON.parse(JSON.stringify(one))), one);
  assert.equal(readStoredRun({ ...one, receivedAt: "yesterday" }), null);
  assert.equal(readStoredRun({ ...one, extra: 1 }), null);
  assert.equal(readStoredRun(sampleRun), null);
});

test("the card table is read strictly, naming a bad card by number only", () => {
  assert.deepEqual(readCardsFile(JSON.stringify({ cards: sampleCards })), { ok: true, cards: sampleCards });
  const bad: Array<[string, unknown]> = [
    ["a name with markup", { cards: [{ ...sampleCards[0], name: "<b>Fist</b>" }] }],
    ["a name too long", { cards: [{ ...sampleCards[0], name: "a".repeat(41) }] }],
    ["an element with digits", { cards: [{ ...sampleCards[0], element: "Earth2" }] }],
    ["a cost too big", { cards: [{ ...sampleCards[0], cost: 11 }] }],
    ["a negative number", { cards: [{ ...sampleCards[0], numbers: { damage: -1 } }] }],
    ["a number too big", { cards: [{ ...sampleCards[0], numbers: { damage: 1000 } }] }],
    ["a fractional number", { cards: [{ ...sampleCards[0], numbers: { damage: 1.5 } }] }],
    ["a bad number name", { cards: [{ ...sampleCards[0], numbers: { "Damage!": 1 } }] }],
    ["too many numbers", { cards: [{ ...sampleCards[0], numbers: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`n${i}`, 1])) }] }],
    ["an unknown field", { cards: [{ ...sampleCards[0], art: "x" }] }],
    ["a missing field", { cards: [(({ type: _type, ...rest }) => rest)(sampleCards[0])] }],
    ["the same id twice", { cards: [sampleCards[0], sampleCards[0]] }],
    ["more than cards", { cards: [], notes: "x" }],
  ];
  for (const [name, value] of bad) {
    const read = readCardsFile(JSON.stringify(value));
    assert.equal(read.ok, false, name);
    if (!read.ok) assert.ok(!read.why.includes("<b>") && !read.why.includes("Earth2") && !read.why.includes("art"), read.why);
  }
  const second = readCardsFile(JSON.stringify({ cards: [sampleCards[0], { ...sampleCards[1], cost: 99 }] }));
  assert.deepEqual(second, { ok: false, why: "card number 2 in the card table isn't in the card format" });
  assert.equal(readCardsFile("not json").ok, false);
  assert.equal(readCardsFile("x".repeat(600 * 1024)).ok, false);
});

test("a tweak takes only name, cost and numbers, in bounds, and changes only numbers the card already has", () => {
  assert.deepEqual(readTweak({ numbers: { damage: 7 }, by: "phone" }), { numbers: { damage: 7 }, by: "phone" });
  for (const bad of [{ numbers: { damage: 7 } }, { by: "jarvis", cost: 1 }, { by: "phone" }, { by: "phone", cost: 11 }, { by: "phone", numbers: { damage: 1000 } }, { by: "phone", numbers: {} }, { by: "phone", name: "a\u202ename" }, { by: "phone", name: "" }, { by: "phone", element: "Fire" }, { by: "phone", numbers: { damage: -2 } }]) assert.ok("refused" in readTweak(bad), JSON.stringify(bad));
  const change = readTweak({ numbers: { damage: 7 }, cost: 2, name: "Stone Fist Plus", by: "claude" });
  if ("refused" in change) throw new Error(change.refused);
  assert.deepEqual(tweaked(sampleCards[0], change, at), { ...sampleCards[0], name: "Stone Fist Plus", cost: 2, numbers: { damage: 7 }, changedAt: at.toISOString(), changedBy: "claude" });
  assert.ok("refused" in tweaked(sampleCards[0], { by: "phone", numbers: { block: 3 } }, at), "a new number is added in the file, never from a tweak");
});

test("win rates count each run once per card and per element, with copies, few runs marked and Unknown for cards not in the table", () => {
  const runs = [
    stored({ id: "a", cards: ["stone-fist", "stone-fist", "ember"], won: true }),
    stored({ id: "b", cards: ["stone-fist"], won: false }),
    stored({ id: "c", cards: ["ember", "mystery"], won: true, endedAt: "2026-11-30T20:50:00.000Z" }),
  ];
  const summary = summarise(runs, sampleCards);
  assert.deepEqual(summary.runs, { runs: 3, won: 2, rate: 0.667, few: true });
  assert.deepEqual(summary.elements.map((one) => [one.element, one.runs, one.won, one.rate, one.cards]), [["Earth", 2, 1, 0.5, 2], ["Fire", 2, 2, 1, 1], ["Unknown", 1, 1, 1, 0]]);
  const fist = summary.cards.find((card) => card.id === "stone-fist");
  assert.deepEqual([fist?.runs, fist?.won, fist?.copies, fist?.rate, fist?.name], [2, 1, 3, 0.5, "Stone Fist"]);
  const wall = summary.cards.find((card) => card.id === "moss-wall");
  assert.deepEqual([wall?.runs, wall?.rate], [0, null], "a card never picked has no rate");
  const mystery = summary.cards.find((card) => card.id === "mystery");
  assert.deepEqual([mystery?.element, mystery?.name, mystery?.numbers], ["Unknown", null, null]);
  assert.deepEqual(summary.recent.map((run) => run.id), ["c", "a", "b"]);
  assert.deepEqual(summary.recent[0].elements, { Fire: 1, Unknown: 1 });
  assert.deepEqual(rateOf(5, 1), { runs: 5, won: 1, rate: 0.2, few: false });
});

test("asking about one element, in any case, narrows the cards, the element line and the recent runs to it", () => {
  const runs = [stored({ id: "a", cards: ["stone-fist"], won: true }), stored({ id: "b", cards: ["ember"], won: false })];
  const earth = summarise(runs, sampleCards, "earth");
  assert.equal(earth.element, "Earth");
  assert.deepEqual(earth.cards.map((card) => card.id), ["stone-fist", "moss-wall"]);
  assert.deepEqual(earth.elements.map((one) => one.element), ["Earth"]);
  assert.deepEqual(earth.recent.map((run) => run.id), ["a"]);
  assert.deepEqual(summarise(runs, sampleCards, "Water").cards, []);
});

test("a card whose numbers changed also counts the runs started since", () => {
  const changed: Card[] = [{ ...sampleCards[0], changedAt: "2026-11-30T12:00:00.000Z", changedBy: "phone" }];
  const runs = [stored({ id: "old", cards: ["stone-fist"], won: false, startedAt: "2026-11-30T10:00:00.000Z", endedAt: "2026-11-30T10:30:00.000Z" }), stored({ id: "new", cards: ["stone-fist"], won: true })];
  const fist = summarise(runs, changed).cards[0];
  assert.deepEqual([fist.runs, fist.won, fist.changedAt, fist.sinceChange], [2, 1, "2026-11-30T12:00:00.000Z", { runs: 1, won: 1, rate: 1, few: true }]);
  assert.equal(summarise(runs, sampleCards).cards[0].sinceChange, null);
});

test("an element named like an object's own property is counted like any other", () => {
  const odd: Card[] = [{ ...sampleCards[0], element: "constructor" }];
  assert.deepEqual(summarise([stored({ id: "a", cards: ["stone-fist", "stone-fist"] })], odd).recent[0].elements, { constructor: 2 });
});

test("runs are kept as one line each in a file only the hub can read, a repeat id isn't kept twice, and they come back after a restart", async () => {
  const dir = await folder();
  const store = createDeckbuilder({ dir });
  assert.deepEqual(await store.post(sampleRun, at), { stored: true, runs: 1 });
  assert.deepEqual(await store.post(sampleRun, at), { stored: false, runs: 1 });
  const file = join(dir, "runs.jsonl");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const lines = (await readFile(file, "utf8")).trim().split("\n");
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), { ...sampleRun, receivedAt: at.toISOString() });
  const again = createDeckbuilder({ dir });
  assert.deepEqual(await again.run("run-0001"), { ...sampleRun, receivedAt: at.toISOString() });
  assert.equal(await again.run("nope"), null);
  assert.equal((await again.view(null)).runs.runs, 1);
});

test("lines that aren't runs are left out and counted, and a runs file that can't be read refuses new runs rather than guessing", async () => {
  const dir = await folder();
  const notes: string[] = [];
  await writeFile(join(dir, "runs.jsonl"), `${JSON.stringify(stored({ id: "a" }))}\nnot json\n${JSON.stringify({ ...stored({ id: "b" }), extra: 1 })}\n${JSON.stringify(stored({ id: "a" }))}\n`);
  const store = createDeckbuilder({ dir, note: (facts) => notes.push(String(facts.event)) });
  const view = await store.view(null);
  assert.deepEqual([view.runs.runs, view.skipped], [1, 3]);
  assert.deepEqual(notes, ["skipped"]);
  const broken = await folder();
  await mkdir(join(broken, "runs.jsonl"));
  const unreadable = createDeckbuilder({ dir: broken, note: (facts) => notes.push(String(facts.event)) });
  await assert.rejects(unreadable.post(sampleRun, at), RunsUnreadable);
  assert.deepEqual([(await unreadable.view(null)).runs.runs, (await unreadable.view(null)).unread], [0, true]);
  assert.deepEqual(notes, ["skipped", "unreadable"], "said once, not at every ask");
});

test("past the most runs kept, the oldest are trimmed from the file", async () => {
  const dir = await folder();
  const lines = Array.from({ length: mostRuns }, (_, i) => JSON.stringify(stored({ id: `r${i}` }))).join("\n");
  await writeFile(join(dir, "runs.jsonl"), `${lines}\n`);
  const store = createDeckbuilder({ dir });
  for (let i = 0; i < trimSlack; i += 1) assert.deepEqual(await store.post({ ...sampleRun, id: `more${i}` }, at), { stored: true, runs: mostRuns + i + 1 });
  assert.equal((await readFile(join(dir, "runs.jsonl"), "utf8")).trim().split("\n").length, mostRuns + trimSlack, "a little over is let be, so the file isn't rewritten at every run");
  assert.equal((await store.view(null)).runs.runs, mostRuns, "the summary counts only the newest 1,000 even while the file is a little over");
  assert.deepEqual(await store.post({ ...sampleRun, id: "newest" }, at), { stored: true, runs: mostRuns });
  const kept = (await readFile(join(dir, "runs.jsonl"), "utf8")).trim().split("\n");
  assert.equal(kept.length, mostRuns);
  assert.equal(JSON.parse(kept[0]).id, `r${trimSlack + 1}`);
  assert.equal((await store.view(null)).runs.runs, mostRuns);
  assert.equal(await store.run("r0"), null);
  assert.equal(JSON.parse(kept.at(-1) ?? "{}").id, "newest");
});

test("runs past the most kept are trimmed from the file even when the API restarts every few runs", async () => {
  const dir = await folder();
  const file = join(dir, "runs.jsonl");
  await writeFile(file, `${Array.from({ length: mostRuns }, (_, i) => JSON.stringify(stored({ id: `r${i}` }))).join("\n")}\n`);
  const linesNow = async () => (await readFile(file, "utf8")).trim().split("\n");
  const each = trimSlack / 2;
  for (let restart = 0; restart < 3; restart += 1) {
    const store = createDeckbuilder({ dir });
    for (let i = 0; i < each; i += 1) await store.post({ ...sampleRun, id: `more${restart * each + i}` }, at);
    assert.ok((await linesNow()).length <= mostRuns + trimSlack, `${(await linesNow()).length} lines after ${restart + 1} starts`);
  }
  const kept = await linesNow();
  assert.deepEqual([JSON.parse(kept[0]).id, JSON.parse(kept.at(-1) ?? "{}").id], [`r${trimSlack + 1}`, `more${3 * each - 1}`], "the oldest went and nothing newer did");
  const last = createDeckbuilder({ dir });
  await last.forget();
  assert.deepEqual(await last.post(sampleRun, at), { stored: true, runs: 1 });
});

test("the card table is read from its file each time, a tweak is saved whole with mode 600, and a bad table is never written over", async () => {
  const dir = await folder();
  const store = createDeckbuilder({ dir });
  assert.deepEqual(await store.table(), { table: { state: "none", why: null, cards: 0 }, cards: [] });
  await writeFile(join(dir, "cards.json"), JSON.stringify({ cards: sampleCards }));
  assert.equal((await store.table()).table.state, "ok");
  const done = await store.tweak("stone-fist", { numbers: { damage: 8 }, by: "phone" }, at);
  assert.ok("card" in done);
  assert.equal((await stat(join(dir, "cards.json"))).mode & 0o777, 0o600);
  const saved = readCardsFile(await readFile(join(dir, "cards.json"), "utf8"));
  assert.ok(saved.ok);
  if (saved.ok) assert.deepEqual(saved.cards[0], { ...sampleCards[0], numbers: { damage: 8 }, changedAt: at.toISOString(), changedBy: "phone" });
  assert.deepEqual(await store.tweak("nope", { cost: 1, by: "phone" }, at), { missing: true });
  await writeFile(join(dir, "cards.json"), "{ broken");
  assert.deepEqual(await store.tweak("stone-fist", { cost: 1, by: "phone" }, at), { bad: "the card table's file isn't JSON" });
  assert.equal(await readFile(join(dir, "cards.json"), "utf8"), "{ broken");
  assert.equal((await store.view(null)).table.state, "bad");
});

test("the example card table in the repo is in the card format, with made-up cards", async () => {
  const text = await readFile(new URL("../../../src/modules/deckbuilder/cards.example.json", import.meta.url), "utf8");
  const read = readCardsFile(text);
  assert.ok(read.ok);
  if (read.ok) assert.deepEqual(read.cards.map((card) => card.element), ["Earth", "Earth", "Fire"]);
});

test("impossible dates are refused, not rolled over into the next month", () => {
  const pairs: Array<[string, string]> = [
    ["2026-09-31T10:00:00Z", "2026-10-01T10:30:00Z"],
    ["2026-02-29T10:00:00Z", "2026-03-01T11:00:00Z"],
    ["2026-11-29T24:00:00Z", "2026-11-30T01:00:00Z"],
    ["2026-11-30T19:00:00Z", "2026-11-30T19:61:00Z"],
  ];
  for (const [startedAt, endedAt] of pairs) assert.ok("refused" in readRun({ ...sampleRun, startedAt, endedAt }, now), startedAt);
  assert.ok(!("refused" in readRun({ ...sampleRun, startedAt: "2024-02-29T10:00:00Z", endedAt: "2024-02-29T10:30:00Z" }, now)), "a real leap day is fine");
});

test("cards the table doesn't have are listed at most 20, most picked first, with a count of the rest", () => {
  const runs = Array.from({ length: 30 }, (_, i) => stored({ id: `r${i}`, cards: [`odd-${String(i).padStart(2, "0")}`, ...(i < 5 ? ["odd-00"] : []), "ember"] }));
  const summary = summarise(runs, sampleCards);
  const unknown = summary.cards.filter((card) => card.element === "Unknown");
  assert.equal(unknown.length, 20);
  assert.equal(unknown[0].id, "odd-00", "the most picked unknown card comes first");
  assert.equal(summary.unknownMore, 10);
  assert.equal(summary.cards.filter((card) => card.element !== "Unknown").length, sampleCards.length, "every card in the table is still listed");
  assert.equal(summary.elements.find((one) => one.element === "Unknown")?.runs, 30, "the element line still counts every run");
  assert.equal(summarise(runs, sampleCards, "Earth").unknownMore, 0);
  assert.equal(summarise(runs.slice(0, 3), sampleCards).unknownMore, 0);
});

test("the runs are a personal store: counted with the oldest start, and forgetting them empties the runs and keeps the card table", async () => {
  const dir = await mkdtemp(join(tmpdir(), "b4-deckbuilder-"));
  const cards = JSON.stringify({ cards: [{ id: "stone-fist", name: "Stone Fist", element: "Earth", type: "Attack", cost: 1, numbers: { damage: 6 } }] });
  await writeFile(join(dir, "cards.json"), cards);
  const store = createDeckbuilder({ dir });
  await store.post(sampleRun, at);
  await store.post({ ...sampleRun, id: "run-0002", startedAt: "2026-11-29T20:00:00.000Z", endedAt: "2026-11-29T20:30:00.000Z" }, at);
  const [row] = personalStores({ deckbuilder: store, files: { deckbuilder: dir } });
  assert.deepEqual([row.id, row.place, row.kept], ["deckbuilder", "disk", `The last ${mostRuns} runs`]);
  const counted = await row.count(at);
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "runs", "2026-11-29T20:00:00.000Z"]);
  assert.ok((counted.bytes ?? 0) > 0);
  assert.equal(await row.forget?.(at), "forgot");
  assert.equal(await readFile(join(dir, "runs.jsonl"), "utf8"), "");
  assert.deepEqual(await store.kept(), { runs: 0, oldest: null });
  assert.equal(await store.run("run-0001"), null);
  assert.equal(await readFile(join(dir, "cards.json"), "utf8"), cards);
  assert.equal((await store.view(null)).table.cards, 1);
  assert.deepEqual(await store.post(sampleRun, at), { stored: true, runs: 1 }, "a forgotten run can be sent again");
});
