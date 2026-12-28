import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { countdownFileBad } from "../countdowns/routes.js";
import { loadSearches } from "../deals/searches.js";
import { watchedBad } from "../football/routes.js";
import { notebookFileBad } from "../notebook/routes.js";
import { routineFileBad } from "../routines/routines.js";
import { CodeTaken, createDrawer, mostParts, partsView, PartsFileBad, PartsFull, readDeal, readFields, readPartsFile, type Part } from "./drawer.js";
import { dealSources, dealsHook, mostWanted, wantedEveryMinutes, wantedFile, wantedFileFits, wantedSearches, wantedText } from "./deals-hook.js";
import { codeShape, countShape, noSuchPart, partRoutes, partsFileBad, partsFull, partsOff } from "./routes.js";

const at = new Date("2026-11-30T12:00:00.000Z");

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "p156-parts-"));
}

function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

function part(fields: Partial<Part> = {}): Part {
  return { id: "0000000a", name: "Resistor 10k", code: null, count: 10, want: null, place: null, deal: null, added: at.toISOString(), changed: at.toISOString(), ...fields };
}

test("a new part needs a name, and every field is checked strictly with words that say what's wanted", () => {
  assert.deepEqual(readFields({ name: "  Resistor  10k ", code: "5012345678900", count: 20, want: 10, place: "A3", deal: { words: "10K Resistor Pack", most: 3.5 } }, true), { fields: { name: "Resistor 10k", code: "5012345678900", count: 20, want: 10, place: "A3", deal: { words: "10k resistor pack", most: 3.5 } } });
  assert.deepEqual(readFields({ count: 0 }, false), { fields: { count: 0 } });
  assert.deepEqual(readFields({ code: null, want: null, place: null, deal: null }, false), { fields: { code: null, want: null, place: null, deal: null } });
  assert.deepEqual(readFields({ deal: { words: "esp32" } }, false), { fields: { deal: { words: "esp32", most: null } } });
  assert.deepEqual(readFields({ count: 3 }, true), { problem: "A new part needs a name" });
  for (const bad of [null, [], "x", {}, { name: "LED", colour: "red" }, { name: "" }, { name: "x".repeat(41) }, { name: "<b>LED</b>" }, { name: "LED\nred" }, { name: "Ω resistor" }, { name: "LED", code: "has space" }, { name: "LED", code: "x".repeat(49) }, { name: "LED", code: "https://a.example/?q=1" }, { name: "LED", count: -1 }, { name: "LED", count: 1.5 }, { name: "LED", count: 100_000 }, { name: "LED", count: "3" }, { name: "LED", want: 0 }, { name: "LED", place: "x".repeat(21) }, { name: "LED", deal: { words: "led*" } }, { name: "LED", deal: { words: "led", most: 0 } }, { name: "LED", deal: { words: "led", most: 1.234 } }, { name: "LED", deal: { words: "led", most: 100_001 } }, { name: "LED", deal: { words: "led", url: "x" } }, { name: "LED", deal: "led" }]) {
    assert.ok("problem" in readFields(bad, true), JSON.stringify(bad));
  }
});

test("the file is read strictly: a part with an odd field, a repeated id or a repeated code makes the whole file bad", () => {
  assert.deepEqual(readPartsFile(JSON.stringify({ parts: [part()] })), [part()]);
  assert.deepEqual(readPartsFile(JSON.stringify({ parts: [] })), []);
  for (const bad of ["", "{", "[]", JSON.stringify({ parts: [{ ...part(), extra: 1 }] }), JSON.stringify({ parts: [part(), part()] }), JSON.stringify({ parts: [part({ code: "ABC" }), part({ id: "0000000b", code: "abc" })] }), JSON.stringify({ parts: [part({ id: "ZZ" })] }), JSON.stringify({ parts: [part({ name: " padded" })] }), JSON.stringify({ parts: [part({ added: "today" })] }), JSON.stringify({ parts: [part({ deal: { words: "x*" } as never })] }), JSON.stringify({ parts: [], more: 1 }), JSON.stringify({ parts: Array.from({ length: mostParts + 1 }, (_, i) => part({ id: i.toString(16).padStart(8, "0") })) })]) {
    assert.equal(readPartsFile(bad), null, bad.slice(0, 80));
  }
});

test("the view sorts by name, marks a part missing only when it has an aim and fewer than that, and counts them", () => {
  const view = partsView([part({ id: "0000000b", name: "LED red", count: 2, want: 5 }), part({ name: "esp32 board", count: 1, want: 1 }), part({ id: "0000000c", name: "Capacitor", count: 0 })]);
  assert.deepEqual(view.parts.map((one) => [one.name, one.missing]), [["Capacitor", false], ["esp32 board", false], ["LED red", true]]);
  assert.deepEqual([view.kinds, view.missing, view.most], [3, 1, mostParts]);
});

test("adding, finding by code whatever its case, changing, counting and removing are saved whole to a file only the hub can read", async () => {
  const dir = await folder();
  const file = join(dir, "data", "parts.json");
  const drawer = createDrawer({ file, newId: ids() });
  assert.deepEqual(await drawer.view(), { parts: [], kinds: 0, missing: 0, most: mostParts });
  const added = await drawer.add({ name: "ESP32 board", code: "ABC-123", want: 2 }, at);
  assert.deepEqual(added, { id: "00000001", name: "ESP32 board", code: "ABC-123", count: 1, want: 2, place: null, deal: null, added: at.toISOString(), changed: at.toISOString() });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await drawer.lookup("abc-123"), added);
  assert.equal(await drawer.lookup("nope"), null);
  await assert.rejects(drawer.add({ name: "Other", code: "abc-123" }, at), (error: unknown) => error instanceof CodeTaken && error.part.id === "00000001");
  const later = new Date(at.getTime() + 60_000);
  assert.equal((await drawer.change("00000001", { place: "Box 2", code: "ABC-123" }, later))?.place, "Box 2");
  assert.equal((await drawer.count("00000001", 5, later))?.count, 6);
  assert.equal((await drawer.count("00000001", -100, later))?.count, 0, "never below none");
  assert.equal(await drawer.count("0000ffff", 1, later), null);
  assert.equal(await drawer.change("0000ffff", { count: 1 }, later), null);
  const again = createDrawer({ file });
  assert.deepEqual((await again.view()).parts.map((one) => [one.id, one.count, one.place, one.missing, one.changed]), [["00000001", 0, "Box 2", true, later.toISOString()]]);
  assert.equal(await again.remove("00000001"), true);
  assert.equal(await again.remove("00000001"), false);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { parts: [] });
});

test("a full drawer refuses a new part, and a bad file shows empty and is never written over", async () => {
  const dir = await folder();
  const full = join(dir, "full.json");
  await writeFile(full, JSON.stringify({ parts: Array.from({ length: mostParts }, (_, i) => part({ id: i.toString(16).padStart(8, "0") })) }));
  await assert.rejects(createDrawer({ file: full }).add({ name: "One more" }, at), PartsFull);
  const bad = join(dir, "bad.json");
  await writeFile(bad, "{ not json");
  const notes: string[] = [];
  const drawer = createDrawer({ file: bad, note: (facts) => notes.push(String(facts.event)) });
  assert.deepEqual([(await drawer.view()).parts, (await drawer.view()).damaged], [[], true], "it says so, rather than looking as if nothing was ever put in");
  await assert.rejects(drawer.add({ name: "LED" }, at), PartsFileBad);
  await assert.rejects(drawer.lookup("5012345678900"), PartsFileBad);
  await assert.rejects(drawer.remove("00000001"), PartsFileBad);
  assert.equal(await readFile(bad, "utf8"), "{ not json");
  assert.deepEqual(notes, ["bad file"]);
});

test("only missing parts with deal words become deal searches, switched off, every 6 hours, with his own top price, at most 20", () => {
  const parts = [part({ id: "00000001", name: "LED red", count: 2, want: 5, deal: { words: "red led 5mm", most: 2.5 } }), part({ id: "00000002", name: "ESP32 board", count: 0, want: 1, deal: { words: "esp32", most: null } }), part({ id: "00000003", count: 0, want: null, deal: { words: "resistor" , most: null } }), part({ id: "00000004", count: 9, want: 5, deal: { words: "x", most: null } }), part({ id: "00000005", count: 0, want: 5 })];
  assert.deepEqual(wantedSearches(parts), [
    { id: "part-00000001", name: "LED red", group: "other", switch: "off", query: "red led 5mm", maxPrice: 2.5, everyMinutes: wantedEveryMinutes },
    { id: "part-00000002", name: "ESP32 board", group: "other", switch: "off", query: "esp32", everyMinutes: wantedEveryMinutes },
  ]);
  assert.ok(wantedFileFits(wantedText(parts)), "the deal watcher's own reader takes it");
  assert.ok(wantedFileFits(wantedText([])));
  assert.equal(wantedFileFits(JSON.stringify({ searches: [{ id: "BAD" }] })), false);
  const many = Array.from({ length: 30 }, (_, i) => part({ id: i.toString(16).padStart(8, "0"), count: 0, want: 1, deal: { words: `part ${i}`, most: null } }));
  assert.equal(wantedSearches(many).length, mostWanted);
});

test("the hook writes the deals folder's file only when it changes, and the deal watcher loads it switched as his searches.json says", async () => {
  const dir = await folder();
  const notes: string[] = [];
  const hook = dealsHook({ dir, note: (facts) => notes.push(String(facts.event)) });
  const parts = [part({ count: 0, want: 2, deal: { words: "10k resistor", most: 3 } })];
  await hook(parts);
  await hook(parts);
  assert.deepEqual(notes, ["written"]);
  assert.equal((await stat(join(dir, wantedFile))).mode & 0o777, 0o600);
  await writeFile(join(dir, "searches.json"), JSON.stringify({ searches: [] }));
  assert.deepEqual((await loadSearches(join(dir, "searches.json"), dealSources)).searches, [], "not listed in more: the watcher never reads it");
  await writeFile(join(dir, "searches.json"), JSON.stringify({ more: [{ file: wantedFile, switch: "on" }], searches: [] }));
  const loaded = (await loadSearches(join(dir, "searches.json"), dealSources)).searches;
  assert.deepEqual(loaded.map((search) => [search.id, search.on, search.query, search.maxPrice, search.everyMinutes]), [["part-0000000a", true, "10k resistor", 300, 360]], "the watcher keeps prices in pence");
  await writeFile(join(dir, "searches.json"), JSON.stringify({ more: [wantedFile], searches: [] }));
  assert.deepEqual((await loadSearches(join(dir, "searches.json"), dealSources)).searches.map((search) => search.on), [false], "listed plainly, each search stays off");
  await hook([{ ...parts[0], count: 2 }]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, wantedFile), "utf8")), { searches: [] });
});

test("a drawer with the hook hands every saved change and its start to it, and a failing hook never stops a save", async () => {
  const dir = await folder();
  const seen: number[] = [];
  const notes: string[] = [];
  const drawer = createDrawer({ file: join(dir, "parts.json"), newId: ids(), changed: async (parts) => void seen.push(parts.length), note: (facts) => notes.push(String(facts.event)) });
  await drawer.start();
  await drawer.add({ name: "LED" }, at);
  assert.deepEqual(seen, [0, 1]);
  const failing = createDrawer({ file: join(dir, "other.json"), newId: ids(), changed: async () => Promise.reject(new Error("no")), note: (facts) => notes.push(String(facts.event)) });
  assert.equal((await failing.add({ name: "LED" }, at)).name, "LED");
  assert.deepEqual(notes, ["hook failed"]);
});

async function server(drawer?: ReturnType<typeof createDrawer>) {
  const app = Fastify();
  await app.register(partRoutes, { prefix: "/parts", drawer, now: () => at });
  return app;
}

test("without a drawer every route is a 404 that says so", async () => {
  const app = await server();
  for (const [method, url] of [["GET", "/parts"], ["POST", "/parts"], ["POST", "/parts/lookup"], ["PATCH", "/parts/00000001"], ["POST", "/parts/00000001/count"], ["DELETE", "/parts/00000001"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "GET" || method === "DELETE" ? undefined : { name: "LED" } });
    assert.deepEqual([reply.statusCode, reply.json()], [404, partsOff], `${method} ${url}`);
  }
});

test("the routes add, look up, count, change and remove, and refuse odd shapes, unknown ids and a taken code", async () => {
  const dir = await folder();
  const app = await server(createDrawer({ file: join(dir, "parts.json"), newId: ids() }));
  const added = await app.inject({ method: "POST", url: "/parts", payload: { name: "LED red", code: "5012345678900", count: 3, want: 10 } });
  assert.equal(added.statusCode, 201);
  assert.deepEqual([added.json().part.id, added.json().view.missing, added.headers["cache-control"]], ["00000001", 1, "no-store"]);
  const found = await app.inject({ method: "POST", url: "/parts/lookup", payload: { code: "5012345678900" } });
  assert.equal(found.body, '{"part":{"id":"00000001","name":"LED red","code":"5012345678900","count":3,"want":10,"place":null,"deal":null,"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":true}}', "pasted as the lookup fixture in hub/parts-card.test.js");
  assert.equal(added.json().part.missing, true);
  assert.deepEqual((await app.inject({ method: "POST", url: "/parts/lookup", payload: { code: "999" } })).json(), { part: null });
  for (const payload of [{}, { code: "" }, { code: "a b" }, { code: "1", more: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/parts/lookup", payload })).json(), codeShape);
  const taken = await app.inject({ method: "POST", url: "/parts", payload: { name: "Another", code: "5012345678900" } });
  assert.deepEqual([taken.statusCode, taken.json().part.id, taken.json().part.missing], [409, "00000001", true]);
  assert.equal((await app.inject({ method: "POST", url: "/parts", payload: { name: "<script>" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/parts/00000001/count", payload: { by: 7 } })).json().part.count, 10);
  assert.equal((await app.inject({ method: "GET", url: "/parts" })).json().missing, 0);
  for (const payload of [{ by: 0 }, { by: 101 }, { by: 1.5 }, { by: "1" }, { by: 1, x: 1 }, {}]) assert.deepEqual((await app.inject({ method: "POST", url: "/parts/00000001/count", payload })).json(), countShape);
  assert.equal((await app.inject({ method: "PATCH", url: "/parts/00000001", payload: { place: "Drawer 4", deal: { words: "red led", most: 2 } } })).json().part.place, "Drawer 4");
  assert.equal((await app.inject({ method: "PATCH", url: "/parts/00000001", payload: { id: "00000002" } })).statusCode, 400);
  for (const [method, url] of [["PATCH", "/parts/0000ffff"], ["PATCH", "/parts/..%2Fetc"], ["POST", "/parts/0000ffff/count"], ["DELETE", "/parts/0000ffff"], ["DELETE", "/parts/NOTANID"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "DELETE" ? undefined : method === "PATCH" ? { count: 1 } : { by: 1 } });
    assert.deepEqual([reply.statusCode, reply.json()], [404, noSuchPart], `${method} ${url}`);
  }
  const gone = await app.inject({ method: "DELETE", url: "/parts/00000001" });
  assert.deepEqual([gone.statusCode, gone.json().view.kinds], [200, 0]);
});

test("a bad file is a 409 that names it, a full drawer a 409 that says so, and a failed save a 500", async () => {
  const dir = await folder();
  const bad = join(dir, "bad.json");
  await writeFile(bad, "nope");
  const badApp = await server(createDrawer({ file: bad }));
  assert.deepEqual((await badApp.inject({ method: "POST", url: "/parts", payload: { name: "LED" } })).json(), partsFileBad);
  assert.deepEqual((await badApp.inject({ method: "POST", url: "/parts/lookup", payload: { code: "5012345678900" } })).json(), partsFileBad);
  const full = join(dir, "full.json");
  await writeFile(full, JSON.stringify({ parts: Array.from({ length: mostParts }, (_, i) => part({ id: i.toString(16).padStart(8, "0") })) }));
  const fullApp = await server(createDrawer({ file: full }));
  assert.deepEqual((await fullApp.inject({ method: "POST", url: "/parts", payload: { name: "LED" } })).json(), partsFull);
  const failing = await server(createDrawer({ file: join(dir, "x.json"), save: async () => Promise.reject(new Error("disk")) }));
  assert.equal((await failing.inject({ method: "POST", url: "/parts", payload: { name: "LED" } })).statusCode, 500);
});

test("the hub's fixture in hub/parts-card.test.js is GET /parts's real output, pasted", () => {
  const stamp = at.toISOString();
  const view = partsView([
    { id: "00000001", name: "LED red 5mm", code: "5012345678900", count: 3, want: 10, place: "A3", deal: { words: "red led 5mm", most: 2.5 }, added: stamp, changed: stamp },
    { id: "00000002", name: "ESP32 board", code: null, count: 2, want: null, place: null, deal: null, added: stamp, changed: stamp },
  ]);
  assert.equal(JSON.stringify(view), '{"parts":[{"id":"00000002","name":"ESP32 board","code":null,"count":2,"want":null,"place":null,"deal":null,"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":false},{"id":"00000001","name":"LED red 5mm","code":"5012345678900","count":3,"want":10,"place":"A3","deal":{"words":"red led 5mm","most":2.5},"added":"2026-11-30T12:00:00.000Z","changed":"2026-11-30T12:00:00.000Z","missing":true}],"kinds":2,"missing":1,"most":500}');
});

test("a part's top price takes any pounds and pence, 19.99 too, and nothing finer", () => {
  for (let pence = 1; pence <= 10_000; pence++) assert.equal(readDeal({ words: "esp32", most: pence / 100 })?.most, pence / 100);
  for (const bad of [19.999, 0.001, 2.505, 0, -1, 100_001, "19.99"]) assert.equal(readDeal({ words: "esp32", most: bad }), null, String(bad));
});

test("a refusal that names a damaged file names it where it is on the server, not inside the API's container", () => {
  for (const { error } of [partsFileBad, countdownFileBad, routineFileBad, notebookFileBad, watchedBad]) assert.match(error, / until api\/data\/[a-z/-]+\.json is fixed or removed$/);
});
