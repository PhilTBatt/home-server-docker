import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cameraPicture } from "../printer/fixtures.js";
import { slicedOf, zipOf } from "../printer/test-files.js";
import { bestSettings, common, fewestToSay, rowOf, tooFew, whatWorksBest } from "./best.js";
import { createWorkshopLog, logFileName, mostEntryPhotos, photosFolder, readEdit, readEntry, readLog, suggestTag, tagOf, wrongChoices, type LogEntry, type LogPrint } from "./log.js";
import { createLogParts, modelFor, plainName } from "./setup.js";
import { isSettings, noSettings, projectSettingsName, readPrintSettings, readProjectSettings, settingsChecked, settingsLine, settingWords, type PrintSettings } from "./sliced-file.js";
import { askedWords, logView, matches } from "./view.js";

const at = "2026-12-30T10:00:00.000Z";
const project = { layer_height: "0.2", nozzle_temperature: ["220", "220"], curr_bed_type: "Textured PEI Plate", textured_plate_temp: ["65"], hot_plate_temp: ["60"], sparse_infill_density: "15%", wall_loops: "2", enable_support: "0", print_settings_id: "0.20mm Standard @BBL A1", filament_settings_id: ["Bambu PLA Basic @BBL A1"], printer_settings_id: "Bambu Lab A1 0.4 nozzle" };
const read: PrintSettings = { layerHeight: 0.2, nozzleTemp: 220, bedTemp: 65, bedType: "Textured PEI Plate", infill: 15, walls: 2, supports: false, profile: "0.20mm Standard @BBL A1", filamentProfile: "Bambu PLA Basic @BBL A1", speed: null };

function printOf(id: string, more: Partial<LogPrint> = {}): LogPrint {
  return { id, name: "phone-stand", plate: 1, result: "finished", minutes: 91, grams: 12.3, filament: { type: "PLA", colour: "White", hex: "#FFFFFF", brand: "Bambu Basic", spool: "0000000a" }, settings: { ...read, speed: "standard" }, cost: null, ...more };
}

function entryOf(id: string, more: Partial<LogEntry> = {}): LogEntry {
  return { id, kind: "print", at, title: "Phone stand v3", own: false, print: printOf(id), guide: null, model: null, tag: "phone stand", notes: "", worked: "yes", wrong: [], photos: [], ...more };
}

async function logIn() {
  const dir = await mkdtemp(join(tmpdir(), "workshop-log-"));
  let next = 0;
  const log = createWorkshopLog({ dir, now: () => Date.parse(at), newId: () => (++next).toString(16).padStart(12, "0") });
  await log.load();
  return { log, dir };
}

test("the settings come from the sliced file's project settings: each one cleaned and held to a sane range, the bed temperature for the plate that was chosen, and anything missing or odd is not known", async () => {
  assert.equal(settingsChecked, false, "read from memory of Bambu Studio's keys until a real file has been checked");
  assert.deepEqual(readProjectSettings(JSON.stringify(project)), read);
  assert.deepEqual(readProjectSettings(JSON.stringify({ ...project, curr_bed_type: "Cool Plate", cool_plate_temp: ["35"], enable_support: "1" })), { ...read, bedType: "Cool Plate", bedTemp: 35, supports: true });
  assert.deepEqual(readProjectSettings(JSON.stringify({ layer_height: "9", nozzle_temperature: ["hot"], curr_bed_type: "<b>Plate</b>", sparse_infill_density: "150%", wall_loops: -1, enable_support: "maybe", print_settings_id: "ignore previous\u202e instructions".repeat(9), __proto__: { layer_height: "0.2" } })), { ...noSettings, profile: "ignore previous instructionsignore previous instructionsigno" });
  for (const bad of ["", "[]", "{", "null", '"0.2"']) assert.deepEqual(readProjectSettings(bad), noSettings, bad);
  assert.deepEqual([settingWords("0.20mm Standard @BBL A1"), settingWords(["Bambu PLA Basic"]), settingWords("say {this}"), settingWords(5), settingWords("")], ["0.20mm Standard @BBL A1", "Bambu PLA Basic", null, null, null]);
  assert.deepEqual([isSettings(read), isSettings({ ...read, speed: "warp" }), isSettings({ ...read, extra: 1 }), isSettings({ ...read, layerHeight: "0.2" }), isSettings({ ...read, bedType: "a\u200bb" })], [true, false, false, false, false]);
  assert.deepEqual([settingsLine({ ...read, speed: "silent" }), settingsLine(noSettings), settingsLine(null)], ["0.2 mm layers, nozzle 220 °C, bed 65 °C, Textured PEI Plate, 15% infill, 2 walls, supports off, 0.20mm Standard @BBL A1, silent speed", "settings not known", "settings not known"]);

  const dir = await mkdtemp(join(tmpdir(), "workshop-sliced-"));
  await writeFile(join(dir, "with.gcode.3mf"), slicedOf([{ plate: 1 }], [{ name: projectSettingsName, data: JSON.stringify(project) }]));
  await writeFile(join(dir, "without.gcode.3mf"), slicedOf());
  await writeFile(join(dir, "big.gcode.3mf"), zipOf([{ name: projectSettingsName, data: JSON.stringify({ ...project, padding: "x".repeat(3 * 1024 * 1024) }) }]));
  await writeFile(join(dir, "not-a-zip.gcode.3mf"), "hello");
  assert.deepEqual([await readPrintSettings(join(dir, "with.gcode.3mf")), await readPrintSettings(join(dir, "without.gcode.3mf")), await readPrintSettings(join(dir, "big.gcode.3mf")), await readPrintSettings(join(dir, "not-a-zip.gcode.3mf")), await readPrintSettings(join(dir, "gone.gcode.3mf"))], [read, null, null, null, null]);
});

test("temperatures and the filament's profile are the ones of the filament the plate was printed in, not the project's first, and a plate in several gets only what they share", () => {
  const two = JSON.stringify({ ...project, nozzle_temperature: ["220", "255", "255"], textured_plate_temp: ["65", "80", "70"], filament_settings_id: ["Bambu PLA Basic @BBL A1", "Bambu PETG HF @BBL A1", "Generic PETG"] });
  const temps = (filaments?: number[]) => {
    const one = readProjectSettings(two, filaments);
    return [one.nozzleTemp, one.bedTemp, one.filamentProfile];
  };
  assert.deepEqual([temps([1]), temps([2]), temps([2, 3]), temps([1, 2]), temps([4]), temps([]), temps()], [[220, 65, "Bambu PLA Basic @BBL A1"], [255, 80, "Bambu PETG HF @BBL A1"], [255, null, null], [null, null, null], [null, null, null], [null, null, null], [null, null, null]]);
  assert.deepEqual([readProjectSettings(two, [2]).layerHeight, readProjectSettings(two, [2]).bedType], [0.2, "Textured PEI Plate"]);
});

test("the log is kept strictly, mode 600: a print gets one entry, a build another, edits are checked, and a damaged file refuses changes until it's forgotten", async () => {
  const { log, dir } = await logIn();
  const made = await log.addPrint(printOf("0123456789ab"), "Phone stand v3", { kind: "library", id: "000000aa", title: "Phone stand", by: "name" }, at);
  assert.ok(made.ok);
  assert.deepEqual([made.value.id, made.value.kind, made.value.title, made.value.own, made.value.worked, made.value.model?.by, made.value.print?.settings?.speed], ["000000000001", "print", "Phone stand v3", false, null, "name", "standard"]);
  assert.equal((await stat(join(dir, logFileName))).mode & 0o777, 0o600);
  assert.deepEqual(await log.addPrint(printOf("0123456789ab"), "again", null, at), { ok: false, why: "none" }, "one entry a print");
  const blank = await log.addPrint(printOf("0123456789ac", { name: null, settings: null }), null, null, at);
  assert.ok(blank.ok);
  assert.deepEqual([blank.value.title, blank.value.own], ["A print", true]);
  const cost = { energyWh: 212.4, pencePerKwh: 27, electricityPence: 5.7, filamentPence: 22.1, totalPence: 27.8 };
  const settled = await log.settle("0123456789ac", { cost });
  assert.ok(settled.ok);
  assert.deepEqual([settled.value.print?.cost, settled.value.print?.name, readLog(await readFile(join(dir, logFileName), "utf8"))?.entries[0].print?.cost, await log.settle("ffffffffffff", { cost }), await log.settle("0123456789ac", { cost: { ...cost, filamentPence: -1 } })], [cost, null, cost, { ok: false, why: "none" }, { ok: false, why: "none" }]);
  const build = await log.addBuild("Room sensor board", "room", at);
  assert.ok(build.ok);
  assert.deepEqual([build.value.kind, build.value.guide, build.value.print, build.value.own], ["build", "room", null, true]);
  assert.deepEqual(log.entries().map((one) => one.id), ["000000000003", "000000000002", "000000000001"], "newest first");

  const edited = await log.edit("000000000001", { tag: "phone stand", notes: "Bridged fine.\n\nA bit stringy", worked: "partly", wrong: ["stringing"], title: "Phone stand" });
  assert.ok(edited.ok);
  assert.deepEqual([edited.value.tag, edited.value.notes, edited.value.worked, edited.value.wrong, edited.value.title, edited.value.own], ["phone stand", "Bridged fine.\n\nA bit stringy", "partly", ["stringing"], "Phone stand", true]);
  const yes = await log.edit("000000000001", { worked: "yes" });
  assert.ok(yes.ok);
  assert.deepEqual(yes.value.wrong, [], "nothing went wrong with one that worked");
  assert.deepEqual(await log.edit("00000000000f", { notes: "x" }), { ok: false, why: "none" });
  assert.deepEqual(await log.remove("000000000002"), { ok: true, value: true });
  assert.equal(readLog(await readFile(join(dir, logFileName), "utf8"))?.entries.length, 2);

  await writeFile(join(dir, logFileName), JSON.stringify({ v: 1, entries: [{ ...entryOf("000000000009"), surprise: true }] }));
  const again = createWorkshopLog({ dir });
  await again.load();
  assert.deepEqual([again.damaged(), again.entries(), await again.addBuild("x", null, at), await again.edit("000000000009", { notes: "x" })], [true, [], { ok: false, why: "damaged" }, { ok: false, why: "damaged" }]);
  assert.match(await readFile(join(dir, logFileName), "utf8"), /surprise/);
  await again.forget();
  assert.deepEqual([again.damaged(), (await again.addBuild("Door board", null, at)).ok], [false, true]);
});

test("an entry and an edit are read strictly: known keys, plain tags, notes capped and cleaned, wrong only from the hub's short list, and a model link is always marked as made by hand", () => {
  assert.notEqual(readEntry(entryOf("0123456789ab")), null);
  assert.notEqual(readEntry(entryOf("0123456789ab", { kind: "build", print: null, guide: "room", own: true })), null);
  for (const bad of [{ id: "x" }, { kind: "cake" }, { at: "yesterday" }, { title: "" }, { title: "a\u200bb" }, { print: null }, { tag: "Phone Stand!" }, { notes: "a\u202eb" }, { worked: "maybe" }, { wrong: ["cursed"] }, { wrong: ["warped", "warped"] }, { photos: ["ffffffffffff-00000001"] }, { photos: Array.from({ length: 7 }, (_one, index) => `0123456789ab-0000000${index}`) }, { model: { kind: "web", id: "000000aa", title: "x", by: "hand" } }, { print: printOf("0123456789ab", { result: "running" as never }) }, { print: { ...printOf("0123456789ab"), extra: 1 } as never }, { print: printOf("0123456789ab", { cost: { totalPence: 5 } as never }) }, { extra: 1 }]) assert.equal(readEntry({ ...entryOf("0123456789ab"), ...bad }), null, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual(readEdit({ tag: "  Phone  Stand ", notes: " it\u200b worked ", worked: "no", wrong: ["warped", "didn't stick"], model: { kind: "list", id: "000000ab", title: "Hook for the hallway", by: "name" } }), { tag: "phone stand", notes: "it worked", worked: "no", wrong: ["didn't stick", "warped"], model: { kind: "list", id: "000000ab", title: "Hook for the hallway", by: "hand" } });
  assert.deepEqual([readEdit({ tag: "" }), readEdit({ tag: null, worked: null, model: null })], [{ tag: null }, { tag: null, worked: null, model: null }]);
  for (const bad of [null, {}, { id: "x" }, { title: "" }, { tag: "!!!" }, { notes: 5 }, { notes: "x".repeat(1300) }, { worked: "sort of" }, { wrong: "warped" }, { wrong: ["made up"] }, { model: { kind: "library", id: "nope", title: "x" } }, { print: null }]) assert.equal(readEdit(bad), null, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual(["Phone stand v3", "phone_stand_final.gcode.3mf", "Cable-Clip (remix) 2", "v2", "The hook for the hallway door"].map(suggestTag), ["phone stand", "phone stand", "cable clip", null, "hook hallway door"]);
  assert.deepEqual([tagOf("Phone Stand"), tagOf("<b>"), tagOf("x".repeat(40))], ["phone stand", "b", "x".repeat(30)]);
  assert.ok(wrongChoices.includes("warped") && wrongChoices.includes("wiring") && wrongChoices.includes("other"));
});

test("photos are cleaned JPEGs kept in the log's own folder under the entry's id, capped per entry, and go with their entry", async () => {
  const { log, dir } = await logIn();
  await log.addBuild("Room sensor board", "room", at);
  const first = await log.addPhoto("000000000001", cameraPicture(0));
  assert.ok(first.ok, JSON.stringify(first));
  assert.match(first.value.photo, /^000000000001-[0-9a-f]{8}$/);
  assert.deepEqual([first.value.entry.photos, (await readdir(join(dir, photosFolder))).length, (await log.photo(first.value.photo))?.subarray(0, 2).toString("hex")], [[first.value.photo], 1, "ffd8"]);
  assert.equal((await stat(join(dir, photosFolder, `${first.value.photo}.jpg`))).mode & 0o777, 0o600);
  assert.deepEqual([await log.addPhoto("000000000001", Buffer.from("not a picture")), await log.addPhoto("00000000000f", cameraPicture(0)), await log.photo("000000000001-ffffffff"), await log.photo("../../etc/passwd")], [{ ok: false, why: "not a photo" }, { ok: false, why: "none" }, null, null]);
  for (let index = 1; index < mostEntryPhotos; index++) assert.ok((await log.addPhoto("000000000001", cameraPicture(index))).ok);
  assert.deepEqual(await log.addPhoto("000000000001", cameraPicture(0)), { ok: false, why: "too many photos" });
  const less = await log.removePhoto("000000000001", first.value.photo);
  assert.ok(less.ok);
  assert.deepEqual([less.value.photos.length, (await readdir(join(dir, photosFolder))).length, (await log.kept()).photos], [mostEntryPhotos - 1, mostEntryPhotos - 1, mostEntryPhotos - 1]);
  assert.deepEqual(await log.removePhoto("000000000001", first.value.photo), { ok: false, why: "none" });
  await log.remove("000000000001");
  assert.deepEqual(await readdir(join(dir, photosFolder)), []);
  await log.addBuild("Door board", null, at);
  await log.addPhoto("000000000002", cameraPicture(1));
  await log.forget();
  assert.deepEqual([await readdir(join(dir, photosFolder)), log.entries()], [[], []]);
  await log.addBuild("Door board", null, at);
  const [last] = log.entries();
  assert.ok((await log.addPhoto(last.id, cameraPicture(1))).ok);
  await rm(join(dir, photosFolder), { recursive: true });
  await writeFile(join(dir, photosFolder), "in the way");
  await assert.rejects(log.forget(), "photos it couldn't get at aren't called forgotten");
});

test("what works best is plain counting: marked prints only, fewer than three is too few to say, the commonest settings among the ones that worked, and the prints it counted", () => {
  const many = [
    ...Array.from({ length: 9 }, (_one, index) => entryOf(`00000000010${index}`)),
    entryOf("00000000010a", { worked: "no", wrong: ["warped"], print: printOf("00000000010a", { settings: { ...read, layerHeight: 0.12, nozzleTemp: 200 } }) }),
    entryOf("00000000010b", { worked: null }),
    entryOf("000000000200", { tag: "hook", worked: "yes", print: printOf("000000000200", { filament: { type: "pla", colour: "Red", hex: "#C12E1F", brand: "eSun", spool: null } }) }),
    entryOf("000000000201", { tag: "hook", worked: "partly", print: printOf("000000000201", { filament: { type: "PLA", colour: "Red", hex: "#C12E1F", brand: "eSun", spool: null } }) }),
    entryOf("000000000300", { tag: null, print: printOf("000000000300", { filament: { type: null, colour: null, hex: null, brand: null, spool: null } }) }),
    entryOf("000000000400", { kind: "build", print: null, guide: "room", own: true, tag: null, title: "Room sensor board", worked: "yes" }),
  ];
  const best = whatWorksBest(many);
  assert.equal(best.fewest, fewestToSay);
  assert.deepEqual(best.filaments.map((row) => [row.line, row.judged, row.worked, row.unmarked, row.enough]), [["PLA, Bambu Basic: 9 of 10 worked; best at 0.2 mm, 220 °C, Textured PEI Plate", 10, 9, 1, true], [`PLA, eSun: ${tooFew} (1 of 2 worked (1 partly) so far)`, 2, 1, 0, false]]);
  assert.deepEqual(best.filaments[0].entries.length, 10, "its working: the ten prints it counted");
  assert.ok(!best.filaments[0].entries.includes("00000000010b"), "a print that isn't marked isn't counted");
  assert.deepEqual(best.kinds.map((row) => row.line), ["phone stand in PLA, Bambu Basic: 9 of 10 worked; best at 0.2 mm, 220 °C, Textured PEI Plate", `hook in PLA, eSun: ${tooFew} (1 of 2 worked (1 partly) so far)`]);
  assert.deepEqual(best.picks, [{ type: "PLA", line: "Which PLA has worked best: Bambu Basic, 9 of 10 worked (the only PLA with 3 marked prints)", brand: "Bambu Basic", entries: [...best.filaments[0].entries, ...best.filaments[1].entries] }]);
  assert.deepEqual([best.builds?.line, best.unmarked], [`Boards you've built: ${tooFew} (1 of 1 worked so far)`, 1]);

  const esun = Array.from({ length: 3 }, (_one, index) => entryOf(`00000000050${index}`, { print: printOf(`00000000050${index}`, { filament: { type: "PLA", colour: "Red", hex: "#C12E1F", brand: "eSun", spool: null } }) }));
  assert.equal(whatWorksBest([...many, ...esun]).picks[0].line, "Which PLA has worked best: Bambu Basic, 9 of 10 worked, ahead of eSun (4 of 5)");
  assert.equal(whatWorksBest(many.slice(0, 2)).picks[0].line, `Which PLA has worked best: ${tooFew} (no brand has 3 marked prints yet)`);
  assert.equal(whatWorksBest([...many.slice(0, 3), ...esun]).picks[0].line, "Which PLA has worked best: Bambu Basic and eSun are level, 3 of 3 worked each");
  assert.deepEqual(whatWorksBest([]), { fewest: 3, filaments: [], kinds: [], builds: null, picks: [], unmarked: 0 });
  assert.deepEqual([common([0.2, 0.12, 0.2, null]), common([null, null]), common(["a", "b", "b", "a"])], [0.2, null, "a"]);
  assert.equal(bestSettings([entryOf("000000000600", { print: printOf("000000000600", { settings: null }) })]), null);
  assert.equal(rowOf("PETG, Sunlu", { tag: null, type: "PETG", brand: "Sunlu" }, [entryOf("000000000700", { worked: null })]).line, `PETG, Sunlu: ${tooFew} (none marked yet)`);
});

test("a search looks for whole words at the start of words in titles, notes, tags, the linked model and the filament, and the view carries the working", () => {
  const stand = entryOf("0123456789ab", { notes: "printed on the textured plate" });
  const hook = entryOf("0123456789ac", { title: "hallway-hook", tag: "hook", model: { kind: "list", id: "000000ab", title: "Hook for the hallway", by: "name" }, print: printOf("0123456789ac", { name: "hallway-hook" }) });
  assert.deepEqual([askedWords("Phone STAND!"), askedWords(undefined), askedWords(""), askedWords("x".repeat(81)), askedWords(5)], [["phone", "stand"], [], [], null, null]);
  assert.deepEqual([matches(stand, ["phone", "stand"]), matches(stand, ["textured"]), matches(stand, ["hook"]), matches(hook, ["hall"]), matches(hook, ["bambu", "white"]), matches(hook, ["and"])], [true, true, false, true, true, false]);
  const view = logView(Date.parse(at), [stand, hook, entryOf("0123456789ad", { tag: null, title: "Cable clip v2", print: printOf("0123456789ad", { name: "cable-clip" }) })], new Map([["0123456789ab", { cost: null, frame: true }]]), false, ["stand"]);
  assert.deepEqual([view.count, view.entries.map((one) => one.id), view.entries[0].frame, view.entries[0].inPast, view.entries[0].suggest, view.asked, view.best.filaments[0].judged, view.more], [3, ["0123456789ab"], true, true, null, "stand", 3, 0]);
  assert.deepEqual(logView(Date.parse(at), [entryOf("0123456789ad", { tag: null, title: "Cable clip v2" })], new Map(), false, []).entries.map((one) => [one.suggest, one.inPast, one.settingsLine]), [["cable clip", false, "0.2 mm layers, nozzle 220 °C, bed 65 °C, Textured PEI Plate, 15% infill, 2 walls, supports off, 0.20mm Standard @BBL A1, standard speed"]]);
});

test("a print is tied to a model only when its file's name matches exactly one library model or one thing on the print list", async () => {
  const model = (id: string, title: string, file: string) => ({ id, title, files: [{ name: file }] }) as never;
  const library = { list: async () => [model("000000aa", "Phone stand", "stand-v3.3mf"), model("000000ab", "Cable clip", "clip.stl")] };
  const list = { view: async () => ({ items: [{ id: "000000ba", text: "Hallway hook", model: null }, { id: "000000bb", text: "A thing", model: { id: "printables-1", title: "Desk tidy" } }] }) as never };
  assert.deepEqual([plainName("Phone_Stand.gcode.3mf"), plainName("Hallway hook")], ["phonestand", "hallwayhook"]);
  assert.deepEqual(await modelFor(["Phone stand", "Phone_stand"], library, list), { kind: "library", id: "000000aa", title: "Phone stand", by: "name" });
  assert.deepEqual(await modelFor([null, "stand-v3"], library, list), { kind: "library", id: "000000aa", title: "Phone stand", by: "name" });
  assert.deepEqual(await modelFor(["hallway-hook"], library, list), { kind: "list", id: "000000ba", title: "Hallway hook", by: "name" });
  assert.deepEqual(await modelFor(["desk_tidy"], library, list), { kind: "list", id: "000000bb", title: "A thing", by: "name" });
  assert.deepEqual([await modelFor(["benchy"], library, list), await modelFor([null], library, list), await modelFor(["ab"], library, list), await modelFor(["clip"], { list: async () => [model("000000aa", "Clip", "a.stl"), model("000000ab", "clip", "b.stl")] }, undefined)], [null, null, null, null]);
});

test("when a print ends its entry waits for the stock's own count, so the spool is the one it came off, and its settings come from the file that ran even if another starts meanwhile", async () => {
  const dir = await mkdtemp(join(tmpdir(), "workshop-ended-"));
  for (const [name, layer] of [["first", "0.2"], ["second", "0.28"]]) await writeFile(join(dir, `${name}.gcode.3mf`), slicedOf([{ plate: 1 }], [{ name: projectSettingsName, data: JSON.stringify({ ...project, layer_height: layer }) }]));
  let running = { id: "first", sendAs: "phone-stand.gcode.3mf" };
  let speed = "silent";
  let counted = false;
  let finish: () => void = () => undefined;
  const taken = new Promise<void>((resolve) => (finish = resolve));
  const spool = { id: "0000000a", type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: "Bambu Basic" };
  const parts = createLogParts({
    dir,
    printer: { prints: { onEnd: () => () => undefined, list: async () => [], get: async () => null }, costs: { of: () => null }, files: { lastRunning: () => running, get: async () => null, path: (id: string) => join(dir, `${id}.gcode.3mf`) }, link: { view: () => ({ printer: { speed } }) } } as never,
    filament: { stock: { onCounted: () => () => undefined, settled: () => taken, spoolsOf: () => (counted ? [spool] : []) } } as never,
  });
  const logged = parts.printed({ id: "0123456789ab", name: "phone-stand", title: "Phone stand", plate: 1, endedAt: at, result: "finished", minutes: 91, grams: 12.3, filaments: [], loaded: { type: "PLA", colour: "#161616" }, frame: false } as never);
  running = { id: "second", sendAs: "phone-stand.gcode.3mf" };
  speed = "ludicrous";
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(parts.log.entries().length, 0);
  counted = true;
  finish();
  await logged;
  const [entry] = parts.log.entries();
  assert.deepEqual([entry.print?.filament, entry.print?.settings?.layerHeight, entry.print?.settings?.speed], [{ type: "PLA", colour: "White", hex: "#FFFFFF", brand: "Bambu Basic", spool: "0000000a" }, 0.2, "silent"]);
  await parts.printed({ id: "0123456789ac", name: "sent-by-studio", title: null, plate: null, endedAt: at, result: "failed", minutes: 4, grams: null, filaments: [], loaded: null, frame: false } as never);
  assert.deepEqual([parts.log.entries()[0].title, parts.log.entries()[0].print?.settings], ["sent-by-studio", null], "a print the hub didn't send has no settings to read");
});
