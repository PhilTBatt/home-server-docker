// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { cleanName, familyOf, fileText, m2Sizes, partOf, slim, socketOf } from "./pc/opendb/slim.mjs";

/**
 * @typedef {import("./src/pc/model.js").Kind} Kind
 * @typedef {{ id: string, name: string, facts: Record<string, any>, year: number | null, checked: boolean }} Item
 */

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./pc/opendb/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { readCatalogue, catalogueUrl } = await bundled("./src/pc/catalogue.ts");
const { readBuild, prefixes } = await bundled("./src/pc/model.ts");

/** @type {Kind[]} */
const kinds = ["cpu", "cooler", "board", "memory", "gpu", "storage", "psu", "case", "fan"];
const sockets = ["AM4", "AM5", "LGA1151", "LGA1200", "LGA1700", "LGA1851"];
const gzipMost = 150_000;
/** @type {Readonly<Record<string, number>>} */
const rawMost = { cpu: 60_000, cooler: 380_000, board: 600_000, memory: 470_000, gpu: 510_000, storage: 460_000, psu: 490_000, case: 630_000, fan: 370_000 };

/** @param {string} name */
function read(name) {
  return readFileSync(new URL(name, folder));
}

/** @param {string} kind @returns {any} */
function raw(kind) {
  return JSON.parse(read(`${kind}.json`).toString("utf8"));
}

/** @type {Map<string, Item[]>} */
const loaded = new Map();

/** @param {Kind} kind @returns {Item[]} */
function items(kind) {
  const known = loaded.get(kind);
  if (known) return known;
  const result = readCatalogue(raw(kind), kind);
  assert.ok("catalogue" in result, `${kind}.json: ${result.problem}`);
  loaded.set(kind, result.catalogue.parts);
  return result.catalogue.parts;
}

const notice = read("NOTICE.md").toString("utf8");

test("the opendb folder holds the nine part files, the licence, the notice and the script, and nothing else", () => {
  const expected = [...kinds.map((kind) => `${kind}.json`), "LICENCE.txt", "NOTICE.md", "slim.mjs"].sort();
  assert.deepEqual(readdirSync(folder).sort(), expected);
  assert.equal(catalogueUrl("cpu"), "/pc/opendb/cpu.json");
});

test("the licence is the CC BY-NC-SA 4.0 text as the dataset ships it", () => {
  const licence = read("LICENCE.txt").toString("utf8");
  assert.ok(licence.startsWith("Attribution-NonCommercial-ShareAlike 4.0 International"), "LICENCE.txt doesn't start with the licence's title");
  assert.match(licence, /Section 3 -- License Conditions\./);
  assert.ok(licence.length > 15_000, "LICENCE.txt looks cut short");
});

test("the notice credits BuildCores, names the source commit, says what changed and shares it under the same licence", () => {
  assert.match(notice, /BuildCores OpenDB \(https:\/\/github\.com\/buildcores\/buildcores-open-db\)/);
  assert.match(notice, /contributors/);
  assert.match(notice, /same licence, CC BY-NC-SA 4\.0/);
  assert.match(notice, /commit [0-9a-f]{40} of https:\/\/github\.com\/buildcores\/buildcores-open-db, taken on \d{4}-\d{2}-\d{2}\./);
  for (const heading of ["## What changed", "## What was dropped"]) assert.ok(notice.includes(heading), heading);
  for (const rule of ["board `sata`", "board `pcieX16`", "board `cpuPower`", "board `m2`", "`bays35`", "connector list was never filled in", "card rated over 75 W"]) assert.ok(notice.includes(rule), `NOTICE.md doesn't give the rule for ${rule}`);
});

for (const kind of kinds) {
  test(`${kind}.json reads through the catalogue loader, sorted by name, with sockets the studio covers`, () => {
    const parts = items(kind);
    assert.ok(parts.length > 0);
    for (let at = 1; at < parts.length; at += 1) {
      const [a, b] = [parts[at - 1], parts[at]];
      assert.ok(a.name < b.name || (a.name === b.name && a.id < b.id), `${kind}.json is out of order at ${b.id}`);
    }
    for (const part of parts) {
      if ("socket" in part.facts) assert.ok(sockets.includes(part.facts.socket), `${part.id} has socket ${part.facts.socket}`);
      if ("sockets" in part.facts) assert.ok(part.facts.sockets === null || part.facts.sockets.every((/** @type {string} */ one) => sockets.includes(one)), `${part.id} has sockets ${part.facts.sockets}`);
    }
  });

  test(`${kind}.json is exactly what the script writes from what the loader reads back`, () => {
    assert.equal(read(`${kind}.json`).toString("utf8"), fileText(kind, items(kind)));
  });

  test(`every part in ${kind}.json can go into a build as it is`, () => {
    for (const part of items(kind)) {
      const one = { id: `${prefixes[kind]}1`, kind, name: part.name, ref: part.id, guess: false, have: "need", paid: null, at: null, facts: part.facts };
      const result = readBuild({ v: 1, parts: [one], plugs: [], standoffs: false, budget: null });
      assert.ok("build" in result, `${part.id} (${part.name}): ${result.problem}`);
    }
  });

  test(`${kind}.json stays within its size limits`, () => {
    const bytes = read(`${kind}.json`);
    assert.ok(bytes.length <= rawMost[kind], `${kind}.json is ${bytes.length} bytes, over ${rawMost[kind]}`);
    assert.ok(gzipSync(bytes, { level: 9 }).length <= gzipMost, `${kind}.json is over ${gzipMost} bytes gzipped`);
  });

  test(`the notice names ${kind}.json with its count`, () => {
    const count = items(kind).length;
    assert.match(notice, new RegExp(`^\\| ${kind}\\.json \\| ${count} \\|`, "m"), `NOTICE.md doesn't give ${kind}.json ${count} parts`);
    assert.match(notice, new RegExp(`^\\| ${kind}\\.json \\| \\d+ \\| ${count} \\|`, "m"), `NOTICE.md's dropped table doesn't keep ${count} for ${kind}.json`);
  });
}

test("the loader expands a row into the contract's facts", () => {
  const board = { v: 1, kind: "board", fields: raw("board").fields, parts: [["00000000-0000-4000-8000-000000000001", "Board One", 2024, 1, "AM4", "B550", "ATX", "DDR4", 4, 128, [["2242/2260/2280", 1, null], ["2280", 0, 1, ["sata-3"]]], 6, 1, ["8-pin"], 1, 1, 3, null]] };
  const result = readCatalogue(board, "board");
  assert.ok("catalogue" in result, result.problem);
  assert.deepEqual(result.catalogue.parts[0], {
    id: "00000000-0000-4000-8000-000000000001", name: "Board One", year: 2024, checked: true,
    facts: { socket: "AM4", chipset: "B550", size: "ATX", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128, m2: [{ id: "m2-1", sizes: "2242/2260/2280", pcie: true, sata: null, turnsOff: null }, { id: "m2-2", sizes: "2280", pcie: false, sata: true, turnsOff: ["sata-3"] }], sata: 6, pcieX16: 1, cpuPower: ["8-pin"], video: true, cpuFan: 1, caseFans: 3, biosForCpu: null },
  });
  const gpu = readCatalogue({ v: 1, kind: "gpu", fields: raw("gpu").fields, parts: [["00000000-0000-4000-8000-000000000002", "Card", null, 0, 300, 2.5, 220, 0, 2, 0, 4], ["00000000-0000-4000-8000-000000000003", "Card Two", null, 0, null, null, null, null, null, null, null]] }, "gpu");
  assert.ok("catalogue" in gpu, gpu.problem);
  assert.deepEqual(gpu.catalogue.parts.map((/** @type {Item} */ part) => part.facts.power), [{ six: 0, eight: 2, hpwr: 0 }, null]);
});

test("the loader refuses a wrong file whole, with one plain sentence", () => {
  const good = raw("fan");
  const row = good.parts[0];
  /** @type {[string, any][]} */
  const wrong = [
    ["not an object", []],
    ["another version", { ...good, v: 2 }],
    ["another kind", { ...good, kind: "cpu" }],
    ["an extra key", { ...good, extra: 1 }],
    ["fields out of order", { ...good, fields: [...good.fields].reverse() }],
    ["a short row", { ...good, parts: [row.slice(0, -1)] }],
    ["a repeated id", { ...good, parts: [row, row] }],
    ["true instead of 1", { ...good, parts: [[...row.slice(0, 5), true, row[6]]] }],
    ["a size out of range", { ...good, parts: [[row[0], row[1], row[2], row[3], 360, row[5], row[6]]] }],
    ["a name the build can't take", { ...good, parts: [[row[0], "Fan™ 120", ...row.slice(2)]] }],
    ["checked as null", { ...good, parts: [[row[0], row[1], row[2], null, ...row.slice(4)]] }],
  ];
  for (const [why, value] of wrong) {
    const result = readCatalogue(value, "fan");
    assert.ok("problem" in result, `${why} was read`);
    assert.match(result.problem, /^[A-Z].*\.$/, `${why}: ${result.problem}`);
  }
  const gpu = raw("gpu");
  const mixed = readCatalogue({ ...gpu, parts: [[...gpu.parts[0].slice(0, 7), null, 1, ...gpu.parts[0].slice(9)]] }, "gpu");
  assert.ok("problem" in mixed && /GPU plugs/.test(mixed.problem));
  const board = raw("board");
  const at = board.fields.indexOf("m2");
  const odd = [...board.parts[0]];
  odd[at] = [["2242-2260", 1, null]];
  assert.ok("problem" in readCatalogue({ ...board, parts: [odd] }, "board"));
});

test("names become what the build format takes, cut at a word to 60 characters", () => {
  assert.equal(cleanName("  Intel\u200b Core™  i5\u00a09400 "), "Intel Core i5 9400");
  assert.equal(cleanName("be quiet! Pure Base 500"), "be quiet Pure Base 500");
  assert.equal(cleanName('Seagate BarraCuda 2TB 3.5" HDD'), "Seagate BarraCuda 2TB 3.5in HDD");
  assert.equal(cleanName("Alpenföhn Brocken 4 – Black [2024]"), "Alpenfohn Brocken 4 - Black (2024)");
  assert.equal(cleanName("Asus ROG THOR 1000W Fully Modular 80+"), "Asus ROG THOR 1000W Fully Modular 80+");
  assert.equal(cleanName("\u0007\u200d"), null);
  assert.equal(cleanName(42), null);
  assert.equal(cleanName("ASUS PRIME H570-PLUS LGA1200 (Intel® 11th/10th Gen) ATX motherboard (PCIe 4.0, 8 power stages)"), "ASUS PRIME H570-PLUS LGA1200 (Intel 11th/10th Gen) ATX");
});

test("sockets are written without spaces, and LGA 1151v2 is LGA1151", () => {
  assert.equal(socketOf("LGA 1700"), "LGA1700");
  assert.equal(socketOf("LGA 1151v2"), "LGA1151");
  assert.equal(socketOf("2 x LGA 2011-3"), null);
});

test("a CPU's family is the studio's name for its generation, and null when it can't be told", () => {
  assert.equal(familyOf("AMD Ryzen 5 5600X", "AM4", "Zen 3"), "Ryzen 5000");
  assert.equal(familyOf("AMD Ryzen 5 3400G OEM/Tray", "AM4", "Zen+"), "Ryzen 3000 with Radeon");
  assert.equal(familyOf("AMD Ryzen 3 2200G", "AM4", "Zen"), "Ryzen 2000 with Radeon");
  assert.equal(familyOf("AMD Ryzen Pro 5655G", "AM4", "Zen 3"), "Ryzen 5000");
  assert.equal(familyOf("AMD Ryzen™ 5 7500F", "AM5", "Zen 4"), "Ryzen 7000");
  assert.equal(familyOf("AMD Athlon 3000G", "AM4", "Zen"), "Athlon with Radeon");
  assert.equal(familyOf("AMD A10-9700", "AM4", "Excavator"), "A-series AM4");
  assert.equal(familyOf("AMD Athlon X4 950", "AM4", "Excavator"), null);
  assert.equal(familyOf("AMD EPYC 4244P", "AM5", "Zen 4"), "EPYC 4004");
  assert.equal(familyOf("Intel Core i9-9900K", "LGA1151", "Coffee Lake"), "Core 9th gen");
  assert.equal(familyOf("Intel Core i5 12400F", "LGA1700", "Alder Lake"), "Core 12th gen");
  assert.equal(familyOf("Intel Core i5 12400F", "LGA1200", "Alder Lake"), null);
  assert.equal(familyOf("Intel Core Ultra 7 265K", "LGA1851", "Arrow Lake"), "Core Ultra 200S");
  assert.equal(familyOf("Intel Core Ultra 5 250K Plus", "LGA1851", "Arrow Lake Refresh"), "Core Ultra 200S Plus");
  assert.equal(familyOf("Intel Pentium Gold G5400", "LGA1151", "Coffee Lake"), "Coffee Lake Pentium or Celeron");
  assert.equal(familyOf("Intel Xeon E3-1230 v5", "LGA1151", "Skylake"), "Xeon");
});

/**
 * @param {string} id
 * @param {Record<string, unknown>} fields
 */
function record(id, fields) {
  return { opendb_id: `00000000-0000-4000-8000-${id.padStart(12, "0")}`, ...fields };
}

/**
 * @param {string} kind
 * @param {Record<string, unknown>} fields
 * @returns {Record<string, any>}
 */
function factsOf(kind, fields) {
  const made = partOf(kind, record("1", { metadata: { name: "Made Up Part" }, ...fields }));
  assert.ok(made.part, `the made-up ${kind} was dropped: ${made.dropped}`);
  return made.part.facts;
}

const board = {
  socket: "AM4", chipset: "AMD B550", form_factor: "Micro ATX", memory: { ram_type: "DDR4", slots: 4, max: 128 },
  m2_slots: [{ size: "2242-2280", key: "M", interface: "PCIe 4.0 x4" }, { size: "2230", key: "E", interface: "PCIe WiFi" }, { size: "2280/25110", key: "M", interface: "SATA3 6.0 Gb/s" }],
  storage_devices: { sata_6_gb_s: 4, sata_3_gb_s: 0 }, pcie_slots: [{ quantity: 1, lanes: 16 }, { quantity: 2, lanes: 1 }],
  power_connectors: { cpu_power: ["8-pin, 4-pin"] }, back_panel_ports: ["1 x HDMI port"], fan_headers: { cpu_fan: 1, case_fan: 3 },
};

test("a board's facts are mapped faithfully", () => {
  assert.deepEqual(factsOf("board", board), {
    socket: "AM4", chipset: "B550", size: "Micro ATX", memory: "DDR4", memorySlots: 4, maxMemoryGb: 128,
    m2: [{ id: "m2-1", sizes: "2242/2260/2280", pcie: true, sata: null, turnsOff: null }, { id: "m2-2", sizes: "2280", pcie: false, sata: true, turnsOff: null }],
    sata: 4, pcieX16: 1, cpuPower: ["8-pin", "4-pin"], video: true, cpuFan: 1, caseFans: 3, biosForCpu: null,
  });
});

test("a board's counts that OpenDB plainly didn't record are null, not 0", () => {
  assert.equal(factsOf("board", { ...board, storage_devices: { sata_6_gb_s: 0, sata_3_gb_s: 0, u2: 0 } }).sata, null);
  const none = factsOf("board", { ...board, fan_headers: { cpu_fan: 0, case_fan: 0 } });
  assert.deepEqual([none.cpuFan, none.caseFans], [null, null]);
  const some = factsOf("board", { ...board, fan_headers: { cpu_fan: 1, case_fan: 0 } });
  assert.deepEqual([some.cpuFan, some.caseFans], [1, 0]);
  assert.equal(factsOf("board", { ...board, pcie_slots: [{ gen: "4.0", quantity: 4, lanes: 16 }] }).pcieX16, null);
  assert.equal(factsOf("board", { ...board, pcie_slots: [{ quantity: 1, lanes: 16 }, { quantity: 4, lanes: 1 }] }).pcieX16, null);
  assert.equal(factsOf("board", { ...board, pcie_slots: [{ quantity: 2, lanes: 16 }] }).pcieX16, 2);
  assert.equal(factsOf("board", { ...board, pcie_slots: [] }).pcieX16, null);
  assert.equal(factsOf("board", { ...board, power_connectors: { cpu_power: [] } }).cpuPower, null);
  assert.equal(factsOf("board", { ...board, power_connectors: { cpu_power: ["8-pin", "6-pin"] } }).cpuPower, null);
  assert.equal(factsOf("board", { ...board, back_panel_ports: ["1 x 1 Gb/s"] }).video, null);
  assert.equal(factsOf("board", { ...board, form_factor: "Mini-ITX" }).memorySlots, null);
  assert.equal(factsOf("board", { ...board, chipset: "CPU Integrated" }).chipset, null);
  assert.equal(factsOf("board", { ...board, m2_slots: [{ size: "2242-2260", key: "M", interface: "PCIe 4.0 x4" }, { size: "2280", key: "M", interface: "PCIe 4.0 x4" }] }).m2, null);
  assert.equal(factsOf("board", { ...board, m2_slots: ["2242", "2260", "2280"].map((size) => ({ size, key: "M", interface: "PCIe 3.0 x4" })) }).m2, null);
  assert.deepEqual(factsOf("board", { ...board, m2_slots: [] }).m2, []);
});

test("M.2 sizes are the 22 mm lengths listed, with ranges filled in", () => {
  assert.equal(m2Sizes("2242/ 2260/ 2280"), "2242/2260/2280");
  assert.equal(m2Sizes("2280-22110"), "2280/22110");
  assert.equal(m2Sizes("25110/22110/2580/2280"), "2280/22110");
  assert.equal(m2Sizes("2580-25110"), null);
  assert.equal(m2Sizes("110mm"), null);
  assert.equal(m2Sizes("22110/228"), null);
});

test("a case's bays and slots that weren't recorded are null", () => {
  const base = { supported_motherboard_form_factors: ["EATX", "ATX", "SSI EEB"], max_video_card_length: 400, internal_3_5_bays: 0, internal_2_5_bays: 0, expansion_slots: 0, supported_power_supply_form_factors: [] };
  const empty = factsOf("case", base);
  assert.deepEqual([empty.bays35, empty.bays25, empty.slots, empty.psuForms, empty.fans], [null, null, null, null, null]);
  assert.deepEqual(empty.boards, ["E-ATX", "ATX"]);
  const some = factsOf("case", { ...base, internal_2_5_bays: 2, expansion_slots: 7, supported_power_supply_form_factors: ["ATX/EPS", "SFX"] });
  assert.deepEqual([some.bays35, some.bays25, some.slots, some.psuForms], [0, 2, 7, ["ATX", "SFX"]]);
});

test("a PSU's connectors that weren't filled in are null", () => {
  const plugs = { atx_24_pin: 1, eps_8_pin: 2, pcie_6_plus_2_pin: 0, molex_4_pin: 3, pcie_12vhpwr: 1, sata: 8 };
  assert.deepEqual(factsOf("psu", { wattage: 650, form_factor: "ATX", modular: "Full", connectors: plugs }), { watts: 650, form: "ATX", lengthMm: null, eps: 2, pcie: 0, hpwr: 1, sata: 8, modular: "full" });
  const blank = factsOf("psu", { wattage: 750, connectors: { ...plugs, eps_8_pin: 0, pcie_6_plus_2_pin: 0, molex_4_pin: 0 } });
  assert.deepEqual([blank.eps, blank.pcie, blank.hpwr, blank.sata], [null, null, null, null]);
  const some = factsOf("psu", { wattage: 750, connectors: { ...plugs, eps_8_pin: 0, sata: 0, pcie_6_plus_2_pin: 2 } });
  assert.deepEqual([some.eps, some.pcie, some.sata], [null, 2, null]);
});

test("a GPU's plugs are null when a card that needs them lists none", () => {
  const card = { tdp: 220, length: 300, total_slot_width: 0, case_expansion_slot_width: 2.5, power_connectors: { pcie_6_pin: 0, pcie_8_pin: 0, pcie_12VHPWR: 0, pcie_12V_2x6: 0 }, video_outputs: { hdmi_2_1: 1, displayport_1_4a: 3 } };
  assert.deepEqual(factsOf("gpu", card), { lengthMm: 300, slots: 2.5, watts: 220, power: null, outputs: 4 });
  assert.deepEqual(factsOf("gpu", { ...card, tdp: 75 }).power, { six: 0, eight: 0, hpwr: 0 });
  assert.deepEqual(factsOf("gpu", { ...card, power_connectors: { pcie_6_pin: 0, pcie_8_pin: 0, pcie_12VHPWR: 1, pcie_12V_2x6: 1 } }).power, { six: 0, eight: 0, hpwr: 2 });
  assert.equal(factsOf("gpu", { ...card, power_connectors: { pcie_6_pin: 0, pcie_8_pin: 3.125, pcie_12VHPWR: 0, pcie_12V_2x6: 0 } }).power, null);
  assert.equal(factsOf("gpu", { ...card, video_outputs: { hdmi_2_1: 0 } }).outputs, null);
});

test("coolers, CPUs, drives and fans keep only what the record says", () => {
  assert.deepEqual(factsOf("cooler", { cpu_sockets: ["LGA 1150", "LGA 1700", "AM4", "LGA 1151v2"], height: 155, water_cooled: false, radiator_size: 0, fan_quantity: 0, fanless: false }), { sockets: ["AM4", "LGA1151", "LGA1700"], heightMm: 155, liquid: false, radiatorMm: null, fans: null });
  assert.equal(factsOf("cooler", { cpu_sockets: ["AM4"], fanless: true, fan_quantity: null }).fans, 0);
  assert.equal(partOf("cooler", record("2", { metadata: { name: "Old" }, cpu_sockets: ["LGA 775"] })).dropped, "socket");
  assert.deepEqual(factsOf("cpu", { socket: "LGA 1700", metadata: { name: "Intel Core i5 12400" }, cores: { total: 6, threads: 12 }, specifications: { tdp: 65, ppt: 117, integratedGraphics: { model: "None" }, memory: { types: ["DDR5", "DDR4", "DDR3"], maxSupport: 0 }, includesCooler: true } }), { socket: "LGA1700", family: "Core 12th gen", cores: 6, threads: 12, watts: 117, graphics: false, memory: ["DDR4", "DDR5"], maxMemoryGb: null, cooler: true });
  assert.equal(partOf("cpu", record("3", { metadata: { name: "Old" }, socket: "AM4", specifications: { memory: { types: ["DDR3"] } } })).dropped, "old-memory");
  assert.deepEqual(factsOf("storage", { storage_type: "SSHD", form_factor: '3.5"', interface: "SATA 6.0 Gb/s", nvme: false, capacity: 2000 }), { type: "hdd", form: "3.5", m2Size: null, nvme: false, gb: 2000 });
  assert.equal(partOf("storage", record("4", { metadata: { name: "Card" }, storage_type: "SSD", form_factor: "PCIe", interface: "M.2 PCIe 4.0 x4" })).dropped, "no-bay");
  assert.deepEqual(factsOf("fan", { size: 360, pwm: true, quantity: 3 }), { mm: null, pwm: true, count: 3 });
});

test("the script drops laptop, server and DDR3 memory and keeps one of two colour variants with the same facts", () => {
  const kit = { ram_type: "DDR4", form_factor: "288-pin DIMM", modules: { quantity: 2, capacity_gb: 8 }, speed: 3200, registered: "Unbuffered" };
  const records = [
    record("1", { ...kit, metadata: { name: "Brand Kit Black DDR4-3200 16GB" }, color: ["BLACK"] }),
    record("2", { ...kit, metadata: { name: "Brand Kit White DDR4-3200 16GB", last_manually_spec_verified_at: "2026-01-01T00:00:00.000Z" }, color: ["WHITE"] }),
    record("3", { ...kit, metadata: { name: "Brand Kit RGB DDR4-3200 16GB" }, color: ["RGB"] }),
    record("4", { ...kit, speed: 3600, metadata: { name: "Brand Kit Red DDR4-3600 16GB" }, color: ["RED"] }),
    record("5", { ...kit, form_factor: "260-pin SO-DIMM", metadata: { name: "Brand Laptop DDR4" } }),
    record("6", { ...kit, ram_type: "DDR3", form_factor: "240-pin DIMM", metadata: { name: "Brand Old DDR3" } }),
    record("7", { ...kit, registered: "Registered", metadata: { name: "Brand Server DDR4" } }),
    record("8", { ...kit, metadata: { name: " \u200b " } }),
  ];
  const { parts, dropped } = slim("memory", records);
  assert.deepEqual(parts.map((/** @type {Item} */ part) => part.name), ["Brand Kit RGB DDR4-3200 16GB", "Brand Kit Red DDR4-3600 16GB", "Brand Kit White DDR4-3200 16GB"]);
  assert.equal(parts[2].checked, true);
  assert.deepEqual(dropped, { variant: 1, laptop: 1, "old-memory": 1, server: 1, "no-name": 1 });
});

test("a CPU's watts are its most power (PPT or Maximum Turbo Power), never its TDP, and null when OpenDB has no such figure", () => {
  const cpu = { socket: "LGA 1700", metadata: { name: "Intel Core i9-14900K" }, specifications: { tdp: 125, ppt: 253 } };
  assert.equal(factsOf("cpu", cpu).watts, 253);
  assert.equal(factsOf("cpu", { ...cpu, specifications: { tdp: 125, ppt: 0 } }).watts, null);
  assert.equal(factsOf("cpu", { ...cpu, specifications: { tdp: 125 } }).watts, null);
  const kept = new Map(items("cpu").map((part) => [part.name, part.facts.watts]));
  assert.deepEqual([kept.get("Intel Core i9-14900K"), kept.get("Intel Core i5 14400F"), kept.get("Intel Core i5 12400")], [253, 148, 117]);
  assert.ok(notice.includes("`watts` `specifications.ppt`"));
});

test("a Ryzen 5 1600 AF or Ryzen 3 1200 AF is a Ryzen 2000, as ASRock files it, while a plain 1600 stays a Ryzen 1000", () => {
  assert.equal(familyOf("AMD Ryzen 5 1600 AF", "AM4", "Zen+"), "Ryzen 2000");
  assert.equal(familyOf("AMD Ryzen 3 1200AF", "AM4", "Zen+"), "Ryzen 2000");
  assert.equal(familyOf("AMD Ryzen 5 1600", "AM4", "Zen"), "Ryzen 1000");
});

test("a 2230 slot listed with a bare PCIe interface is the Wi-Fi socket and is left out, while a 2230 storage slot with lanes is kept", () => {
  const wifi = { size: "2230", key: "M", interface: "PCIe" };
  const slots = factsOf("board", { ...board, m2_slots: [{ size: "2242/2260/2280", key: "M", interface: "PCIe 4.0 x4" }, { size: "2280", key: "M", interface: "PCIe 4.0 x4" }, wifi] }).m2;
  assert.deepEqual(slots?.map((/** @type {any} */ slot) => slot.sizes), ["2242/2260/2280", "2280"]);
  assert.equal(factsOf("board", { ...board, m2_slots: [{ ...wifi, interface: "PCIe/USB" }] }).m2.length, 0);
  assert.equal(factsOf("board", { ...board, m2_slots: [{ ...wifi, key: null }] }).m2.length, 0);
  assert.deepEqual(factsOf("board", { ...board, m2_slots: [{ ...wifi, interface: "PCIe 4.0 x2" }] }).m2, [{ id: "m2-1", sizes: "2230", pcie: true, sata: null, turnsOff: null }]);
  const rsd4 = items("board").find((part) => part.id === "33a8da01-cff3-46ec-8ca7-9435c85cc200");
  assert.deepEqual(rsd4?.facts.m2.map((/** @type {any} */ slot) => slot.sizes), ["2242/2260/2280", "2280"]);
  const onlyWifi = items("board").filter((part) => (part.facts.m2 ?? []).some((/** @type {any} */ slot) => slot.sizes === "2230"));
  assert.ok(onlyWifi.every((part) => /ASUS X870E ROG CROSSHAIR/.test(part.name)), onlyWifi.map((part) => part.name).join(", "));
  assert.match(notice, /a slot sized only `2230` whose interface names no PCIe generation, lane count or SATA/);
});

test("facts OpenDB gets wrong are corrected from the maker's page, and the notice lists each with its source", () => {
  const cpus = new Map(items("cpu").map((part) => [part.id, part.facts]));
  assert.equal(cpus.get("6b03b443-7b22-491c-b301-7e2a285359df")?.cooler, true);
  assert.equal(cpus.get("a0415d5e-2c30-4133-873e-92a5f37ae9da")?.cooler, null);
  const msi = items("board").find((part) => part.id === "66c48fb0-be18-464d-9363-34eb569f019f");
  assert.equal(msi?.facts.maxMemoryGb, 64);
  assert.deepEqual(msi?.facts.m2, [{ id: "m2-1", sizes: "2242/2260/2280/22110", pcie: true, sata: true, turnsOff: ["sata-5", "sata-6"] }]);
  const define7 = items("case").filter((part) => /^Fractal Design Define 7 (?!Compact|Mini|Nano|XL)/.test(part.name));
  assert.ok(define7.length >= 1);
  for (const part of define7) assert.deepEqual([part.facts.boards, part.facts.gpuMm, part.facts.coolerMm, part.facts.psuMm, part.facts.psuForms], [["E-ATX", "ATX", "Micro ATX", "Mini-ITX"], 470, 185, 250, ["ATX"]], part.name);
  for (const url of ["amd-ryzen-5-7600.html", "245689", "B450GAMINGPLUSMAX.pdf", "cases/tower/define-7"]) assert.match(notice, new RegExp(`Corrected by hand[^\n]*${url.replace(/[.]/g, "\\.")}`), url);
});
