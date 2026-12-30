// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/pc/model.js").Build} Build
 * @typedef {import("./src/pc/model.js").Op} Op
 * @typedef {import("./src/pc/boot.js").BootRun} BootRun
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {typeof import("./src/pc/model.js")} */
const model = await bundled("./src/pc/model.ts");
/** @type {typeof import("./src/pc/boot.js")} */
const boot = await bundled("./src/pc/boot.ts");
/** @type {typeof import("./src/pc/ui/boot-view.js")} */
const view = await bundled("./src/pc/ui/boot-view.tsx");

/**
 * @param {Build} from
 * @param {any[]} ops
 * @returns {Build}
 */
function apply(from, ops) {
  const done = model.applyOps(from, ops);
  if ("problem" in done) throw new Error(done.problem);
  return done.build;
}

/** @returns {Build} */
function clean() {
  return apply(model.emptyBuild(), [
    { op: "add", kind: "case", facts: { boards: ["ATX", "Micro ATX"] } },
    { op: "add", kind: "board", at: "tray", facts: { socket: "AM4", chipset: "B550", size: "ATX", memory: "DDR4", memorySlots: 4, cpuPower: ["8-pin"], video: true, sata: 4, biosForCpu: true } },
    { op: "add", kind: "cpu", at: "socket", facts: { socket: "AM4", family: "Ryzen 5000", watts: 88, graphics: false, cooler: false } },
    { op: "add", kind: "cooler", at: "cooler", facts: { sockets: ["AM4"], heightMm: 155 } },
    { op: "add", kind: "memory", at: "dimm-a2", facts: { type: "DDR4", sticks: 2, gbEach: 16, laptop: false } },
    { op: "add", kind: "gpu", at: "pcie-1", facts: { watts: 115, power: { six: 0, eight: 1, hpwr: 0 }, outputs: 3 } },
    { op: "add", kind: "storage", at: "m2-1", facts: { form: "m2", nvme: true, m2Size: "2280" } },
    { op: "add", kind: "psu", at: "psu-bay", facts: { watts: 550, eps: 1, pcie: 2, sata: 4 } },
    { op: "plug", kind: "atx24", from: "psu1", to: "board1.atx24" },
    { op: "plug", kind: "eps", from: "psu1", to: "board1.eps-1" },
    { op: "plug", kind: "pcie", from: "psu1", to: "gpu1.power-1" },
    { op: "plug", kind: "cpu-fan", from: "cool1", to: "board1.cpu-fan" },
    { op: "plug", kind: "front-panel", from: "case1", to: "board1.front-panel" },
    { op: "plug", kind: "monitor", from: "monitor", to: "gpu1.video" },
    { op: "standoffs", fitted: true },
  ]);
}

/**
 * @param {Build} b
 * @param {string} kind
 * @param {string} to
 */
function plugId(b, kind, to) {
  const found = b.plugs.find((plug) => plug.kind === kind && plug.to === to);
  assert.ok(found, `no ${kind} plug to ${to}`);
  return found.id;
}

/**
 * @param {BootRun} run
 * @param {string} at
 * @param {RegExp[]} words
 */
function stopsAt(run, at, words) {
  assert.equal(run.through, false, `it went all the way: ${run.summary}`);
  assert.equal(run.stopped?.id, at, `stopped at ${run.stopped?.id}: ${run.stopped?.see}`);
  assert.deepEqual(
    run.stages.map((stage) => stage.id),
    boot.stageIds.slice(0, boot.stageIds.indexOf(/** @type {any} */ (at)) + 1),
  );
  assert.ok(run.stages.slice(0, -1).every((stage) => stage.state !== "stops"));
  const stage = /** @type {import("./src/pc/boot.js").Stage} */ (run.stopped);
  const text = `${stage.see} ${stage.why} ${stage.fix}`;
  for (const word of words) assert.match(text, word);
  assert.ok(stage.fix !== null && stage.fix.length > 10, "a stop says how to fix it");
  return stage;
}

test("a clean build goes all the way, every stage ok, finding the drive", () => {
  const run = boot.bootRun(clean());
  assert.equal(run.through, true, run.summary);
  assert.equal(run.stopped, null);
  assert.deepEqual(
    run.stages.map((stage) => stage.id),
    [...boot.stageIds],
  );
  for (const stage of run.stages) assert.equal(stage.state, "ok", `${stage.id}: ${stage.see}`);
  assert.match(run.summary, /finds disk1/);
  assert.match(run.stages[2]?.see ?? "", /353 W at most of its 550 W, leaving 36% spare/);
  assert.doesNotMatch(JSON.stringify(run.stages.map((stage) => [stage.see, stage.fix])), /CPU Fan Error|Can't tell|standoff|DRAM light|VGA light|BOOT light|EPS cable \(marked/);
});

test("memory in slots the manual doesn't give carries on: one stick off A2 or B2 can't be told, two in one channel or three sticks run slower, and none stops it", () => {
  /** @param {Build} b */
  const memory = (b) => {
    const run = boot.bootRun(b);
    assert.equal(run.through, true, run.summary);
    return /** @type {import("./src/pc/boot.js").Stage} */ (run.stages.find((stage) => stage.id === "memory"));
  };
  const one = apply(clean(), [
    { op: "set", id: "mem1", fact: "sticks", value: 1 },
    { op: "place", id: "mem1", at: "dimm-a1" },
  ]);
  const unsure = memory(one);
  assert.equal(unsure.state, "unknown");
  assert.match(`${unsure.see} ${unsure.fix}`, /Can't tell whether the sticks are in the slots the board's manual gives.*which slot the board's manual gives for one stick/s);
  const two = apply(one, [{ op: "add", kind: "memory", at: "dimm-a2", facts: { type: "DDR4", sticks: 1, gbEach: 16, laptop: false } }]);
  const slower = memory(two);
  assert.equal(slower.state, "warns");
  for (const word of [/single channel, which is slower/, /won't start like this/, /both in one channel/, /channel A/, /ASRock's manual/, /Corsair/, /A2 for one stick/, /Kingston/]) assert.match(`${slower.see} ${slower.why} ${slower.fix}`, word);
  assert.deepEqual(slower.sources.map((one) => one.url), ["https://download.asrock.com/Manual/B550M%20Pro4.pdf", "https://www.corsair.com/ca/en/explorer/diy-builder/memory/which-ram-slots-should-i-use/", "https://www.kingston.com/jp/memory/memory-population-rules"]);
  const three = apply(two, [{ op: "add", kind: "memory", at: "dimm-b2", facts: { type: "DDR4", sticks: 1, gbEach: 16, laptop: false } }]);
  assert.equal(memory(three).state, "warns");
  assert.match(memory(three).why, /Three sticks can't run in dual channel/);
  const b2 = apply(clean(), [{ op: "set", id: "mem1", fact: "sticks", value: 1 }, { op: "place", id: "mem1", at: "dimm-b2" }]);
  assert.equal(memory(b2).state, "ok");
  const right = apply(clean(), [{ op: "set", id: "mem1", fact: "sticks", value: 1 }]);
  assert.equal(memory(right).state, "ok");
});

test("the CPU power cable unplugged stops at CPU power", () => {
  const b = clean();
  const off = apply(b, [{ op: "unplug", id: plugId(b, "eps", "board1.eps-1") }]);
  const stage = stopsAt(boot.bootRun(off), "cpu-power", [/won't start without the 12 V CPU power cable/, /EPS cable/, /isn't a CPU power connector/]);
  assert.deepEqual(stage.ids, ["psu1", "board1"]);
  const none = apply(off, [{ op: "set", id: "psu1", fact: "eps", value: 0 }]);
  stopsAt(boot.bootRun(none), "cpu-power", [/has no EPS cable/]);
});

test("the cooler's fan off CPU_FAN stops at the fans with CPU Fan Error, unplugged or on a system fan header", () => {
  const b = clean();
  const off = apply(b, [{ op: "unplug", id: plugId(b, "cpu-fan", "board1.cpu-fan") }]);
  const fan = stopsAt(boot.bootRun(off), "fans", [/doesn't spin/, /CPU Fan Error/, /1 long and 4 short beeps/, /CPU_FAN, not CHA_FAN or SYS_FAN/, /Corsair says to check the cooler's cable is on CPU_FAN/]);
  assert.doesNotMatch(`${fan.see} ${fan.why}`, /F1|without cooling heats up/);
  const elsewhere = apply(off, [{ op: "plug", kind: "fan", from: "cool1", to: "board1.sys-fan-1" }]);
  const stage = stopsAt(boot.bootRun(elsewhere), "fans", [/spins from another header/, /CPU Fan Error/]);
  assert.deepEqual(stage.ids, ["cool1", "board1"]);
  const loose = apply(b, [{ op: "place", id: "cool1", at: null }]);
  const bare = stopsAt(boot.bootRun(loose), "fans", [/isn't on the CPU/, /never to turn it on without a cooler, or the CPU may overheat and be damaged/]);
  assert.doesNotMatch(bare.why, /Corsair/);
});

test("the monitor in the board with a graphics card fitted stops at finding a display when the CPU has no graphics, and only warns when it has", () => {
  const b = clean();
  const moved = apply(b, [
    { op: "unplug", id: plugId(b, "monitor", "gpu1.video") },
    { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" },
  ]);
  const stage = stopsAt(boot.bootRun(moved), "display", [/no picture/, /CPU that has graphics/, /Plug the monitor into the graphics card \(gpu1\)/]);
  assert.deepEqual(stage.ids, ["board1", "gpu1", "cpu1"]);
  const igpu = boot.bootRun(apply(moved, [{ op: "set", id: "cpu1", fact: "graphics", value: true }]));
  assert.equal(igpu.through, true, igpu.summary);
  const shown = /** @type {import("./src/pc/boot.js").Stage} */ (igpu.stages.find((one) => one.id === "display"));
  assert.equal(shown.state, "warns");
  for (const word of [/may show no picture/, /usually not used/, /Initiate Graphics Adapter: IGD/, /iGPU Multi-Monitor/, /Plug the monitor into the graphics card \(gpu1\)/]) assert.match(`${shown.see} ${shown.why} ${shown.fix}`, word);
});

test("a CPU without graphics and no card stops at finding a display with the VGA light", () => {
  const b = clean();
  const bare = apply(b, [
    { op: "remove", id: "gpu1" },
    { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" },
  ]);
  stopsAt(boot.bootRun(bare), "display", [/VGA light/, /every 2 seconds/, /no built-in graphics/, /Fit a graphics card/]);
  const unfitted = apply(b, [{ op: "place", id: "gpu1", at: null }]);
  stopsAt(boot.bootRun(unfitted), "display", [/VGA light/, /gpu1 isn't in a slot/]);
  const graphics = apply(bare, [{ op: "set", id: "cpu1", fact: "graphics", value: true }]);
  assert.equal(boot.bootRun(graphics).through, true);
});

test("a graphics card without its power cable stops at finding a display", () => {
  const b = clean();
  const off = apply(b, [{ op: "unplug", id: plugId(b, "pcie", "gpu1.power-1") }]);
  stopsAt(boot.bootRun(off), "display", [/VGA light/, /1 long and 3 short beeps/, /PCIe power cable/]);
});

/** @returns {Build} */
function twoCards() {
  const b = clean();
  return apply(b, [
    { op: "set", id: "board1", fact: "pcieX16", value: 2 },
    { op: "add", kind: "gpu", at: "pcie-2", facts: { watts: 50, power: { six: 0, eight: 0, hpwr: 0 }, outputs: 3 } },
    { op: "unplug", id: plugId(b, "monitor", "gpu1.video") },
    { op: "plug", kind: "monitor", from: "monitor", to: "gpu2.video" },
  ]);
}

test("with two graphics cards the one the monitor's in is judged: a card beside it with no video outputs stops nothing", () => {
  const b = apply(twoCards(), [{ op: "set", id: "gpu1", fact: "outputs", value: 0 }]);
  const run = boot.bootRun(b);
  assert.equal(run.through, true, run.summary);
  const display = run.stages.find((stage) => stage.id === "display");
  assert.deepEqual([display?.state, display?.see, display?.ids], ["ok", "A picture comes up on the monitor, from gpu2.", ["gpu2"]]);
  const out = apply(b, [{ op: "unplug", id: plugId(b, "monitor", "gpu2.video") }]);
  stopsAt(boot.bootRun(out), "display", [/isn't plugged into anything/, /Plug the monitor into the graphics card \(gpu2\)/]);
  const wrong = stopsAt(boot.bootRun(apply(out, [{ op: "plug", kind: "monitor", from: "monitor", to: "gpu1.video" }])), "display", [/The graphics card \(gpu1\) has no video outputs/]);
  assert.deepEqual(wrong.ids, ["gpu1"]);
  stopsAt(boot.bootRun(apply(out, [{ op: "set", id: "gpu2", fact: "outputs", value: 0 }])), "display", [/has no video outputs/]);
});

test("an M.2 drive that turns off the monitor's card's slot stops at finding a display, another card's only warns, and the SATA warning is for a SATA drive", () => {
  /** @param {string[]} turnsOff */
  const sharing = (turnsOff) => apply(twoCards(), [{ op: "set", id: "board1", fact: "m2", value: [{ id: "m2-1", sizes: "2280", pcie: true, sata: true, turnsOff }] }]);
  /** @param {BootRun} run @param {string} id */
  const stageOf = (run, id) => /** @type {import("./src/pc/boot.js").Stage} */ (run.stages.find((stage) => stage.id === id));
  const stage = stopsAt(boot.bootRun(sharing(["pcie-2"])), "display", [/No picture on the monitor/, /Using M\.2 slot 1 \(disk1\) turns off .*, where gpu2 sits\./, /Move the M\.2 drive to a slot/]);
  assert.deepEqual(stage.ids, ["board1", "disk1", "gpu2"]);

  const other = boot.bootRun(sharing(["pcie-1"]));
  assert.equal(other.through, true, other.summary);
  assert.equal(stageOf(other, "display").state, "warns");
  assert.match(`${stageOf(other, "display").see} ${stageOf(other, "display").why}`, /^gpu1 won't work\. .*where gpu1 sits\./);
  assert.equal(stageOf(other, "drive").state, "ok");
  assert.doesNotMatch(JSON.stringify(other.stages), /SATA port won't show up/);

  const b = sharing(["pcie-2"]);
  const onBoard = boot.bootRun(
    apply(b, [
      { op: "set", id: "cpu1", fact: "graphics", value: true },
      { op: "unplug", id: plugId(b, "monitor", "gpu2.video") },
      { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" },
    ]),
  );
  assert.equal(onBoard.through, true, onBoard.summary);
  assert.match(stageOf(onBoard, "display").see, /gpu2 won't work\./);

  const sata = boot.bootRun(
    apply(sharing(["sata-1"]), [
      { op: "add", kind: "storage", facts: { form: "2.5", type: "ssd" } },
      { op: "plug", kind: "sata-power", from: "psu1", to: "disk2.power" },
      { op: "plug", kind: "sata-data", from: "disk2", to: "board1.sata-1" },
    ]),
  );
  assert.equal(sata.through, true, sata.summary);
  assert.equal(stageOf(sata, "display").state, "ok");
  assert.deepEqual([stageOf(sata, "drive").state, stageOf(sata, "drive").see], ["warns", "A drive on a shared SATA port won't show up."]);
});

test("no standoffs with the board in the case stops before the power supply starts; on the bench it doesn't", () => {
  const off = apply(clean(), [{ op: "standoffs", fitted: false }]);
  const stage = stopsAt(boot.bootRun(off), "psu", [/Don't press it yet/, /can't be said for sure/, /short/, /Fit standoffs/]);
  assert.deepEqual(stage.ids, ["board1", "case1"]);
  const bench = apply(off, [{ op: "place", id: "board1", at: null }]);
  assert.equal(boot.bootRun(bench).through, true);
});

test("a BIOS too old for the CPU stops at the firmware, with AMD's ways to update", () => {
  const old = apply(clean(), [{ op: "set", id: "board1", fact: "biosForCpu", value: false }]);
  stopsAt(boot.bootRun(old), "firmware", [/CPU light stays on/, /may fail to start/, /needs a BIOS update/, /flashback/i, /without the CPU or memory/]);
});

test("not enough power: over the rating stops at the power supply, thin spare warns and goes on", () => {
  const small = apply(clean(), [{ op: "set", id: "psu1", fact: "watts", value: 300 }]);
  stopsAt(boot.bootRun(small), "psu", [/may not start/, /turns itself off/, /at least 442 W/]);
  const thin = boot.bootRun(apply(clean(), [{ op: "set", id: "psu1", fact: "watts", value: 400 }]));
  assert.equal(thin.through, true);
  const psu = thin.stages.find((stage) => stage.id === "psu");
  assert.equal(psu?.state, "warns");
  assert.match(psu?.see ?? "", /less spare power than makers suggest/);
  assert.match(psu?.fix ?? "", /at least 442 W/);
});

test("no power supply stops at the wall switch; no front panel wires stops at the button", () => {
  stopsAt(boot.bootRun(apply(clean(), [{ op: "remove", id: "psu1" }])), "mains", [/Nothing at all happens/, /Add a power supply/]);
  const b = clean();
  stopsAt(boot.bootRun(apply(b, [{ op: "unplug", id: plugId(b, "front-panel", "board1.front-panel") }])), "button", [/does nothing/, /JFP1/, /only those two pins, as the board's manual marks them, never the ones beside them/]);
  stopsAt(boot.bootRun(apply(b, [{ op: "remove", id: "board1" }])), "button", [/no motherboard/]);
  stopsAt(boot.bootRun(apply(b, [{ op: "unplug", id: plugId(b, "atx24", "board1.atx24") }])), "psu", [/24-pin/, /clicks into place/]);
});

test("no CPU stops at the firmware; no memory stops at memory training; no drive gives no boot drive", () => {
  const b = clean();
  stopsAt(boot.bootRun(apply(b, [{ op: "remove", id: "cpu1" }])), "firmware", [/CPU light stays on/, /no CPU/]);
  stopsAt(boot.bootRun(apply(b, [{ op: "remove", id: "mem1" }])), "memory", [/DRAM light stays on/, /no memory/]);
  stopsAt(boot.bootRun(apply(b, [{ op: "place", id: "mem1", at: null }])), "memory", [/isn't in the slots/]);
  stopsAt(boot.bootRun(apply(b, [{ op: "remove", id: "disk1" }])), "drive", [/No boot drive found/, /BOOT light stays on/, /differs by board/, /no drive in the build/, /Add a drive/]);
  const sata = apply(b, [
    { op: "remove", id: "disk1" },
    { op: "add", kind: "storage", facts: { form: "2.5", type: "ssd" } },
    { op: "plug", kind: "sata-power", from: "psu1", to: "disk1.power" },
  ]);
  stopsAt(boot.bootRun(sata), "drive", [/No boot drive found/, /no SATA data cable/]);
  const cabled = apply(sata, [{ op: "plug", kind: "sata-data", from: "disk1", to: "board1.sata-1" }]);
  assert.equal(boot.bootRun(cabled).through, true);
});

test("a drive in an M.2 slot that doesn't take it isn't found, and memory still on the desk doesn't spoil the memory that's fitted", () => {
  const b = clean();
  const small = apply(b, [{ op: "set", id: "board1", fact: "m2", value: [{ id: "m2-1", sizes: "2242", pcie: true, sata: true, turnsOff: [] }] }]);
  stopsAt(boot.bootRun(small), "drive", [/No boot drive found/, /doesn't suit it/, /Move it to an M\.2 slot/]);
  const spare = apply(b, [{ op: "add", kind: "memory", at: null, facts: { type: "DDR5", sticks: 1, gbEach: 16, laptop: false } }]);
  const run = boot.bootRun(spare);
  assert.notEqual(run.stopped?.id, "memory", run.summary);
  assert.equal(run.stages.find((stage) => stage.id === "memory")?.state === "stops", false);
});

test("an unknown BIOS says can't tell and carries on, never a pretend pass", () => {
  const run = boot.bootRun(apply(clean(), [{ op: "set", id: "board1", fact: "biosForCpu", value: null }]));
  assert.equal(run.through, true);
  const firmware = run.stages.find((stage) => stage.id === "firmware");
  assert.equal(firmware?.state, "unknown");
  assert.match(firmware?.see ?? "", /Can't tell whether the board's BIOS runs this CPU\. Carrying on as if it does\./);
  assert.match(firmware?.fix ?? "", /^Look up which BIOS the board has/);
  assert.match(run.summary, /1 step has something to look at/);
});

test("unknown watts say can't tell and carry on: the power supply's, or a part's", () => {
  for (const [id, fact] of [
    ["psu1", "watts"],
    ["gpu1", "watts"],
  ]) {
    const run = boot.bootRun(apply(clean(), [{ op: "set", id, fact, value: null }]));
    assert.equal(run.through, true);
    const psu = run.stages.find((stage) => stage.id === "psu");
    assert.equal(psu?.state, "unknown", id);
    assert.match(psu?.see ?? "", /Can't tell whether the power supply is big enough.*Carrying on as if it is\./);
    assert.doesNotMatch(psu?.see ?? "", /spare/);
  }
});

test("a CPU with a box cooler and no cooler part can't tell about CPU_FAN; one with none stops", () => {
  const b = apply(clean(), [{ op: "remove", id: "cool1" }]);
  stopsAt(boot.bootRun(b), "fans", [/nothing cools the CPU/, /doesn't come with one/]);
  const boxed = boot.bootRun(apply(b, [{ op: "set", id: "cpu1", fact: "cooler", value: true }]));
  assert.equal(boxed.through, true);
  assert.equal(boxed.stages.find((stage) => stage.id === "fans")?.state, "unknown");
});

test("DDR5 says memory training can take minutes, from Kingston; DDR4 gives no time", () => {
  const ddr4 = boot.bootRun(clean()).stages.find((stage) => stage.id === "memory");
  assert.doesNotMatch(`${ddr4?.see} ${ddr4?.why}`, /minute/);
  const ddr5 = apply(clean(), [
    { op: "set", id: "board1", fact: "memory", value: "DDR5" },
    { op: "set", id: "mem1", fact: "type", value: "DDR5" },
  ]);
  const stage = boot.bootRun(ddr5).stages.find((one) => one.id === "memory");
  assert.match(stage?.see ?? "", /3 to 5 minutes/);
  assert.ok(stage?.sources.some((one) => one.url.includes("kingston.com")));
});

test("every stage and safety line cites https sources only, and no stage claims a temperature or frame rate", () => {
  const runs = [clean(), apply(clean(), [{ op: "standoffs", fitted: false }]), apply(clean(), [{ op: "set", id: "board1", fact: "biosForCpu", value: false }])].map((b) => boot.bootRun(b));
  for (const run of runs) for (const stage of run.stages) for (const one of stage.sources) assert.match(one.url, /^https:\/\//);
  for (const line of boot.safety) assert.ok(line.sources.length > 0 && line.sources.every((one) => one.url.startsWith("https://")));
  assert.match(boot.safety.map((line) => line.words).join(" "), /pull the cord.*Never open a power supply.*Static/s);
  const text = readFileSync(new URL("./src/pc/boot.ts", import.meta.url), "utf8");
  assert.doesNotMatch(text, /°C|\bfps\b|frames? (a|per) second|benchmark/i);
  assert.doesNotMatch(text.replace(/https?:\/\/\S+/g, ""), /\/\/|\/\*/);
});

test("the watts table's spare words follow the power figures", () => {
  assert.equal(view.spareWords({ parts: [], total: 353, known: 353, psu: 550, headroom: 197 / 550, enough: "fits" }), "36% spare: at least the 20% power supply makers suggest.");
  assert.equal(view.spareWords({ parts: [], total: 353, known: 353, psu: 400, headroom: 47 / 400, enough: "no" }), "12% spare: under the 20% power supply makers suggest.");
  assert.match(view.spareWords({ parts: [], total: 353, known: 353, psu: 300, headroom: -53 / 300, enough: "no" }), /^None: the parts draw at least 353 W/);
  assert.match(view.spareWords({ parts: [], total: 353, known: 353, psu: null, headroom: null, enough: "unknown" }), /^Can't tell/);
  assert.match(view.spareWords({ parts: [], total: null, known: 238, psu: 550, headroom: null, enough: "unknown" }), /^Can't tell: what some parts draw isn't known \(at least 238 W/);
  assert.equal(view.spareWords({ parts: [], total: 353, known: 353, psu: null, headroom: null, enough: "unknown" }, false), "Can't tell: there's no power supply in the build yet.", "none at all isn't one whose watts aren't known");
  assert.equal(view.siteOf("https://www.corsair.com/ca/en/x"), "corsair.com");
  assert.ok(view.stepMs <= 350);
  assert.equal(typeof view.BootView, "function");
});

test("the boot view's classes all have styles, targets are 44 px, no text under 12 px, motion only when allowed", () => {
  const tsx = readFileSync(new URL("./src/pc/ui/boot-view.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("./pc-boot.css", import.meta.url), "utf8");
  const used = new Set([...tsx.matchAll(/pc-boot(?:-[a-z0-9]+)*(-\$\{)?/g)].filter((match) => match[1] === undefined).map((match) => match[0]));
  const styled = new Set([...css.matchAll(/\.(pc-boot(?:-[a-z0-9]+)*)/g)].map((match) => match[1]));
  for (const name of ["pc-boot-ok", "pc-boot-stops", "pc-boot-warns", "pc-boot-unknown", "pc-boot-waiting", "pc-boot-never", "pc-boot-spare-fits", "pc-boot-spare-no", "pc-boot-spare-unknown"]) used.add(name);
  for (const name of used) if (name !== "pc-boot-waiting") assert.ok(styled.has(name), `${name} has no style`);
  for (const name of styled) assert.ok(used.has(name) || name === "pc-boot-glow", `${name} isn't used`);
  for (const match of css.matchAll(/font-size:\s*([0-9.]+)rem/g)) assert.ok(Number(match[1]) * 16 >= 12, `font-size ${match[1]}rem`);
  const block = (/** @type {string} */ name) => css.slice(css.indexOf(`.${name} {`), css.indexOf("}", css.indexOf(`.${name} {`)));
  assert.match(block("pc-boot-button"), /width: 100%;\s+min-height: 5\dpx;/, "the one big thing to press");
  assert.match(block("pc-boot-show"), /min-height: 44px/);
  assert.match(block("pc-boot-stage"), /min-height: 44px/);
  const animation = css.indexOf("animation:");
  assert.ok(animation > css.indexOf("@media (prefers-reduced-motion: no-preference)"), "the glow runs only without reduced motion");
  assert.match(tsx, /prefers-reduced-motion: reduce/);
});

test("a chipset that doesn't run the CPU stops at the firmware, and the words say only what ASUS's pages say", () => {
  const stage = stopsAt(boot.bootRun(apply(clean(), [{ op: "set", id: "cpu1", fact: "family", value: "Ryzen 2000" }])), "firmware", [/won't start with this CPU/, /ASUS's steps for a PC that won't start check that the board supports the CPU, and its BIOS/]);
  assert.doesNotMatch(stage.see, /first thing ASUS says/);
});

/** @param {Build} b @param {string} from */
const intoBoard = (b, from) => apply(b, [{ op: "unplug", id: plugId(b, "monitor", from) }, { op: "plug", kind: "monitor", from: "monitor", to: "board1.video" }]);
/** @param {BootRun} run */
const displayOf = (run) => /** @type {import("./src/pc/boot.js").Stage} */ (run.stages.find((stage) => stage.id === "display"));

test("a graphics card with no video outputs doesn't stop a monitor in the board that the CPU's own graphics drive, and nobody's told to plug it into the card", () => {
  const b = apply(intoBoard(clean(), "gpu1.video"), [{ op: "set", id: "gpu1", fact: "outputs", value: 0 }]);
  stopsAt(boot.bootRun(b), "display", [/The graphics card \(gpu1\) has no video outputs/]);
  const run = boot.bootRun(apply(b, [{ op: "set", id: "cpu1", fact: "graphics", value: true }]));
  assert.equal(run.through, true, run.summary);
  assert.equal(displayOf(run).state, "warns");
  assert.match(displayOf(run).fix ?? "", /gpu1\) has no video outputs, so leave the monitor in the board/);
  assert.doesNotMatch(displayOf(run).fix ?? "", /Plug the monitor into/);
});

test("a graphics card without its power cable stops only the monitor that's in it: in another card or the board it's a warning", () => {
  const two = apply(twoCards(), [{ op: "unplug", id: plugId(twoCards(), "pcie", "gpu1.power-1") }]);
  const other = boot.bootRun(two);
  assert.equal(other.through, true, other.summary);
  assert.equal(displayOf(other).state, "warns");
  assert.match(`${displayOf(other).see} ${displayOf(other).fix}`, /^gpu1 won't work\. .*gpu1's power sockets\.$/);
  stopsAt(boot.bootRun(apply(two, [{ op: "unplug", id: plugId(two, "monitor", "gpu2.video") }, { op: "plug", kind: "monitor", from: "monitor", to: "gpu1.video" }])), "display", [/gpu1\) needs its own power/]);
  const board = boot.bootRun(apply(intoBoard(two, "gpu2.video"), [{ op: "set", id: "cpu1", fact: "graphics", value: true }]));
  assert.equal(board.through, true, board.summary);
  assert.match(displayOf(board).see, /gpu1 won't work\./);
});
