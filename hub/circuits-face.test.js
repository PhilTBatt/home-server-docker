// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bench, files, onDisk } from "./circuits-pico-bench.js";

const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");
const parts = { "dots.py": files.boardShared["dots.py"], "part_face.py": files.boardShared["part_face.py"] };

/** @param {any} run @param {number} most */
async function finish(run, most) {
  for (let turn = 0; turn < most * 20 && !run.state.ended; turn += 1) {
    run.until(() => run.state.ended, 0.05);
    await new Promise((next) => setTimeout(next, 0));
  }
  assert.equal(run.state.ended, true, run.state.text);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(run.state.faults, []);
}

/** @param {any} run @param {string} word */
const said = (run, word) => run.lines().filter((/** @type {string} */ line) => line.startsWith(`${word} `)).map((/** @type {string} */ line) => JSON.parse(line.slice(word.length + 1)));

/** @param {string} drawn */
const picture = (drawn) => drawn.trim().split(/\s+/).map((row) => Number.parseInt(row.replaceAll("#", "1").replaceAll(".", "0"), 2));

test("the light grid is drawn by the Pico's own hardware from sixteen pins: the picture asked for and no other dot, two at a time, whichever way round its rows go", async () => {
  const run = bench(`import time
from machine import mem32
import dots
grid = dots.Dots()
rows = (0, 0b11100111, 0b10100101, 0b10000001, 0b11100111, 0b11111111, 0, 0)
for low in (False, True):
    grid.flipped = low
    grid.show(rows, 100)
    ring = [mem32[grid.at + n * 4] for n in range(32)]
    left = grid.dma.count
    pins = []
    time.sleep_ms(400)
    for _ in range(100):
        pins.append(mem32[0xD0000004] & 0xFFFF)
        time.sleep_ms(7)
    print("ring", ring)
    print("pins", pins)
    print("moved", left - grid.dma.count)
print("legs", [list(dots.ROWS), list(dots.COLUMNS)])
for bright in (100, 12, 5, 0):
    grid.show(rows, bright)
    print("lit", [sum((mem32[grid.at + n * 8] >> 16) + dots.LEAST for n in range(16) if mem32[grid.at + n * 8] & 0xFFFF), sum((mem32[grid.at + n * 4] >> 16) + dots.LEAST for n in range(32))])
grid.dma.active(0)
grid.keep()
print("again", 1 if grid.dma.active() else 0)
grid.machine.active(0)
grid.dma.close()
class Taken:
    def __init__(self, number, *more, **rest):
        if number < 6:
            raise ValueError("claimed")
        self.number = number
class Rp2:
    StateMachine = Taken
dots.names["rp2"] = Rp2
print("spare", dots.spare()[0])
Rp2.StateMachine = lambda *more, **rest: Taken(0)
try:
    dots.spare()
except ValueError:
    print("full", 1)
`, parts);
  await finish(run, 60);
  const [[rows, columns]] = said(run, "legs");
  assert.deepEqual([...rows, ...columns].sort((a, b) => a - b), Array.from({ length: 16 }, (_, leg) => leg + 1), "every leg once");
  const wanted = picture("........ ###..### #.#..#.# #......# ###..### ######## ........ ........");
  const rings = said(run, "ring");
  const pins = said(run, "pins");
  assert.equal(rings.length, 2);
  rings.forEach((/** @type {number[]} */ ring, /** @type {number} */ low) => {
    /** @type {number[]} */
    const drawn = new Array(8).fill(0);
    const words = ring.map((word) => word & 0xffff);
    for (const word of words.filter((one) => one !== 0)) {
      const set = low === 1 ? word ^ 0xffff : word;
      let lit = 0;
      rows.forEach((/** @type {number} */ row, /** @type {number} */ y) => columns.forEach((/** @type {number} */ column, /** @type {number} */ x) => {
        if (((set >> (row - 1)) & 1) === 1 && ((set >> (column - 1)) & 1) === 0) {
          drawn[y] |= 128 >> x;
          lit += 1;
        }
      }));
      assert.ok(lit === 1 || lit === 2, "never more than two dots share a leg");
    }
    assert.deepEqual(drawn, wanted);
    assert.ok(pins[low].every((/** @type {number} */ one) => words.includes(one)), "the pins only ever show what the picture holds");
    assert.ok(new Set(pins[low]).size > 2, "and they go round it");
  });
  assert.ok(said(run, "moved").every((/** @type {number} */ moved) => moved > 50), "with nothing in the program drawing it");
  const lit = said(run, "lit");
  assert.deepEqual(lit.map((/** @type {number[]} */ one) => one[0]), [16 * 250, 16 * 30, 16 * 12, 0]);
  assert.ok(lit.every((/** @type {number[]} */ one) => one[1] >= 4000 && one[1] <= 4048), "a whole picture takes about 4 ms however bright it is");
  assert.deepEqual([said(run, "spare"), said(run, "full")], [[6], [1]], "it leaves alone a machine the Wi-Fi chip has, and says so when none is free, not that the grid is missing");
  assert.deepEqual(said(run, "again"), [1], "it's started again if its count runs out");
});

const faceBench = `import json
import part_face as face
names = face.names
class Grid:
    flipped = False
    def __init__(self):
        self.shown = []
    def keep(self):
        pass
    def show(self, rows, bright):
        self.shown.append([list(rows), bright, self.flipped])
class Link:
    status = 200
    told = {}
    options = {"rowslow": False}
    asks = []
    def ask(self, method, path):
        self.asks.append(path)
        return self.status, {"face": self.told, "options": self.options}
link = Link()
grid = Grid()
names["dots"].Dots = lambda: grid
face.start(link, {"options": {}})
T = names["asked"]
def go(start, ms, every=20):
    grid.shown.clear()
    names["drawn"] = None
    names["time"].at = start
    for at in range(start, start + ms, every):
        names["time"].at = at
        face.step(at)
    return grid.shown
class Clock:
    at = 0
    def ticks_ms(self): return self.at
    def ticks_diff(self, a, b): return a - b
    def ticks_add(self, a, b): return a + b
names["time"] = Clock()
names["asked"] = -names["ASK"]
for name in ("heard", "look_at", "mouth_at"):
    names[name] = 0
names["blink_at"] = 2000
def tell(word, told, ms=9000, at=[1000]):
    link.told = told
    shown = go(at[0], ms)
    at[0] += ms
    print(word, json.dumps(shown))
`;

test("the face blinks and looks about when nothing's on, squints while he thinks, opens wide to listen, moves a mouth to talk and shuts its eyes at bedtime", async () => {
  const run = bench(`${faceBench}
class InTurn:
    used = {}
    def choice(self, some):
        one = min(some, key=lambda each: self.used.get(each, 0))
        self.used[one] = self.used.get(one, 0) + 1
        return one
    def randint(self, least, most):
        return (least + most) // 2
names["random"] = InTurn()
tell("idle", {"eyes": "awake"}, 20000)
for state in ("thinking", "listening", "speaking"):
    tell(state, {"eyes": "awake", "show": state})
tell("asleep", {"eyes": "asleep"})
tell("night", {"eyes": "asleep", "show": "speaking", "dim": True})
tell("late", {"eyes": "asleep", "show": "speaking"}, 1000)
tell("dark", {"eyes": "dark"})
face.rest()
print("held", json.dumps(grid.shown[-1][0]))
tell("odd", {"eyes": "winking", "show": "dancing"}, 1000)
tell("back", {"eyes": "awake"}, 1000)
print("asks", json.dumps([link.asks[0], len(set(link.asks))]))
`, parts);
  await finish(run, 120);
  /** @param {string} word */
  const shown = (word) => said(run, word)[0].map((/** @type {[number[], number, boolean]} */ [rows]) => rows.map((row) => row.toString(2).padStart(8, "0").replaceAll("0", ".").replaceAll("1", "#")).join(" "));
  /** @param {string} word */
  const levels = (word) => [...new Set(said(run, word)[0].map((/** @type {[number[], number, boolean]} */ one) => one[1]))];
  const idle = new Set(shown("idle"));
  const open = "........ ........ .##..##. .##..##. .##..##. .##..##. ........ ........";
  assert.ok(idle.has(open));
  assert.ok(idle.has("........ ........ ##..##.. ##..##.. ##..##.. ##..##.. ........ ........") && idle.has("........ ........ ..##..## ..##..## ..##..## ..##..## ........ ........"), "he looks both ways");
  assert.ok([...idle].some((one) => /^(\.{8} ){5}\S*#\S* (\.{8} ?){2}$/.test(one)), "and blinks");
  const thinking = new Set(shown("thinking"));
  assert.deepEqual([...thinking].slice(-3).sort(), ["........ ........ ........ ##..##.. ##..##.. ........ ........ ........", "........ ........ ........ .##..##. .##..##. ........ ........ ........", "........ ........ ........ ..##..## ..##..## ........ ........ ........"].sort());
  assert.ok(shown("listening").includes("........ ........ ###..### ###..### ###..### ###..### ........ ........"));
  const talking = new Set(shown("speaking").slice(1).map((/** @type {string} */ one) => one.split(" ").slice(5).join(" ")));
  assert.deepEqual([...talking].sort(), ["..####.. ........ ........", "..####.. ..####.. ........", "..####.. ..#..#.. ..####.."].sort());
  const shut = "........ ........ ........ #.#..#.# .#....#. ........ ........ ........";
  assert.deepEqual([shown("asleep").at(-1), levels("asleep").at(-1)], [shut, 5]);
  assert.equal(new Set(shown("asleep").slice(-1)).size, 1);
  assert.equal(levels("night").at(-1), 12, "woken at bedtime he's dim");
  assert.deepEqual(levels("late"), [12], "and dim too when bedtime starts while he's talking");
  assert.deepEqual(said(run, "held"), [new Array(8).fill(0)], "dark stays dark while an update is fetched");
  assert.equal(shown("dark").at(-1), Array(8).fill("........").join(" "));
  assert.equal(shown("odd").at(-1), Array(8).fill("........").join(" "), "a word it doesn't know changes nothing");
  assert.equal(levels("back").at(-1), 100);
  assert.deepEqual(said(run, "asks")[0], ["/gadgets/mine?face=1", 1]);
  for (const word of ["idle", "thinking", "listening", "speaking", "asleep", "night"]) for (const [rows] of said(run, word)[0]) {
    let pairs = 0;
    for (let column = 0; column < 8; column += 1) pairs += Math.ceil(rows.filter((/** @type {number} */ row) => (row & (128 >> column)) !== 0).length / 2);
    assert.ok(pairs <= 16, `${word} fits the sixteen turns`);
  }
});

test("a face that can't hear the hub shuts its eyes, asks less often, and wakes when it hears again; the rows option turns the grid over at once", async () => {
  const run = bench(`${faceBench}
link.told = {"eyes": "dark"}
face.start(link, {"options": {}})
names["time"].at = 0
face.step(0)
print("first", json.dumps(grid.shown))
link.status = 0
names["eyes"] = "asleep"
names["asked"] = -names["ASK"]
print("alone", json.dumps(go(0, 400)))
link.status = 200
names["wait"] = names["ASK"]
tell("here", {"eyes": "awake", "show": "thinking"}, 1000)
link.status = 0
link.asks.clear()
tell("soon", {}, 14000)
tell("lost", {}, 46000)
print("tries", len(link.asks))
link.status = 200
tell("found", {"eyes": "awake"}, 31000)
link.options = {"rowslow": True}
tell("turned", {"eyes": "awake"}, 500)
face.rest()
print("rest", json.dumps(grid.shown[-1:]))
`, parts);
  await finish(run, 120);
  const shut = [0, 0, 0, 0b10100101, 0b01000010, 0, 0, 0];
  assert.deepEqual(said(run, "first")[0], [[new Array(8).fill(0), 5, false]], "the first thing it draws is what the hub said, so a restart in a lockdown shows nothing");
  assert.deepEqual(said(run, "alone")[0], [[shut, 5, false]], "and with no hub at the start its eyes are shut and dim");
  assert.equal(said(run, "soon")[0].at(-1)[1], 100, "a short gap changes nothing");
  assert.ok(said(run, "lost")[0].length <= 8, "and it shuts its eyes soon after fifteen seconds");
  assert.deepEqual(said(run, "lost")[0].at(-1).slice(0, 2), [shut, 5]);
  assert.ok(said(run, "tries")[0] <= 8, "it doesn't hammer a hub that's down");
  assert.equal(said(run, "found")[0].at(-1)[1], 100);
  assert.equal(said(run, "found")[0].at(-1)[2], false);
  assert.equal(said(run, "turned")[0].at(-1)[2], true);
  assert.deepEqual(said(run, "rest")[0][0].slice(0, 2), [shut, 5], "asleep while an update is fetched");
});

test("the face's files are small, wired like the kit's own check, open nothing of their own, and the notes name them", async () => {
  for (const name of ["dots.py", "part_face.py"]) {
    assert.equal(files.boardShared[name], onDisk(name), name);
    assert.ok(onDisk(name).length < 5000, name);
    assert.equal(/import (socket|ssl|network|requests)|open\(/.test(onDisk(name)), false, name);
    assert.ok(notes.includes(`\`${name}\``), name);
  }
  const check = readFileSync(new URL("./src/circuits/kit-code.ts", import.meta.url), "utf8");
  for (const word of ["ROWS", "COLUMNS"]) assert.equal(new RegExp(`^${word} = .*$`, "m").exec(onDisk("dots.py"))?.[0], new RegExp(`^${word} = .*$`, "m").exec(check)?.[0], word);
  assert.deepEqual(files.partFiles.face, ["dots.py", "part_face.py"]);
});
