// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const made = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
}

const store = await bundled("./src/pc/store.ts");
const model = await bundled("./src/pc/model.ts");
const { starters } = await bundled("./src/pc/starters.ts");
const { nameProblem } = await bundled("./src/pc/ui/builds-sheet.tsx");

/** @param {string} kind @param {Record<string, unknown>} [facts] @param {string} [name] */
const draft = (kind, facts = {}, name = "Test part") => ({ kind, name, ref: null, guess: false, facts: { ...model.nullFacts(kind), ...facts }, have: "need" });
const atx = { socket: "AM4", chipset: "B550", size: "ATX", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, m2: [{ id: "m2-1", sizes: "2280", pcie: true, sata: false, turnsOff: null }], sata: 4, pcieX16: 1, cpuPower: ["8-pin"], video: true, cpuFan: 1, caseFans: 2, biosForCpu: null };

function bare() {
  let state = store.initialState();
  state = store.addCase(state, draft("case", { boards: ["ATX", "Micro ATX"], gpuMm: 300, coolerMm: 160, bays35: 2, bays25: 2 }));
  state = store.place(store.hold(state, draft("board", atx)), "tray");
  return state;
}

test("a part picked from the list goes in the hand, lights only the places that take it, and goes in with one tap and one step of undo", () => {
  let state = bare();
  assert.deepEqual(state.build.parts.map((/** @type {any} */ part) => [part.id, part.at]), [["case1", null], ["board1", "tray"]]);
  state = store.hold(state, draft("memory", { type: "DDR4", sticks: 2, gbEach: 16 }));
  const lit = store.litPlaces(state.build, state.hand, ["dimm-a1", "dimm-a2", "dimm-b1", "dimm-b2", "socket", "pcie-1"]);
  assert.deepEqual(lit.filter((/** @type {any} */ one) => one.ok).map((/** @type {any} */ one) => one.id), ["dimm-a1", "dimm-a2"], "a pair starts in an A slot");
  assert.equal(lit.find((/** @type {any} */ one) => one.best)?.id, "dimm-a2", "and A2 and B2 is the one the manuals give");
  assert.equal(lit.find((/** @type {any} */ one) => one.id === "socket").why, "The CPU socket takes a CPU, not memory.");
  const steps = state.past.length;
  state = store.place(state, "dimm-a2");
  assert.equal(state.hand, null);
  assert.equal(state.past.length, steps + 1);
  assert.deepEqual(state.selected, { what: "part", id: "mem1" });
  assert.match(state.past.at(-1).label, /^added memory \(mem1\): Test part, fitted mem1 in DIMM A2$/);
  state = store.undo(state);
  assert.equal(state.build.parts.some((/** @type {any} */ part) => part.kind === "memory"), false);
  assert.equal(state.say, "Undid: added memory (mem1): Test part, fitted mem1 in DIMM A2");
  state = store.redo(state);
  assert.equal(state.build.parts.find((/** @type {any} */ part) => part.id === "mem1").at, "dimm-a2");
});

test("a place that won't take it says why in one sentence, from the model or the checker, and nothing changes", () => {
  const state = bare();
  const edits = state.edits;
  const tried = [
    [draft("memory", { type: "DDR5", sticks: 1 }), "dimm-a2", "is DDR5 and the board (board1) takes DDR4"],
    [draft("cpu", { socket: "LGA1700" }), "socket", "is for LGA1700 and the board (board1) has an AM4 socket"],
    [draft("gpu", { lengthMm: 340, slots: 2 }), "pcie-1", "340"],
    [draft("storage", { form: "3.5", type: "hdd" }), "m2-1", "disk1 is a 3.5-inch drive: it goes in a drive bay with SATA cables, not M.2 slot 1."],
    [draft("storage", { form: "m2", nvme: true }), "bay35-1", "disk1 is an M.2 drive, which goes in an M.2 slot on the board, not 3.5-inch bay 1."],
    [draft("storage", { form: "m2", nvme: false }), "m2-1", "disk1 is a SATA M.2 drive and M.2 slot 1 takes only NVMe drives."],
    [draft("storage", { form: "3.5" }), "bay25-1", "disk1 is a 3.5-inch drive, too big for 2.5-inch bay 1."],
    [draft("fan", { count: 3 }), "fan-rear-1", "pack of 3 fans"],
  ];
  for (const [hand, at, words] of tried) {
    const after = store.place(store.hold(state, hand), at);
    assert.equal(after.edits, edits, `${at}: nothing changes`);
    assert.ok(after.say.includes(words), `${at}: ${after.say}`);
    assert.equal(after.say.split(/\.\s/).length, 1, `${at}: one sentence`);
  }
  const fine = store.place(store.hold(state, draft("storage", { form: "3.5" })), "bay35-1");
  assert.equal(fine.say, null);
});

const checker = await bundled("./src/pc/check.ts");

test("the bench refuses a drive exactly where the drive-fit rule says no, in the rule's own words, and takes it wherever the rule says fits or can't tell", () => {
  const slots = [
    { id: "m2-1", sizes: "2280", pcie: true, sata: false, turnsOff: null },
    { id: "m2-2", sizes: "2242/2280", pcie: false, sata: true, turnsOff: null },
    { id: "m2-3", sizes: null, pcie: null, sata: null, turnsOff: null },
  ];
  let state = store.initialState();
  state = store.addCase(state, draft("case", { boards: ["ATX"], bays35: 1, bays25: 1 }));
  state = store.place(store.hold(state, draft("board", { ...atx, m2: slots })), "tray");
  const drives = [
    { form: "m2", m2Size: "2280", nvme: true },
    { form: "m2", m2Size: "2280", nvme: false },
    { form: "m2", m2Size: "22110", nvme: true },
    { form: "m2", m2Size: null, nvme: null },
    { form: "2.5" },
    { form: "3.5" },
    { form: null },
  ];
  let seen = { fits: 0, no: 0, unknown: 0 };
  for (const facts of drives) {
    for (const at of ["m2-1", "m2-2", "m2-3", "bay35-1", "bay25-1"]) {
      const hand = draft("storage", facts);
      const forced = model.applyOps(state.build, [{ op: "add", kind: "storage", name: "Test part", ref: null, facts: hand.facts, at }]);
      assert.ok("build" in forced, JSON.stringify(forced));
      const rule = checker.checkBuild(forced.build).find((/** @type {any} */ one) => one.rule === "drive-fit");
      seen[/** @type {"fits" | "no" | "unknown"} */ (rule.result)] += 1;
      const after = store.place(store.hold(state, hand), at);
      if (rule.result === "no") {
        assert.equal(after.edits, state.edits, `${JSON.stringify(facts)} in ${at}`);
        assert.equal(after.say, rule.say);
      } else assert.equal(after.build.parts.find((/** @type {any} */ part) => part.kind === "storage")?.at, at, `${JSON.stringify(facts)} in ${at}: ${after.say}`);
    }
  }
  assert.ok(seen.fits > 0 && seen.no > 0 && seen.unknown > 0, JSON.stringify(seen));
});

test("a second CPU, board, cooler, power supply or case swaps the first, keeping what's fitted where it still fits", () => {
  let state = bare();
  state = store.place(store.hold(state, draft("cpu", { socket: "AM4", cooler: true })), "socket");
  state = store.place(store.hold(state, draft("memory", { type: "DDR4", sticks: 2 })), "dimm-a2");
  state = store.cablesOn(state, true);
  state = store.place(store.hold(state, draft("psu", { watts: 550 })), "psu-bay");
  state = store.tapSocket(store.pickCable(state, "atx24"), "board1.atx24");
  assert.equal(state.build.plugs.length, 1);
  state = store.place(store.hold(state, draft("board", { ...atx, chipset: "X570" }, "Other board")), "tray");
  const board = state.build.parts.find((/** @type {any} */ part) => part.kind === "board");
  assert.equal(board.name, "Other board");
  assert.deepEqual(state.build.parts.filter((/** @type {any} */ part) => part.kind !== "case").map((/** @type {any} */ part) => [part.kind, part.at]).sort(), [["board", "tray"], ["cpu", "socket"], ["memory", "dimm-a2"], ["psu", "psu-bay"]]);
  assert.deepEqual(state.build.plugs.map((/** @type {any} */ plug) => plug.to), [`${board.id}.atx24`], "its cables are plugged back in");
  state = store.undo(state);
  assert.equal(state.build.parts.find((/** @type {any} */ part) => part.kind === "board").facts.chipset, "B550", "one undo brings the old board back whole");
});

test("cables: pick a kind, the only source is taken for you, tap the socket; a taken or wrong socket says why", () => {
  let state = bare();
  state = store.place(store.hold(state, draft("psu", { watts: 550 })), "psu-bay");
  state = store.place(store.hold(state, draft("storage", { form: "3.5" })), "bay35-1");
  state = store.place(store.hold(state, draft("storage", { form: "3.5" })), "bay35-2");
  state = store.pickCable(store.cablesOn(state, true), "eps");
  assert.deepEqual(state.cable, { kind: "eps", from: "psu1" });
  assert.equal(store.hintOf(state), "Tap the socket for an EPS cable: it powers the CPU, at the board's top edge");
  assert.deepEqual(store.socketsFor(state.build, "eps"), ["board1.eps-1"]);
  const wrong = store.tapSocket(state, "board1.atx24");
  assert.equal(wrong.say, "The board's 24-pin power socket takes the 24-pin power cable, not an EPS cable.");
  state = store.tapSocket(state, "board1.eps-1");
  assert.equal(state.build.plugs.at(-1).to, "board1.eps-1");
  assert.equal(store.tapSocket(store.pickCable(store.pickCable(state, "eps"), "eps"), "board1.eps-1").say, "The board's CPU power socket already has an EPS cable in it: unplug that first.");
  state = store.pickCable(state, "sata-data");
  assert.deepEqual(state.cable, { kind: "sata-data", from: null }, "two drives: tap the one it starts at");
  assert.equal(store.hintOf(state), "Tap the drive the data cable starts at: it carries a SATA drive's data to a port on the board");
  state = store.tapSocket(store.tapSource(state, "disk1"), "board1.sata-1");
  assert.deepEqual(state.cable, { kind: "sata-data", from: "disk2" }, "one drive left without data: it's taken for you");
  state = store.tapSocket(state, "board1.sata-2");
  assert.deepEqual(state.build.plugs.filter((/** @type {any} */ plug) => plug.kind === "sata-data").map((/** @type {any} */ plug) => [plug.from, plug.to]), [["disk1", "board1.sata-1"], ["disk2", "board1.sata-2"]]);
  assert.equal(store.sourcesFor(state.build, "sata-data").length, 0);
  state = store.unplug(state, state.build.plugs[0].id);
  assert.equal(state.build.plugs.length, 2);
});

test("a part with only one free place goes straight there, says where, and one undo takes it back; with two or more it waits in the hand", () => {
  let state = bare();
  const steps = state.past.length;
  state = store.holdOrFit(state, draft("cpu", { socket: "AM4", cooler: true }, "Ryzen test"));
  assert.equal(state.hand, null);
  assert.equal(state.build.parts.find((/** @type {any} */ part) => part.kind === "cpu").at, "socket");
  assert.equal(state.say, "Ryzen test is in the CPU socket, the only place it goes: Undo takes it back");
  assert.equal(state.past.length, steps + 1);
  assert.equal(store.undo(state).build.parts.some((/** @type {any} */ part) => part.kind === "cpu"), false);
  const pair = store.holdOrFit(state, draft("memory", { type: "DDR4", sticks: 2 }));
  assert.equal(pair.hand?.what, "new", "two A slots take a pair, so it waits to be placed");
  assert.equal(pair.edits, state.edits);
  const wrong = store.holdOrFit(state, draft("memory", { type: "DDR5", sticks: 2 }));
  assert.equal(wrong.hand?.what, "new", "nowhere takes it: it waits in the hand and the places say why");
  const none = store.holdOrFit(store.addCase(store.initialState(), draft("case", { boards: ["ATX"] })), draft("cpu", { socket: "AM4" }));
  assert.equal(none.hand?.what, "new", "no board yet: only the bench, which never counts as the one place");
  const first = store.holdOrFit(store.initialState(), draft("board", atx));
  assert.equal(first.hand?.what, "new");
});

test("a fan cable picks the obvious end: the cooler for the CPU fan header, the one unplugged case fan for a system header", () => {
  let state = bare();
  state = store.place(store.hold(state, draft("cpu", { socket: "AM4" })), "socket");
  state = store.place(store.hold(state, draft("cooler", { sockets: ["AM4"] })), "cooler");
  state = store.place(store.hold(state, draft("fan", {})), "fan-rear-1");
  state = store.cablesOn(state, true);
  assert.deepEqual(store.sourcesFor(state.build, "cpu-fan").sort(), ["cool1", "fan1"]);
  assert.deepEqual(store.pickCable(state, "cpu-fan").cable, { kind: "cpu-fan", from: "cool1" });
  assert.deepEqual(store.pickCable(state, "fan").cable, { kind: "fan", from: "fan1" });
  state = store.tapSocket(store.pickCable(state, "fan"), "board1.sys-fan-1");
  assert.deepEqual(state.cable, { kind: "fan", from: null }, "the one case fan is plugged: nothing obvious is left");
  state = store.place(store.hold(state, draft("fan", {})), "fan-front-1");
  state = store.place(store.hold(state, draft("fan", {})), "fan-front-2");
  assert.deepEqual(store.pickCable(state, "fan").cable, { kind: "fan", from: null }, "two unplugged fans: tap the one it starts at");
  const taken = store.tapSocket(store.tapSource(store.pickCable(state, "cpu-fan"), "fan2"), "board1.cpu-fan");
  assert.equal(taken.build.plugs.at(-1).to, "board1.cpu-fan");
  assert.equal(store.obviousPlugs(taken.build).some((/** @type {any} */ op) => op.kind === "cpu-fan"), false, "the CPU fan header is taken, so the cooler's cable has no obvious place");
});

test("auto-plug adds every cable with exactly one right answer as one step, says what it plugged, and leaves the rest", () => {
  let state = bare();
  state = store.place(store.hold(state, draft("cpu", { socket: "AM4", graphics: true })), "socket");
  state = store.place(store.hold(state, draft("cooler", { sockets: ["AM4"] })), "cooler");
  state = store.place(store.hold(state, draft("psu", { watts: 550, eps: 1, sata: 1 })), "psu-bay");
  state = store.place(store.hold(state, draft("storage", { form: "3.5" })), "bay35-1");
  state = store.place(store.hold(state, draft("storage", { form: "3.5" })), "bay35-2");
  state = store.place(store.hold(state, draft("fan", {})), "fan-rear-1");
  state = store.cablesOn(state, true);
  const ops = store.obviousPlugs(state.build);
  assert.deepEqual(ops.map((/** @type {any} */ op) => [op.kind, op.from, op.to]), [
    ["atx24", "psu1", "board1.atx24"],
    ["eps", "psu1", "board1.eps-1"],
    ["sata-power", "psu1", "disk1.power"],
    ["front-panel", "case1", "board1.front-panel"],
    ["cpu-fan", "cool1", "board1.cpu-fan"],
    ["monitor", "monitor", "board1.video"],
  ], "one SATA power plug on the supply goes to the first drive only; the drives' data and the case fan have more than one right port");
  const steps = state.past.length;
  state = store.autoPlug(state);
  assert.equal(state.build.plugs.length, 6);
  assert.equal(state.past.length, steps + 1);
  assert.equal(state.say, "Plugged 6 cables, each with only one place to go: 24-pin, CPU power, SATA power, CPU fan, front panel and monitor. Undo takes them all out");
  assert.equal(store.undo(state).build.plugs.length, 0, "one undo takes them all out");
  assert.deepEqual(store.obviousPlugs(state.build), []);
  assert.equal(store.autoPlug(state).say, "Nothing has only one right place to plug in: pick a cable and tap where it goes.");
  assert.equal(store.hintOf(state), "Pick a cable to plug in", "nothing says where the cables are: they're beside the bench with the phone sideways");
  assert.equal(store.autoPlug(state).edits, state.edits);
  const card = store.place(store.hold(bare(), draft("gpu", { power: { six: 0, eight: 2, hpwr: 0 }, outputs: 3 })), "pcie-1");
  const withPsu = store.place(store.hold(card, draft("psu", { pcie: 1 })), "psu-bay");
  assert.deepEqual(store.obviousPlugs(withPsu.build).filter((/** @type {any} */ op) => op.kind === "pcie" || op.kind === "monitor").map((/** @type {any} */ op) => op.to), ["gpu1.power-1", "gpu1.video"], "a supply with one PCIe plug fills one card socket, and the monitor goes in the card");
});

test("standoffs are one tap, a case comes in without a place, and moving and removing are one step each", () => {
  let state = store.addCase(store.initialState(), draft("case", { boards: ["ATX"] }));
  assert.equal(state.build.parts[0].at, null);
  state = store.standoffs(state, true);
  assert.equal(state.build.standoffs, true);
  assert.equal(store.standoffs(state, true), state, "nothing to do is no step");
  state = store.place(store.hold(state, draft("board", atx)), "tray");
  state = store.place(store.hold(state, draft("cpu", { socket: "AM4" })), "socket");
  state = store.place(store.pickUp(state, "board1"), "bench");
  assert.equal(state.build.parts.find((/** @type {any} */ part) => part.id === "board1").at, null, "the board goes on the bench");
  assert.equal(state.build.parts.find((/** @type {any} */ part) => part.id === "cpu1").at, "socket", "with the CPU still in it");
  const steps = state.past.length;
  state = store.remove(state, "cpu1");
  assert.equal(state.past.length, steps + 1);
  assert.equal(store.pickUp(state, "case1").hand, null, "the case is the frame: it doesn't move");
});

test("a change from Jarvis comes in as a step of its own, or waits behind unsaved changes", () => {
  const start = store.openBuild(store.initialState(), { id: "abcd1234", name: "PC 1", rev: 1 }, starters[0].build);
  const changed = structuredClone(starters[0].build);
  changed.budget = 50000;
  const taken = store.outside(start, { rev: 2, name: "PC 1", build: changed, by: "jarvis" });
  assert.equal(taken.build.budget, 50000);
  assert.equal(taken.say, "Jarvis changed this: Undo goes back");
  assert.equal(store.undo(taken).build.budget, null);
  const busy = store.standoffs(start, false);
  const kept = store.outside(busy, { rev: 2, name: "PC 1", build: changed, by: "jarvis" });
  assert.equal(kept.build.standoffs, false);
  assert.equal(kept.say, "Jarvis changed this too: Undo shows his version");
  assert.deepEqual([store.forgotten(start).doc, store.isDirty(store.forgotten(start))], [{ id: null, name: "PC 1", rev: 0 }, true], "a build the hub no longer has is saved again as new");
});

test("the reload copy is read back strictly, and a build's name agrees with the saved sheet's check", () => {
  const state = store.standoffs(store.openBuild(store.initialState(), { id: null, name: "Coding PC", rev: 0 }, starters[0].build), false);
  const kept = JSON.parse(JSON.stringify(store.toKeep(state)));
  assert.deepEqual(store.restored(store.fromKept(kept)).build, state.build);
  assert.equal(store.isDirty(store.restored(store.fromKept(kept))), true);
  for (const broken of [{ ...kept, v: 2 }, { ...kept, extra: 1, build: { ...kept.build, extra: 1 } }, { ...kept, doc: { ...kept.doc, id: "nope" } }, { ...kept, doc: { ...kept.doc, name: "!" } }, null, "text"]) assert.equal(store.fromKept(broken), null);
  const samples = ["", " ", "a", "PC 1", "Phil's PC!", "_x", "x".repeat(40), "x".repeat(41), "2 × 16 GB", "2×16", "×", "× PC", "a×!", "×".repeat(41), "Ünï", "two  spaces", "  trail  ", "(test)", "a/b:c+d&e,f.g-h", "tab\there", "emoji 🙂"];
  for (const text of samples) assert.equal(nameProblem(text) === null, store.readName(text) !== null, JSON.stringify(text));
  assert.equal(store.readName("2 × 16 GB"), "2 × 16 GB");
  assert.equal(nameProblem("× PC"), "A name has to start with a letter or a digit, not '×'.");
  assert.equal(nameProblem("a×!"), "'!' can't be in a name.");
  const sheet = readFileSync(new URL("./src/pc/ui/builds-sheet.tsx", import.meta.url), "utf8");
  const row = sheet.slice(sheet.indexOf("<RenameRow"), sheet.indexOf("/>", sheet.indexOf("<RenameRow")));
  assert.match(row, /read=\{readName\}/, "the rename row reads with the store's readName");
  assert.match(row, /problem=\{nameProblem\}/, "and explains with the PC's own nameProblem, not the circuits' one");
  assert.match(row, /longest=\{limits\.buildName\}/);
  assert.equal(store.newName(["PC 1", "PC 2"]), "PC 3");
  assert.equal(store.freeName("Coding PC", ["Coding PC"]), "Coding PC 2");
});

test("the checks chip counts problems and things to look up", () => {
  const check = (/** @type {string} */ result) => ({ rule: "socket", result, say: "", lookUp: null, ids: [] });
  assert.equal(store.summaryOf([check("no"), check("no"), check("unknown"), check("unknown"), check("unknown"), check("fits")]).words, "2 problems, 3 to look up");
  assert.equal(store.summaryOf([check("fits")]).words, "All fits");
  assert.equal(store.summaryOf([]).words, "Nothing yet");
});

const owned = await bundled("./src/pc/owned.ts");

test("a part in the parts drawer is a sure match only by its model, and the kind's word alone is shown as a guess", () => {
  const drawer = owned.readDrawer({ parts: [{ id: "a", name: "Ryzen 5 5600G CPU", count: 1, place: "Shelf 2" }, { id: "b", name: "Old graphics card", count: 1, place: null }, { id: "c", name: "DDR4 RAM 2x8GB", count: 0, place: null }, { id: "d", name: "bad\u200b name", count: 2 }, { id: 5, name: "no id", count: 1 }] });
  assert.equal(drawer.length, 4);
  assert.equal(drawer[3].name, "bad name");
  const cpu = { kind: "cpu", name: "AMD Ryzen 5 5600G" };
  assert.equal(owned.matchWords(owned.matchPart(cpu, drawer)), "In your drawer: 'Ryzen 5 5600G CPU' (Shelf 2)");
  assert.equal(owned.matchPart({ kind: "cpu", name: "AMD Ryzen 5 5600" }, drawer).how, "guess", "a 5600G isn't a 5600: only the kind matches");
  assert.equal(owned.matchWords(owned.matchPart({ kind: "gpu", name: "Sapphire PULSE Radeon RX 6600 8GB GDDR6" }, drawer)), "Might be in your drawer: 'Old graphics card'");
  assert.equal(owned.matchPart({ kind: "memory", name: "Corsair Vengeance LPX 16GB" }, drawer).how, "none", "none left is no match");
  const rows = [{ id: "1", name: "AMD Ryzen 5 5600G" }, { id: "2", name: "AMD Ryzen 5 5600" }, { id: "3", name: "AMD Ryzen 7 5700G" }];
  const found = owned.drawerRows("cpu", drawer, rows);
  assert.deepEqual(found.map((/** @type {any} */ one) => [one.entry.id, one.how, one.row?.id ?? null]), [["a", "sure", "1"]]);
  assert.equal(owned.drawerWords(owned.drawerRows("gpu", drawer, [{ id: "9", name: "MSI RTX 3060" }])[0]), "Your 'Old graphics card' isn't in the list: add it with what you know");
  const slots = owned.readDrawer({ parts: [{ id: "a", name: "Crucial P5 M.2 SSD", count: 1, place: null }, { id: "b", name: "AM4 cooler bracket", count: 1, place: null }] });
  assert.equal(owned.matchPart({ kind: "storage", name: "1 TB M.2 NVMe SSD" }, slots).how, "guess", "any drive can be M.2, so it isn't a model");
  assert.equal(owned.matchPart({ kind: "board", name: "MSI B550 AM4 motherboard" }, slots).how, "none", "nor is the socket");
  assert.equal(owned.matchPart({ kind: "storage", name: "Crucial P5 1TB" }, slots).how, "guess");
  assert.equal(owned.safeName("<b>Old card!</b>"), "b Old card /b", "only the characters a part's name may have");
});

test("a drive the new case has no bay for is named, not given by its id", () => {
  let state = store.addCase(store.initialState(), draft("case", { bays35: 8 }));
  state = store.place(store.hold(state, draft("storage", { form: "3.5", type: "hdd" }, "Big quiet disk")), "bay35-3");
  state = store.addCase(state, draft("case", { bays35: 2 }, "Small case"));
  assert.equal(state.say, "Big quiet disk didn't fit the new case, so it's on the bench");
});
