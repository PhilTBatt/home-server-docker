import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrinterFacts, NowFacts } from "../../printer/look-facts.js";
import type { PrintFile } from "../../printer/prints.js";
import type { LibraryModel } from "../../modellibrary/library.js";
import type { ModelsFound } from "../../models/models.js";
import { bigMost, kickMost, rowNameMost, rowValueMost, subMost } from "../parts.js";
import type { LookAsk, LookPage } from "../types.js";
import { modelShapeFor, moneyWords, plateWords, printerLook, spanWords, type PrinterLookParts } from "./printer.js";

const at = new Date("2026-05-12T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now: at, picked: null };
const nowFacts: NowFacts = { state: "printing", stopped: false, tone: "ok", word: "Printing", stage: null, name: "Twisted lampshade", percent: 64, layer: 142, layers: 220, minutesLeft: 106, doneAt: "2026-05-12T19:10:00.000Z", doneClock: "20:10", nozzle: { now: 219.6, target: 220 }, bed: { now: 60, target: 60 }, speed: "standard", errors: [] };
const full: PrinterFacts = {
  live: true,
  why: null,
  heardAt: "2026-05-12T17:23:58Z",
  now: nowFacts,
  ended: null,
  grams: 86,
  spool: { type: "PLA", left: 357 },
  loaded: { type: "PLA", left: 412 },
  camera: { live: true, line: null, at: "2026-05-12T17:23:58Z", last: null },
  watch: { state: "watching", everyMinutes: 5, at: "2026-05-12T17:20:00Z", verdict: "fine", kind: null, looks: 21, worried: 0, since: null },
  lapse: null,
  lapseCount: 143,
  plate: "0123abcd01",
  shape: { key: "p0123abcd01", state: "ready", from: "gcode", size: [820, 800, 440], pieces: 1, bed: "Textured PEI Plate" },
  bed: 256,
  upkeep: [],
  watts: null,
};
const ended = { id: "0123456789ab", result: "finished" as const, name: "Twisted lampshade", at: "2026-05-12T15:10:00Z", clock: "16:10", minutes: 312, pence: 184, grams: 86, layer: 220, layers: 220, fault: null };
const over: PrinterFacts = { ...full, now: { ...nowFacts, state: "finished", percent: 100, layer: 220, minutesLeft: null, doneAt: null, doneClock: null }, ended, camera: { live: false, line: null, at: null, last: { id: ended.id, at: "2026-05-12T15:10:00Z", clock: "16:10" } }, watch: null, lapse: { id: ended.id, frames: [1, 2, 3], fps: 10 }, lapseCount: 3 };
const idle: PrinterFacts = { ...full, now: { ...nowFacts, state: "idle", percent: null, layer: null, layers: null, minutesLeft: null, doneAt: null, doneClock: null, name: null }, camera: null, watch: null, lapseCount: 0, shape: null, plate: null, grams: null, spool: null };

const file = (id: string, title: string, minutes: number | null, day = 1): PrintFile => ({ id, title, sendAs: "x.gcode.3mf", at: `2026-05-0${day}T10:00:00.000Z`, bytes: 5, plates: [{ plate: 1, minutes, grams: 10, filaments: [], picture: true }] });
const model = (id: string, title: string, day: number): LibraryModel => ({ id, title, author: null, licence: "Your own", source: null, ref: null, origin: "own", added: `2026-05-0${day}T10:00:00.000Z`, remixOf: null, files: [{ name: `${id}-1.3mf`, as: "a.3mf", kind: "3mf", bytes: 5, sha256: "0".repeat(64), sliced: false, plates: [2] }], picture: "plate" });

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

async function read(facts: PrinterFacts | null | "slow", more: Partial<PrinterLookParts> = {}, asked: Partial<LookAsk> = {}): Promise<LookPage> {
  const look = printerLook({ facts: facts === null || facts === "slow" ? async () => Promise.reject(new Error("no")) : async () => facts, files: { list: async () => [file("0000000a", "Cable clips", 22, 3), file("0000000b", "Sensor case", 48, 2)] }, library: { list: async () => [model("0000000c", "Headphone hook", 1), model("0000000d", "Cable clips", 2)] }, ...more });
  assert.ok(look !== undefined);
  const page = await look({ ...ask, ...asked });
  for (const { body } of page.tabs) {
    assert.ok(body !== null);
    for (const words of [body, ...(body.flip === undefined ? [] : [body.flip.words])]) {
      assert.ok(words.kick.length <= kickMost && words.big.length <= bigMost && words.sub.length <= subMost && words.rows.length <= 3 && words.rows.every(([name, value]) => name.length <= rowNameMost && value.length <= rowValueMost));
      assert.equal(/['"]|undefined|null|NaN/.test([words.kick, words.big, words.sub, ...words.rows.flat()].join(" ")), false, JSON.stringify(words));
    }
  }
  return plain(page);
}
const body = (page: LookPage, id: string) => page.tabs.find((tab) => tab.id === id)?.body ?? null;

test("switched off, the page isn't there; for a guest there's nothing on it at all, whatever's printing", async () => {
  assert.equal(printerLook({}), undefined);
  const page = await read(full, {}, { guest: true });
  assert.deepEqual([page.tabs, page.guest, JSON.stringify(page).includes("lampshade")], [[], true, false]);
});

test("while it prints: the printer's own numbers, with about in front of its guess, and going well only when Jarvis has just looked", async () => {
  const page = await read(full);
  assert.deepEqual([page.title, page.under, page.opens, page.bar, page.tabs.map((tab) => [tab.id, tab.name])], ["The printer", "Twisted lampshade", "printer", "tabs", [["printer", "Printing"], ["frame", "Last frame"], ["plate", "The plate"], ["models", "Models"]]]);
  const main = body(page, "printer");
  assert.deepEqual([main?.kick, main?.big, main?.sub, main?.rows, main?.tone], ["Going well", "64%", "Done at about 20:10, 1 h 46 to go.", [["Layer", "142 of 220"], ["Nozzle", "220°"], ["Bed", "60°"]], "media"]);
  assert.deepEqual(main?.draw, { kind: "printing", share: 142 / 220, shape: "p0123abcd01", camera: { kind: "live", clock: "18:23" }, plate: "0123abcd01", bed: 256 });
  for (const watch of [null, { ...full.watch!, verdict: "unsure" as const }, { ...full.watch!, at: "2026-05-12T17:10:00Z" }]) assert.equal(body(await read({ ...full, watch }), "printer")?.kick, "Printing", "no opinion when there isn't a fresh one");
  const bare = body(await read({ ...full, now: { ...nowFacts, percent: null, layer: null, layers: null, minutesLeft: null, doneAt: null, doneClock: null, nozzle: { now: null, target: null }, bed: { now: null, target: null } } }), "printer");
  assert.deepEqual([bare?.big, bare?.sub, bare?.rows, bare?.draw?.share], ["Printing", "The printer hasn’t said how long yet.", [], null], "nothing it hasn't said is made up, and never a nought");
});

test("the camera tab says how it looked, how often he looked and since when, and has no opinion of its own when he hasn't", async () => {
  const frame = body(await read(full), "frame");
  assert.deepEqual([frame?.kick, frame?.big, frame?.sub, frame?.rows], ["The camera, 18:23", "Looks fine", "I looked at 18:20. I look every five minutes.", [["Looked", "21 times"], ["Worried", "never"], ["Timelapse", "143 pictures so far"]]]);
  const since = body(await read({ ...full, watch: { ...full.watch!, looks: 2, worried: 1, since: "2026-05-12T13:10:00Z" } }), "frame");
  assert.deepEqual(since?.rows.slice(0, 2), [["Looked", "twice since 14:10"], ["Worried", "once"]]);
  const wrong = body(await read({ ...full, watch: { ...full.watch!, verdict: "failed", kind: "spaghetti" } }), "frame");
  assert.deepEqual([wrong?.big, wrong?.sub, wrong?.tone, wrong?.draw?.look], ["Looks wrong", "I looked at 18:20. A tangle of loose filament.", "bad", { words: "Looks wrong", tone: "bad" }]);
  assert.equal(body(await read({ ...full, watch: { ...full.watch!, verdict: "unsure" } }), "frame")?.big, "Couldn’t tell");
  const off = body(await read({ ...full, watch: null }), "frame");
  assert.deepEqual([off?.big, off?.sub, off?.rows, off?.draw?.look], ["Live now", "Straight from the printer.", [["Timelapse", "143 pictures so far"]], null]);
  const dark = body(await read({ ...full, camera: { live: false, line: "Camera is off on the printer: turn on Video in the camera options on its screen", at: null, last: null } }), "frame");
  assert.deepEqual([dark?.state, dark?.big, dark?.kick], ["waiting", "No picture now", "The camera"]);
  assert.equal(body(await read({ ...full, camera: null }), "frame"), null);
});

test("the plate says what's on it, how big, and what it was sliced for, and never where a thing sits when it can't know", async () => {
  const plate = body(await read(full), "plate");
  assert.deepEqual([plate?.kick, plate?.big, plate?.sub, plate?.rows], ["From above", "One part", "82 × 80 mm, on a 256 plate.", [["Sliced for", "a textured plate"], ["Uses", "86 g"], ["Left on the reel", "about 357 g"]]]);
  assert.equal(body(await read({ ...full, shape: { ...full.shape!, pieces: 14 } }), "plate")?.big, "14 parts");
  const mesh = body(await read({ ...full, shape: { ...full.shape!, from: "mesh", pieces: 2, bed: null }, grams: null, spool: null }), "plate");
  assert.deepEqual([mesh?.big, mesh?.rows, mesh?.sub.includes("can’t say where")], ["82 × 80 mm", [], true]);
  const coming = { ...full, shape: { ...full.shape!, state: "coming" as const, size: null, from: null } };
  assert.deepEqual([body(await read(coming), "plate")?.kick, body(await read(coming), "printer")?.draw?.shape, body(await read(coming), "printer")?.draw?.words], ["The slicer’s picture", null, "Working out its shape"], "a shape that isn't made yet isn't drawn as something else");
  assert.equal(body(await read({ ...full, shape: null, plate: null }), "plate"), null, "a print from somewhere else has no plate to show");
  assert.deepEqual(["Textured PEI Plate", "Cool Plate", "High Temp Plate", "Engineering Plate", "Something new"].map(plateWords), ["a textured plate", "a cool plate", "a smooth plate", "an engineering plate", "Something new"]);
});

test("getting ready, paused, in trouble, failed and stopped each say so in words, not only in colour", async () => {
  const main = async (more: Partial<NowFacts>, rest: Partial<PrinterFacts> = {}) => body(await read({ ...full, ...rest, now: { ...nowFacts, ...more } }), "printer");
  const warm = await main({ state: "preparing", stage: "heating the bed", percent: 0, nozzle: { now: 120, target: 220 }, bed: { now: 45, target: 60 } });
  assert.deepEqual([warm?.big, warm?.sub], ["Getting ready", "Heating the bed. Nozzle 120° of 220°, bed 45° of 60°."]);
  const paused = await main({ state: "paused", tone: "amber", errors: ["The filament's run out"] });
  assert.deepEqual([paused?.kick, paused?.big, paused?.sub, paused?.tone], ["At 64%", "Paused", "The filament’s run out.", "next"]);
  const trouble = await main({ tone: "red", errors: ["The nozzle is too hot"] });
  assert.deepEqual([trouble?.kick, trouble?.sub, trouble?.tone], ["Needs a look", "The nozzle is too hot. Done at about 20:10, 1 h 46 to go.", "bad"]);
  const failed = await main({ state: "failed" }, { ended: { ...ended, result: "failed", layer: 110, fault: "The first layer didn't stick" }, camera: null });
  assert.deepEqual([failed?.kick, failed?.big, failed?.sub, failed?.tone, failed?.draw?.share], ["Failed 16:10", "It failed", "The first layer didn’t stick.", "bad", 0.5]);
  assert.equal((await main({ state: "failed", stopped: true }, { ended: { ...ended, result: "stopped" }, camera: null }))?.big, "Stopped");
});

test("a finished print stays for twelve hours with its time, its cost and its timelapse, then the page goes back to the models", async () => {
  const page = await read(over);
  assert.deepEqual([page.opens, page.under], ["printer", "Twisted lampshade"]);
  const main = body(page, "printer");
  assert.deepEqual([main?.kick, main?.big, main?.sub, main?.rows, main?.draw?.share], ["Finished 16:10", "It’s done", "It took 5 h 12. Take it off once the bed’s cool.", [["Took", "5 h 12"], ["Cost", "£1.84"], ["Used", "86 g"]], 1]);
  const frame = body(page, "frame");
  assert.deepEqual([frame?.kick, frame?.big, frame?.draw?.lapse], ["The camera, 16:10", "The whole print", { id: ended.id, frames: [1, 2, 3], fps: 10 }]);
  assert.equal(body(await read({ ...over, ended: { ...ended, result: "stopped", layer: 40 } }), "frame")?.big, "As far as it got");
  const off = await read({ ...over, live: false, why: "unreachable", now: null, camera: null });
  assert.deepEqual([body(off, "printer")?.big, off.opens], ["It’s done", "printer"], "turned off at the plug after it finished, it still finished");
  const unseen = body(await read({ ...over, ended: { ...ended, clock: null, minutes: null, pence: null } }), "printer");
  assert.deepEqual([unseen?.kick, unseen?.rows], ["Finished", [["Used", "86 g"]]], "no time when the end wasn't seen");
  const used = async (result: "finished" | "failed" | "stopped") => body(await read({ ...over, ended: { ...ended, result, layer: 40 } }), "plate")?.rows.find(([name]) => name === "Used") ?? null;
  assert.deepEqual([await used("finished"), await used("failed"), await used("stopped")], [["Used", "86 g"], null, null], "a print that didn't finish never says it used all it was sliced for");
  const later = await read(over, {}, { now: new Date("2026-05-13T04:00:00Z") });
  assert.deepEqual([later.opens, body(later, "printer")?.big, later.tabs.map((tab) => tab.id)], ["models", "Nothing printing", ["printer", "models"]]);
});

test("with nothing printing it opens on the models, and what's loaded is said with about", async () => {
  const page = await read(idle);
  assert.deepEqual([page.opens, page.under, page.tabs.map((tab) => tab.id)], ["models", "Nothing printing", ["printer", "models"]]);
  assert.deepEqual([body(page, "printer")?.state, body(page, "printer")?.sub], ["empty", "PLA is loaded, about 412 g of it. Start one from your phone."]);
  const models = body(page, "models");
  assert.deepEqual([models?.kick, models?.big, models?.sub, models?.rows], ["Nothing printing", "2 ready", "2 saved. Start one from your phone.", [["Loaded", "PLA, about 412 g"], ["Shortest", "Cable clips, 22 min"], ["Longest", "Sensor case, 48 min"]]]);
});

test("the models are the sliced ones first, then the newest, with a shape only once it's made and a time only once it's sliced", async () => {
  const wanted: string[] = [];
  const page = await read(full, { finds: true, shapes: { want: (key) => void wanted.push(key), state: (key) => (key === "p0000000a01" ? "ready" : "coming") } });
  const models = body(page, "models");
  assert.deepEqual(models?.draw?.cards, [{ name: "Cable clips", note: "22 min", more: null, shape: "p0000000a01", picture: null, tone: "watch" }, { name: "Sensor case", note: "48 min", more: null, shape: null, picture: null, tone: "jarvis" }, { name: "Headphone hook", note: "not sliced yet", more: null, shape: null, picture: "/api/model-library/0000000c/plates/2", tone: "civic" }]);
  assert.deepEqual(wanted, ["p0000000a01", "p0000000b01", "m0000000c000"], "only the ones shown are asked for");
  assert.deepEqual([models?.sub, models?.rows[2]], ["2 saved. Start one from your phone when this one’s done.", ["Find more", "“find me a hook”"]]);
  assert.equal(body(await read(full), "models")?.rows.length, 2, "finding is offered only while it's switched on");
  const none = body(await read(idle, { files: { list: async () => [] }, library: { list: async () => [] } }), "models");
  assert.deepEqual([none?.state, none?.big], ["empty", "No models yet"]);
  const unsliced = body(await read(idle, { files: { list: async () => [] } }), "models");
  assert.deepEqual([unsliced?.big, unsliced?.sub], ["2 saved", "None of them is sliced yet, so there’s nothing to print."]);
  const kept = body(await read(idle, { files: { list: async () => [] }, library: { list: async () => [model("0000000c", "Headphone hook", 1), ((one) => ({ ...one, files: one.files.map((each) => ({ ...each, sliced: true })) }))(model("0000000d", "Cable clips", 2))] } }), "models");
  assert.deepEqual([kept?.big, kept?.sub, kept?.draw?.cards], ["2 saved", "None of them is with the printer’s files, so there’s nothing to print. Share a sliced one from your phone again.", [{ name: "Cable clips", note: "sliced", more: null, shape: null, picture: "/api/model-library/0000000d/plates/2", tone: "watch" }, { name: "Headphone hook", note: "not sliced yet", more: null, shape: null, picture: "/api/model-library/0000000c/plates/2", tone: "jarvis" }]], "a sliced one is never called not sliced");
  const failed = body(await read(full, { files: { list: () => Promise.reject(new Error("no")) }, library: { list: () => Promise.reject(new Error("no")) } }), "models");
  assert.equal(failed?.state, "failed");
  assert.equal(body(await read(full, { files: { list: () => Promise.reject(new Error("no")) } }), "models")?.state, "failed", "files that can't be read are never none sliced");
});

test("what a search found is the second look of the tab for half an hour, each with its maker and its licence and never a link", async () => {
  const found: ModelsFound = { query: "hook", at: "2026-05-12T17:10:00.000Z", by: "jarvis", design: "design: hook", sources: {} as ModelsFound["sources"], results: [{ ref: "printables-1", source: "printables", title: "A wall hook with a really very long name indeed", author: "Somebody", licence: "CC BY", likes: 5, downloads: 9, minutes: null, grams: null, picture: "0".repeat(32), link: "https://www.printables.com/model/1" }] };
  const models = body(await read(full, { found: () => found }), "models");
  assert.deepEqual([models?.kick, models?.big, models?.flip?.on, models?.flip?.words.big], ["Found: hook", "1 to look at", "My own", "2 ready"]);
  assert.deepEqual(models?.draw?.found, [{ name: "A wall hook with a really…", note: "by Somebody", more: "CC BY", tone: "watch", shape: null, picture: `/api/models/pictures/${"0".repeat(32)}` }]);
  assert.equal(JSON.stringify(models).includes("https:"), false);
  assert.equal(body(await read(full, { found: () => ({ ...found, at: "2026-05-12T16:10:00.000Z" }) }), "models")?.kick, "Your models");
});

test("not connected, it says why in plain words with no setting's name, and when it last heard", async () => {
  const quiet = body(await read({ ...idle, live: false, why: "unreachable", now: null }), "printer");
  assert.deepEqual([quiet?.state, quiet?.kick, quiet?.big, quiet?.sub, quiet?.draw], ["failed", "No answer", "From the printer", "It may be switched off. It last worked at 18:23. I’ll keep trying.", null]);
  for (const why of ["settings", "access code", "certificate", "first", "not the printer", "note"] as const) {
    const said = body(await read({ ...idle, live: false, why, now: null }), "printer");
    assert.ok(said?.state === "failed" && !/PRINTER|_|\.env/.test(said.sub), why);
  }
  assert.equal(body(await read({ ...idle, live: false, why: "connecting", now: null }), "printer")?.state, "waiting");
  const lost = await read(null);
  assert.deepEqual([body(lost, "printer")?.big, lost.under, lost.opens], ["From the printer", "Not answering", "printer"]);
  const dropped = await read({ ...full, live: false, why: "unreachable" });
  assert.equal(body(dropped, "plate")?.rows.some(([name]) => name === "Left on the reel"), false, "what's left is worked out from how far it's got, which isn't known now");
  assert.deepEqual([body(dropped, "printer")?.state, body(dropped, "frame")], ["failed", null], "a percent from before the line went isn't shown as now");
});

test("times and money read the way they're said", () => {
  assert.deepEqual([0.5, 5, 60, 65, 106, 1500].map(spanWords), ["under a minute", "5\u00a0min", "1\u00a0h", "1\u00a0h\u00a005", "1\u00a0h\u00a046", "25\u00a0h"], "never broken across two lines");
  assert.deepEqual([4, 99.4, 184].map(moneyWords), ["4p", "99p", "£1.84"]);
});

test("a print started from the slicer borrows a model's shape only when exactly one of his own has its name, and one plate", async () => {
  const several = { ...model("0000000e", "Two plates", 1), files: [{ ...model("0000000e", "x", 1).files[0], plates: [1, 2] }] };
  const list = [model("0000000c", "Headphone hook", 1), model("0000000d", "Cable clips", 2), model("0000000f", "Cable-clips", 2), several];
  const library = { list: async () => list, get: async (id: string) => list.find((one) => one.id === id) ?? null };
  assert.deepEqual([await modelShapeFor([null, "headphone_hook.gcode.3mf"], library), await modelShapeFor(["Cable clips"], library), await modelShapeFor(["Two plates"], library), await modelShapeFor(["Something else", null], library)], ["m0000000c000", null, null, null]);
});

test("a print that finishes on another day says which, and its time to go is always up to the time it says", async () => {
  const ends = async (doneAt: string, minutes: number, now = at) => body(await read({ ...full, now: { ...nowFacts, doneAt, minutesLeft: minutes } }, {}, { now }), "printer")?.sub;
  assert.equal(await ends("2026-05-13T01:10:00.000Z", 466), "Done at about 02:10 tomorrow, 7 h 46 to go.");
  assert.equal(await ends("2026-05-14T09:24:00.000Z", 2400), "Done at about 10:24 on Thursday, 40 h to go.");
  assert.equal(await ends("2026-05-12T23:05:00.000Z", 7, new Date("2026-05-12T23:00:00Z")), "Done at about 00:05, 5 min to go.", "past midnight it's today again, and the printer's own seven minutes were two minutes ago");
  const ready = body(await read({ ...full, now: { ...nowFacts, state: "preparing", doneAt: "2026-05-14T09:24:00.000Z", minutesLeft: 2400 } }), "printer");
  assert.deepEqual(ready?.rows.at(-1), ["Done at", "about 10:24 on Thursday"]);
});

test("the morning after, a print that ended last night says yesterday everywhere it gives the time", async () => {
  const page = await read(over, {}, { now: new Date("2026-05-13T01:30:00Z") });
  assert.equal(body(page, "printer")?.kick, "Finished 16:10 yesterday");
  assert.deepEqual([body(page, "frame")?.kick, body(page, "frame")?.rows.at(-1)], ["The camera, 16:10 yesterday", ["Ended", "16:10 yesterday"]]);
  const off = body(await read({ ...full, live: false, why: "unreachable", now: null, heardAt: "2026-05-11T17:23:00Z" }), "printer");
  assert.equal(off?.sub, "It may be switched off. It last worked at 18:23 yesterday. I’ll keep trying.");
  const watched = body(await read({ ...full, watch: { ...full.watch!, looks: 300, since: "2026-05-11T09:00:00Z", at: "2026-05-11T17:20:00Z", verdict: "failed", kind: "spaghetti" } }), "frame");
  assert.deepEqual([watched?.sub.split(". ")[0], watched?.rows[0]], ["I looked at 18:20 yesterday", ["Looked", "300 since 10:00 yesterday"]]);
});

test("a camera that's gone quiet part way has no picture now, not none yet", async () => {
  const gone = { ...full, camera: { live: false, line: "The printer's camera is not answering", at: null, last: null } };
  assert.equal(body(await read({ ...gone, watch: null }), "frame")?.big, "No picture now", "there are 143 in the timelapse");
  assert.equal(body(await read({ ...gone, lapseCount: 0 }), "frame")?.big, "No picture now", "he's looked at 21");
  assert.equal(body(await read({ ...gone, lapseCount: 0, watch: null }), "frame")?.big, "No picture yet");
  const off = await read({ ...full, camera: { live: false, line: "Camera is off on the printer: turn on Video in the camera options on its screen", at: null, last: null } });
  assert.deepEqual([(body(off, "printer")?.draw?.camera as { words: string }).words, body(off, "frame")?.sub], ["Camera is off on the printer", "Camera is off on the printer: turn on Video in the camera options on its screen."], "the small picture has room for what, and the big one for what to do");
});
