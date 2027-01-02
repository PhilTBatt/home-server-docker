import assert from "node:assert/strict";
import { test } from "node:test";
import { flightsFileMostBytes, mostCrafts, mostFlights, newestFirst, pathFileMostBytes, readChange, readCraft, readFlight, readFlightsFile, readNote, sumNames, type Kept } from "./flights.js";
import { craft, draft, path } from "./test-kit.js";

const hex = (n: number, size = 12) => n.toString(16).padStart(size, "0");
function kept(n = 1, over: Partial<Kept> = {}): Kept {
  const { path: _, ...details } = draft();
  return { id: hex(n), savedAt: details.at, ...details, pathFile: hex(n, 16), film: null, ...over };
}
const file = (over: object = {}) => JSON.stringify({ v: 1, crafts: [{ id: hex(1), ...craft() }], flights: [kept()], ...over });

test("a glider has a name, sizes to one decimal place or none, and a note, and nothing else", () => {
  assert.deepEqual(readCraft(craft()), craft());
  assert.deepEqual(readCraft(craft({ length: null, span: 1, weight: 0.1, balance: 5000, note: "" })), craft({ length: null, span: 1, weight: 0.1, balance: 5000, note: "" }));
  assert.equal(readCraft(craft({ weight: 0.1 + 0.2 }))?.weight, 0.3, "a sum's own rounding error isn't a second decimal place");
  for (const bad of [{ name: "" }, { name: " \u200b " }, { name: "x".repeat(61) }, { name: 5 }, { length: 0.9 }, { length: 5000.1 }, { length: "180" }, { length: undefined }, { span: 0 }, { span: NaN }, { span: 10.25 }, { weight: 0 }, { weight: 20_000.1 }, { balance: -1 }, { note: "x".repeat(301) }, { note: null }, { id: hex(1) }]) assert.equal(readCraft({ ...craft(), ...bad }), null, JSON.stringify(bad));
  for (const bad of [null, [], "glider", {}]) assert.equal(readCraft(bad), null);
});

test("characters nobody can see are taken out of names and notes, and a note keeps its lines", () => {
  assert.equal(readCraft(craft({ name: " Ex\u202eample\u2066  one\n" }))?.name, "Ex ample one");
  assert.equal(readNote("one\r\ntwo\u{e0041}\rthree\u200b\n"), "one\ntwo\nthree");
  assert.equal(readNote("x".repeat(300) + "\u200b"), "x".repeat(300));
});

test("a flight is taken whole or not at all", () => {
  assert.deepEqual(readFlight(draft()), draft());
  const behind = draft({ view: "behind", craft: null, craftId: hex(5), landing: 5, fps: 1000, launch: { by: "launcher", pull: 12.5, angle: null }, path: path(400).map(([t, x, y, , nose]) => [t, x, y, 0.2, nose]) });
  assert.deepEqual(readFlight(behind), behind);
  const cases: Record<string, unknown>[] = [
    { film: null }, { id: hex(1) }, { savedAt: draft().at }, { at: "2027-01-02" }, { at: "2027-13-02T12:00:00.000Z" }, { at: 5 },
    { craft: craft() }, { craft: { ...draft().craft, name: "" } }, { craftId: "x" }, { craftId: undefined }, { note: "x".repeat(301) }, { view: "above" },
    { launch: null }, { launch: { by: "foot", pull: null, angle: null } }, { launch: { by: "hand", pull: -1, angle: null } }, { launch: { by: "hand", pull: null, angle: 181 } }, { launch: { by: "hand", pull: null } },
    { fps: 0.5 }, { fps: 1001 }, { fps: null }, { landing: -0.1 }, { landing: 5.1 },
    { sums: { ...draft().sums, distance: "4" } }, { sums: { ...draft().sums, more: 1 } }, { sums: { ...draft().sums, spread: Infinity } }, { sums: { ...draft().sums, air: 100_001 } }, { sums: Object.fromEntries(sumNames.slice(1).map((name) => [name, null])) },
  ];
  for (const bad of cases) assert.equal(readFlight({ ...draft(), ...bad }), null, JSON.stringify(bad));
  const { landing: _, ...short } = draft();
  assert.equal(readFlight(short), null);
});

test("a path is 4 to 400 points of five, its times rising from 0, with no sideways from the side", () => {
  const point = (n: number, one: unknown) => path().map((old, i) => (i === n ? one : old));
  assert.ok(readFlight(draft({ path: path(400) })) !== null);
  const bad: unknown[] = [null, path(3), path(401), point(0, [0.001, 0, 1, null, null]), point(0, [-0.01, 0, 1, null, null]), point(2, [0.01, 0, 1, null, null]), point(2, [0.005, 0, 1, null, null]), point(3, [601, 0, 1, null, null]), point(1, [0.01, null, 1, null, null]), point(1, [0.01, 0, 1001, null, null]), point(1, [0.01, -1001, 1, null, null]), point(1, [0.01, 0, 1, null]), point(1, [0.01, 0, 1, null, null, 1]), point(1, [0.01, 0, 1, 0.5, null]), point(1, [0.01, 0, 1, null, 361]), point(1, [0.01, 0, 1, null, "5"]), point(1, { 0: 0.01 })];
  for (const one of bad) assert.equal(readFlight({ ...draft(), path: one }), null, JSON.stringify(one)?.slice(0, 90));
  assert.equal(readFlight({ ...draft({ view: "behind" }), path: point(1, [0.01, 0, 1, 1001, null]) }), null);
});

test("a change is one or more of the note, the glider and the launch", () => {
  const launch = { by: "launcher" as const, pull: 10, angle: 20 };
  assert.deepEqual(readChange({ note: " new ", craftId: null, launch }), { note: "new", craftId: null, launch });
  for (const bad of [null, [], {}, { note: null }, { note: "x".repeat(301) }, { craftId: "x" }, { craftId: undefined }, { launch: null }, { launch: { ...launch, pull: 1001 } }, { film: null }, { note: "ok", sums: {} }]) assert.equal(readChange(bad), null, JSON.stringify(bad));
});

test("the list's file is read strictly: one wrong thing in it and the whole file is refused", () => {
  const good = readFlightsFile(file());
  assert.deepEqual(good, { crafts: [{ id: hex(1), ...craft() }], flights: [kept()] });
  const pictures = { file: hex(9, 16), frames: 2, width: 320, height: 180, bytes: 100 };
  assert.deepEqual(readFlightsFile(file({ flights: [kept(1, { film: pictures })] }))?.flights[0]?.film, pictures);
  const bad: object[] = [
    { v: 2 }, { more: 1 }, { crafts: null }, { crafts: [{ ...craft(), id: "../x" }] }, { crafts: [craft()] }, { crafts: [{ id: hex(1), ...craft() }, { id: hex(1), ...craft() }] },
    { flights: [kept(), kept()] }, { flights: [kept(1), kept(2, { pathFile: hex(1, 16) })] }, { flights: [{ ...kept(), path: path() }] }, { flights: [{ ...kept(), pathFile: "../../x" }] }, { flights: [{ ...kept(), savedAt: "now" }] }, { flights: [{ ...kept(), fps: 0 }] },
    { flights: [kept(1, { film: { ...pictures, file: "../flights" } })] }, { flights: [kept(1, { film: { ...pictures, frames: 91 } })] }, { flights: [kept(1, { film: { ...pictures, bytes: 1.5 } })] }, { flights: [kept(1, { film: pictures }), kept(2, { film: pictures })] },
    { crafts: Array.from({ length: mostCrafts + 1 }, (_, n) => ({ id: hex(n), ...craft() })) }, { flights: Array.from({ length: mostFlights + 1 }, (_, n) => kept(n)) },
  ];
  for (const one of bad) assert.equal(readFlightsFile(file(one)), null, JSON.stringify(one).slice(0, 120));
  for (const text of ["", "{ half", "null", "[]"]) assert.equal(readFlightsFile(text), null, text);
  assert.equal(readFlightsFile(file() + " ".repeat(flightsFileMostBytes)), null);
});

test("a full list and the longest path, with the longest words and numbers there are, still fit in their files", () => {
  const long = -1.2345678901234567e-7;
  const words = "\u{1f6e9}".repeat(150);
  const name = "\u{1f6e9}".repeat(30);
  const sums = Object.fromEntries(sumNames.map((one) => [one, long])) as Kept["sums"];
  const flights = Array.from({ length: mostFlights }, (_, n) => kept(n, { note: words, craftId: hex(n), craft: { name, length: 1234.5, span: 1234.5, weight: 12345.6, balance: 1234.5 }, launch: { by: "launcher", pull: 1.2345678901234567e-7, angle: long }, fps: 59.940059940059946, landing: 1.2345678901234567e-7, sums, film: { file: hex(n + 5000, 16), frames: 90, width: 4096, height: 4096, bytes: 6291456 } }));
  const text = file({ crafts: Array.from({ length: mostCrafts }, (_, n) => ({ id: hex(n), ...craft({ name, note: words }) })), flights });
  assert.equal(readFlightsFile(text)?.flights.length, mostFlights, `${Buffer.byteLength(text)} bytes`);
  const quotes = file({ flights: flights.map((one) => ({ ...one, note: "\u4e00".repeat(300) })) });
  assert.equal(readFlightsFile(quotes)?.flights.length, mostFlights, `${Buffer.byteLength(quotes)} bytes`);
  const points = Array.from({ length: 400 }, (_, n) => [n === 0 ? 0 : 100 + n * 1.2345678901234567, long, long, long, long]);
  assert.ok(readFlight({ ...draft({ view: "behind" }), path: points }) !== null);
  assert.ok(Buffer.byteLength(JSON.stringify(points)) <= pathFileMostBytes);
});

test("the newest filmed comes first, whenever it was saved, and where its files are stays on the hub", () => {
  const at = (day: number) => `2027-01-0${day}T12:00:00.000Z`;
  const rows = newestFirst([kept(1, { at: at(2), savedAt: at(2) }), kept(2, { at: at(3), savedAt: at(3) }), kept(3, { at: at(2), savedAt: at(4), film: { file: hex(9, 16), frames: 2, width: 320, height: 180, bytes: 100 } })]);
  assert.deepEqual(rows.map((one) => one.id), [hex(2), hex(3), hex(1)]);
  assert.deepEqual(rows[1]?.film, { frames: 2, width: 320, height: 180, bytes: 100 });
  assert.doesNotMatch(JSON.stringify(rows), /pathFile|"file"/);
});
