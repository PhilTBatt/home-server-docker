// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const owned = await bundled("./src/circuits/owned.ts");
const { starters } = await bundled("./src/circuits/starters.ts");

/**
 * @param {string} name
 * @param {number} [count]
 * @param {string | null} [place]
 */
const entry = (name, count = 5, place = "A3") => ({ id: "0000a001", name, count, place });
/**
 * @param {string} kind
 * @param {Record<string, unknown>} [more]
 */
const need = (kind, more = {}) => ({ key: kind, kind, count: 1, words: kind, ...more });
/**
 * @param {any} wanted
 * @param {string} name
 * @param {number} [count]
 */
const how = (wanted, name, count = 5) => owned.matchNeed(wanted, [entry(name, count)]).how;

test("a resistor is sure only with the kind's word and its value, in any common spelling", () => {
  const r330 = need("resistor", { value: 330 });
  for (const name of ["330R resistors", "Resistors 330Ω", "330 ohm resistor", "Res 0.33k", "330R", "resistor 330 ohms 1/4W", "Resistors 330"]) assert.equal(how(r330, name), "sure", name);
  const r4k7 = need("resistor", { value: 4700 });
  for (const name of ["4k7 resistors", "Resistor 4.7k", "4700 ohm resistors", "Resistors 4.7 kΩ", "resistor 4K7"]) assert.equal(how(r4k7, name), "sure", name);
  assert.equal(how(need("resistor", { value: 2200000 }), "2M2 resistor"), "sure");
  const r220 = need("resistor", { value: 220 });
  for (const name of ["220 kΩ resistors", "220 k ohm resistor", "220 MΩ resistor", "220 meg resistor"]) assert.equal(how(r220, name), "none", `${name} isn't 220 ohms`);
  assert.equal(how(r220, "Resistors 220 pcs 1%"), "guess");
  assert.equal(how(need("resistor", { value: 10 }), "1k resistor 10%"), "none", "how close it's made to isn't its value");
  for (const name of ["resistor 220", "220 ohm resistor", "220 R resistor"]) assert.equal(how(r220, name), "sure", name);
  assert.equal(how(r330, "Resistor kit"), "guess");
  assert.equal(how(r330, "Resistors 100 pcs"), "guess", "a count of pieces isn't a value");
  for (const name of ["4k7 resistors", "10k resistor", "330R trimmer", "Photoresistor", "LDR", "330 nF capacitor", "Blue thing 330"]) assert.equal(how(r330, name), "none", name);
});

test("capacitors read nF, uF and the three-digit code; LEDs need their colour; a different value or colour is no match at all", () => {
  const c100n = need("capacitor", { value: 1e-7 });
  for (const name of ["Capacitors 100nF", "Ceramic cap 0.1uF", "Capacitor 104", "cap 100 nF", "Capacitor 0.1µF", "capacitors 100n"]) assert.equal(how(c100n, name), "sure", name);
  assert.equal(how(need("capacitor", { value: 4.7e-4 }), "Electrolytic 470uF 16V"), "sure");
  assert.equal(how(c100n, "Capacitor assortment"), "guess");
  assert.equal(how(c100n, "Capacitors 10uF"), "none");
  const red = need("led", { colour: "red" });
  assert.equal(how(red, "Red LEDs 5mm"), "sure");
  assert.equal(how(red, "LEDs 5mm"), "guess");
  assert.equal(how(red, "Green LEDs"), "none");
  assert.equal(how(red, "LED strip red"), "none");
  assert.equal(how(red, "RGB LED"), "none");
});

test("each kind has its own words, and lookalikes aren't mixed up", () => {
  /** @type {[string, Record<string, unknown>, string, string][]} */
  const cases = [
    ["button", {}, "Tactile buttons", "sure"],
    ["button", {}, "Switches", "guess"],
    ["button", {}, "Slide switches", "none"],
    ["switch", {}, "Slide switches SPDT", "sure"],
    ["switch", {}, "Switches", "guess"],
    ["switch", {}, "Tactile switches", "none"],
    ["pot", { value: 10000 }, "10k potentiometer", "sure"],
    ["pot", { value: 10000 }, "Trimmer pots", "guess"],
    ["diode", {}, "1N4148 diodes", "sure"],
    ["diode", {}, "Diodes", "guess"],
    ["diode", {}, "Light emitting diode", "none"],
    ["npn", {}, "PN2222A", "sure"],
    ["npn", {}, "2N2222 NPN transistors", "guess"],
    ["npn", {}, "NPN transistors", "guess"],
    ["npn", {}, "P2N2222A NPN transistor", "none"],
    ["npn", {}, "BC547 NPN transistors", "none"],
    ["npn", {}, "BC547B", "none"],
    ["npn", {}, "BC337-25 transistor", "none"],
    ["npn", {}, "Transistor kit: BC547, PN2222A, BC557", "guess"],
    ["npn", {}, "Transistors", "guess"],
    ["npn", {}, "PNP transistors", "none"],
    ["nmos", {}, "IRLZ44N MOSFET", "sure"],
    ["nmos", {}, "MOSFETs", "guess"],
    ["motor", {}, "DC motors", "sure"],
    ["motor", {}, "Motor driver", "none"],
    ["buzzer", {}, "Active buzzer 5V", "sure"],
    ["buzzer", {}, "Passive buzzer", "guess"],
    ["ldr", {}, "Photoresistors", "sure"],
    ["ldr", {}, "LDR GL5528", "sure"],
    ["pico", {}, "Raspberry Pi Pico", "sure"],
    ["pico", {}, "Pico case", "none"],
    ["strip", {}, "WS2812B strip 60", "sure"],
    ["strip", {}, "NeoPixel ring", "sure"],
    ["strip", {}, "LED strip", "guess"],
    ["imu", {}, "MPU-6050", "sure"],
    ["imu", {}, "GY-521 gyro", "sure"],
    ["imu", {}, "Accelerometer", "guess"],
    ["battery", { value: 9 }, "9V battery", "sure"],
    ["battery", { value: 9 }, "PP3", "sure"],
    ["battery", { value: 6 }, "4 x AA battery holder", "sure"],
    ["battery", { value: 6 }, "AA batteries", "guess"],
    ["battery", { value: 6 }, "9V battery", "none"],
    ["supply", {}, "USB power supply", "sure"],
    ["breadboard", { board: "half" }, "Breadboard half size", "sure"],
    ["breadboard", { board: "full" }, "Breadboard 830", "sure"],
    ["breadboard", { board: "full" }, "Breadboard", "guess"],
    ["wires", { count: 9 }, "Jumper wires", "sure"],
    ["wires", { count: 9 }, "Wire", "guess"],
    ["wires", { count: 9 }, "Wire strippers", "none"],
  ];
  for (const [kind, more, name, wanted] of cases) assert.equal(how(need(kind, more), name), wanted, `${kind}: ${name}`);
});

test("counts matter: none left is said, too few is said, and a sure entry beats a guess", () => {
  const three = need("resistor", { value: 330, count: 3 });
  assert.equal(how(three, "330R resistors", 0), "out");
  assert.equal(how(three, "330R resistors", 2), "short");
  assert.equal(how(three, "Resistor kit", 0), "none", "an empty guess is nothing");
  const best = owned.matchNeed(three, [entry("Resistor kit", 1, "A4"), entry("330R resistors", 20, "A3")]);
  assert.deepEqual([best.how, best.part.name], ["sure", "330R resistors"]);
  assert.equal(owned.matchWords(three, best), "You have these (A3)");
  assert.equal(owned.matchWords(three, owned.matchNeed(three, [entry("Resistor kit", 1, "A4")])), "Might be in your drawer: 'Resistor kit' (A4)");
  assert.equal(owned.matchWords(three, owned.matchNeed(three, [entry("330R resistors", 2, null)])), "You have 2 of the 3");
  assert.equal(owned.matchWords(three, owned.matchNeed(three, [])), "You'd need these");
  assert.equal(owned.matchWords(need("pico"), owned.matchNeed(need("pico"), [])), "You'd need this");
});

test("names are outside text: invisible characters are stripped before matching and never shown", () => {
  assert.equal(owned.cleaned("3​30R‮  resis­tors\u0007"), "330R resistors");
  assert.equal(how(need("resistor", { value: 330 }), "3​30R resis­tors"), "sure");
  const drawer = owned.readDrawer({ parts: [{ id: "0000a001", name: "Red​ LEDs", count: 3, place: "B‮1" }, { id: "x", name: 4, count: 1 }, { id: "y", name: "​", count: 1 }, "junk"] });
  assert.deepEqual(drawer, [{ id: "0000a001", name: "Red LEDs", count: 3, place: "B1" }]);
  assert.equal(owned.readDrawer({ nope: [] }), null);
  assert.equal(owned.matchWords(need("led", { colour: "red" }), owned.matchNeed(need("led", { colour: "red" }), drawer)), "You have this (B1)");
});

test("what you'd need groups the open circuit's parts and adds the breadboard and the wires; the tray marks follow the drawer", () => {
  const needs = owned.needsOf(starters[1].circuit);
  assert.deepEqual(
    needs.map((/** @type {any} */ one) => `${one.count} ${one.words}`),
    ["1 9 V battery (PP3) with a clip", "1 Slide switch", "2 470 Ω resistor", "1 Red LED", "1 Green LED", "1 Half-size breadboard (30 columns)", "3 Jumper wires"],
  );
  const drawer = [entry("Resistor kit", 1, "A4"), entry("Red LEDs 5mm", 12, "B1"), entry("Capacitors 100nF", 0, "A5"), entry("Switches", 4, "B3")];
  const rows = owned.marked(starters[1].circuit, drawer);
  assert.deepEqual(
    rows.map((/** @type {any} */ row) => row.words),
    ["You'd need this", "Might be in your drawer: 'Switches' (B3)", "Might be in your drawer: 'Resistor kit' (A4)", "You have this (B1)", "You'd need this", "You'd need this", "You'd need these"],
  );
  assert.deepEqual(["resistor", "led", "capacitor", "switch", "button", "pico"].map((kind) => owned.trayMark(kind, drawer)), ["guess", "sure", "none", "guess", "guess", "none"]);
  for (const row of rows) assert.doesNotMatch(row.words, /£|\$|price|buy|shop|http/i);
});

test("two of the same sensor are two to have, whatever each is made to read; two resistors of different values are still two rows", () => {
  const circuit = { v: 1, board: "half", parts: [{ id: "s1", kind: "sonar", at: [], value: 20 }, { id: "s2", kind: "sonar", at: [], value: 50 }, { id: "r1", kind: "resistor", at: [], value: 330 }, { id: "r2", kind: "resistor", at: [], value: 470 }], wires: [], code: "" };
  const needs = owned.needsOf(circuit);
  assert.deepEqual(needs.slice(0, 3).map((/** @type {any} */ one) => [one.kind, one.count]), [["sonar", 2], ["resistor", 1], ["resistor", 1]]);
  assert.equal(owned.matchNeed(needs[0], [entry("HC-SR04 ultrasonic sensor", 1)]).how, "short");
});

test("the needs sheet sums up what's in the drawer and copies only what's missing, as plain text with no prices or shops", () => {
  const circuit = starters[1].circuit;
  const needs = owned.needsOf(circuit);
  for (const one of needs) assert.match(one.words, /^[^a-z]/, `${one.words} starts with a capital or a digit`);
  const drawer = [entry("Resistor kit", 1, "A4"), entry("Red LEDs 5mm", 12, "B1"), entry("Green LEDs", 0, "B4"), entry("Switches", 4, "B3"), entry("Jumper wires", 40, "Desk")];
  const rows = owned.marked(circuit, drawer);
  assert.equal(owned.needsSummary(rows, needs.length), "You have 2 of 7 kinds. 2 more might be in your drawer.");
  assert.equal(owned.needsSummary(null, needs.length), "7 kinds of part.");
  assert.match(owned.alsoNeeded(needs.length), /multimeter.*before any power/, "the build stops for a meter check, so he hears of it before he starts");
  assert.equal(owned.alsoNeeded(0), "");
  assert.equal(owned.needsSummary(rows.filter((/** @type {any} */ row) => row.match.how === "sure"), 2), "You have everything this circuit uses.");
  const list = owned.missingList(rows, needs, "Two LEDs");
  assert.equal(
    list.text,
    ["To get for Two LEDs:", "1 × 9 V battery (PP3) with a clip", "1 × Green LED", "1 × Half-size breadboard (30 columns)", "", "To check in the drawer for Two LEDs:", "1 × Slide switch (maybe 'Switches', B3)", "2 × 470 Ω resistor (maybe 'Resistor kit', A4)"].join("\n"),
  );
  assert.equal(list.lines, 5);
  const short = owned.marked({ ...circuit, parts: circuit.parts.filter((/** @type {any} */ part) => part.kind === "resistor") }, [entry("470R resistors", 1, "A3")]);
  assert.match(owned.missingList(short, [], undefined).text, /^To get:\n1 × 470 Ω resistor \(you have 1 of 2\)/);
  assert.equal(owned.missingList(null, needs).text.split("\n")[0], "Parts:");
  assert.equal(owned.missingList(null, needs).lines, needs.length);
  for (const text of [list.text, owned.missingList(null, needs).text]) assert.doesNotMatch(text, /£|\$|price|buy|shop|http|www/i);
  assert.equal(owned.counts(3), "3 ×");
});
