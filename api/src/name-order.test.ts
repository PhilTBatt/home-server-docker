import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { partsView, type Part } from "./modules/parts/drawer.js";
import { sameName, tally, type Play } from "./modules/party/party.js";
import { nameOrder } from "./name-order.js";

const names = ["Zip ties", "éclair", "Eclair", "Resistor 10k", "resistor 1k", "LED", "led", "Ångström", "angstrom", "", " a", "a", "10 mm", "9 mm", "naïve", "Naive", "straße", "Strasse", "O'Neill", "ONeill"];

test("the kept sorter puts names in the same order as asking for one each time", () => {
  for (const a of names) for (const b of names) assert.equal(Math.sign(nameOrder(a, b)), Math.sign(a.localeCompare(b, "en-GB", { sensitivity: "base" })), `${a} and ${b}`);
});

test("a list of names is sorted, and plays are added up, without setting up a sorter for each pair", () => {
  const real = String.prototype.localeCompare;
  let setUp = 0;
  String.prototype.localeCompare = function counted(this: string, other: string, ...given: [Intl.LocalesArgument?, Intl.CollatorOptions?]) {
    if (given.length > 0) setUp += 1;
    return real.call(this, other, ...given);
  };
  try {
    const part = (index: number): Part => ({ id: index.toString(16).padStart(8, "0"), name: `Part ${(index * 7) % 50}`, code: null, count: 1, want: null, place: null, deal: null, added: "2026-12-01T10:00:00.000Z", changed: "2026-12-01T10:00:00.000Z" });
    assert.equal(partsView(Array.from({ length: 200 }, (_, index) => part(index))).parts[0].name, "Part 0");
    const play = (index: number): Play => ({ id: index.toString(16).padStart(8, "0"), game: null, name: index % 2 === 0 ? "Made-up Game" : "made-up game", from: "2026-12-01T20:00:00.000Z", to: "2026-12-01T20:10:00.000Z", by: "phone" });
    assert.deepEqual(tally(Array.from({ length: 100 }, (_, index) => play(index)), new Date("2026-12-02T00:00:00.000Z"), null).map((one) => one.plays), [100]);
    assert.equal(sameName("Éclair", "eclair"), true);
  } finally {
    String.prototype.localeCompare = real;
  }
  assert.equal(setUp, 0);
});

test("nothing in the API sorts with a language and options given for each pair", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  const files = (readdirSync(src, { recursive: true }) as string[]).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  assert.ok(files.length > 300, String(files.length));
  const found = files.filter((name) => /\.localeCompare\([^()]*(?:\([^()]*\)[^()]*)*,\s*"[a-zA-Z-]+",\s*\{/.test(readFileSync(join(src, name), "utf8")));
  assert.deepEqual(found.map((name) => relative(src, join(src, name))), []);
});
