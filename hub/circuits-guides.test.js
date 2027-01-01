// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const course = await bundled("./src/circuits/lessons.ts");
const model = await bundled("./src/circuits/model.ts");
const geometry = await bundled("./src/circuits/geometry.ts");
/** @param {string} name */
const onDisk = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
/** @param {string} name */
const boardFile = (name) => onDisk(`./circuits/boards/${name}`);

/** @type {{ id: string, number: number, guide: any }[]} */
const guided = course.lessons.filter((/** @type {any} */ lesson) => lesson.guide !== undefined);
const lists = ["wiring", "meter", "checks", "setup", "trouble", "notCovered", "safety", "unconfirmed"];
/** @param {any} guide @returns {string[]} */
const linesOf = (guide) => [guide.intro, ...guide.parts.map((/** @type {any} */ part) => `${part.what}. ${part.note ?? ""}`), ...lists.flatMap((list) => guide[list])];
/** @param {string} id @returns {any} */
const guideOf = (id) => guided.find((lesson) => lesson.id === id)?.guide;

/**
 * @param {string} text
 * @returns {{ name: string, pin: number }[]}
 */
function pinsSaid(text) {
  /** @type {{ name: string, pin: number }[]} */
  const said = [];
  const one = String.raw`(GP\d+|GND|VBUS|VSYS|3V3\(OUT\)|3V3)`;
  for (const [, name, pin] of text.matchAll(new RegExp(`${one}(?: pin)?,? ?\\(?pin (\\d+)\\b(?! to\\b)`, "g"))) said.push({ name, pin: Number(pin) });
  for (const [, before, inside] of text.matchAll(/((?:GP\d+(?:, and |, | and | to )?){2,})[^.:;()]{0,12}\(pins ([\d, andto]+)\)/g)) {
    const names = [...before.matchAll(/GP\d+/g)].map(([name]) => name);
    let pins = [...inside.matchAll(/\d+/g)].map(([pin]) => Number(pin));
    if (pins.length === 2 && names.length > 2) pins = Array.from({ length: pins[1] - pins[0] + 1 }, (_, index) => pins[0] + index);
    assert.equal(pins.length, names.length, `as many pins as names: ${text}`);
    names.forEach((name, index) => said.push({ name, pin: pins[index] }));
  }
  return said;
}

test("wherever a build guide says a pin's name and its number together, they are the same pin of the real Pico", () => {
  let checked = 0;
  for (const { id, guide } of guided) {
    const said = linesOf(guide).flatMap(pinsSaid);
    if (id !== "controller") assert.ok(said.length >= 4, `${id} says ${said.length} pins by name and number`);
    for (const { name, pin } of said) {
      const real = model.picoPins[pin - 1];
      if (name === "GND") assert.equal(real?.role, "gnd", `${id}: pin ${pin} is ${real?.name}, not a ground`);
      else assert.equal(real?.name, name === "3V3" ? "3V3(OUT)" : name, `${id}: pin ${pin} is ${real?.name}, not ${name}`);
      checked += 1;
    }
  }
  assert.ok(checked > 80, `${checked} checked`);
  assert.deepEqual(pinsSaid("rows go to GP6, GP7, GP8, GP9 (pins 9 to 12), key 1 is GP6 to GP10 (pins 9 and 14), a GND, pin 3, and VSYS (pin 39)").map((one) => `${one.name}=${one.pin}`), ["GND=3", "VSYS=39", "GP6=9", "GP7=10", "GP8=11", "GP9=12", "GP6=9", "GP10=14"]);
});

/** @type {Record<string, string[]>} */
const programs = {
  pad: [guideOf("pad").code],
  lights: [guideOf("lights").code],
  glove: [guideOf("glove").code],
  "room-sensors": [boardFile("part_sensors.py")],
  "filament-sensor": [boardFile("filament_box.py")],
  "door-sensor": [boardFile("door.py")],
  "window-sensor": [boardFile("window.py")],
  "doorway-sensor": [boardFile("doorway.py")],
  "shortcut-pad": ["part_keypad.py", "part_dial.py", "part_oled.py", "part_buzz.py"].map(boardFile),
  "room-box": ["part_sensors.py", "part_light.py", "part_tags.py"].map(boardFile),
};

test("the pins a build guide has him wire are the pins its program uses, all of them and no other", () => {
  assert.deepEqual([...Object.keys(programs), "controller"].sort(), guided.map((lesson) => lesson.id).sort(), "every guide is here; the controller has nothing to wire");
  for (const [id, texts] of Object.entries(programs)) {
    const code = texts.join("\n");
    const used = new Set([
      ...[...code.matchAll(/\bPin\((\d+)/g)].map(([, pin]) => Number(pin)),
      ...[...code.matchAll(/^(?:SDA|SCL|MOTION|SIGNAL|SCK|MOSI|MISO|CS|RST|PIN) = (\d+)$/gm)].map(([, pin]) => Number(pin)),
      ...[...code.matchAll(/^(?:KEYS|ROWS|COLS) = [[(]([\d, ]+)[\])]$/gm)].flatMap(([, pins]) => pins.split(",").map(Number)),
    ]);
    const wired = new Set([...guideOf(id).wiring.join("\n").matchAll(/\bGP(\d+)/g)].map(([, pin]) => Number(pin)));
    assert.deepEqual([...wired].sort((a, b) => a - b), [...used].sort((a, b) => a - b), id);
  }
});

test("every wiring step and every set-up step says what to see when it's right", () => {
  const putOn = /\.uf2|BOOTSEL|RP2350|Thonny|main\.py/;
  for (const { id, guide } of guided) {
    for (const line of guide.wiring) assert.match(line, /\. Done when: [^]{20,}\.$/, `${id}: ${line}`);
    for (const line of guide.setup) assert.match(line, / Done when: [^]{10,}\.?$/, `${id}: ${line}`);
    const last = guide.setup.filter((/** @type {string} */ line) => !putOn.test(line));
    assert.ok(last.length >= 2, `${id}: once its program is on, the steps say how to try it`);
  }
  assert.match(onDisk("./src/circuits/ui/lesson-strip.tsx"), /const doneWords = " Done when: ";/);
  assert.match(onDisk("./circuits-code.css"), /\.cs-guide-done \{\s*display: block;/, "and it stands on a line of its own");
});

/** @type {[RegExp, RegExp][]} */
const things = [
  [/breadboard|\bboard's (?:plus|minus) rail/i, /breadboard/i],
  [/jumper wire|thin wire|a short wire/i, /jumper wire/i],
  [/\bmeter\b|\bbeeps\b/i, /multimeter/i],
  [/330 Ω/, /330 Ω/],
  [/\b1 (?:kΩ|kilohm)/, /\b1 (?:kΩ|kilohm)|two 1 kΩ/],
  [/10 kΩ/, /10 kΩ/],
  [/capacitor/i, /capacitor/i],
  [/\bdiode\b(?! setting)/i, /diode/i],
  [/transistor/i, /transistor/i],
  [/lever connector|ground connector|5 V connector/i, /lever connector/i],
  [/\bfuse\b/i, /fuse/i],
  [/screw terminal|adapter's/i, /screw terminal/i],
  [/STEMMA/, /STEMMA/],
  [/\bsolder(?:ed|ing)?\b(?! header)/i, /solder/i],
  [/\bcells\b/i, /AA cell/i],
  [/USB charger/i, /USB charger/i],
  [/12 V supply/i, /12 V DC supply/i],
  [/keypad/i, /keypad/i],
  [/\bdial\b/i, /dial board/i],
  [/magnet\b/i, /magnetic contact switch/i],
  [/battery box/i, /battery box/i],
];

test("whatever a build guide has him use or measure with is in its parts list, with how many", () => {
  for (const { id, guide } of guided) {
    const parts = guide.parts.map((/** @type {any} */ part) => part.what).join("\n");
    const steps = [...guide.wiring, ...guide.checks, ...guide.setup].join("\n");
    for (const [used, listed] of things) if (used.test(steps)) assert.match(parts, listed, `${id} uses ${used} and doesn't list it`);
    for (const part of guide.parts) {
      assert.ok(Number.isInteger(part.count) && part.count >= 1, part.what);
      assert.doesNotMatch(part.what, /^\d+ x |\d of them|soldering iron$/i, `${id}: "${part.count} × ${part.what}" reads as two counts`);
    }
  }
  assert.equal(guideOf("shortcut-pad").parts.some((/** @type {any} */ part) => /three AA cells/.test(part.what)), true);
});

test("the Pico is seated before anything is wired to it, and its pins are found the way round the lesson's own board has them", () => {
  for (const { id, guide } of guided) {
    if (id === "controller") continue;
    const seat = guide.wiring.findIndex((/** @type {string} */ line) => /[Pp]ress the Pico in|Seat the Pico/.test(line));
    const pin = guide.wiring.findIndex((/** @type {string} */ line) => /\bpin \d|\bGP\d/.test(line.replace(/^[^]*Seat the Pico[^]*$/, "")));
    assert.ok(seat >= 0 && seat < pin, `${id}: seated at ${seat}, first wired at ${pin}`);
  }
  const at = model.footprint("pico", "full", "c1", 0);
  /** @param {number} pin @returns {{ row: string, column: number }} */
  const place = (pin) => ({ row: at[pin - 1][0], column: Number(at[pin - 1].slice(1)) });
  const rows = geometry.rowNames;
  assert.ok(rows.indexOf(place(1).row) > rows.indexOf(place(40).row), "pin 1's side is the one nearest him");
  assert.deepEqual([place(1).column, place(20).column, place(40).column, place(21).column], [1, 20, 1, 20]);
  assert.match(guideOf("room-box").wiring[0], /at its left end.*Pins 1 to 20 then run left to right on the side nearest you, and pins 40 to 21 left to right on the far side/);
});

test("no pin is given more wires than it has free holes", () => {
  const circuit = { v: 1, board: "full", parts: [{ id: "pico1", kind: "pico", at: model.footprint("pico", "full", "c1", 0) }], wires: [], code: "" };
  const under = geometry.underPico(circuit);
  const free = ["a", "b", "c", "d", "e"].filter((row) => row !== "c" && !under.has(`${row}6`));
  assert.equal(free.length, 2, "a and b, outside the Pico");
  for (const { id, guide } of guided) {
    const near = guide.wiring.filter((/** @type {string} */ line) => !/^(?:At the door|Skip)/.test(line));
    for (const gpio of new Set([...near.join("\n").matchAll(/\bGP(\d+)/g)].map(([, one]) => Number(one)))) {
      const wires = near.filter((/** @type {string} */ line) => new RegExp(`\\b(?:SDA|SCL|OUT|\\((?:blue|yellow)\\))\\)? to GP${gpio}\\b`).test(line) || (/the same four wires/.test(line) && [4, 5].includes(gpio))).length;
      if (wires <= free.length) continue;
      const shared = near.find((/** @type {string} */ line) => line.includes(`a wire from GP${gpio} `) || line.includes(`one from GP${gpio} `));
      assert.match(shared ?? "", /to an empty column.*two free holes/, `${id}: ${wires} wires to GP${gpio}, which has ${free.length} free holes`);
    }
  }
  assert.match(guideOf("shortcut-pad").wiring.join("\n"), /use the SDA column, and for SCL to GP5 the SCL column/);
});

test("the checks go in the order they can be done: everything with the power off, then the power, then what needs the program running", () => {
  for (const { id, guide } of guided) {
    if (id === "controller") continue;
    const { checks } = guide;
    const on = checks.findIndex((/** @type {string} */ line) => /\bplug(?:ged)? (?:in\b|the (?:USB|supply))/i.test(line) || /^DC volts/.test(line));
    assert.ok(on >= 2, `${id}: ${on} checks before the power`);
    for (const line of checks.slice(0, on)) assert.doesNotMatch(line, /DC volts/, `${id}: ${line}`);
    for (const line of checks.slice(on)) if (/continuity|must not beep/i.test(line)) assert.match(line, /later|every plug out/, `${id}: ${line}`);
    for (const line of checks) if (/^(?:DC volts|.*reads about 3(?:\.3)? V with|.*dipping)/.test(line)) assert.match(line, /After the set-up|Still running|At the door|On the Pico's|only then/i, `${id}: ${line}`);
    assert.doesNotMatch(guide.safety.join("\n"), /[Cc]heck the meter's (?:three )?readings before the first power-up/, `${id}: one of those readings needs the power`);
  }
  for (const id of ["room-sensors", "filament-sensor", "shortcut-pad", "room-box", "pad", "glove"]) assert.match(guideOf(id).checks.join("\n"), /[Pp]ull (?:it|the lead) out either way, because the set-up starts with it out/, id);
  const sheet = onDisk("./src/circuits/ui/lesson-strip.tsx");
  assert.ok(sheet.includes('title="Using the meter"') && sheet.indexOf('title="Using the meter"') < sheet.indexOf('data-jump="wiring"') && sheet.indexOf('data-jump="wiring"') < sheet.indexOf("items={guide.checks}") && sheet.indexOf("items={guide.checks}") < sheet.indexOf("items={guide.setup}"), "how to use the meter comes before the first step that uses it");
  assert.doesNotMatch(sheet, /Check with a meter before plugging in/, "some of them need it plugged in");
});

test("what waits until the rest works says so: the motor, the lamp and the tag reader, the door's own beam, the batteries, the glove and the fixing up", () => {
  const cut = { "shortcut-pad": /^The buzz motor, last/, "room-box": /^The lamp, with everything unplugged/, "doorway-sensor": /^At the door, / };
  for (const [id, first] of Object.entries(cut)) {
    const { wiring } = guideOf(id);
    const at = wiring.findIndex((/** @type {string} */ line) => first.test(line));
    assert.ok(at > 0, id);
    assert.match(wiring[at - 1], /[Ss]top here and (?:do|go on to) the checks and the set-up/, `${id}: he's told to stop before it`);
  }
  for (const line of guideOf("doorway-sensor").wiring.slice(5)) assert.match(line, /^At the door, /);
  assert.match(guideOf("glove").wiring.at(-2), /^Later, once it works from USB, .*measure it before it joins anything.*Take the cells out again\./);
  assert.match(guideOf("glove").wiring.at(-1), /^Later, the holder with its cells still out: holder plus to the diode's plain end/);
  for (const id of ["door-sensor", "window-sensor", "filament-sensor", "room-sensors", "glove"]) {
    assert.doesNotMatch(guideOf(id).wiring.join("\n"), /\b(?:Fix the switch|Mount the board|Keep the Pico outside)/, `${id}: it's put up in the set-up, once it works`);
    const { setup } = guideOf(id);
    const works = setup.findIndex((/** @type {string} */ line) => /House, then Sensors|gesture tap/.test(line));
    const put = setup.findIndex((/** @type {string} */ line) => /^(?:At the (?:door|window|filament box)|On the (?:shelf|glove))[^:]*: /.test(line));
    assert.ok(works >= 0 && put > works, `${id}: works at ${works}, put up at ${put}`);
  }
});

const figure = { black: 0, brown: 1, red: 2, orange: 3, yellow: 4, green: 5, blue: 6, violet: 7, grey: 8, white: 9 };

test("every resistor's bands are its value, with four bands and with five", () => {
  let checked = 0;
  for (const { id, guide } of guided) {
    for (const part of guide.parts) {
      for (const [, before, four, five] of `${part.what} ${part.note ?? ""}`.matchAll(/([^]*?)[Bb]ands ([a-z]+, [a-z]+, [a-z]+), then gold, or ([a-z]+, [a-z]+, [a-z]+, [a-z]+, [a-z]+)/g)) {
        const [amount, times] = /(\d+) ?(kΩ|kilohm|Ω)[^\d]*$/.exec(before.replace(/300 to 500 Ω/, ""))?.slice(1) ?? [];
        const ohms = Number(amount) * (times === "Ω" ? 1 : 1000);
        const digits = (/** @type {string} */ names) => names.split(", ").map((name) => figure[/** @type {keyof typeof figure} */ (name)]);
        const [a, b, tens] = digits(four);
        const [c, d, e, more] = digits(five);
        assert.deepEqual([(a * 10 + b) * 10 ** tens, (c * 100 + d * 10 + e) * 10 ** more], [ohms, ohms], `${id}: ${amount} ${times}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, 5, "330 Ω twice, 1 kΩ twice and 10 kΩ");
});

test("the transistor's legs are said the same way everywhere, the way the studio draws a PN2222A, before he wires one", () => {
  assert.match(onDisk("./src/circuits/model.ts"), /npn: \{ prefix: "q", name: "NPN transistor \(PN2222A\)", legs: \["e", "b", "c"\]/);
  for (const id of ["shortcut-pad", "doorway-sensor"]) {
    const guide = guideOf(id);
    const legs = [...guide.wiring, ...guide.checks].filter((/** @type {string} */ line) => /from left to right/.test(line) && /emitter, base, collector/.test(line));
    assert.equal(legs.length, 1, `${id}: said once`);
    assert.match(legs[0], /flat face towards you/);
    assert.match(legs[0], /P2N2222A/);
    assert.match([...guide.wiring, ...guide.checks].join("\n"), /reads slightly higher/, `${id}: and the meter tells the emitter from the collector`);
  }
  const { wiring } = guideOf("doorway-sensor");
  const legs = wiring.findIndex((/** @type {string} */ line) => line.includes("emitter, base, collector"));
  const plus = wiring.findIndex((/** @type {string} */ line) => line.includes("the 12 V supply's plus"));
  const used = wiring.findIndex((/** @type {string} */ line) => line.includes("blue lead to the collector"));
  assert.ok(plus > 0 && legs > plus && used > legs, "which end of the supply is plus, then which leg is which, then the wiring");
  const pad = guideOf("shortcut-pad").wiring.find((/** @type {string} */ line) => line.startsWith("The buzz motor, last"));
  assert.match(pad, /First find the transistor's three legs, as the checks say\. GP22/);
});

test("a push button in the keypad's place goes between the same two pins as the key it stands for, on two legs that a press joins and nothing else does", () => {
  const { wiring, checks } = guideOf("shortcut-pad");
  const words = wiring.find((/** @type {string} */ line) => line.startsWith("Real push buttons work in the keypad's place"));
  assert.match(words, /nothing in the program changes/);
  const file = boardFile("part_keypad.py");
  /** @param {string} name */
  const list = (name) => (new RegExp(`^${name} = \\(([^)]*)\\)$`, "m").exec(file)?.[1] ?? "").split(",").map((one) => one.trim().replace(/"/g, ""));
  const [rows, cols, names] = [list("ROWS").map(Number), list("COLS").map(Number), list("NAMES").map((name) => ({ star: "*", hash: "#" })[name] ?? name.toUpperCase())];
  const groups = Object.fromEntries([...words.matchAll(/([\dA-D*#](?: [\dA-D*#]){3}) on GP(\d+)/g)].map(([, keys, gpio]) => [Number(gpio), keys.split(" ")]));
  assert.deepEqual(Object.keys(groups).map(Number), [...rows, ...cols]);
  names.forEach((name, index) => {
    const row = rows[Math.floor(index / 4)];
    const col = cols[index % 4];
    assert.ok(groups[row].includes(name) && groups[col].includes(name), `${name} is GP${row} and GP${col}`);
  });
  for (const [, key, row, col] of `${words} ${checks.join(" ")}`.matchAll(/key ([\dA-D]) (?:goes between|between|is|held,) GP(\d+) (?:and|to) GP(\d+)/g)) {
    const index = names.indexOf(key);
    assert.deepEqual([Number(row), Number(col)], [rows[Math.floor(index / 4)], cols[index % 4]], `key ${key}`);
  }
  const legs = wiring[wiring.indexOf(words) + 1];
  assert.match(legs, /the two legs that face each other across the gap are a pair, as the studio's own button is drawn\. So use two legs on a diagonal/);
  const nets = geometry.netsOf({ v: 1, board: "full", parts: [{ id: "btn1", kind: "button", at: ["e30", "e32", "f30", "f32"] }], wires: [], code: "" });
  const net = (/** @type {string} */ hole) => nets.get(model.stripOf(hole));
  assert.equal(net("e30"), net("f30"), "two that face each other are joined with nothing pressed");
  assert.notEqual(net("e30"), net("f32"), "two on a diagonal aren't");
  const find = wiring.findIndex((/** @type {string} */ line) => line.startsWith("Find out which of the keypad's leads is which before it joins the Pico"));
  assert.ok(find > 0 && wiring[find + 1].startsWith("Keypad: rows 1 to 4"), "the leads are found before they're wired, not after");
});

test("every button and page a build guide names is on the hub's own pages under that name", () => {
  const pages = [onDisk("./index.html"), onDisk("./gadgets-pico.js"), onDisk("./gadgets-card.js"), onDisk("./room-lights.js"), readFileSync(new URL("./sections.js", import.meta.url), "utf8")].join("\n");
  const names = new Set();
  for (const { guide } of guided) {
    for (const line of [...guide.wiring, ...guide.checks, ...guide.setup, ...guide.trouble]) {
      for (const [, name] of line.matchAll(/\b(?:tap|then) (?:the plus \()?([A-Z][\w'-]*(?:\.py)?(?: (?!and\b|on\b|under\b|for\b|with\b|when\b|then\b|in\b)[\w'-]+(?:\.py)?)*)/g)) names.add(name);
    }
  }
  for (const wanted of ["Add a gadget", "Add it", "Update now", "What's fitted", "Save what's fitted", "Start", "Close", "Save gadget-setup.py", "Sensors"]) assert.ok(names.has(wanted), `the guides say ${wanted}: ${[...names].join(", ")}`);
  for (const name of names) if (!/^(?:Thonny|Set up|Run |OUT)/.test(name)) assert.ok(pages.includes(name), `"${name}" isn't on a page`);
  for (const { id, guide } of guided) for (const line of guide.setup) if (line.includes("Start from a board case")) assert.match(line, /\(needs MODEL_DESIGN on\) and tap Start\./, `${id}: picking one does nothing until Start`);
});

test("nothing he follows to run a set-up file promises how long an old program stays stopped: a robot's is back a second after Stop, so a missed one says lead out and in, then Stop, then Run", () => {
  assert.match(boardFile("gadget_link.py"), /machine\.WDT\(timeout=8000\)/);
  assert.match(boardFile("part_wheels.py"), /^DOG_MS = 1000$[^]*machine\.WDT\(timeout=DOG_MS\)/m);
  const again = /pull the lead out and in, press Stop in the first few seconds, then Run/i;
  const page = onDisk("./index.html");
  assert.match(page.slice(page.indexOf('id="gadgets-file"'), page.indexOf('id="gadgets-fitted-form"')), again);
  assert.doesNotMatch(page, /8 seconds after Stop/);
  const readme = onDisk("../README.md");
  const steps = readme.slice(readme.indexOf("- **Once per Pico, on your Windows laptop"), readme.indexOf("- **The Nunchuk** (kind `nunchuk`)"));
  assert.match(steps, again);
  assert.match(steps, /about 8 seconds after a Stop, and a robot's or a trolley's after one/);
  for (const { id, guide } of guided) {
    const lines = guide.setup.filter((/** @type {string} */ line) => /\bthen Run\b|press Run\b/.test(line));
    for (const line of lines) assert.doesNotMatch(line, /8 seconds/, id);
    if (guide.setup.some((/** @type {string} */ line) => line.includes("gadget-setup.py"))) assert.match(lines.join("\n"), again, id);
  }
  assert.match(guideOf("shortcut-pad").trouble.join("\n"), again);
  const byHand = guideOf("doorway-sensor").setup;
  assert.match(byHand.join("\n"), /If this Pico has been a gadget, press Stop right before each save, because its old program soon restarts\. Open each file/);
  assert.match(byHand.join("\n"), /with main\.py open, press Stop, then Run\./);
});

test("the pad's small screen goes dark by itself, and the guide says so before it blames a wire", () => {
  const lit = Number(/^SHOW_MS = (\d+)$/m.exec(boardFile("part_oled.py"))?.[1]) / 1000;
  const { setup, trouble } = guideOf("shortcut-pad");
  const name = setup.find((/** @type {string} */ line) => line.includes("shows the gadget's name"));
  assert.ok(name.includes(`shows the gadget's name for ${lit} seconds and goes dark, and any key lights it again.`), name);
  assert.match(name, /Done when: the small screen shows the gadget's name, or it's dark and pressing key 1 lights it\.$/);
  const dark = trouble.findIndex((/** @type {string} */ line) => /^The screen goes dark/.test(line));
  assert.equal(dark, 0);
  assert.ok(trouble[dark].startsWith(`The screen goes dark: it does that by itself ${lit} seconds after it last said something, so press a key first. If no key lights it, pull the lead out and read the letters`), trouble[dark]);
});

test("a build with no gadget's program is kept as main.py only once it has been tried from the laptop, and what he sees then needs no laptop, or says it's in Thonny", () => {
  for (const id of ["pad", "lights", "glove"]) {
    const { setup, parts } = guideOf(id);
    const keep = setup.findIndex((/** @type {string} */ line) => line.startsWith("To keep it: press Stop, then save it onto the Pico, not the laptop, as main.py."));
    const run = setup.findIndex((/** @type {string} */ line) => line.startsWith("Copy the code below"));
    const tried = setup.findLastIndex((/** @type {string} */ line) => /^(?:With the program|Still) running/.test(line));
    assert.ok(run >= 0 && tried > run && keep === tried + 1, `${id}: run at ${run}, last tried at ${tried}, kept at ${keep}`);
    if (id === "glove") {
      assert.doesNotMatch(guideOf(id).code, /Pin\(\d+, Pin\.OUT|neopixel/, "it lights nothing, so there's nothing to see with no laptop");
      assert.match(setup[keep], /Done when: Files in the View menu lists main\.py under the Raspberry Pi Pico, and Ctrl-D in the shell.*brings the lines starting move back with Run not pressed\.$/);
      assert.match(guideOf(id).code, /print\("move /);
    } else {
      assert.match(setup[keep], /Done when: with the .*in a USB charger.* no laptop near, /, id);
      assert.ok(parts.some((/** @type {any} */ part) => part.what === "USB charger"), id);
    }
  }
});

test("every button a spoken walk-through says to tap is on the hub's own pages under that name", () => {
  const spoken = onDisk("../api/src/modules/guides/guides.ts");
  const names = new Set();
  for (const [, name] of spoken.matchAll(/\b[Tt]ap (?:the plus \()?([A-Z][\w'-]*(?:\.py)?(?: (?!and\b|on\b|under\b|for\b|with\b|when\b|then\b|once\b)[\w'-]+(?:\.py)?)*)/g)) names.add(name);
  for (const [, name] of spoken.matchAll(/tap Make the file, then (Save gadget-setup\.py)/g)) names.add(name);
  for (const wanted of ["Add a gadget", "Add it", "Look again", "Make the file", "Save gadget-setup.py", "What's fitted", "Save what's fitted", "Update now", "Clear the fault", "Start"]) assert.ok(names.has(wanted), `the walk-throughs say ${wanted}: ${[...names].join(", ")}`);
  const pages = ["./index.html", "./gadgets-pico.js", "./room-door.js", "./drive.html", "./drive-menu.js", "./drive-camera.js", "./src/forge/ui/door.tsx"].map(onDisk).join("\n");
  for (const name of names) assert.ok(pages.includes(name), `"${name}" isn't on a page`);
  assert.ok(pages.includes(">One step on the server is missing</h3>") && spoken.includes("If that box says One step on the server is missing, run the command it shows"));
});
