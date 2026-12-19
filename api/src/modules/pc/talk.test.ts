import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyOps, boardSizes, changeWords, cpuPowerPins, emptyBuild, factSpecs, families, haves, kinds, limits, memTypes, nullFacts, opNames, placesOf, plugKinds, prefixes, psuForms, socketsOf, type Build, type Kind, type Op, type Part } from "./model.js";

const mcp = readFileSync(new URL("../../../../mcp/src/pc-tools.ts", import.meta.url), "utf8");

function listIn(name: string): string[] {
  const found = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(mcp);
  assert.ok(found !== null, name);
  return [...found[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function numberIn(name: string): number {
  const found = new RegExp(`export const ${name} = ([0-9]+);`).exec(mcp);
  assert.ok(found !== null, name);
  return Number(found[1]);
}

function patternIn(name: string): RegExp {
  const found = new RegExp(`export const ${name} = /(.+)/;`).exec(mcp);
  assert.ok(found !== null, name);
  return new RegExp(found[1]);
}

function shapesIn(): Record<string, Record<string, string>> {
  const block = /export const factShapes = \{\n([\s\S]*?)\n\} satisfies/.exec(mcp);
  assert.ok(block !== null, "factShapes");
  const shapes: Record<string, Record<string, string>> = {};
  for (const [, kind, body] of block[1].matchAll(/^ {2}(\w+): \{ ([^}]*) \},$/gm)) shapes[kind] = Object.fromEntries([...body.matchAll(/(\w+): (\w+)/g)].map((match) => [match[1], match[2]]));
  return shapes;
}

const shapeFor: Record<string, readonly string[]> = {
  whole: ["amount"],
  number: ["amount"],
  yes: ["yes"],
  socket: ["socket"],
  sockets: ["sockets"],
  chipset: ["chipset"],
  choice: ["family", "memType", "boardSize", "psuForm", "diskType", "diskForm", "modular"],
  choices: ["memTypes", "boardSizes", "psuForms"],
  m2: ["m2Slots"],
  m2Size: ["m2Size"],
  gpuPower: ["gpuPower"],
  cpuPower: ["cpuPower"],
};

function part<K extends Kind>(kind: K, id: string, facts: Record<string, unknown>, at: string | null = null): Part {
  return { id, kind, name: "Example", ref: null, guess: false, have: "need", paid: null, at, facts: { ...nullFacts(kind), ...facts } } as Part;
}

test("the lists Claude Code's and Jarvis's PC tools check a change against are the model's own", () => {
  assert.deepEqual(listIn("pcKinds"), [...kinds]);
  assert.deepEqual(listIn("pcOps"), [...opNames]);
  assert.deepEqual(listIn("pcPlugKinds"), [...plugKinds]);
  assert.deepEqual(listIn("pcHaves"), [...haves]);
  assert.deepEqual(listIn("pcMemTypes"), [...memTypes]);
  assert.deepEqual(listIn("pcBoardSizes"), [...boardSizes]);
  assert.deepEqual(listIn("pcPsuForms"), [...psuForms]);
  assert.deepEqual(listIn("pcCpuPowerPins"), [...cpuPowerPins]);
  assert.deepEqual(listIn("pcFamilies"), [...families]);
  const shown = /export const pcPrefixes = \{ ([^}]*) \}/.exec(mcp);
  assert.ok(shown !== null);
  assert.deepEqual(Object.fromEntries([...shown[1].matchAll(/(\w+): "(\w+)"/g)].map((match) => [match[1], match[2]])), { ...prefixes });
  assert.ok(numberIn("mostPcOps") <= limits.ops);
  assert.equal(numberIn("mostPence"), limits.pence);
});

test("the tools' facts are the model's, kind by kind, each with a value of the model's shape", () => {
  const shapes = shapesIn();
  assert.deepEqual(Object.keys(shapes), [...kinds]);
  for (const kind of kinds) {
    assert.deepEqual(Object.keys(shapes[kind] ?? {}), Object.keys(factSpecs[kind]), kind);
    for (const [fact, spec] of Object.entries(factSpecs[kind])) assert.ok(shapeFor[spec.type]?.includes(shapes[kind]?.[fact] ?? ""), `${kind}.${fact} is ${spec.type} in the model and ${shapes[kind]?.[fact]} in the tool`);
  }
});

test("every place and socket the most a build can have passes the tools' patterns, and a part id that isn't one doesn't", () => {
  const places = patternIn("placePattern");
  const sockets = patternIn("socketPattern");
  const ids = patternIn("partIdPattern");
  const most = {
    parts: [
      part("case", "case1", { bays35: 16, bays25: 16 }),
      part("board", "board1", { memorySlots: 4, pcieX16: 8, m2: Array.from({ length: 8 }, (_, index) => ({ id: `m2-${index + 1}`, sizes: null, pcie: null, sata: null, turnsOff: null })), sata: 16, caseFans: 12, cpuPower: ["8-pin", "8-pin", "4-pin"] }),
      part("gpu", "gpu99", { power: { six: 4, eight: 4, hpwr: 4 } }),
      part("storage", "disk1", { form: "3.5" }),
    ],
  };
  for (const place of placesOf(most)) assert.match(place.id, places, place.id);
  for (const socket of socketsOf(most)) {
    assert.match(socket.part, ids, socket.part);
    assert.match(socket.socket, sockets, socket.id);
  }
  for (const kind of kinds) for (const n of [1, 99]) assert.match(`${prefixes[kind]}${n}`, ids);
  for (const wrong of ["cpu0", "cpu100", "ram1", "c1", "CPU1"]) assert.doesNotMatch(wrong, ids, wrong);
});

test("what Phil hears back after \"add 32 gig of memory\" is the model's own fixed words, built from the checked result", () => {
  const start: Build = { ...emptyBuild(), parts: [part("case", "case1", {}), part("board", "board1", { memory: "DDR4", memorySlots: 4 }, "tray")] };
  const ops: Op[] = [{ op: "add", kind: "memory", facts: { type: "DDR4", sticks: 2, gbEach: 16 }, at: "dimm-a2" }, { op: "budget", pence: 40000 }];
  const done = applyOps(start, ops);
  assert.ok("build" in done);
  assert.deepEqual(done.made, ["mem1"]);
  assert.deepEqual(changeWords(start, ops), ["added memory (mem1): 32 GB DDR4 memory (2 × 16 GB)", "fitted mem1 in DIMM A2", "set the budget to £400"]);
  assert.deepEqual(done.build.parts.find((one) => one.id === "mem1")?.at, "dimm-a2");
});
