import assert from "node:assert/strict";
import { test } from "node:test";
import { readCircuit, type Circuit, type Part, type WireColour } from "../circuits/model.js";
import type { DrawerPart } from "../circuits/owned.js";
import { ledLimit, ratings } from "../circuits/ratings.js";
import { starters } from "../circuits/starters.js";
import { guideFrom, jobOf } from "./make.js";
import { insteadFor, insteadOf, meterSay, missingIn, noDrawingSay, notInThisSay, picoSay, withoutMost } from "./instead.js";
import { statesOf, workedOut } from "./sums.js";
import { createWalk } from "./walk.js";

const starter = (id: string): Circuit => (starters.find((one) => one.id === id) as (typeof starters)[number]).circuit;
const drawer = (...rows: [string, number, string?][]): DrawerPart[] => rows.map(([name, count, place], index) => ({ id: `p${index}`, name, count, place: place ?? null }));
const ask = (id: string, part: string | null, said: string, owned: DrawerPart[] | null, wire: WireColour | null = null): string => insteadOf(starter(id), { part: starter(id).parts.find((one) => one.id === part) ?? null, wire }, said, owned);

test("what's missing is read from how he'd say it: digits, spoken numbers, units, kinds and colours", () => {
  for (const [said, kind, value] of [
    ["I haven't got a 220", "resistor", 220],
    ["I haven't got a 220 ohm resistor", "resistor", 220],
    ["I've run out of two twenty ohm resistors", "resistor", 220],
    ["i don't have a two hundred and twenty ohm", "resistor", 220],
    ["i haven't got a four seventy", "resistor", 470],
    ["i can't find a hundred ohm one", "resistor", 100],
    ["i haven't got a 4.7k", "resistor", 4700],
    ["i haven't got a 4k7", "resistor", 4700],
    ["i haven't got a four point seven k", "resistor", 4700],
    ["i haven't got a ten kilohm one", "resistor", 10000],
    ["i haven't got a one k resistor", "resistor", 1000],
    ["what can i use instead of the twenty two ohm", "resistor", 22],
    ["i haven't got a 470 microfarad", "capacitor", 470e-6],
    ["i haven't got a 9 volt battery", "battery", 9],
    ["i haven't got a button", "button", null],
    ["i haven't got a pn2222 transistor", "npn", null],
  ] as const) {
    const missing = missingIn(said);
    assert.equal(missing.kind, kind, said);
    assert.ok(value === null ? missing.value === null : missing.value !== null && Math.abs(missing.value - value) < value * 1e-6, `${said}: ${missing.value}`);
  }
  assert.deepEqual(missingIn("I haven't got a red one"), { kind: null, value: null, colour: "red" });
  assert.deepEqual(missingIn("I haven't got one of those"), { kind: null, value: null, colour: null });
  assert.deepEqual(missingIn("I haven't got one"), { kind: null, value: null, colour: null });
  assert.deepEqual(missingIn("I haven't got a yellow wire"), { kind: "wire", value: null, colour: "yellow" });
});

test("a missing resistor gets the nearest one that keeps the LED inside its rating, or two put together, or an honest no with what to look for", () => {
  assert.equal(ask("one-led", "r1", "I haven't got a 470 ohm", drawer(["1k resistor", 1], ["100 ohm resistor", 1])), "Use a 1 kilohm one, in the same two holes. The red LED gets about 7.1 milliamps, so it's a bit dimmer, and that's inside its limit. Its bands are brown, black, red, gold, or brown, black, black, brown, brown if it has five.");
  assert.match(ask("one-led", "r1", "I haven't got a 470 ohm", drawer(["220 ohm resistor", 9, "A3"])), /^Put two 220 ohm ones end to end, which makes about 440 ohms: join them in an empty column, with the outer ends in tp8 and c8\./);
  assert.match(ask("one-led", "r1", "I haven't got a 470 ohm", drawer(["1k resistor", 2])), /^Put two 1 kilohm ones side by side, which makes about 500 ohms: both run from the plus rail to the same half of column 8\./);
  const no = ask("one-led", "r1", "I haven't got a 470 ohm", drawer(["100 ohm resistor", 1], ["1M resistor", 20]));
  assert.equal(no, "Nothing in your parts drawer would do. By the sums anything from 390 ohms to 2.2 kilohms is fine there. Leave it out and the power off until you have one.");
  assert.equal(ask("one-led", "r1", "I haven't got a 470 ohm", null), "By the sums anything from 390 ohms to 2.2 kilohms is fine there.");
  assert.match(ask("one-led", "r1", "I haven't got a 470 ohm", drawer(["470 ohm resistor", 9, "A1"], ["1k resistor", 1])), /^Your parts drawer says you have 9, in A1, so have another look\. If they're gone: use a 1 kilohm one/);
  assert.match(ask("two-leds", "r1", "I haven't got a 470 ohm", drawer(["470 ohm resistor", 1])), /^Your parts drawer says you have 1/);
  assert.doesNotMatch(ask("two-leds", "r1", "I haven't got a four seventy", drawer(["1k resistor", 0])), /1 kilohm one/, "none left is none");
});

test("no resistor it ever suggests puts any part over its rating: every drawer, every starter with an LED", () => {
  const values = [1, 10, 47, 68, 100, 150, 220, 270, 330, 470, 680, 1000, 2200, 4700, 10000, 100000];
  let suggested = 0;
  for (const { id, circuit } of starters) {
    for (const part of circuit.parts.filter((one) => one.kind === "resistor")) {
      for (const value of values) {
        for (const count of [1, 2]) {
          const said = insteadOf(circuit, { part, wire: null }, "I haven't got one of those", drawer([`${value} ohm resistors`, count]));
          assert.ok(said.length <= withoutMost);
          if (!/^(?:Use|Put) /.test(said)) continue;
          suggested += 1;
          const now = said.startsWith("Use") ? value : / end to end/.test(said) ? value * 2 : value / 2;
          const swapped = { ...circuit, parts: circuit.parts.map((one) => (one.id === part.id ? { ...one, value: now } : one)) };
          for (const state of statesOf(circuit)) {
            const [before, after] = [workedOut(circuit, state), workedOut(swapped, state)];
            assert.ok(before !== null && after !== null);
            assert.equal(after.trouble, null, `${id} ${part.id} with ${now}: ${after.trouble?.say}`);
            assert.deepEqual([...after.on].sort(), [...before.on].sort(), `${id} ${part.id} with ${now} still does the same`);
            for (const lamp of circuit.parts.filter((one) => one.kind === "led")) assert.ok((after.amps[lamp.id] ?? 0) <= Math.min(ledLimit(lamp.colour).value, Math.max(ratings.ledWarnAmps.value, before.amps[lamp.id] ?? 0) * 1.001), `${id} ${lamp.id} with ${now}`);
          }
        }
      }
    }
  }
  assert.ok(suggested > 40, `${suggested} suggestions looked at`);
  const warm: Circuit = { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp8", "tn8"], value: 330 }], wires: [], code: "" };
  assert.match(insteadOf(warm, { part: warm.parts[1] as Part, wire: null }, "I haven't got one of those", drawer(["300 ohm resistor", 1])), /^Nothing in your parts drawer would do\./, "near enough, but it would take over a quarter of a watt");
  assert.match(insteadOf(warm, { part: warm.parts[1] as Part, wire: null }, "I haven't got one of those", drawer(["360 ohm resistor", 1])), /^Use a 360 ohm one/);
});

test("other parts: a colour that lights as safely, capacitors side by side, a jumper for a button, a diode and a transistor only when they really match", () => {
  assert.equal(ask("one-led", "led1", "I haven't got a red LED", drawer(["Green LEDs", 5])), "Use a green one: same holes, long leg in d8, and it stays inside its limit.");
  assert.match(ask("pico-blink", "led1", "I haven't got a red LED", drawer(["Blue LEDs", 3])), /^I can't see another LED in your parts drawer\. By the sums a (?!.*blue)/, "3.3 volts barely lights a blue one");
  assert.match(ask("charge-a-capacitor", "c1", "I haven't got the 470 microfarad one", drawer(["220uF capacitor", 3])), /^Put two 220 microfarad ones side by side, which adds up to 440 microfarads, both the same way round\. .*16 volts or more\.$/);
  assert.equal(ask("transistor-switch", "btn1", "I haven't got a button", null), "A spare jumper wire does its job: one end in e8, and dip the other end in f10 whenever you'd press it.");
  assert.equal(ask("two-leds", "sw1", "I haven't got a switch", null), "A spare jumper wire does its job: one end in c11, and the other in c10 or c12, whichever side you'd slide it to.");
  assert.match(ask("transistor-switch", "d1", "I haven't got a diode", drawer(["Diode 1N4007", 4])), /^The Diode 1N4007 in your drawer does the job too: same holes, with its stripe in bp18\./);
  assert.match(ask("transistor-switch", "q1", "I haven't got a transistor", drawer(["BC547 transistor", 5])), /^You've got BC547 transistor in your drawer, but the legs are the other way round, so don't fit one like the drawing\. Look for PN2222 or S8050/);
  for (const name of ["BC547 NPN transistors", "BC337-25 NPN transistor", "P2N2222A NPN transistor", "NPN transistors", "2N2222 NPN transistors"]) assert.doesNotMatch(ask("transistor-switch", "q1", "I haven't got a transistor", drawer([name, 10])), /says you have/, `${name} never passes as the drawing's own`);
  assert.match(ask("transistor-switch", "q1", "I haven't got a transistor", drawer(["PN2222A", 10])), /^Your parts drawer says you have 10/);
  assert.equal(ask("transistor-switch", "q1", "I haven't got a transistor", drawer(["P2N2222A NPN transistor", 10])), "You've got P2N2222A NPN transistor in your drawer, which does the job, but its legs are the other way round. Put it in the same three holes with its flat face turned the opposite way from the drawing.");
  assert.match(ask("transistor-switch", "q1", "I haven't got a transistor", drawer(["2N2222 NPN transistors", 10])), /go by the print\. PN2222 goes in as drawn\. P2N2222 has its legs the other way round/);
  assert.match(ask("transistor-switch", "q1", "I haven't got a transistor", null), /won't guess\. Look for PN2222 or S8050 .* A P2N2222 looks the same, but its legs are the other way round\.$/);
  assert.match(ask("transistor-switch", "q1", "I haven't got a transistor", drawer(["S8050 transistor", 5])), /^The S8050 transistor in your drawer does the same job/);
  assert.match(ask("one-led", "bat1", "I haven't got a battery", drawer(["6 V battery pack", 1])), /^Use a 6 volt one/);
  assert.match(ask("room-board", "sht1", "I haven't got one of those", null), /^I can't see anything that does the job of the temperature sensor\. Leave its holes empty and the power off/);
  assert.equal(ask("pico-blink", "pico1", "I haven't got a pico", null), picoSay);
});

test("a number in a part's name or a count isn't its value, and a resistor is known by the LED it's for", () => {
  for (const [said, kind] of [["I haven't got a BME280", "bme"], ["I haven't got the VEML7700", "veml"], ["I haven't got an HC-SR04", null], ["I haven't got an SG90 servo", null]] as const) assert.deepEqual([missingIn(said).value, kind === null || missingIn(said).kind === kind], [null, true], said);
  assert.equal(missingIn("I haven't got two resistors").value, null);
  assert.equal(missingIn("I haven't got 2 of the 220 ohm resistors").kind, "resistor");
  assert.equal(missingIn("I haven't got a 220 ohm resistor").value, 220);
  const pair = starter("two-leds");
  const said = (colour: string) => ask("two-leds", null, `I haven't got the resistor for the ${colour} LED`, null);
  assert.ok(pair.parts.filter((part) => part.kind === "led").length === 2);
  for (const part of pair.parts) if (part.kind === "led" && part.colour !== undefined) assert.notEqual(said(part.colour), "This one doesn't use that, so you won't need it.", part.colour);
  for (const part of pair.parts) if (part.kind === "led" && part.colour !== undefined) assert.doesNotMatch(said(part.colour), /This one doesn't use that/, part.colour);
});

test("a wire's colour doesn't matter, a meter has no stand-in, and a part this one doesn't use is said so", () => {
  for (const [said, wire] of [["I haven't got a yellow wire", null], ["I haven't got a white one", null], ["I haven't got one of those", "yellow"]] as const) assert.match(ask("one-led", null, said, null, wire), /^Any colour carries the current just the same/, said);
  assert.equal(ask("one-led", "r1", "I haven't got a multimeter", null), meterSay);
  assert.equal(ask("one-led", "r1", "I haven't got a 220", null), "This one doesn't use that. It uses the 470 ohm resistor.");
  assert.equal(ask("one-led", "r1", "I haven't got a buzzer", null), "This one doesn't use that, so you won't need it.");
  assert.equal(ask("one-led", null, "I haven't got one", null), notInThisSay);
  assert.equal(insteadOf(null, { part: null, wire: null }, "I haven't got a 220", null), noDrawingSay);
  const wrong: Circuit = { ...starter("one-led"), parts: starter("one-led").parts.map((part: Part) => (part.kind === "resistor" ? { ...part, value: 47 } : part)) };
  assert.match(insteadOf(wrong, { part: wrong.parts[1] as Part, wire: null }, "I haven't got one", null), /^The drawing itself has something to put right first/);
});

test("asked in the middle of a build it goes by the step's own part and his real drawer, and says nothing when no build is open", async () => {
  const walk = createWalk();
  let parts: { id: string; name: string; count: number; place: string | null }[] = [{ id: "0a0a0a0a", name: "1k resistors", count: 1, place: null }];
  const ask = insteadFor(walk, () => ({ view: async () => ({ parts: parts.map((one) => ({ ...one, code: null, want: null, deal: null, added: "", changed: "", missing: false })), kinds: 1, missing: 0, most: 500 }) }));
  assert.equal(await ask("I haven't got one of those"), null);
  walk.beginGuide(guideFrom(starter("one-led"), { id: "starter-one-led", title: "One LED" }));
  assert.match((await ask("I haven't got one of those"))?.say ?? "", /^Use a 1 kilohm one/);
  parts = [];
  assert.match((await ask("I haven't got one of those"))?.say ?? "", /^By the sums anything from 390 ohms/);
  walk.move("next");
  walk.move("next");
  assert.match((await ask("I haven't got one of those"))?.say ?? "", /^Any colour carries the current/, "the step he's on is a wire");
  const broken = insteadFor(walk, () => ({ view: async () => Promise.reject(new Error("no")) }));
  assert.match((await broken("I haven't got a red LED"))?.say ?? "", /^That's the red LED\. By the sums a /);
});

const pin = (column: number): string[] => Array.from({ length: 40 }, (_, index) => (index < 20 ? `c${column + index}` : `h${column + 39 - index}`));
const read = (parts: Part[], wires: [string, string][]): Circuit => {
  const made = readCircuit({ v: 1, board: "full", parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "red" })), code: "" });
  assert.ok("circuit" in made, JSON.stringify(made));
  return made.circuit;
};

test("two resistors that make a voltage are never swapped for ones that move it more than a little, whatever's in the drawer", () => {
  const pico = { id: "pico1", kind: "pico", at: pin(1) } as Part;
  const halved = read([pico, { id: "r1", kind: "resistor", at: ["i30", "i20"], value: 1000 }, { id: "r2", kind: "resistor", at: ["j20", "bn25"], value: 2000 }], [["j1", "j30"], ["j3", "bn3"]]);
  const sensed = read([pico, { id: "bat1", kind: "battery", at: ["tp30", "tn30"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp25", "a25"], value: 20000 }, { id: "r2", kind: "resistor", at: ["b25", "tn27"], value: 10000 }], [["c25", "j10"], ["b18", "tn18"]]);
  const plain = read([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "r1", kind: "resistor", at: ["tp8", "a8"], value: 10000 }, { id: "r2", kind: "resistor", at: ["b8", "b12"], value: 4700 }], [["a12", "tn12"]]);
  const cases: [Circuit, string][] = [[halved, "20b"], [sensed, "25t"], [plain, "8t"]];
  const values = [220, 470, 680, 910, 1000, 1100, 1800, 2000, 2200, 4700, 5100, 9100, 10000, 11000, 15000, 18000, 20000, 22000, 47000, 100000];
  let used = 0;
  for (const [circuit, tap] of cases) {
    for (const part of circuit.parts.filter((one) => one.kind === "resistor")) {
      assert.equal(jobOf(circuit, part).does, "divide", part.id);
      const was = workedOut(circuit)?.at[tap] ?? 0;
      assert.ok(was > 1, `${tap} has a voltage on it`);
      for (const value of values) for (const count of [1, 2]) {
        const said = insteadOf(circuit, { part, wire: null }, "I haven't got one of those", drawer([`${value} ohm resistors`, count]));
        assert.doesNotMatch(said, /near enough for this job/);
        if (!/^(?:Use|Put) /.test(said)) continue;
        used += 1;
        const now = said.startsWith("Use") ? value : / end to end/.test(said) ? value * 2 : value / 2;
        const then = workedOut({ ...circuit, parts: circuit.parts.map((one) => (one.id === part.id ? { ...one, value: now } : one)) })?.at[tap] ?? 0;
        assert.ok(Math.abs(then - was) <= was * 0.0501, `${part.id} ${part.value} to ${now}: ${was} to ${then}`);
      }
    }
  }
  assert.ok(used >= 8, `${used} offered`);
  const night = starter("night-light");
  const share = night.parts.find((part) => part.id === "r2") as Part;
  assert.equal(jobOf(night, share).does, "level");
  assert.match(insteadOf(night, { part: share, wire: null }, "I haven't got one of those", drawer(["22k resistor", 1])), /^Nothing in your parts drawer would do\./);
  const pulled = read([pico, { id: "btn1", kind: "button", at: ["e28", "e30", "f28", "f30"] }, { id: "r1", kind: "resistor", at: ["b20", "b18"], value: 10000 }], [["a20", "a28"], ["j30", "j5"]]);
  assert.equal(jobOf(pulled, pulled.parts[2] as Part).does, "hold", "one resistor to ground is still a pull-down");
  assert.match(insteadOf(pulled, { part: pulled.parts[2] as Part, wire: null }, "I haven't got one of those", drawer(["22k resistor", 1])), /near enough for this job/);
});

test("a part he names in his own words is the one that's answered about, by name when it isn't the step's own", () => {
  for (const said of ["I haven't got the light resistor", "I haven't got the light sensing resistor", "I haven't got an LDR"]) {
    for (const own of ["r1", "r2", null]) assert.match(ask("night-light", own, said, drawer(["1k resistor", 5])), /the light-sensing resistor/, `${said} on ${own}`);
  }
  assert.match(ask("one-led", null, "I haven't got the light resistor", drawer(["1k resistor", 1])), /^That's the 470 ohm resistor\. Use a 1 kilohm one/, "with no light sensor it's the light's own resistor");
  assert.match(ask("night-light", "r2", "I haven't got the resistor for the LED", drawer(["220 ohm resistor", 1])), /^That's the 330 ohm resistor\. Use a 220 ohm one/);
  assert.equal(ask("night-light", null, "I haven't got a resistor", null), "Which one do you mean: the 10 kilohm resistor, or the 330 ohm resistor? Say it like: I haven't got the 10 kilohm resistor.");
  assert.match(ask("night-light", "ldr1", "I haven't got a 330", drawer(["220 ohm resistor", 1])), /^That's the 330 ohm resistor\. /);
  assert.equal(ask("one-led", "led1", "I haven't got a light dependent resistor", null), "This one doesn't use that, so you won't need it.");
});

test("a battery is never swapped for one that would kill what it feeds or strain a motor, whatever the LEDs do", () => {
  const nine = drawer(["9V battery", 2]);
  const servo = read([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 6 }, { id: "srv1", kind: "servo", at: ["tn10", "tp10", "a10"] }], []);
  const strip = read([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 4.5 }, { id: "px1", kind: "strip", at: ["tp10", "a10", "tn10"], count: 8 }], []);
  const said = (circuit: Circuit, own: DrawerPart[]): string => insteadOf(circuit, { part: circuit.parts[0] as Part, wire: null }, "I haven't got the battery", own);
  assert.doesNotMatch(said(servo, nine), /9 volt/);
  assert.doesNotMatch(said(strip, drawer(["9V battery", 1], ["6V battery pack", 1], ["3V battery box", 1])), /(?:9|6|3) volt/, "6 is too much for a strip, and 3 won't light one");
  assert.doesNotMatch(ask("transistor-switch", "bat1", "I haven't got the 6 volt battery", nine), /9 volt/, "the motor's made for 6");
  assert.match(ask("transistor-switch", "bat1", "I haven't got the 6 volt battery", drawer(["4.5V battery pack", 1])), /^Use a 4\.5 volt one/);
  const back = read([{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 6 }, { id: "srv1", kind: "servo", at: ["tp10", "tn10", "a10"] }], []);
  assert.match(said(back, nine), /^The drawing itself has something to put right first/);
});

test("the names the steps themselves use are understood: a potentiometer by its ohms, a supply by its volts, and one kilohm is one", () => {
  assert.match(ask("dimmer", "pot1", "I haven't got the 10 kilohm potentiometer", drawer(["Potentiometer 5k", 1])), /^Use a 5 kilohm one in the same holes\./);
  const board = read([{ id: "usb1", kind: "supply", at: ["tp3", "tn3"], value: 1 }, { id: "r1", kind: "resistor", at: ["tp10", "c10"], value: 1000 }, { id: "led1", kind: "led", at: ["d10", "d14"], colour: "red" }], [["a14", "tn14"]]);
  assert.match(insteadOf(board, { part: null, wire: null }, "I haven't got the 5 volt supply", null), /^I can't see anything that does the job of the 5 volt supply\./);
  assert.match(ask("one-led", "r1", "I haven't got the 470 ohms", drawer(["1k resistor", 1])), /^Use a 1 kilohm one/);
  assert.equal(ask("distance-sensor", "r1", "I haven't got a 1k resistor", null), "It really wants 1 kilohm, give or take a tenth.");
});
