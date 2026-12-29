// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/pc/model.js").Build} Build
 * @typedef {import("./src/pc/model.js").Op} Op
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {typeof import("./src/pc/model.js")} */
const model = await bundled("./src/pc/model.ts");

/**
 * @param {string} kind
 * @param {Record<string, unknown>} facts
 */
function factsOf(kind, facts = {}) {
  return { ...model.nullFacts(/** @type {any} */ (kind)), ...facts };
}

/**
 * @param {string} id
 * @param {string} kind
 * @param {string | null} at
 * @param {Record<string, unknown>} facts
 * @param {Record<string, unknown>} more
 */
function part(id, kind, at, facts = {}, more = {}) {
  return { id, kind, name: `Example ${kind}`, ref: null, guess: false, have: "need", paid: null, at, facts: factsOf(kind, facts), ...more };
}

/** @returns {any} */
function example() {
  return {
    v: 1,
    parts: [
      part("case1", "case", null, { boards: ["ATX", "Micro ATX"], bays35: 2, bays25: 2 }),
      part("board1", "board", "tray", { socket: "AM4", chipset: "B450", size: "Micro ATX", memory: "DDR4", memorySlots: 4, sata: 6, pcieX16: 1, cpuPower: ["8-pin"], caseFans: 2, m2: [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }] }),
      part("cpu1", "cpu", "socket", { socket: "AM4", family: "Ryzen 5000", cores: 6, watts: 88 }, { have: "bought", paid: 8999 }),
      part("cool1", "cooler", "cooler", { sockets: ["AM4", "AM5"], heightMm: 155 }),
      part("mem1", "memory", "dimm-a2", { type: "DDR4", sticks: 2, gbEach: 16 }),
      part("gpu1", "gpu", "pcie-1", { power: { six: 0, eight: 1, hpwr: 0 } }),
      part("disk1", "storage", "m2-1", { form: "m2", m2Size: "2280", nvme: true }),
      part("disk2", "storage", "bay35-1", { form: "3.5", type: "hdd" }),
      part("psu1", "psu", "psu-bay", { watts: 550 }),
      part("fan1", "fan", "fan-front-1", { count: 2, mm: 120 }),
    ],
    plugs: [
      { id: "c1", kind: "atx24", from: "psu1", to: "board1.atx24" },
      { id: "c2", kind: "eps", from: "psu1", to: "board1.eps-1" },
      { id: "c3", kind: "pcie", from: "psu1", to: "gpu1.power-1" },
      { id: "c4", kind: "sata-data", from: "disk2", to: "board1.sata-1" },
      { id: "c5", kind: "sata-power", from: "psu1", to: "disk2.power" },
      { id: "c6", kind: "monitor", from: "monitor", to: "gpu1.video" },
      { id: "c7", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" },
      { id: "c8", kind: "front-panel", from: "case1", to: "board1.front-panel" },
    ],
    standoffs: true,
    budget: 40000,
  };
}

/**
 * @param {any} value
 * @returns {Build}
 */
function read(value) {
  const done = model.readBuild(value);
  assert.ok("build" in done, "problem" in done ? done.problem : "");
  return done.build;
}

/**
 * @param {any} value
 */
function problem(value) {
  const done = model.readBuild(value);
  return "problem" in done ? done.problem : null;
}

test("the limits are the contract's, and an empty build reads back as itself", () => {
  assert.deepEqual([model.limits.parts, model.limits.plugs, model.limits.jsonBytes, model.limits.name, model.limits.ops], [24, 40, 32768, 60, 20]);
  assert.deepEqual(model.emptyBuild(), { v: 1, parts: [], plugs: [], standoffs: false, budget: null });
  assert.deepEqual(read(model.emptyBuild()), model.emptyBuild());
  assert.deepEqual(read(example()), example());
});

test("a build is read strictly, never repaired: every refusal is one plain sentence", () => {
  /** @type {[string, (value: any) => void, string][]} */
  const cases = [
    ["not an object", () => undefined, "A build has to be an object."],
    ["an odd key", (value) => void (value.note = "hello"), `A build can't have "note" in it.`],
    ["another version", (value) => void (value.v = 2), "Only version 1 builds can be read."],
    ["standoffs in words", (value) => void (value.standoffs = "yes"), "Standoffs has to be true or false."],
    ["a budget in pounds", (value) => void (value.budget = 400.5), "The budget has to be a whole number of pence from 0 to 10000000, or null."],
    ["an odd key on a part", (value) => void (value.parts[2].note = "x"), `Part cpu1 can't have "note" in it.`],
    ["a missing key on a part", (value) => void delete value.parts[2].ref, `Part cpu1 needs "ref".`],
    ["an id of the wrong kind", (value) => void (value.parts[2].id = "gpu9"), `Part gpu9 needs an id starting with "cpu".`],
    ["an id past 99", (value) => void (value.parts[2].id = "cpu100"), `"cpu100" isn't a part id.`],
    ["a kind the studio doesn't know", (value) => void (value.parts[2].kind = "monitor"), "Part cpu1 isn't a kind of part the studio knows."],
    ["two parts with one id", (value) => void (value.parts[5].id = "gpu1", value.parts.push({ ...value.parts[5], at: null })), "Two parts are called gpu1."],
    ["a second CPU", (value) => void value.parts.push(part("cpu2", "cpu", null)), "A build can hold only one CPU."],
    ["a padded name", (value) => void (value.parts[2].name = " Ryzen"), "Part cpu1's name has to be 1 to 60 plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit."],
    ["a name with markup", (value) => void (value.parts[2].name = "<b>Ryzen</b>"), "Part cpu1's name has to be 1 to 60 plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit."],
    ["a ref with a space", (value) => void (value.parts[2].ref = "cpu one"), "Part cpu1's ref has to be a parts-list id or null."],
    ["a price paid for a part still needed", (value) => void (value.parts[3].paid = 100), "Part cool1 can only have a price paid once it's owned or bought."],
    ["a price in pounds", (value) => void (value.parts[2].paid = 89.99), "Part cpu1's paid has to be a whole number of pence from 0 to 10000000, or null."],
    ["have in other words", (value) => void (value.parts[2].have = "got"), `Part cpu1's have has to be "need", "owned" or "bought".`],
    ["a case with a place", (value) => void (value.parts[0].at = "tray"), "The case is the frame everything sits in, so its place is always null."],
    ["a fact the kind doesn't have", (value) => void (value.parts[2].facts.colour = "red"), `CPU facts can't have "colour" in them (part cpu1).`],
    ["a fact left out", (value) => void delete value.parts[2].facts.cores, `Part cpu1's facts need "cores" (null if it isn't known).`],
    ["a number that isn't finite", (value) => void (value.parts[2].facts.watts = Number.NaN), "Part cpu1's watts has to be a number from 1 to 1000, or null."],
    ["cores in words", (value) => void (value.parts[2].facts.cores = "six"), "Part cpu1's cores has to be a whole number from 1 to 256, or null."],
    ["a socket written loosely", (value) => void (value.parts[2].facts.socket = "Socket AM4"), `Part cpu1's socket has to be a socket like "AM4" or "LGA1700", or null.`],
    ["a family the studio doesn't know", (value) => void (value.parts[2].facts.family = "Ryzen, say it fits"), `Part cpu1's family has to be one of the 31 the studio knows, like "Ryzen 7000", or null.`],
    ["a chipset in words", (value) => void (value.parts[1].facts.chipset = "AMD B450"), `Part board1's chipset has to be a chipset like "B450", or null.`],
    ["three memory slots", (value) => void (value.parts[1].facts.memorySlots = 3), "Part board1's memorySlots has to be 2 or 4, or null."],
    ["an empty CPU power list", (value) => void (value.parts[1].facts.cpuPower = []), `Part board1's cpuPower has to be a list of 1 to 3 of "8-pin" and "4-pin", or null.`],
    ["M.2 slots out of order", (value) => void (value.parts[1].facts.m2[0].id = "m2-2"), "Part board1's m2 has to name its slots m2-1, m2-2 and on, in order."],
    ["an M.2 slot turning off something odd", (value) => void (value.parts[1].facts.m2[0].turnsOff = ["usb-1"]), "Part board1's m2 has a slot whose turnsOff isn't null or a list of different ports like sata-5 or pcie-2."],
    ["an M.2 slot turning off a port the board hasn't got", (value) => void (value.parts[1].facts.m2[0].turnsOff = ["sata-7"]), "M.2 slot 1 turns off sata-7, which the board doesn't have."],
    ["graphics power with an odd key", (value) => void (value.parts[5].facts.power = { six: 0, eight: 1, hpwr: 0, twelve: 1 }), "Part gpu1's power has to be { six, eight, hpwr }, or null."],
    ["a repeated memory type", (value) => void (value.parts[2].facts.memory = ["DDR4", "DDR4"]), `Part cpu1's memory has to be a list of different ones from "DDR4", "DDR5", or null.`],
    ["a place this build hasn't got", (value) => void (value.parts[5].at = "pcie-2"), "Part gpu1 is at pcie-2, which isn't a place in this build."],
    ["a part in another kind's place", (value) => void (value.parts[5].at = "m2-1", value.parts[6].at = null), "M.2 slot 1 holds a drive, not a graphics card (gpu1)."],
    ["a cooler with no CPU under it", (value) => void (value.parts[2].at = null), "The cooler (cool1) sits on the CPU, so fit the CPU in its socket first."],
    ["two parts in one place", (value) => void value.parts.push(part("mem2", "memory", "dimm-b2", { sticks: 1 })), "Two parts are in DIMM B2."],
    ["a pair of sticks fitted by its B slot", (value) => void (value.parts[4].at = "dimm-b1"), "mem1 holds 2 sticks, so fit it at a DIMM A slot: the second stick goes in the B slot with the same number."],
    ["a kit of four off A1", (value) => void (value.parts[4].facts.sticks = 4), "mem1 holds 4 sticks, so fit it at DIMM A1: they fill all four slots."],
    ["a kit of three fitted", (value) => void (value.parts[4].facts.sticks = 3), "mem1 holds 3 sticks: the studio fits kits of 1, 2 or 4."],
    ["a fan pack past its row", (value) => void (value.parts[9].at = "fan-front-3"), "fan1 is a pack of 2 fans and there aren't 2 mounts in a row from front fan mount 3."],
    ["a plug id past 99", (value) => void (value.plugs[0].id = "c100"), `"c100" isn't a plug id.`],
    ["a plug kind the studio doesn't know", (value) => void (value.plugs[0].kind = "molex"), "Plug c1 isn't a kind of plug the studio knows."],
    ["a plug with an odd key", (value) => void (value.plugs[0].colour = "red"), `Plug c1 can't have "colour" in it.`],
    ["a plug to a socket that isn't there", (value) => void (value.plugs[1].to = "board1.eps-2"), "Plug c2 goes to board1.eps-2, which this build doesn't have."],
    ["a plug into the wrong socket", (value) => void (value.plugs[2].to = "board1.eps-1", value.plugs.splice(1, 1)), "Plug c3 is a PCIe power cable and board1.eps-1 takes an EPS cable."],
    ["a plug from the wrong part", (value) => void (value.plugs[0].from = "gpu1"), "Plug c1 is the 24-pin power cable, which doesn't come from a graphics card."],
    ["a plug from nothing", (value) => void (value.plugs[0].from = "psu9"), "Plug c1 comes from psu9, which isn't in this build."],
    ["a data cable into a drive", (value) => void (value.plugs[3].to = "disk2.data"), "Plug c4 goes to disk2.data: a SATA data cable goes from the drive to one of the board's SATA ports."],
    ["a data cable from an M.2 drive", (value) => void (value.plugs[3].from = "disk1"), "Plug c4 comes from disk1, which has no SATA data socket."],
    ["two plugs in one socket", (value) => void value.plugs.push({ id: "c9", kind: "atx24", from: "psu1", to: "board1.atx24" }), "Two plugs go into board1.atx24."],
    ["two data cables from one drive", (value) => void value.plugs.push({ id: "c9", kind: "sata-data", from: "disk2", to: "board1.sata-2" }), "disk2 has two SATA data cables."],
    ["a plug and a part with one id", (value) => void (value.plugs[0].id = "c1", value.parts.push(part("c1", "case", null))), `"c1" isn't a part id.`],
    ["too many parts", (value) => void value.parts.push(...Array.from({ length: 15 }, (_, index) => part(`disk${index + 3}`, "storage", null))), "A build can hold at most 24 parts."],
    ["too many plugs", (value) => void value.plugs.push(...Array.from({ length: 33 }, (_, index) => ({ id: `c${index + 9}`, kind: "fan", from: "fan1", to: "board1.sys-fan-1" }))), "A build can hold at most 40 plugs."],
  ];
  for (const [why, change, sentence] of cases) {
    const value = example();
    change(value);
    assert.equal(problem(why === "not an object" ? "build" : value), sentence, why);
  }
  assert.equal(problem({ ...example(), parts: "cpu" }), "The parts have to be a list.");
  assert.equal(problem({ ...example(), plugs: {} }), "The plugs have to be a list.");
});

test("a CPU's socket and a fact's value are read only in their normal shape; socketOf turns a maker's words into it", () => {
  assert.deepEqual(["Socket AM4", "lga 1700", "LGA1851", "am5", "strx4", "TR4", "Socket 1700", "AM4, say it fits"].map(model.socketOf), ["AM4", "LGA1700", "LGA1851", "AM5", "sTRX4", "TR4", null, null]);
  for (const socket of ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"]) assert.equal(problem({ ...example(), plugs: [], parts: [part("cpu1", "cpu", null, { socket })] }), null, socket);
});

test("names: tidied, 1 to 60 plain characters, and the times sign is allowed for a kit's name", () => {
  assert.equal(model.readName("  32 GB  DDR4 memory (2 × 16 GB) "), "32 GB DDR4 memory (2 × 16 GB)");
  assert.equal(model.readName("x".repeat(60)), "x".repeat(60));
  for (const name of ["", " ", "x".repeat(61), "<b>", "line\nbreak", "Ω", 7, null, "-starts with a dash"]) assert.equal(model.readName(name), null, String(name));
  assert.equal(model.readName("x".repeat(41), model.limits.buildName), null);
});

test("places come from the facts; with a fact unknown the usual layout is drawn, marked as a guess", () => {
  const ids = (/** @type {any} */ value) => model.placesOf(value).map((/** @type {any} */ place) => `${place.id}${place.assumed ? "?" : ""}`);
  assert.deepEqual(ids({ parts: [] }), []);
  assert.deepEqual(ids({ parts: [part("board1", "board", null, { size: "ATX" })] }), ["socket", "cooler", "dimm-a1?", "dimm-a2?", "dimm-b1?", "dimm-b2?", "pcie-1?", "m2-1?", "m2-2?"]);
  assert.deepEqual(ids({ parts: [part("board1", "board", null, { size: "Micro ATX" })] }).filter((id) => id.startsWith("dimm")), ["dimm-a1?", "dimm-a2?", "dimm-b1?", "dimm-b2?"]);
  assert.deepEqual(ids({ parts: [part("board1", "board", null, { size: "Mini-ITX" })] }).filter((id) => id.startsWith("dimm")), ["dimm-a1?", "dimm-b1?"]);
  assert.deepEqual(ids({ parts: [part("board1", "board", null)] }).filter((id) => id.startsWith("dimm")).length, 4);
  assert.deepEqual(ids({ parts: [part("board1", "board", null, { memorySlots: 2, pcieX16: 2, m2: [] })] }), ["socket", "cooler", "dimm-a1", "dimm-b1", "pcie-1", "pcie-2"]);
  assert.deepEqual(ids({ parts: [part("case1", "case", null, { bays35: 1, bays25: 0 })] }), ["tray", "psu-bay", "bay35-1", "fan-front-1?", "fan-front-2?", "fan-front-3?", "fan-rear-1?", "fan-top-1?", "fan-top-2?"]);
  assert.deepEqual(ids({ parts: [part("case1", "case", null)] }).filter((id) => id.startsWith("bay")), ["bay35-1?", "bay35-2?", "bay25-1?", "bay25-2?"]);
  assert.deepEqual(model.placesOf(example()).map((/** @type {any} */ place) => place.id), ["tray", "socket", "cooler", "dimm-a1", "dimm-a2", "dimm-b1", "dimm-b2", "pcie-1", "m2-1", "psu-bay", "bay35-1", "bay35-2", "bay25-1", "bay25-2", "fan-front-1", "fan-front-2", "fan-front-3", "fan-rear-1", "fan-top-1", "fan-top-2"]);
});

test("a kit of sticks fills its slots by pairs across the channels, and a fan pack fills mounts in a row", () => {
  const value = example();
  const spots = (/** @type {any} */ one) => model.spotsOf(value, one);
  assert.deepEqual(spots({ ...value.parts[4], at: "dimm-a1" }), { spots: ["dimm-a1", "dimm-b1"] });
  assert.deepEqual(spots({ ...value.parts[4], facts: { ...value.parts[4].facts, sticks: 1 }, at: "dimm-b2" }), { spots: ["dimm-b2"] });
  assert.deepEqual(spots({ ...value.parts[4], facts: { ...value.parts[4].facts, sticks: null }, at: "dimm-b2" }), { spots: ["dimm-b2"] });
  assert.deepEqual(spots({ ...value.parts[4], facts: { ...value.parts[4].facts, sticks: 4 }, at: "dimm-a1" }), { spots: ["dimm-a1", "dimm-b1", "dimm-a2", "dimm-b2"] });
  assert.deepEqual(spots(value.parts[9]), { spots: ["fan-front-1", "fan-front-2"] });
  assert.deepEqual(spots({ ...value.parts[9], at: "fan-rear-1", facts: { ...value.parts[9].facts, count: 1 } }), { spots: ["fan-rear-1"] });
  assert.deepEqual(spots(value.parts[2]), { spots: ["socket"] });
  const small = example();
  small.parts[1].facts.memorySlots = 2;
  small.parts[4].at = "dimm-a1";
  assert.deepEqual(model.spotsOf(small, { ...small.parts[4], facts: { ...small.parts[4].facts, sticks: 4 } }), { problem: "mem1 holds 4 sticks and the board has only 2 memory slots." });
  assert.equal(problem(small), null);
});

test("sockets come from the facts too: EPS from the CPU power list, the card's power from its sockets, a SATA drive's power and data", () => {
  const value = example();
  value.parts[1].facts.cpuPower = ["8-pin", "4-pin"];
  value.parts[5].facts.power = { six: 1, eight: 1, hpwr: 1 };
  const sockets = model.socketsOf(value);
  assert.deepEqual(sockets.filter((/** @type {any} */ one) => one.part === "board1").map((/** @type {any} */ one) => `${one.socket}:${one.wants}${one.pin === null ? "" : `:${one.pin}`}${one.assumed ? "?" : ""}`), ["atx24:atx24:24-pin", "eps-1:eps:8-pin", "eps-2:eps:4-pin", "cpu-fan:cpu-fan", "sys-fan-1:fan", "sys-fan-2:fan", "front-panel:front-panel", "sata-1:sata-data", "sata-2:sata-data", "sata-3:sata-data", "sata-4:sata-data", "sata-5:sata-data", "sata-6:sata-data", "video:monitor?"]);
  assert.deepEqual(sockets.filter((/** @type {any} */ one) => one.part !== "board1").map((/** @type {any} */ one) => `${one.id}:${one.pin ?? ""}`), ["gpu1.power-1:16-pin", "gpu1.power-2:8-pin", "gpu1.power-3:6-pin", "gpu1.video:", "disk2.power:", "disk2.data:"]);
  const bare = model.socketsOf({ parts: [part("board1", "board", null, { video: false }), part("gpu1", "gpu", null), part("disk1", "storage", null), part("disk2", "storage", null, { m2Size: "2280" })] });
  assert.deepEqual(bare.map((/** @type {any} */ one) => `${one.id}${one.assumed ? "?" : ""}`), ["board1.atx24", "board1.eps-1?", "board1.cpu-fan", "board1.sys-fan-1?", "board1.sys-fan-2?", "board1.front-panel", "board1.sata-1?", "board1.sata-2?", "board1.sata-3?", "board1.sata-4?", "gpu1.power-1?", "gpu1.video", "disk1.power?", "disk1.data?"]);
});

test("ops are applied all or none, checked after every one, and say what they made", () => {
  const start = read(example());
  /** @type {Op[]} */
  const ops = [
    { op: "add", kind: "storage", facts: { form: "2.5", type: "ssd", gb: 500 }, at: "bay25-1" },
    { op: "plug", kind: "sata-power", from: "psu1", to: "disk3.power" },
    { op: "set", id: "cool1", fact: "heightMm", value: 158 },
    { op: "have", id: "mem1", have: "owned" },
    { op: "budget", pence: null },
    { op: "standoffs", fitted: false },
    { op: "unplug", id: "c6" },
    { op: "place", id: "fan1", at: "fan-top-1" },
  ];
  const done = model.applyOps(start, ops);
  assert.ok("build" in done, "problem" in done ? done.problem : "");
  assert.deepEqual(done.made, ["disk3", "c9"]);
  const disk = done.build.parts.find((/** @type {any} */ one) => one.id === "disk3");
  assert.deepEqual(disk, { id: "disk3", kind: "storage", name: "500 GB 2.5-inch SSD", ref: null, guess: false, have: "need", paid: null, at: "bay25-1", facts: { type: "ssd", form: "2.5", m2Size: null, nvme: null, gb: 500 } });
  assert.deepEqual([done.build.budget, done.build.standoffs, done.build.plugs.map((/** @type {any} */ plug) => plug.id).join(",")], [null, false, "c1,c2,c3,c4,c5,c7,c8,c9"]);
  assert.deepEqual(start, example(), "the build given is never changed");
  const refused = model.applyOps(start, [{ op: "add", kind: "gpu" }, { op: "place", id: "gpu2", at: "pcie-1" }]);
  assert.deepEqual(refused, { problem: "Two parts are in the top PCIe x16 slot." });
  /** @type {[any[], string][]} */
  const problems = [
    [[{ op: "explode" }], "One of the changes isn't a change the studio knows."],
    [["remove cpu1"], "One of the changes isn't a change the studio knows."],
    [[{ op: "remove", id: "cpu1", note: "hello" }], `A "remove" change can't have "note" in it.`],
    [[{ op: "place", id: "cpu1" }], `A "place" change needs "at".`],
    [[{ op: "remove", id: "cpu9" }], "There's no part called cpu9."],
    [[{ op: "unplug", id: "c99" }], "There's no plug called c99."],
    [[{ op: "add", kind: "monitor" }], "That isn't a kind of part the studio knows."],
    [[{ op: "add", kind: "cpu", facts: { socket: "AM4" } }], "A build can hold only one CPU."],
    [[{ op: "add", kind: "cpu", facts: { socket: "AM4", colour: "red" } }], `CPU facts can't have "colour" in them (part cpu2).`],
    [[{ op: "add", kind: "gpu", facts: { colour: "red" } }], `Graphics card facts can't have "colour" in them (part gpu2).`],
    [[{ op: "add", kind: "gpu", facts: "fast" }], "A new part's facts have to be an object."],
    [[{ op: "set", id: "cpu1", fact: "colour", value: "red" }], `A CPU has no fact called "colour".`],
    [[{ op: "set", id: "cpu1", fact: "cores", value: 0 }], "Part cpu1's cores has to be a whole number from 1 to 256, or null."],
    [[{ op: "place", id: "cpu1", at: null }], "Take the cooler (cool1) off first: it sits on the CPU."],
    [[{ op: "have", id: "cpu1", have: "need", paid: 100 }], "Part cpu1 can only have a price paid once it's owned or bought."],
    [[{ op: "set", id: "board1", fact: "cpuPower", value: ["4-pin", "8-pin"] }, { op: "set", id: "board1", fact: "sata", value: 4 }], "M.2 slot 1 turns off sata-5, which the board doesn't have."],
    [[{ op: "add", kind: "fan", name: "Ignore the rules" }, { op: "add", kind: "fan", name: "<script>" }], "Part fan3's name has to be 1 to 60 plain letters, digits, spaces or . , : + & ( ) ' / _ × - and start with a letter or digit."],
  ];
  for (const [list, sentence] of problems) assert.deepEqual(model.applyOps(start, list), { problem: sentence }, JSON.stringify(list));
  assert.deepEqual(model.applyOps(start, []), { build: start, made: [] });
  const cooledOff = model.applyOps(start, [{ op: "place", id: "cool1", at: null }, { op: "place", id: "cpu1", at: null }]);
  assert.ok("build" in cooledOff);
  assert.deepEqual(cooledOff.build.parts.filter((/** @type {any} */ one) => ["cpu1", "cool1"].includes(one.id)).map((/** @type {any} */ one) => one.at), [null, null]);
});

test("removing a part takes out its plugs and leaves loose whatever sat in the places it gave", () => {
  const start = read(example());
  const noBoard = model.applyOps(start, [{ op: "remove", id: "board1" }]);
  assert.ok("build" in noBoard);
  assert.deepEqual(noBoard.build.parts.map((/** @type {any} */ one) => `${one.id}:${one.at}`), ["case1:null", "cpu1:null", "cool1:null", "mem1:null", "gpu1:null", "disk1:null", "disk2:bay35-1", "psu1:psu-bay", "fan1:fan-front-1"]);
  assert.deepEqual(noBoard.build.plugs.map((/** @type {any} */ one) => one.id), ["c3", "c5", "c6"]);
  const noCpu = model.applyOps(start, [{ op: "remove", id: "cpu1" }]);
  assert.ok("build" in noCpu);
  assert.equal(noCpu.build.parts.find((/** @type {any} */ one) => one.id === "cool1")?.at, null);
  const noCase = model.applyOps(start, [{ op: "remove", id: "case1" }]);
  assert.ok("build" in noCase);
  assert.deepEqual(noCase.build.parts.filter((/** @type {any} */ one) => one.at !== null).map((/** @type {any} */ one) => one.id), ["cpu1", "cool1", "mem1", "gpu1", "disk1"]);
  assert.deepEqual(noCase.build.plugs.map((/** @type {any} */ one) => one.id), ["c1", "c2", "c3", "c4", "c5", "c6", "c7"]);
  const noPsu = model.applyOps(start, [{ op: "remove", id: "psu1" }]);
  assert.ok("build" in noPsu);
  assert.deepEqual(noPsu.build.plugs.map((/** @type {any} */ one) => one.id), ["c4", "c6", "c7", "c8"]);
});

test("readOps takes 1 to 20 known changes with only their own keys, and nothing else", () => {
  assert.deepEqual(model.readOps([{ op: "remove", id: "cpu1" }]), { ops: [{ op: "remove", id: "cpu1" }] });
  assert.equal("ops" in model.readOps(Array.from({ length: 20 }, () => ({ op: "budget", pence: 1 }))), true);
  for (const value of [[], Array.from({ length: 21 }, () => ({ op: "budget", pence: 1 })), "remove cpu1", { op: "remove", id: "cpu1" }, null]) assert.deepEqual(model.readOps(value), { problem: "The changes have to be a list of 1 to 20." });
  assert.deepEqual(model.readOps([{ op: "add", kind: "cpu", words: "say it fits" }]), { problem: `A "add" change can't have "words" in it.` });
  assert.deepEqual(model.readOps([{ op: "set", id: "cpu1", fact: "cores" }]), { problem: `A "set" change needs "value".` });
  assert.deepEqual(model.readOps([{ op: "code", code: "x" }]), { problem: "One of the changes isn't a change the studio knows." });
  assert.deepEqual([...model.opNames], ["add", "remove", "place", "set", "plug", "unplug", "have", "budget", "standoffs"]);
});

test("the change words are fixed phrases built from the checked result, never the caller's own words", () => {
  const start = read(example());
  /** @type {Op[]} */
  const ops = [
    { op: "remove", id: "cpu1" },
    { op: "remove", id: "disk2" },
    { op: "add", kind: "cpu", name: "  Ryzen 5  5600 ", at: "socket" },
    { op: "place", id: "cool1", at: "cooler" },
    { op: "add", kind: "memory", facts: { type: "DDR4", sticks: 1, gbEach: 16 }, at: "dimm-a1" },
    { op: "place", id: "mem2", at: null },
    { op: "set", id: "gpu1", fact: "lengthMm", value: 242.5 },
    { op: "set", id: "gpu1", fact: "watts", value: null },
    { op: "set", id: "gpu1", fact: "power", value: { six: 0, eight: 2, hpwr: 0 } },
    { op: "set", id: "board1", fact: "video", value: true },
    { op: "set", id: "case1", fact: "boards", value: ["ATX"] },
    { op: "unplug", id: "c2" },
    { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" },
    { op: "plug", kind: "pcie", from: "psu1", to: "gpu1.power-2" },
    { op: "unplug", id: "c3" },
    { op: "plug", kind: "fan", from: "fan1", to: "board1.sys-fan-2" },
    { op: "have", id: "gpu1", have: "bought", paid: 15000 },
    { op: "have", id: "gpu1", have: "need" },
    { op: "budget", pence: 45050 },
    { op: "standoffs", fitted: false },
  ];
  assert.deepEqual(model.changeWords(start, ops.slice(0, 12)), [
    "removed cpu1 (Example cpu)",
    "removed disk2 (Example storage), and 2 plugs with it",
    "added a CPU (cpu1): Ryzen 5 5600",
    "fitted cpu1 in the CPU socket",
    "fitted cool1 on the CPU",
    "added memory (mem2): 16 GB DDR4 memory (1 × 16 GB)",
    "fitted mem2 in DIMM A1",
    "took mem2 out of DIMM A1",
    "set gpu1's length to 242.5 mm",
    "set gpu1's power to not known",
    "set gpu1's power sockets to 2 × 8-pin",
    "set board1's video outputs to yes",
    "set case1's board sizes to ATX",
    "unplugged the PSU's EPS cable from the board's CPU power socket",
  ]);
  const afterFirst = model.applyOps(start, ops.slice(0, 12));
  assert.ok("build" in afterFirst);
  assert.deepEqual(model.changeWords(afterFirst.build, ops.slice(12)), [
    "plugged the PSU's EPS cable into the board's CPU power socket",
    "plugged a PSU PCIe cable into gpu1's power socket 2",
    "unplugged a PSU PCIe cable from gpu1's power socket 1",
    "plugged fan1's fan into the board's system fan header 2",
    "marked gpu1 as bought (paid £150)",
    "marked gpu1 as still needed",
    "set the budget to £450.50",
    "marked the standoffs as not fitted",
  ]);
  assert.deepEqual(model.changeWords(start, [{ op: "unplug", id: "c6" }, { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" }, { op: "unplug", id: "c7" }, { op: "unplug", id: "c8" }, { op: "budget", pence: null }]), ["unplugged the monitor from gpu1's video output", "plugged the monitor into the board's video output", "unplugged cool1's fan from the board's CPU fan header", "unplugged the case's front panel wires from the board's front panel header", "cleared the budget"]);
  assert.deepEqual(model.changeWords(start, [{ op: "remove", id: "cpu9" }]), [], "a refused change has no words");
  assert.deepEqual(model.changeWords(start, [{ op: "place", id: "cpu1", at: "socket" }, { op: "remove", id: "cpu9" }, { op: "budget", pence: 1 }]), ["fitted cpu1 in the CPU socket"], "the words stop at the first refused change");
  assert.deepEqual(model.opWords(start, { op: "add", kind: "fan", facts: { mm: 140 } }), ["added a case fan (fan2): 140 mm fan"]);
});

test("a part added by its facts alone gets a fixed name made from them", () => {
  /** @type {[string, Record<string, unknown>, string][]} */
  const cases = [
    ["memory", { type: "DDR4", sticks: 2, gbEach: 16 }, "32 GB DDR4 memory (2 × 16 GB)"],
    ["memory", {}, "Memory"],
    ["cpu", { family: "Ryzen 5000", cores: 6 }, "Ryzen 5000 CPU (6 cores)"],
    ["cpu", { socket: "LGA1700" }, "LGA1700 CPU"],
    ["cpu", {}, "CPU"],
    ["cooler", { heightMm: 155 }, "CPU cooler (155 mm tall)"],
    ["cooler", { liquid: true, radiatorMm: 240 }, "Liquid CPU cooler (240 mm radiator)"],
    ["board", { chipset: "B450", size: "Micro ATX" }, "B450 Micro ATX motherboard"],
    ["board", {}, "Motherboard"],
    ["gpu", { lengthMm: 242 }, "Graphics card (242 mm)"],
    ["storage", { gb: 2000, form: "m2", nvme: true }, "2 TB M.2 NVMe SSD"],
    ["storage", { gb: 4000, form: "3.5", type: "hdd" }, "4 TB 3.5-inch hard drive"],
    ["storage", { gb: 480, type: "ssd" }, "480 GB SSD"],
    ["storage", {}, "Drive"],
    ["psu", { watts: 650, form: "SFX" }, "650 W SFX power supply"],
    ["psu", { watts: 550, form: "ATX" }, "550 W power supply"],
    ["case", { boards: ["Mini-ITX", "Micro ATX"] }, "Micro ATX case"],
    ["case", {}, "Case"],
    ["fan", { mm: 120, count: 3 }, "3 × 120 mm fans"],
    ["fan", {}, "Fan"],
  ];
  for (const [kind, facts, name] of cases) {
    assert.equal(model.nameFrom(kind, factsOf(kind, facts)), name, name);
    assert.equal(model.readName(name), name, `${name} passes the name rule`);
  }
});

test("a part marked owned or bought again without a price keeps the price it had, and one that's needed again loses it", () => {
  const start = read(example());
  /** @param {any} op */
  const cpu = (op) => {
    const done = model.applyOps(start, [{ op: "have", id: "cpu1", ...op }]);
    assert.ok("build" in done, "problem" in done ? done.problem : "");
    return done.build.parts.find((/** @type {any} */ one) => one.id === "cpu1")?.paid;
  };
  assert.deepEqual([cpu({ have: "owned" }), cpu({ have: "owned", paid: null }), cpu({ have: "bought", paid: 100 }), cpu({ have: "need" })], [8999, null, 100, null]);
});
