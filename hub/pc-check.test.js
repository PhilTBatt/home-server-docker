// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/pc/model.js").Build} Build
 * @typedef {import("./src/pc/check.js").Check} Check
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
/** @type {typeof import("./src/pc/check.js")} */
const checker = await bundled("./src/pc/check.ts");

/**
 * @param {string} id
 * @param {string} kind
 * @param {string | null} at
 * @param {Record<string, unknown>} facts
 */
function part(id, kind, at, facts = {}) {
  return { id, kind, name: `Example ${kind}`, ref: null, guess: false, have: "need", paid: null, at, facts: { ...model.nullFacts(/** @type {any} */ (kind)), ...facts } };
}

/** @returns {any} */
function good() {
  return {
    v: 1,
    parts: [
      part("case1", "case", null, { boards: ["ATX", "Micro ATX", "Mini-ITX"], gpuMm: 355, coolerMm: 170, psuMm: 200, psuForms: ["ATX"], bays35: 2, bays25: 2, slots: 7, fans: 3 }),
      part("board1", "board", "tray", { socket: "AM4", chipset: "X570", size: "Micro ATX", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, m2: [{ id: "m2-1", sizes: "2242/2260/2280", pcie: true, sata: false, turnsOff: [] }, { id: "m2-2", sizes: "2280", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }], sata: 6, pcieX16: 1, cpuPower: ["8-pin"], video: true, cpuFan: 1, caseFans: 2 }),
      part("cpu1", "cpu", "socket", { socket: "AM4", family: "Ryzen 3000", cores: 6, threads: 12, watts: 88, graphics: false, memory: ["DDR4"], maxMemoryGb: 128, cooler: true }),
      part("cool1", "cooler", "cooler", { sockets: ["AM4"], heightMm: 155, liquid: false, fans: 1 }),
      part("mem1", "memory", "dimm-a2", { type: "DDR4", sticks: 2, gbEach: 16, mhz: 3200, laptop: false }),
      part("gpu1", "gpu", "pcie-1", { lengthMm: 242, slots: 2, watts: 170, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 4 }),
      part("disk1", "storage", "m2-1", { type: "ssd", form: "m2", m2Size: "2280", nvme: true, gb: 1000 }),
      part("disk2", "storage", "bay35-1", { type: "hdd", form: "3.5", gb: 4000 }),
      part("psu1", "psu", "psu-bay", { watts: 650, form: "ATX", lengthMm: 140, eps: 1, pcie: 2, hpwr: 0, sata: 4, modular: "semi" }),
    ],
    plugs: [
      { id: "c1", kind: "monitor", from: "monitor", to: "gpu1.video" },
      { id: "c2", kind: "sata-data", from: "disk2", to: "board1.sata-1" },
    ],
    standoffs: true,
    budget: null,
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
 * @param {string} rule
 * @returns {Check | undefined}
 */
function ruled(value, rule) {
  return checker.checkBuild(read(value)).find((/** @type {Check} */ one) => one.rule === rule);
}

/**
 * @param {any} value
 * @param {string} id
 */
function facts(value, id) {
  return value.parts.find((/** @type {any} */ one) => one.id === id).facts;
}

/**
 * @param {any} value
 * @param {string} id
 */
function drop(value, id) {
  value.parts = value.parts.filter((/** @type {any} */ one) => one.id !== id);
  value.plugs = value.plugs.filter((/** @type {any} */ plug) => plug.from !== id && !plug.to.startsWith(`${id}.`));
  return value;
}

test("every rule has a one-sentence why, and every check is one of three answers with something to look up only when it can't tell", () => {
  assert.deepEqual(Object.keys(checker.rules), [...checker.ruleIds]);
  assert.equal(checker.ruleIds.length, 19);
  for (const id of checker.ruleIds) {
    assert.match(checker.rules[id], /^[A-Z].*\.$/, id);
    assert.doesNotMatch(checker.rules[id], /\.\s+[A-Z]/, id);
    assert.ok(checker.ruleSources[id].length > 0, `${id} has a source`);
    for (const source of checker.ruleSources[id]) assert.match(source, /^https:\/\//, id);
  }
});

test("a build where every part's facts are known and agree fits every rule", () => {
  const checks = checker.checkBuild(read(good()));
  assert.deepEqual(checks.map((/** @type {Check} */ one) => one.rule), [...checker.ruleIds]);
  for (const one of checks) {
    assert.equal(one.result, "fits", `${one.rule}: ${one.say}`);
    assert.equal(one.lookUp, null);
    assert.match(one.say, /^[A-Z0-9a-z].*\.$/, one.rule);
  }
  assert.deepEqual(checker.checkBuild(model.emptyBuild()), []);
});

test("a rule that doesn't apply gives no check at all", () => {
  const value = drop(drop(drop(good(), "gpu1"), "disk1"), "disk2");
  value.plugs = [];
  facts(value, "cpu1").graphics = true;
  const rules = checker.checkBuild(read(value)).map((/** @type {Check} */ one) => one.rule);
  for (const gone of ["gpu-length", "gpu-thickness", "m2-sata", "drive-fit", "bays"]) assert.ok(!rules.includes(gone), gone);
  assert.ok(rules.includes("display"));
  const lone = checker.checkBuild(read({ ...model.emptyBuild(), parts: [part("case1", "case", null)] }));
  assert.deepEqual(lone, []);
  const liquid = good();
  facts(liquid, "cool1").liquid = true;
  assert.equal(ruled(liquid, "cooler-height"), undefined);
});

/** @type {[string, string, (value: any) => void, string, string | null][]} */
const cases = [
  ["socket", "no", (value) => void (facts(value, "cpu1").socket = "AM5", facts(value, "cool1").sockets = ["AM5"]), "The CPU (cpu1) is for AM5 and the board (board1) has an AM4 socket, so it won't go in.", null],
  ["socket", "unknown", (value) => void (facts(value, "board1").socket = null), "Whether the CPU fits the board's socket can't be told yet.", "the board's CPU socket, on its maker's spec page"],
  ["chipset", "no", (value) => void (facts(value, "board1").chipset = "B550", facts(value, "cpu1").family = "Ryzen 2000"), "The B550 chipset doesn't run Ryzen 2000 CPUs, even though the socket may match.", null],
  ["chipset", "unknown", (value) => void (facts(value, "board1").chipset = "A320", facts(value, "cpu1").family = "Ryzen 5000"), "Only some A320 boards run Ryzen 5000 CPUs.", "the board's CPU support list, on its maker's support page"],
  ["chipset", "unknown", (value) => void (facts(value, "cpu1").family = null), "Whether the board's chipset runs this CPU can't be told yet.", "the CPU's family (its model number tells the generation), on its maker's spec page"],
  ["chipset", "unknown", (value) => void (facts(value, "board1").chipset = "B999"), "The studio's table doesn't cover the B999 chipset.", "the board's CPU support list, on its maker's support page"],
  ["bios", "no", (value) => void (facts(value, "board1").biosForCpu = false), "The board (board1) needs a BIOS update before this CPU will start.", null],
  ["bios", "fits", (value) => void (facts(value, "board1").biosForCpu = true, facts(value, "cpu1").family = "Ryzen 5000"), "The board's BIOS (board1) is known to run this CPU.", null],
  ["bios", "unknown", (value) => void (facts(value, "cpu1").family = "Ryzen 5000"), "Some X570 boards need a BIOS update before Ryzen 5000 CPUs will start: ASRock's CPU support list gives a first BIOS for them.", "which BIOS the board has (the seller, or the sticker on the box), against the first BIOS listed for this CPU on the board maker's CPU support list"],
  ["bios", "unknown", (value) => void (facts(value, "board1").chipset = "B550"), "Whether this B550 board's BIOS runs Ryzen 3000 CPUs isn't known: only a board maker's CPU support list can say.", "which BIOS the board has (the seller, or the sticker on the box), against the first BIOS listed for this CPU on the board maker's CPU support list"],
  ["memory-type", "no", (value) => void (facts(value, "mem1").type = "DDR5"), "mem1 is DDR5 and the board (board1) takes DDR4: the notches are in different places.", null],
  ["memory-type", "no", (value) => void (facts(value, "mem1").laptop = true), "mem1 is laptop memory (SO-DIMM), about half the width of the desktop sticks the board takes.", null],
  ["memory-type", "no", (value) => void (facts(value, "board1").memory = "DDR5", facts(value, "mem1").type = "DDR5"), "The CPU (cpu1) runs only DDR4, and mem1 is DDR5.", null],
  ["memory-type", "unknown", (value) => void (facts(value, "mem1").laptop = null), "Whether mem1 fits the board's slots can't be told yet.", "whether the memory is desktop (DIMM) or laptop (SO-DIMM), on its maker's spec page"],
  ["memory-size", "no", (value) => void (facts(value, "board1").maxMemoryGb = 16), "That's 32 GB of memory and the board runs at most 16 GB.", null],
  ["memory-size", "unknown", (value) => void (facts(value, "cpu1").maxMemoryGb = null), "That's 32 GB of memory; the most it can run can't be told yet.", "the CPU's most memory, on its maker's spec page"],
  ["memory-sticks", "no", (value) => void (facts(value, "board1").memorySlots = 2, facts(value, "mem1").sticks = 4, value.parts.find((/** @type {any} */ one) => one.id === "mem1").at = null), "That's 4 sticks and the board has 2 memory slots.", null],
  ["memory-sticks", "unknown", (value) => void (facts(value, "board1").memorySlots = null), "Whether there are enough memory slots can't be told yet.", "the board's number of memory slots, on its maker's spec page"],
  ["memory-slots", "no", (value) => void (facts(value, "mem1").sticks = 1, value.parts.push(part("mem2", "memory", "dimm-a1", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }))), "Two sticks in DIMM A1 and DIMM A2 are both in one channel, so they run in single channel, which is slower: move them to DIMM A2 and B2.", null],
  ["memory-slots", "no", (value) => void (facts(value, "mem1").sticks = 1, value.parts.push(part("mem2", "memory", "dimm-a1", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }), part("mem3", "memory", "dimm-b2", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }))), "Three sticks can't run in dual channel (ASRock's manual), so they run slower: use two or four.", null],
  ["memory-slots", "unknown", (value) => void (facts(value, "mem1").sticks = 1, value.parts.find((/** @type {any} */ one) => one.id === "mem1").at = "dimm-b1"), "One stick in DIMM B1: the board makers' manuals put it in A2 (Gigabyte's in A2 or B2), and none opened says whether a board starts with it in DIMM B1.", "which slot the board's manual gives for one stick"],
  ["memory-slots", "fits", (value) => void (facts(value, "mem1").sticks = 1, value.parts.find((/** @type {any} */ one) => one.id === "mem1").at = "dimm-b2"), "One stick in DIMM B2: Gigabyte's manual gives A2 or B2 for one stick, though ASUS and MSI give A2.", null],
  ["memory-slots", "unknown", (value) => void (facts(value, "mem1").sticks = null), "Which slots the memory fills can't be told: how many sticks are in the kit isn't known.", "how many sticks are in the kit, on its maker's spec page"],
  ["memory-slots", "fits", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "mem1").at = "dimm-a1"), "Two sticks in DIMM A1 and B1 run in dual channel, though the manuals give A2 and B2.", null],
  ["memory-slots", "fits", (value) => void (facts(value, "mem1").sticks = 1, value.parts.push(part("mem2", "memory", "dimm-b1", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }))), "Two sticks in DIMM A2 and DIMM B1 are one in each channel, so they run in dual channel, though the manuals give A2 and B2.", null],
  ["memory-slots", "unknown", (value) => void (facts(value, "board1").memorySlots = null), "The board's memory slots are drawn as the usual layout, a guess.", "the board's number of memory slots and its recommended memory layout, in its manual"],
  ["cooler-socket", "no", (value) => void (facts(value, "cool1").sockets = ["LGA1700"]), "The cooler (cool1) isn't listed for AM4, so its mounting kit won't fit.", null],
  ["cooler-socket", "no", (value) => void (drop(value, "cool1"), facts(value, "cpu1").cooler = false), "The CPU (cpu1) comes without a cooler, so the build needs one.", null],
  ["cooler-socket", "fits", (value) => void drop(value, "cool1"), "The CPU (cpu1) comes with its own cooler.", null],
  ["cooler-socket", "unknown", (value) => void (drop(value, "cool1"), facts(value, "cpu1").cooler = null), "There's no cooler, and whether the CPU comes with one isn't known.", "whether the CPU comes with a cooler, on its maker's spec page"],
  ["cooler-height", "no", (value) => void (facts(value, "cool1").heightMm = 171), "The cooler is 171 mm tall and the case takes only 170 mm, so the side panel won't close.", null],
  ["cooler-height", "fits", (value) => void (facts(value, "cool1").heightMm = 168), "The cooler is 168 mm tall and the case takes up to 170 mm: that's tight, and a case's own figure can be a few mm out, so measure.", null],
  ["cooler-height", "unknown", (value) => void (facts(value, "cool1").heightMm = null, facts(value, "case1").coolerMm = null), "Whether the cooler fits under the side panel can't be told yet.", "the cooler's height and the case's maximum CPU cooler height, on the makers' spec pages"],
  ["gpu-length", "no", (value) => void (facts(value, "gpu1").lengthMm = 357.6), "gpu1 is 357.6 mm long and the case takes only 355 mm.", null],
  ["gpu-length", "unknown", (value) => void (facts(value, "case1").gpuMm = null), "Whether gpu1 fits the case's length can't be told yet.", "the case's maximum graphics card length, on its maker's spec page"],
  ["gpu-thickness", "no", (value) => void (facts(value, "gpu1").slots = 3.5, facts(value, "case1").slots = 3), "gpu1 covers 4 expansion slots and the case has only 3.", null],
  ["gpu-thickness", "unknown", (value) => void (facts(value, "gpu1").slots = null), "Whether the case has room for gpu1's thickness can't be told yet.", "the graphics card's thickness in slots, on its maker's spec page"],
  ["board-size", "no", (value) => void (facts(value, "case1").boards = ["Mini-ITX"], facts(value, "board1").size = "ATX"), "The board is ATX and the case takes only Mini-ITX.", null],
  ["board-size", "unknown", (value) => void (facts(value, "case1").boards = null), "Whether the board fits the case can't be told yet.", "the board sizes the case takes, on its maker's spec page"],
  ["psu-size", "no", (value) => void (facts(value, "case1").psuForms = ["SFX", "SFX-L"]), "The power supply is ATX and the case takes SFX and SFX-L.", null],
  ["psu-size", "no", (value) => void (facts(value, "psu1").lengthMm = 210), "The power supply is 210 mm long and the case takes up to 200 mm.", null],
  ["psu-size", "fits", (value) => void (facts(value, "psu1").form = "SFX", facts(value, "psu1").lengthMm = 125), "The SFX power supply fits the case's ATX space with an SFX-to-ATX bracket (some come with one): it's 125 mm long and the case takes up to 200 mm.", null],
  ["psu-size", "unknown", (value) => void (facts(value, "psu1").form = "SFX-L"), "The power supply is SFX-L and the case lists ATX.", "whether the case takes an SFX-L power supply with a bracket, in its manual"],
  ["psu-size", "unknown", (value) => void (facts(value, "case1").psuMm = null), "Whether the power supply fits the case can't be told yet.", "the case's maximum power supply length, on its maker's spec page"],
  ["power", "no", (value) => void (facts(value, "psu1").watts = 450), "The parts draw about 418 W at most of the power supply's 450 W, leaving 7% spare: under the 20% power supply makers suggest.", null],
  ["power", "no", (value) => void (facts(value, "psu1").watts = 400), "The parts draw at least 418 W and the power supply gives 400 W.", null],
  ["power", "no", (value) => void (facts(value, "psu1").watts = 240, facts(value, "gpu1").watts = null), "The parts draw at least 248 W and the power supply gives 240 W.", null],
  ["power", "unknown", (value) => void (facts(value, "gpu1").watts = null), "What gpu1 draws isn't known, so the total can't be worked out.", "the power of gpu1 (a CPU's turbo power or PPT, a graphics card's board power), on the makers' spec pages"],
  ["power", "unknown", (value) => void (facts(value, "psu1").watts = null), "How many watts the power supply gives isn't known.", "the power supply's watts, on its maker's spec page"],
  ["power-plugs", "no", (value) => void (facts(value, "psu1").eps = 0), "The power supply has no EPS cable for the board's CPU power socket.", null],
  ["power-plugs", "fits", (value) => void (facts(value, "board1").cpuPower = ["8-pin", "4-pin"]), "The power supply has 1 EPS cable for the board's 2 CPU power sockets: the first is the one that matters, and the others are mainly for heavy overclocking. The power supply has a cable for each graphics card power socket. The power supply has a SATA power plug for the SATA drive.", null],
  ["power-plugs", "no", (value) => void (facts(value, "gpu1").power = { six: 1, eight: 2, hpwr: 0 }), "The graphics card has 3 PCIe power sockets and the power supply has 2 PCIe plugs.", null],
  ["power-plugs", "no", (value) => void (facts(value, "psu1").sata = 0), "There is 1 SATA drive and the power supply has 0 SATA power plugs.", null],
  ["power-plugs", "unknown", (value) => void (facts(value, "gpu1").power = { six: 0, eight: 0, hpwr: 1 }), "The graphics card needs 1 16-pin cable and the power supply has 0; an adapter from two 8-pin cables runs a card at up to 300 W, if one comes with the card.", "whether the graphics card comes with an adapter from 8-pin cables, on its maker's page"],
  ["power-plugs", "unknown", (value) => void (facts(value, "psu1").eps = null), "Whether the power supply has a CPU power cable isn't known.", "the power supply's EPS (CPU) cables, on its maker's spec page"],
  ["m2-sata", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "disk1").at = "m2-2", value.plugs[1].to = "board1.sata-5"), "Using M.2 slot 2 (disk1) turns off SATA port 5, where disk2 is plugged in.", null],
  ["m2-sata", "unknown", (value) => void (facts(value, "board1").m2[0].turnsOff = null), "Whether using M.2 slot 1 turns off a SATA port or slot that's in use isn't known.", "which ports each M.2 slot shares, in the M.2 section of the board's manual or the footnotes of its spec page"],
  ["m2-sata", "unknown", (value) => void (facts(value, "board1").m2 = null), "Which ports the board's M.2 slots share isn't known.", "the board's M.2 slots and what each shares, on its maker's spec page"],
  ["drive-fit", "fits", (value) => void (facts(value, "board1").m2[0].sata = null), "disk1 is 2280 and NVMe, which M.2 slot 1 takes. disk2 is a 3.5-inch drive in 3.5-inch bay 1.", null],
  ["drive-fit", "no", (value) => void (facts(value, "disk1").m2Size = "22110"), "disk1 is 22110 long and M.2 slot 1 takes 2242, 2260 and 2280.", null],
  ["drive-fit", "no", (value) => void (facts(value, "disk1").nvme = false), "disk1 is a SATA M.2 drive and M.2 slot 1 takes only NVMe drives.", null],
  ["drive-fit", "no", (value) => void ((facts(value, "board1").m2[0].pcie = false), (facts(value, "board1").m2[0].sata = true)), "disk1 is NVMe and M.2 slot 1 takes only SATA M.2 drives.", null],
  ["drive-fit", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "disk2").at = "bay25-1"), "disk2 is a 3.5-inch drive, too big for 2.5-inch bay 1.", null],
  ["drive-fit", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "disk1").at = "bay25-1"), "disk1 is an M.2 drive, which goes in an M.2 slot on the board, not 2.5-inch bay 1.", null],
  ["drive-fit", "no", (value) => void (value.parts.push(part("disk3", "storage", "m2-2", { form: "2.5" }))), "disk3 is a 2.5-inch drive: it goes in a drive bay with SATA cables, not M.2 slot 2.", null],
  ["drive-fit", "unknown", (value) => void value.parts.push(part("disk3", "storage", "bay35-2", { form: "2.5" })), "disk3 is a 2.5-inch drive in 3.5-inch bay 2: whether this case's 3.5-inch bays hold one, with or without an adapter, isn't known.", "whether the case's 3.5-inch bays take 2.5-inch drives, in its manual"],
  ["drive-fit", "unknown", (value) => void (facts(value, "disk1").m2Size = null), "Whether disk1 suits M.2 slot 1 can't be told yet.", "the drive's M.2 size, on its maker's spec page"],
  ["drive-fit", "unknown", (value) => void (facts(value, "board1").m2[0].pcie = null), "Whether disk1 suits M.2 slot 1 can't be told yet.", "which sizes and kinds of drive M.2 slot 1 takes, in the board's manual"],
  ["drive-fit", "unknown", (value) => void (facts(value, "board1").m2[0].sizes = null), "Whether disk1 suits M.2 slot 1 can't be told yet.", "which sizes and kinds of drive M.2 slot 1 takes, in the board's manual"],
  ["drive-fit", "unknown", (value) => void (facts(value, "disk1").nvme = false, facts(value, "board1").m2[0].sata = null), "Whether disk1 suits M.2 slot 1 can't be told yet.", "which sizes and kinds of drive M.2 slot 1 takes, in the board's manual"],
  ["drive-fit", "unknown", (value) => void (facts(value, "disk2").form = null), "Whether disk2 fits 3.5-inch bay 1 can't be told yet.", "the drive's form (M.2, 2.5-inch or 3.5-inch), on its maker's spec page"],
  ["drive-fit", "unknown", (value) => void (facts(value, "board1").m2 = null, value.plugs = [value.plugs[0]]), "M.2 slot 1 is drawn as the usual layout, a guess, so whether disk1 suits it can't be told.", "the board's M.2 slots and what each shares, on its maker's spec page"],
  ["bays", "fits", (value) => void value.parts.push(part("disk3", "storage", null, { form: "3.5" })), "The case has a bay for each of the 2 drives. The board has an M.2 slot for the M.2 drive.", null],
  ["bays", "no", (value) => void (value.parts.push(part("disk3", "storage", null, { form: "3.5" }), part("disk4", "storage", null, { form: "3.5" }))), "There are 3 3.5-inch drives and the case has 2 3.5-inch bays.", null],
  ["bays", "no", (value) => void (value.parts.push(part("disk3", "storage", null, { form: "m2" }), part("disk4", "storage", null, { form: "m2" }))), "There are 3 M.2 drives and the board has 2 M.2 slots.", null],
  ["bays", "unknown", (value) => void (value.parts.push(part("disk3", "storage", null, { form: "2.5" }), part("disk4", "storage", null, { form: "2.5" }), part("disk5", "storage", null, { form: "2.5" }))), "There are 3 2.5-inch drives and the case has 2 2.5-inch bays; whether its 3.5-inch bays take them too isn't known.", "whether the case's 3.5-inch bays take 2.5-inch drives, in its manual"],
  ["display", "no", (value) => void (drop(value, "gpu1"), value.plugs = value.plugs.filter((/** @type {any} */ plug) => plug.kind !== "monitor")), "The CPU (cpu1) has no built-in graphics and there's no graphics card in a slot, so nothing would show on the monitor.", null],
  ["display", "no", (value) => void (value.plugs[0].to = "board1.video"), "The monitor is plugged into the board, but this CPU has no graphics, so the board's outputs show nothing: plug it into gpu1.", null],
  ["display", "unknown", (value) => void (value.plugs[0].to = "board1.video", facts(value, "cpu1").graphics = true), "The monitor is plugged into the board with a graphics card fitted: the CPU's graphics give a picture there only if the BIOS is set to start from them, so plug it into gpu1 unless you mean to.", "the board's BIOS setting for which graphics start first (MSI: Initiate Graphics Adapter set to IGD; ASUS: iGPU Multi-Monitor), in its manual"],
  ["display", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "gpu1").at = null), "The CPU (cpu1) has no built-in graphics and there's no graphics card in a slot, so nothing would show on the monitor. gpu1 isn't in a slot, so it gives no picture.", null],
  ["display", "fits", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "gpu1").at = null, facts(value, "cpu1").graphics = true, value.plugs[0].to = "board1.video"), "The CPU's built-in graphics give the picture through the board's video output. gpu1 isn't in a slot, so it gives no picture.", null],
  ["display", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "gpu1").at = null, facts(value, "cpu1").graphics = true), "The monitor is plugged into gpu1, which isn't in a slot, so nothing would show on it: fit gpu1 in a PCIe x16 slot, or plug the monitor into the board's video output.", null],
  ["display", "no", (value) => void (value.parts.find((/** @type {any} */ one) => one.id === "gpu1").at = null, facts(value, "cpu1").graphics = null), "The monitor is plugged into gpu1, which isn't in a slot, so nothing would show on it: fit gpu1 in a PCIe x16 slot.", null],
  ["display", "no", (value) => void (drop(value, "gpu1"), facts(value, "cpu1").graphics = true, facts(value, "board1").video = false), "The board (board1) has no video outputs and there's no graphics card in a slot, so nothing would show on the monitor.", null],
  ["display", "fits", (value) => void (drop(value, "gpu1"), facts(value, "cpu1").graphics = true), "The CPU's built-in graphics give the picture through the board's video output.", null],
  ["display", "unknown", (value) => void (drop(value, "gpu1"), facts(value, "cpu1").graphics = null), "Whether anything would show on the monitor can't be told yet.", "whether the CPU has built-in graphics, on its maker's spec page"],
  ["display", "unknown", (value) => void (drop(value, "gpu1"), drop(value, "board1"), value.plugs = [], value.parts.forEach((/** @type {any} */ one) => void (one.at = null)), facts(value, "cpu1").graphics = true), "The CPU has built-in graphics, but there's no board yet to give them a video output.", "whether the board you choose has a video output, on its maker's spec page"],
  ["display", "no", (value) => void (facts(value, "gpu1").outputs = 0), "The graphics card has no video outputs.", null],
  ["display", "unknown", (value) => void (value.plugs[0].to = "board1.video", facts(value, "cpu1").graphics = true, facts(value, "gpu1").outputs = 0), "The monitor is plugged into the board with a graphics card fitted: the CPU's graphics give a picture there only if the BIOS is set to start from them, and gpu1 has no video outputs to use instead.", "the board's BIOS setting for which graphics start first (MSI: Initiate Graphics Adapter set to IGD; ASUS: iGPU Multi-Monitor), in its manual"],
];

for (const [rule, result, change, say, lookUp] of cases) {
  test(`${rule}: ${result}, ${say.slice(0, 70)}`, () => {
    const value = good();
    change(value);
    const found = ruled(value, rule);
    assert.ok(found !== undefined, `no ${rule} check`);
    assert.deepEqual([found.result, found.say, found.lookUp], [result, say, lookUp]);
  });
}

test("every rule answers fits, no and can't tell somewhere in these tests", () => {
  for (const rule of checker.ruleIds) {
    const seen = new Set(cases.filter((one) => one[0] === rule).map((one) => one[1]));
    seen.add("fits");
    assert.deepEqual([...seen].sort(), ["fits", "no", "unknown"], rule);
  }
});

test("a missing fact is never a pass: with every fact unknown, no rule says fits", () => {
  const value = good();
  for (const one of value.parts) one.facts = model.nullFacts(one.kind);
  value.plugs = [];
  for (const one of value.parts) if (one.kind === "memory" || one.kind === "storage" || one.kind === "gpu") one.at = null;
  const checks = checker.checkBuild(read(value));
  assert.ok(checks.length >= 12);
  for (const one of checks) {
    assert.equal(one.result, "unknown", `${one.rule}: ${one.say}`);
    assert.ok(one.lookUp !== null && one.lookUp.length > 10, one.rule);
  }
});

test("the chipset table: every row has a source and its socket, no family is in two columns, and the famous traps are there", () => {
  for (const row of checker.chipsets) {
    assert.match(row.source, /^https:\/\/www\.(amd|intel)\.com\//, row.chipset);
    for (const more of row.also) assert.match(more, /^https:\/\//);
    const all = [...row.ready, ...row.untested, ...row.needsBios, ...row.boardOnly, ...row.notOn];
    assert.equal(new Set(all).size, all.length, row.chipset);
    for (const family of all) assert.ok(model.families.includes(family), `${row.chipset}: ${family}`);
    assert.ok(model.readBuild({ ...model.emptyBuild(), parts: [part("board1", "board", null, { chipset: row.chipset, socket: row.socket })] }).build !== undefined, row.chipset);
  }
  assert.equal(new Set(checker.chipsets.map((/** @type {any} */ row) => row.chipset)).size, checker.chipsets.length);
  /** @type {[string, string, string][]} */
  const traps = [
    ["B450", "Ryzen 5000", "needsBios"],
    ["X470", "Ryzen 5000", "needsBios"],
    ["B350", "Ryzen 5000", "boardOnly"],
    ["A520", "Ryzen 2000", "notOn"],
    ["B550", "Ryzen 1000", "notOn"],
    ["B650", "Ryzen 9000", "needsBios"],
    ["B850", "Ryzen 9000", "untested"],
    ["B650", "Ryzen 7000", "untested"],
    ["Z390", "Core 9th gen", "needsBios"],
    ["Z270", "Core 8th gen", "notOn"],
    ["H310", "Core 7th gen", "notOn"],
    ["B460", "Core 11th gen", "notOn"],
    ["Z490", "Core 11th gen", "needsBios"],
    ["B660", "Core 13th gen", "needsBios"],
    ["Z790", "Core 14th gen", "needsBios"],
    ["Z790", "Core Ultra 200S", "none"],
    ["Z890", "Core Ultra 200S Plus", "needsBios"],
    ["X570", "Ryzen 3000", "ready"],
    ["B450", "Ryzen 2000", "ready"],
    ["A320", "Ryzen 2000 with Radeon", "needsBios"],
    ["B350", "Ryzen 2000 with Radeon", "needsBios"],
    ["X370", "Ryzen 2000 with Radeon", "needsBios"],
    ["X370", "Ryzen 2000", "needsBios"],
    ["A320", "Ryzen 1000", "needsBios"],
    ["A320", "Athlon with Radeon", "needsBios"],
    ["X470", "Athlon with Radeon", "needsBios"],
    ["X470", "Ryzen 2000 with Radeon", "ready"],
    ["X570", "Ryzen 4000", "needsBios"],
    ["B450", "Ryzen 4000", "needsBios"],
    ["B550", "Ryzen 4000", "untested"],
    ["A520", "Ryzen 4000", "untested"],
    ["B550", "Ryzen 3000", "untested"],
    ["W580", "Comet Lake Pentium or Celeron", "notOn"],
    ["W480", "Comet Lake Pentium or Celeron", "notOn"],
    ["Q570", "Comet Lake Pentium or Celeron", "untested"],
    ["Z270", "Core 7th gen", "ready"],
    ["B760", "Core 12th gen", "untested"],
    ["B660", "Core 12th gen", "untested"],
    ["B550", "EPYC 4004", "none"],
  ];
  for (const [chipset, family, support] of traps) assert.equal(checker.supportOf(chipset, family).support, support, `${chipset} ${family}`);
});

/** @type {Record<string, { kind: string; source: string; facts: Record<string, unknown> }>} */
const known = {
  "i3-12100": { kind: "cpu", source: "https://www.intel.com/content/www/us/en/products/sku/134584/intel-core-i312100-processor-12m-cache-up-to-4-30-ghz/specifications.html", facts: { socket: "LGA1700", family: "Core 12th gen", cores: 4, threads: 8, watts: 89, graphics: true, memory: ["DDR4", "DDR5"], maxMemoryGb: 128 } },
  "i5-14400F": { kind: "cpu", source: "https://www.intel.com/content/www/us/en/products/sku/236777/intel-core-i5-processor-14400f-20m-cache-up-to-4-70-ghz/specifications.html", facts: { socket: "LGA1700", family: "Core 14th gen", watts: 148, graphics: false, memory: ["DDR4", "DDR5"], maxMemoryGb: 192 } },
  "i5-11400": { kind: "cpu", source: "https://www.asrock.com/support/cpu.asp?s=1200&u=1229", facts: { socket: "LGA1200", family: "Core 11th gen" } },
  "i5-9400F": { kind: "cpu", source: "https://www.asrock.com/support/cpu.asp?s=1151&u=1130", facts: { socket: "LGA1151", family: "Core 9th gen" } },
  "Ryzen 5 7600": { kind: "cpu", source: "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html", facts: { socket: "AM5", family: "Ryzen 7000", watts: 65, graphics: true, memory: ["DDR5"], maxMemoryGb: 128, cooler: true } },
  "Ryzen 5 9600X": { kind: "cpu", source: "https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html", facts: { socket: "AM5", family: "Ryzen 9000", watts: 65, graphics: true, memory: ["DDR5"], maxMemoryGb: 256, cooler: false } },
  "Ryzen 5 5600X": { kind: "cpu", source: "https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html", facts: { socket: "AM4", family: "Ryzen 5000", watts: 65, graphics: false, memory: ["DDR4"], cooler: true } },
  "Ryzen 5 5600": { kind: "cpu", source: "https://www.asrock.com/support/cpu.asp?s=AM4&u=695", facts: { socket: "AM4", family: "Ryzen 5000" } },
  "Ryzen 5 2600": { kind: "cpu", source: "https://www.asrock.com/support/cpu.asp?s=AM4&u=572", facts: { socket: "AM4", family: "Ryzen 2000" } },
  "Ryzen 5 3400G": { kind: "cpu", source: "https://www.asrock.com/support/cpu.asp?s=AM4&u=620", facts: { socket: "AM4", family: "Ryzen 3000 with Radeon", graphics: true } },
  "B760M Pro RS/D4": { kind: "board", source: "https://www.asrock.com/mb/Intel/B760M%20Pro%20RSD4/index.asp#Specification", facts: { socket: "LGA1700", chipset: "B760", size: "Micro ATX", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, m2: [{ id: "m2-1", sizes: "2242/2260/2280", pcie: true, sata: null, turnsOff: null }, { id: "m2-2", sizes: "2280", pcie: true, sata: null, turnsOff: null }], sata: 4, cpuPower: ["8-pin"], video: true, cpuFan: 2, caseFans: 4 } },
  "B650M Pro RS": { kind: "board", source: "https://www.asrock.com/mb/AMD/B650M%20Pro%20RS/index.asp#Specification", facts: { socket: "AM5", chipset: "B650", size: "Micro ATX", memory: "DDR5", memorySlots: 4, maxMemoryGb: 256, m2: [{ id: "m2-1", sizes: "2260/2280", pcie: true, sata: null, turnsOff: null }, { id: "m2-2", sizes: "2260/2280", pcie: true, sata: null, turnsOff: null }, { id: "m2-3", sizes: "2260/2280", pcie: true, sata: null, turnsOff: null }], sata: 4, cpuPower: ["8-pin"], video: true, cpuFan: 2, caseFans: 3 } },
  "B550M Pro4": { kind: "board", source: "https://download.asrock.com/Manual/B550M%20Pro4.pdf", facts: { socket: "AM4", chipset: "B550", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, m2: [{ id: "m2-1", sizes: null, pcie: true, sata: null, turnsOff: [] }, { id: "m2-2", sizes: null, pcie: null, sata: null, turnsOff: ["sata-5", "sata-6"] }], sata: 6, cpuPower: ["8-pin"] } },
  "B450M Pro4": { kind: "board", source: "https://www.asrock.com/support/cpu.asp?s=AM4&u=695", facts: { socket: "AM4", chipset: "B450" } },
  "B660M Pro RS": { kind: "board", source: "https://www.asrock.com/support/cpu.asp?s=1700&u=1394", facts: { socket: "LGA1700", chipset: "B660" } },
  "Z370 Pro4": { kind: "board", source: "https://www.asrock.com/support/cpu.asp?s=1151&u=1130", facts: { socket: "LGA1151", chipset: "Z370" } },
  "an H410 board": { kind: "board", source: "https://www.intel.com/content/www/us/en/support/articles/000058324/processors/intel-core-processors.html", facts: { socket: "LGA1200", chipset: "H410" } },
  "A520M-HDV": { kind: "board", source: "https://download.asrock.com/Manual/A520M-HDV.pdf", facts: { socket: "AM4", chipset: "A520", memory: "DDR4", memorySlots: 2, maxMemoryGb: 64, cpuPower: ["4-pin"], caseFans: 2 } },
  "B450 GAMING PLUS MAX": { kind: "board", source: "https://download-2.msi.com/archive/mnu_exe/mb/B450GAMINGPLUSMAX.pdf", facts: { socket: "AM4", chipset: "B450", memory: "DDR4", memorySlots: 4, maxMemoryGb: 64, m2: [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }], sata: 6, cpuPower: ["8-pin"] } },
  "B550M DS3H": { kind: "board", source: "https://download.gigabyte.com/FileList/Manual/mb_manual_b550m-ds3h_e_1503.pdf", facts: { socket: "AM4", chipset: "B550", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, sata: 4, cpuPower: ["8-pin"] } },
  "TUF GAMING B550-PLUS": { kind: "board", source: "https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b550-plus/techspec/", facts: { socket: "AM4", chipset: "B550", size: "ATX", m2: [{ id: "m2-1", sizes: null, pcie: true, sata: null, turnsOff: [] }, { id: "m2-2", sizes: null, pcie: null, sata: null, turnsOff: ["sata-5", "sata-6"] }], sata: 6 } },
  "MAG B550 TOMAHAWK": { kind: "board", source: "https://www.msi.com/Motherboard/MAG-B550-TOMAHAWK/Specification", facts: { socket: "AM4", chipset: "B550", size: "ATX", video: true } },
  "KF432C16BBK2/32": { kind: "memory", source: "https://www.kingston.com/dataSheets/KF432C16BBK2_32.pdf", facts: { type: "DDR4", sticks: 2, gbEach: 16, mhz: 3200, laptop: false } },
  "KF432C16BB2AK4/128": { kind: "memory", source: "https://www.kingston.com/datasheets/KF432C16BB2AK4_128.pdf", facts: { type: "DDR4", sticks: 4, gbEach: 32 } },
  "KF552C40BBK2-32": { kind: "memory", source: "https://www.kingston.com/datasheets/KF552C40BBK2-32.pdf", facts: { type: "DDR5", sticks: 2, gbEach: 16, mhz: 5200, laptop: false } },
  "NH-U9S": { kind: "cooler", source: "https://www.noctua.at/en/products/nh-u9s/specifications", facts: { sockets: ["AM4", "AM5", "LGA1700"], heightMm: 125, liquid: false } },
  "NH-U12S redux": { kind: "cooler", source: "https://www.noctua.at/en/products/nh-u12s-redux/specifications", facts: { sockets: ["AM4", "AM5", "LGA1700", "LGA1851", "LGA1200", "LGA1151"], heightMm: 158, liquid: false } },
  "NH-D15 G2": { kind: "cooler", source: "https://www.noctua.at/en/products/nh-d15-g2/specifications", facts: { heightMm: 168, liquid: false } },
  "NH-L9a-AM5": { kind: "cooler", source: "https://www.noctua.at/en/products/nh-l9a-am5/specifications", facts: { sockets: ["AM5"], heightMm: 37, liquid: false } },
  "NH-L9i-17xx": { kind: "cooler", source: "https://www.noctua.at/en/products/nh-l9i-17xx/specifications", facts: { sockets: ["LGA1700", "LGA1851"], heightMm: 37, liquid: false } },
  "DUAL RTX 4060 V2": { kind: "gpu", source: "https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rtx4060-o8g-v2/techspec/", facts: { lengthMm: 202.2, slots: 2, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 4 } },
  "ROG STRIX RTX 4090 OC": { kind: "gpu", source: "https://rog.asus.com/graphics-cards/graphics-cards/rog-strix/rog-strix-rtx4090-o24g-gaming-model/spec/", facts: { lengthMm: 357.6, slots: 3.5, power: { six: 0, eight: 0, hpwr: 1 } } },
  "ROG Astral RTX 5080": { kind: "gpu", source: "https://rog.asus.com/graphics-cards/graphics-cards/rog-astral/rog-astral-rtx5080-o16g-gaming/spec/", facts: { lengthMm: 357.6, slots: 3.8, power: { six: 0, eight: 0, hpwr: 1 } } },
  "990 PRO 1 TB": { kind: "storage", source: "https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_NVMe_SSD_990_PRO_Datasheet_Rev.1.0_10129514072296.pdf", facts: { type: "ssd", form: "m2", m2Size: "2280", nvme: true, gb: 1000 } },
  "IronWolf 4 TB": { kind: "storage", source: "https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/ironwolf-12tb/ironwolf-DS1904-22-2404US-en_US.pdf", facts: { type: "hdd", form: "3.5", gb: 4000 } },
  CX550: { kind: "psu", source: "https://www.corsair.com/us/en/p/psu/cp-9020277-na/cx-series-cx550-550-watt-80-plus-bronze-atx-power-supply-cp-9020277-na", facts: { watts: 550, form: "ATX", lengthMm: 125, eps: 1, pcie: 2, hpwr: 0, sata: 3 } },
  CV550: { kind: "psu", source: "https://www.corsair.com/us/en/p/psu/cp-9020210-na/cv-series-cv550-550-watt-80-plus-bronze-certified-psu-cp-9020210-na", facts: { watts: 550, form: "ATX", lengthMm: 125, eps: 1, pcie: 2, hpwr: 0, sata: 7, modular: "no" } },
  SF750: { kind: "psu", source: "https://www.corsair.com/us/en/p/psu/cp-9020186-na/sf-series-sf750-750-watt-80-plus-platinum-certified-high-performance-sfx-psu-cp-9020186-na", facts: { watts: 750, form: "SFX", lengthMm: 125, eps: 2, pcie: 4, sata: 8 } },
  North: { kind: "case", source: "https://www.fractal-design.com/products/cases/north/north/chalk-white/", facts: { boards: ["ATX", "Micro ATX", "Mini-ITX"], gpuMm: 355, coolerMm: 145, psuMm: 255, psuForms: ["ATX"], bays35: 2, bays25: 2, slots: 7 } },
  "H5 Flow": { kind: "case", source: "https://nzxt.com/product/h5-flow", facts: { boards: ["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], gpuMm: 410, coolerMm: 170, psuMm: 200, psuForms: ["ATX"], bays35: 1, bays25: 2, slots: 7 } },
  "Node 804": { kind: "case", source: "https://www.fractal-design.com/products/cases/node/node-804/black/", facts: { boards: ["Micro ATX", "Mini-ITX"], gpuMm: 320, coolerMm: 160, psuMm: 260, psuForms: ["ATX"], bays35: 8, bays25: 2, slots: 5 } },
  Terra: { kind: "case", source: "https://www.fractal-design.com/products/cases/terra/terra/jade/", facts: { boards: ["Mini-ITX"], gpuMm: 322, coolerMm: 48, psuMm: 130, psuForms: ["SFX", "SFX-L"], bays25: 2, slots: 2 } },
};

/**
 * @param {[string, string | null][]} list
 * @param {any[]} plugs
 * @returns {any}
 */
function made(list, plugs = []) {
  /** @type {Record<string, number>} */
  const counts = {};
  const parts = list.map(([name, at]) => {
    const one = known[name];
    assert.ok(one !== undefined, name);
    assert.match(one.source, /^https:\/\//);
    const prefix = model.prefixes[/** @type {import("./src/pc/model.js").Kind} */ (one.kind)];
    counts[prefix] = (counts[prefix] ?? 0) + 1;
    return { ...part(`${prefix}${counts[prefix]}`, one.kind, at, one.facts), name: name.replace(/[^A-Za-z0-9 .,:+&()'/_-]/g, " ").trim() };
  });
  return { v: 1, parts, plugs, standoffs: true, budget: null };
}

/**
 * @param {any} value
 */
function answers(value) {
  return Object.fromEntries(checker.checkBuild(read(value)).map((/** @type {Check} */ one) => [one.rule, one.result]));
}

/**
 * @param {Record<string, string>} found
 * @param {Record<string, string>} unknown
 */
function allFitBut(found, unknown) {
  for (const [rule, result] of Object.entries(found)) assert.equal(result, unknown[rule] ?? "fits", `${rule} was ${result}`);
  for (const rule of Object.keys(unknown)) assert.ok(rule in found, `${rule} was checked`);
}

test("the research's good build 1, a DDR4 coding PC: nothing says no; only the BIOS can't be told, as the board maker's page doesn't give it for this CPU", () => {
  const value = made([["H5 Flow", null], ["B760M Pro RS/D4", "tray"], ["i3-12100", "socket"], ["NH-U9S", "cooler"], ["KF432C16BBK2/32", "dimm-a2"], ["990 PRO 1 TB", "m2-1"], ["CX550", "psu-bay"]], [{ id: "c1", kind: "monitor", from: "monitor", to: "board1.video" }]);
  allFitBut(answers(value), { bios: "unknown" });
  const power = checker.checkBuild(read(value)).find((/** @type {Check} */ one) => one.rule === "power");
  assert.equal(power?.say, "The parts draw about 239 W at most of the power supply's 550 W, leaving 57% spare.");
});

test("the research's good build 2, a NAS: four 3.5-inch drives in the Node 804's bays; what the M.2 slot shares isn't on the board maker's page, so that can't be told", () => {
  const drives = [1, 2, 3, 4].map((n) => /** @type {[string, string]} */ (["IronWolf 4 TB", `bay35-${n}`]));
  const plugs = [1, 2, 3, 4].flatMap((n) => [{ id: `c${n}`, kind: "sata-data", from: `disk${n + 1}`, to: `board1.sata-${n}` }, { id: `c${n + 4}`, kind: "sata-power", from: "psu1", to: `disk${n + 1}.power` }]);
  const value = made([["Node 804", null], ["B760M Pro RS/D4", "tray"], ["i3-12100", "socket"], ["NH-U9S", "cooler"], ["KF432C16BBK2/32", "dimm-a2"], ["990 PRO 1 TB", "m2-1"], ...drives, ["CV550", "psu-bay"]], [...plugs, { id: "c9", kind: "monitor", from: "monitor", to: "board1.video" }]);
  allFitBut(answers(value), { bios: "unknown", "m2-sata": "unknown" });
  assert.equal(model.applyOps(read(value), [{ op: "add", kind: "storage", facts: known["IronWolf 4 TB"].facts, at: "bay35-5" }, { op: "plug", kind: "sata-data", from: "disk6", to: "board1.sata-5" }]).problem, "Plug c10 goes to board1.sata-5, which this build doesn't have.", "a fifth drive has no SATA port on this board");
});

test("the research's good build 3, a graphics card PC: nothing says no; the card's power isn't on its maker's page, whether an M.2 slot shares the card's slot isn't on the board's, and ASRock lists a BIOS for the 7600 on B650 boards, so those three can't be told", () => {
  const value = made([["North", null], ["B650M Pro RS", "tray"], ["Ryzen 5 7600", "socket"], ["NH-U9S", "cooler"], ["KF552C40BBK2-32", "dimm-a2"], ["990 PRO 1 TB", "m2-1"], ["DUAL RTX 4060 V2", "pcie-1"], ["CX550", "psu-bay"]], [{ id: "c1", kind: "monitor", from: "monitor", to: "gpu1.video" }, { id: "c2", kind: "pcie", from: "psu1", to: "gpu1.power-1" }]);
  allFitBut(answers(value), { power: "unknown", "m2-sata": "unknown", bios: "unknown" });
});

/** @type {[string, string, [string, string | null][], string, any[]?][]} */
const bad = [
  ["socket", "a Ryzen 5 7600 on a B550M Pro4", [["B550M Pro4", null], ["Ryzen 5 7600", null]], "no"],
  ["chipset", "a Ryzen 5 2600 on a B550M Pro4", [["B550M Pro4", null], ["Ryzen 5 2600", null]], "no"],
  ["chipset", "a Core i5-11400 on an H410 board", [["an H410 board", null], ["i5-11400", null]], "no"],
  ["chipset", "a Ryzen 5 3400G on a B550 board, which AMD says no to and some makers list", [["B550M Pro4", null], ["Ryzen 5 3400G", null]], "unknown"],
  ["bios", "a Ryzen 5 5600 on a B450M Pro4 (from BIOS P5.30)", [["B450M Pro4", null], ["Ryzen 5 5600", null]], "unknown"],
  ["bios", "a Core i5-14400F on a B660M Pro RS (from BIOS 12.03)", [["B660M Pro RS", null], ["i5-14400F", null]], "unknown"],
  ["bios", "a Ryzen 5 9600X on a B650M Pro RS (from BIOS 3.01)", [["B650M Pro RS", null], ["Ryzen 5 9600X", null]], "unknown"],
  ["bios", "a Core i5-9400F on a Z370 Pro4 (from P3.30)", [["Z370 Pro4", null], ["i5-9400F", null]], "unknown"],
  ["memory-type", "DDR4 sticks on a DDR5 board", [["B650M Pro RS", null], ["KF432C16BBK2/32", null]], "no"],
  ["memory-size", "128 GB on a board that runs 64 GB", [["B450 GAMING PLUS MAX", null], ["KF432C16BB2AK4/128", null]], "no"],
  ["memory-sticks", "four sticks on a two-slot board", [["A520M-HDV", null], ["KF432C16BB2AK4/128", null]], "no"],
  ["cooler-socket", "an AM5-only cooler on an AM4 CPU", [["Ryzen 5 5600X", null], ["NH-L9a-AM5", null]], "no"],
  ["cooler-socket", "an LGA1700 cooler on an AM5 CPU", [["Ryzen 5 7600", null], ["NH-L9i-17xx", null]], "no"],
  ["cooler-height", "a 158 mm cooler in a 145 mm case", [["North", null], ["NH-U12S redux", null]], "no"],
  ["cooler-height", "a 168 mm cooler in a 160 mm case", [["Node 804", null], ["NH-D15 G2", null]], "no"],
  ["cooler-height", "a 158 mm cooler in a 160 mm case: tight", [["Node 804", null], ["NH-U12S redux", null]], "fits"],
  ["gpu-length", "a 357.6 mm card in a 355 mm case", [["North", null], ["ROG STRIX RTX 4090 OC", null]], "no"],
  ["gpu-length", "a 357.6 mm card in a 320 mm case", [["Node 804", null], ["ROG Astral RTX 5080", null]], "no"],
  ["gpu-thickness", "a 3.8-slot card in a 2-slot case", [["Terra", null], ["ROG Astral RTX 5080", null]], "no"],
  ["board-size", "an ATX board in a Micro ATX case", [["Node 804", null], ["MAG B550 TOMAHAWK", null]], "no"],
  ["board-size", "a Micro ATX board in a Mini-ITX case", [["Terra", null], ["B650M Pro RS", null]], "no"],
  ["psu-size", "an ATX supply in an SFX case", [["Terra", null], ["CV550", null]], "no"],
  ["psu-size", "an SFX supply with its bracket in an ATX case", [["North", null], ["SF750", null]], "fits"],
  ["power", "an RTX 5080 on 550 W: its maker gives a recommended supply, not its power, so the studio can't tell", [["ROG Astral RTX 5080", null], ["CX550", null]], "unknown"],
  ["power-plugs", "six SATA drives on a supply with three SATA plugs", [["CX550", null], ...Array.from({ length: 6 }, () => /** @type {[string, null]} */ (["IronWolf 4 TB", null]))], "no"],
  ["power-plugs", "a 16-pin card on a supply without one: only with the card's adapter", [["CX550", null], ["ROG Astral RTX 5080", null]], "unknown"],
  ["m2-sata", "TUF GAMING B550-PLUS: M.2_2 in use and drives on SATA 5 and 6", [["TUF GAMING B550-PLUS", null], ["990 PRO 1 TB", "m2-2"], ["IronWolf 4 TB", null], ["IronWolf 4 TB", null]], "no", [{ id: "c1", kind: "sata-data", from: "disk2", to: "board1.sata-5" }, { id: "c2", kind: "sata-data", from: "disk3", to: "board1.sata-6" }]],
  ["m2-sata", "B550M Pro4: M2_2 in use and a drive on SATA 5", [["B550M Pro4", null], ["990 PRO 1 TB", "m2-2"], ["IronWolf 4 TB", null]], "no", [{ id: "c1", kind: "sata-data", from: "disk2", to: "board1.sata-5" }]],
  ["m2-sata", "B450 GAMING PLUS MAX: M2_1 in use and a drive on SATA 6", [["B450 GAMING PLUS MAX", null], ["990 PRO 1 TB", "m2-1"], ["IronWolf 4 TB", null]], "no", [{ id: "c1", kind: "sata-data", from: "disk2", to: "board1.sata-6" }]],
  ["bays", "six 3.5-inch drives in a case with one bay", [["H5 Flow", null], ...Array.from({ length: 6 }, () => /** @type {[string, null]} */ (["IronWolf 4 TB", null]))], "no"],
  ["bays", "six 3.5-inch drives in a case with two", [["North", null], ...Array.from({ length: 6 }, () => /** @type {[string, null]} */ (["IronWolf 4 TB", null]))], "no"],
  ["display", "an F CPU with no card, the monitor in the board", [["B760M Pro RS/D4", null], ["i5-14400F", null]], "no", [{ id: "c1", kind: "monitor", from: "monitor", to: "board1.video" }]],
  ["display", "a Ryzen 5 5600X with no card", [["MAG B550 TOMAHAWK", null], ["Ryzen 5 5600X", null]], "no"],
];

for (const [rule, why, list, result, plugs] of bad) {
  test(`the research's known builds, ${rule}: ${why} is ${result}`, () => {
    const found = checker.checkBuild(read(made(list, plugs ?? []))).find((/** @type {Check} */ one) => one.rule === rule);
    assert.ok(found !== undefined, `no ${rule} check`);
    assert.equal(found.result, result, found.say);
  });
}

test("memory-slots on the research's Gigabyte B550M DS3H: two sticks in A1 and A2 run in one channel; in A2 and B2 they fit", () => {
  const single = made([["B550M DS3H", null]]);
  single.parts.push(part("mem1", "memory", "dimm-a1", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }), part("mem2", "memory", "dimm-a2", { type: "DDR4", sticks: 1, gbEach: 16, laptop: false }));
  assert.equal(answers(single)["memory-slots"], "no");
  single.parts[1].at = "dimm-b2";
  assert.equal(answers(single)["memory-slots"], "fits");
});

test("the BIOS rule says fits only for a pairing every board on ASRock's list runs with any BIOS, and can't tell wherever a list gives a version or only AMD's or Intel's tick is known", () => {
  /** @param {string} chipset @param {string} family @param {string} socket */
  const bios = (chipset, family, socket) => {
    const value = good();
    Object.assign(facts(value, "board1"), { chipset, socket });
    Object.assign(facts(value, "cpu1"), { family, socket });
    facts(value, "cool1").sockets = [socket];
    return /** @type {Check} */ (ruled(value, "bios"));
  };
  for (const [chipset, family] of [["A320", "Ryzen 2000 with Radeon"], ["B350", "Ryzen 2000 with Radeon"], ["X370", "Ryzen 2000 with Radeon"], ["A320", "Athlon with Radeon"], ["X470", "Athlon with Radeon"], ["X570", "Ryzen 4000"], ["B550", "Ryzen 4000"], ["A520", "Ryzen 4000"], ["B550", "Ryzen 3000"]]) {
    const one = bios(chipset, family, "AM4");
    assert.equal(one.result, "unknown", `${chipset} ${family}: ${one.say}`);
    assert.doesNotMatch(one.say, /No .* board is listed/);
  }
  assert.equal(bios("X570", "Ryzen 4000", "AM4").say, "Some X570 boards need a BIOS update before Ryzen 4000 CPUs will start: ASRock's CPU support list gives a first BIOS for them.");
  for (const [chipset, family, socket] of [["B650", "Ryzen 7000", "AM5"], ["B850", "Ryzen 9000", "AM5"], ["B760", "Core 12th gen", "LGA1700"], ["B660", "Core 12th gen", "LGA1700"], ["B860", "Core Ultra 200S", "LGA1851"], ["H310", "Core 8th gen", "LGA1151"], ["B460", "Core 10th gen", "LGA1200"]]) assert.equal(bios(chipset, family, socket).result, "unknown", `${chipset} ${family}`);
  for (const [chipset, family, socket] of [["X570", "Ryzen 3000", "AM4"], ["X570", "Ryzen 2000", "AM4"], ["B450", "Ryzen 2000", "AM4"], ["X470", "Ryzen 1000", "AM4"], ["Z270", "Core 7th gen", "LGA1151"]]) {
    const one = bios(chipset, family, socket);
    assert.equal(one.result, "fits", `${chipset} ${family}`);
    assert.equal(one.say, `Every ${chipset} board on ASRock's CPU support list runs ${family} CPUs with any BIOS.`);
  }
  for (const url of ["u=565", "u=568", "u=622", "u=642", "u=607", "u=620"]) assert.ok(checker.ruleSources.bios.some((/** @type {string} */ one) => one.endsWith(url)), url);
});

test("W480 and W580 boards don't run Comet Lake Pentium or Celeron CPUs, as Intel says", () => {
  const value = good();
  Object.assign(facts(value, "board1"), { chipset: "W580", socket: "LGA1200" });
  Object.assign(facts(value, "cpu1"), { family: "Comet Lake Pentium or Celeron", socket: "LGA1200" });
  facts(value, "cool1").sockets = ["LGA1200"];
  assert.equal(ruled(value, "chipset")?.say, "The W580 chipset doesn't run Comet Lake Pentium or Celeron CPUs, even though the socket may match.");
  facts(value, "board1").chipset = "W480";
  assert.equal(ruled(value, "chipset")?.result, "no");
  assert.equal(ruled(value, "bios"), undefined);
  facts(value, "board1").chipset = "Q570";
  assert.equal(ruled(value, "chipset")?.result, "fits");
});

test("the power rule counts a CPU's most power, so an i9-14900K's 253 W turbo with a 320 W card leaves too little of 750 W, and an unknown CPU figure can't be told", () => {
  const value = good();
  Object.assign(facts(value, "cpu1"), { watts: 253 });
  facts(value, "gpu1").watts = 320;
  facts(value, "psu1").watts = 750;
  const power = /** @type {Check} */ (ruled(value, "power"));
  assert.equal(power.result, "no", power.say);
  assert.match(power.say, /about 733 W at most/);
  facts(value, "cpu1").watts = null;
  const unsure = /** @type {Check} */ (ruled(value, "power"));
  assert.equal(unsure.result, "unknown");
  assert.match(unsure.lookUp ?? "", /a CPU's turbo power or PPT/);
});
