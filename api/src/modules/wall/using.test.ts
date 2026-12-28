import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createJarvisDesk, readReport, runningMs } from "./jarvis.js";
import { answerPage, answerRows, guestUsing, mostRowName, mostRowValue, nextEventRow, nextTrainRow, readUsing, readYes, serverRows, takesFromJarvis, usingNamed, usingWords, yesView } from "./using.js";

const report = (more: Record<string, unknown> = {}) => ({ activity: "thinking", muted: false, heard: null, said: null, ...more });
const read = (more: Record<string, unknown>) => {
  const got = readReport(report(more));
  assert.ok(!("refused" in got), JSON.stringify(got));
  return got;
};

test("every source Jarvis can name has a plain word on the hub, and the hub has none he doesn't use", () => {
  const source = readFileSync(new URL("../../../../jarvis/src/using.ts", import.meta.url), "utf8");
  const ids = JSON.parse(/export const usingIds = (\[.*\]) as const;/.exec(source)?.[1] ?? "[]") as string[];
  assert.deepEqual(ids, Object.keys(usingWords));
  for (const word of Object.values(usingWords)) assert.ok(word.length <= 18, word);
});

test("what he's looking at is read as ids and states only, the words are the hub's own, and one it doesn't know is only the hub", () => {
  assert.deepEqual(readUsing([{ id: "calendar", state: "done" }, { id: "weather", state: "looking" }]), [{ id: "calendar", name: "Calendar", state: "done" }, { id: "weather", name: "Weather", state: "looking" }]);
  assert.deepEqual(readUsing([{ id: "newthing", state: "done" }, { id: "hub", state: "looking" }]), [{ id: "hub", name: "The hub", state: "looking" }]);
  assert.deepEqual(usingNamed("constructor", "done").id, "hub");
  for (const bad of [null, {}, "calendar", [{ id: "calendar" }], [{ id: "calendar", state: "nearly" }], [{ id: "calendar", state: "done", name: "Dentist" }], [{ id: "Dentist at two", state: "done" }], [{ id: "calendar", state: "done", input: "x" }], Array.from({ length: 5 }, () => ({ id: "hub", state: "done" }))]) assert.ok("refused" in (readUsing(bad) as object), JSON.stringify(bad));
});

test("a yes he's waiting for is read strictly: how it counts, from where, and how long he listens", () => {
  assert.equal(readYes(null), null);
  assert.deepEqual(readYes({ counts: "voice", from: "room", ms: 10_000 }), { counts: "voice", from: "room", ms: 10_000 });
  for (const bad of [{}, [], "yes", { counts: "voice", from: "room", ms: 0 }, { counts: "voice", from: "room", ms: 1.5 }, { counts: "voice", from: "room", ms: 600_000 }, { counts: "anyone", from: "room", ms: null }, { counts: "voice", from: "phone", ms: null }, { counts: "phone", from: "room", ms: null }, { counts: "voice", from: "room", ms: null, question: "Delete it?" }]) assert.ok("refused" in (readYes(bad) as object), JSON.stringify(bad));
});

test("a question from the room can carry an id and whether a button may say yes to it, both or neither, and the id stays off the wall's own words for it", () => {
  const asked = { counts: "voice", from: "room", ms: null, id: "00000000000000aa", button: true } as const;
  assert.deepEqual([...takesFromJarvis], ["using", "yes", "button"]);
  assert.deepEqual(readYes({ ...asked }), asked);
  for (const bad of [{ id: undefined }, { button: undefined }, { id: "00000000000000AA" }, { id: "scan_library" }, { id: 7 }, { button: "yes" }, { counts: "phone", from: "phone" }, { tool: "scan_library" }]) assert.ok("refused" in (readYes(Object.fromEntries(Object.entries({ ...asked, ...bad }).filter(([, value]) => value !== undefined))) as object), JSON.stringify(bad));
  assert.deepEqual(Object.keys(yesView({ ...asked }, 0)).sort(), ["ageMs", "counts", "from", "ms", "say"], "the id goes to no screen this way");
  const desk = createJarvisDesk();
  assert.equal(desk.asking?.(1000), null);
  desk.report(read({ activity: "needs", yes: { ...asked } }), 1000);
  const before = desk.view(1000).seq;
  assert.deepEqual(desk.asking?.(1000 + runningMs), asked);
  assert.equal(desk.asking?.(1001 + runningMs), null, "gone when he's stopped saying he's there");
  desk.report(read({ activity: "needs", yes: { ...asked, id: "00000000000000bb" } }), 2000);
  assert.ok(desk.view(2000).seq > before, "the next question wakes the screens even when it looks the same");
  desk.report(read({}), 3000);
  assert.equal(desk.asking?.(3000), null);
});

test("the wall is told what to say, and tap yes only when the question came from the phone", () => {
  assert.deepEqual(yesView({ counts: "voice", from: "room", ms: 10_000 }, 1500), { say: "“yes, go ahead”", counts: "only in your voice", ms: 10_000, ageMs: 1500, from: "room" });
  assert.equal(yesView({ counts: "phone", from: "phone", ms: 60_000 }, 0).say, "tap yes");
  const aa = { from: "room", ms: null, id: "00000000000000aa" } as const;
  assert.deepEqual([yesView({ ...aa, counts: "voice", button: true }, 0).counts, yesView({ ...aa, counts: "typed", button: true }, 0).counts, yesView({ ...aa, counts: "voice", button: false }, 0).counts], ["in your voice or on a controller", "typed or on a controller", "only in your voice"], "a controller is named only when its button would count");
  for (const counts of ["voice", "typed"] as const) assert.doesNotMatch(yesView({ counts, from: "room", ms: null }, 0).say, /tap/);
  assert.doesNotMatch(yesView({ counts: "typed", from: "room", ms: null }, 0).say, /go ahead/);
});

test("the desk gives both to the wall, starts the ring when he starts listening, and drops them when he does", () => {
  const desk = createJarvisDesk();
  desk.report(read({ using: [{ id: "trains", state: "looking" }] }), 1000);
  const first = desk.view(1000);
  assert.deepEqual([first.using, first.yes], [[{ id: "trains", name: "Trains", state: "looking" }], undefined]);
  desk.report(read({ activity: "needs", yes: { counts: "voice", from: "room", ms: null } }), 2000);
  assert.deepEqual([desk.view(2500).using, desk.view(2500).yes?.ms], [undefined, null]);
  const before = desk.view(2500).seq;
  desk.report(read({ activity: "needs", yes: { counts: "voice", from: "room", ms: 10_000 } }), 5000);
  assert.ok(desk.view(5000).seq > before);
  desk.report(read({ activity: "needs", yes: { counts: "voice", from: "room", ms: 10_000 } }), 7000);
  assert.deepEqual([desk.view(8000).yes?.ageMs, desk.view(8000).yes?.ms], [3000, 10_000], "a heartbeat doesn't start it again");
  desk.report(read({}), 9000);
  assert.equal("yes" in desk.view(9000), false);
  assert.deepEqual(Object.keys(createJarvisDesk().view(0)).filter((key) => key === "using" || key === "yes"), []);
});

test("guests see only that he's looking at the hub", () => {
  assert.deepEqual(guestUsing([usingNamed("mail", "done"), usingNamed("calendar", "looking")]), [{ id: "hub", name: "The hub", state: "looking" }]);
  assert.deepEqual(guestUsing([]), []);
});

test("an answer turns into the page of the first source that worked, and into none for one that has no page", () => {
  assert.deepEqual(answerPage([{ id: "weather", state: "done" }, { id: "calendar", state: "done" }]), { page: "weather", tab: "weather" });
  assert.deepEqual(answerPage([{ id: "trains", state: "failed" }, { id: "server", state: "looking" }]), { page: "server", tab: "server" });
  assert.deepEqual(answerPage([{ id: "backup", state: "done" }]), { page: "security", tab: "backup" });
  for (const id of ["web", "hub", "notes", "mail", "door"] as const) assert.equal(answerPage([{ id, state: "done" }]), null, id);
  assert.equal(answerPage([]), null);
});

test("the rows under his answer come one from each source in turn, three at most, and a source that fails, is slow or gives a row that's too long is left out", async () => {
  const using = [usingNamed("weather", "done"), usingNamed("calendar", "done"), usingNamed("mail", "done"), usingNamed("server", "failed")];
  const weather = [["Wind", "12 mph"], ["Rain", "None"], ["Warmest", "8°"]] as [string, string][];
  const read = { weather: async () => weather, calendar: () => [["Next", "18:30 Five-a-side"]] as [string, string][], server: () => [["Running", "19 of 21"]] as [string, string][] };
  assert.deepEqual(await answerRows(using, read), [["Wind", "12 mph"], ["Next", "18:30 Five-a-side"], ["Rain", "None"]]);
  assert.deepEqual(await answerRows(using, { ...read, weather: async () => Promise.reject(new Error("down")) }), [["Next", "18:30 Five-a-side"]]);
  assert.deepEqual(await answerRows(using, { ...read, weather: () => new Promise(() => undefined) }, 10), [["Next", "18:30 Five-a-side"]]);
  assert.deepEqual(await answerRows(using, { calendar: () => [["Next", "x".repeat(31)], ["y".repeat(19), "x"], ["Free", ""]] }), []);
  assert.deepEqual(await answerRows([], read), []);
});

test("the ready-made rows fit, whatever the title, and say nothing when nothing's known", () => {
  assert.deepEqual(nextEventRow({ title: "Dinner at Lakeside with everybody from work", clock: "18:30" }), [["Next", "18:30 Dinner at Lakeside with…"]]);
  assert.deepEqual([nextEventRow(null), nextTrainRow(null), serverRows(null), serverRows({ sees: "failed", running: 2, meant: 2 })], [[], [], null, null]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", platform: "4", cancelled: false }), [["Your train", "17:42, platform 4"]]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", platform: null, cancelled: true }), [["Your train", "17:42, cancelled"]]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", expected: "17:49", bus: true, platform: "4", cancelled: false }), [["Your train", "17:42, a bus, now 17:49"]]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", bus: true, platform: "4", cancelled: false }), [["Your train", "17:42, a bus"]]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", expected: "17:49", platform: "4", cancelled: false }), [["Your train", "17:42, now 17:49"]]);
  assert.deepEqual(nextTrainRow({ leaves: "17:42", expected: null, delayed: true, platform: "4", cancelled: false }), [["Your train", "17:42, delayed"]]);
  assert.deepEqual(serverRows({ sees: "ok", running: 19, meant: 21 }), [["Running", "19 of 21"]]);
  for (const [name, value] of [...nextEventRow({ title: "x".repeat(90), clock: "18:30" }), ...nextTrainRow({ leaves: "17:42", platform: "x".repeat(40), cancelled: false })]) assert.ok([...name].length <= mostRowName && [...value].length <= mostRowValue, value);
});
