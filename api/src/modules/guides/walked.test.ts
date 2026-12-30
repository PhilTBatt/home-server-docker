import assert from "node:assert/strict";
import { test } from "node:test";
import { boardPrograms, boardShared } from "../circuits/board-files.js";
import { catalogue, picoPins, stripOf, type Circuit, type Hole, type Kind, type Wire } from "../circuits/model.js";
import { kindDefaults } from "../gadgets/defaults.js";
import { circuitOf, guideById, guides, powerSteps, shapeOf, type Guide, type GuideStep } from "./guides.js";

const realPins = ["GP0", "GP1", "ground", "GP2", "GP3", "GP4", "GP5", "ground", "GP6", "GP7", "GP8", "GP9", "ground", "GP10", "GP11", "GP12", "GP13", "ground", "GP14", "GP15", "GP16", "GP17", "ground", "GP18", "GP19", "GP20", "GP21", "ground", "GP22", "RUN", "GP26", "GP27", "ground", "GP28", "ADC_VREF", "3V3", "3V3_EN", "ground", "VSYS", "VBUS"];
const ordinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
const ordinal = `(?:${ordinals.join("|")})`;
const counted = new RegExp(`\\b(${ordinal}(?:(?:, | and | to | or )${ordinal})*)(?: pins?)?(?: from the USB| down)? on (your side|the far side|the left|the right)`, "g");
const named = /\bGP\d+|\b3V3|\bVBUS|\bVSYS|\b(?:a |the )?ground\b/g;

const stepsOf = (id: string): readonly GuideStep[] => (guideById(id) as Guide).steps;
const stepOf = (id: string, step: string): GuideStep => stepsOf(id).find((one) => one.id === step) as GuideStep;
const all = (): { guide: Guide; step: GuideStep; where: string }[] => guides.flatMap((guide) => guide.steps.map((step) => ({ guide, step, where: `${guide.id} ${step.id}` })));
const sentencesOf = (text: string): string[] => text.split(/(?<=[.?]) /);
const columnOf = (hole: Hole): number => Number(hole.replace(/^[a-z]+/, ""));
const pinOf = (circuit: Circuit, hole: Hole): number | null => {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const leg = pico?.at.findIndex((at) => stripOf(at) === stripOf(hole)) ?? -1;
  return leg < 0 ? null : leg + 1;
};
const legOf = (circuit: Circuit, hole: Hole): { kind: Kind; leg: string } | null => {
  for (const part of circuit.parts) {
    if (part.kind === "pico") continue;
    const leg = part.at.findIndex((at) => stripOf(at) === stripOf(hole));
    if (leg >= 0) return { kind: part.kind, leg: catalogue[part.kind].legs[leg] as string };
  }
  return null;
};
const wireOf = (guide: Guide, step: GuideStep): Wire | undefined => circuitOf(guide)?.wires.find((wire) => wire.id === step.wire);

function numbersIn(words: string): number[] {
  return [...words.matchAll(/(\d+)(?: to (\d+))?/g)].flatMap(([, from, to]) => (to === undefined ? [Number(from)] : Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => Number(from) + index)));
}

function pinsIn(sentence: string): number[] {
  return [...sentence.matchAll(/\b[Pp]ins? (\d+(?:(?:, | and | or | to )\d+)*)/g)].flatMap((found) => numbersIn(found[1] as string));
}

function countedIn(text: string): number[] {
  return [...text.matchAll(counted)].flatMap(([, words, side]) => {
    const said = (words as string).split(/, | and | or /).flatMap((one) => {
      const [from, to] = one.split(" to ").map((word) => ordinals.indexOf(word) + 1);
      return to === undefined ? [from as number] : Array.from({ length: to - (from as number) + 1 }, (_, index) => (from as number) + index);
    });
    return said.map((at) => (side === "your side" || side === "the left" ? at : 41 - at));
  });
}

test("the Pico's forty pins are the ones Raspberry Pi prints, and every number in the words is one of them: a GP beside its pin, a ground on a ground", () => {
  assert.deepEqual(picoPins.map((pin) => (pin.role === "gnd" ? "ground" : pin.name === "3V3(OUT)" ? "3V3" : pin.name)), realPins);
  let pairs = 0;
  for (const { step, where } of all()) {
    for (const sentence of sentencesOf(`${step.say} ${step.done}`)) {
      for (const pin of pinsIn(sentence)) assert.ok(pin >= 1 && pin <= 40, `${where}: there's no pin ${pin}`);
      const gps = [...sentence.matchAll(/\bGP(\d+)/g)].map((found) => found[0]);
      for (const gp of gps) assert.ok(realPins.includes(gp), `${where}: ${gp} isn't on a Pico`);
      const pins = pinsIn(sentence);
      if (gps.length > 0 && pins.length > 0) {
        assert.deepEqual(pins.map((pin) => realPins[pin - 1]), gps, `${where}: ${sentence}`);
        pairs += pins.length;
      }
      for (const [, pin, what] of sentence.matchAll(/\b[Pp]in (\d+)(?:,| before them is| is) (3V3|(?:a )?ground|the 5 volts)/g)) assert.equal(realPins[Number(pin) - 1], what === "the 5 volts" ? "VBUS" : (what as string).replace("a ", ""), `${where}: ${sentence}`);
    }
  }
  assert.ok(pairs >= 13, `${pairs} pairs were looked at`);
  assert.match(stepOf("shortcut-pad", "rails").done, /The first two, VBUS and VSYS, are empty\.$/);
  assert.deepEqual([realPins[39], realPins[38]], ["VBUS", "VSYS"]);
});

test("a pin counted from the USB end is the pin that's meant: the one the step's wire goes to, or the one the words name by number", () => {
  assert.deepEqual([countedIn("the fifth and third pins from the USB on the far side"), countedIn("at the ninth to twelfth pins from the USB on your side"), countedIn("the first pin down on the right"), countedIn("the seventh pin from the USB")], [[36, 38], [9, 10, 11, 12], [40], []]);
  for (const { guide, step, where } of all()) {
    const wire = wireOf(guide, step);
    const circuit = circuitOf(guide);
    const saying = `${step.say} ${step.done}`;
    if (wire !== undefined && circuit !== null) {
      const ends = [wire.from, wire.to].map((hole) => pinOf(circuit, hole)).filter((pin) => pin !== null);
      assert.deepEqual(countedIn(step.done), ends, `${where}: ${step.done}`);
      continue;
    }
    for (const sentence of sentencesOf(saying)) {
      const pins = countedIn(sentence);
      const names = [...sentence.matchAll(named)].map((found) => (found[0] ?? "").replace(/^(?:a|the) /, ""));
      if (names.length === pins.length) assert.deepEqual(pins.map((pin) => realPins[pin - 1]), names, `${where}: ${sentence}`);
      if (guide.starter !== null) continue;
      const told = new Set(sentencesOf(saying).flatMap(pinsIn));
      for (const pin of pins) assert.ok(told.has(pin), `${where} counts to pin ${pin}, which it never names: ${sentence}`);
    }
  }
  assert.match(stepOf("trolley", "power-wires").done, /on the right, not the fifth, which is 3\.3 volts\./);
  assert.equal(realPins[41 - 5 - 1], "3V3");
});

test("two along, next to and between are true of the wires that are in by then", () => {
  let looked = 0;
  for (const guide of guides) {
    const circuit = circuitOf(guide);
    if (circuit === null) continue;
    const placed: Wire[] = [];
    for (const step of guide.steps) {
      const wire = wireOf(guide, step);
      if (wire === undefined) continue;
      const beside = (colour: string): number[] => {
        const other = placed.findLast((one) => one.colour === colour);
        assert.ok(other, `${guide.id} ${step.id}: no ${colour} wire is in yet`);
        const [from, to] = [wire.from, wire.to].map((hole) => [other.from, other.to].filter((one) => (/^[tb]/.test(one) === /^[tb]/.test(hole)) && /^[a-e]/.test(one) === /^[a-e]/.test(hole)).map((one) => Math.abs(columnOf(one) - columnOf(hole)))) as [number[], number[]];
        return [...from, ...to];
      };
      for (const [, colour] of step.done.matchAll(/two along from (\w+)/g)) assert.ok(beside(colour as string).includes(2), `${guide.id} ${step.id}: ${step.done}`), (looked += 1);
      for (const [, colour] of step.done.matchAll(/(?:next to|beside) (\w+)/g)) assert.ok(beside(colour as string).includes(1), `${guide.id} ${step.id}: ${step.done}`), (looked += 1);
      for (const [, one, two] of step.done.matchAll(/between (\w+) and (\w+)/g)) assert.ok([one, two].every((colour) => beside(colour as string).includes(1)), `${guide.id} ${step.id}: ${step.done}`), (looked += 1);
      placed.push(wire);
    }
  }
  assert.ok(looked >= 12, String(looked));
});

const ledColours: Readonly<Partial<Record<Kind, readonly string[]>>> = { beam: ["red", "black", "red", "white", "black"] };
const pluggedLead: Readonly<Record<string, string>> = { red: "vin", black: "gnd", yellow: "scl", blue: "sda" };

test("which leg is in which hole is said as the drawing has it, by the names on the part and by the colours of a plug-in lead", () => {
  let looked = 0;
  for (const { guide, step, where } of all()) {
    const part = circuitOf(guide)?.parts.find((one) => one.id === step.part);
    if (part === undefined || part.kind === "pico" || step.show !== undefined) continue;
    const legs = catalogue[part.kind].legs;
    const legAt = (column: number): string => legs[part.at.findIndex((hole) => columnOf(hole) === column)] ?? "nothing";
    const words = `${step.say} ${step.done}`;
    for (const [, leg, column] of words.matchAll(/\b(VIN|VCC|GND|SCL|SDA|ADDR|CS)(?: is)?(?: printed)? (?:in|beside) column (\d+)/g)) assert.equal(legAt(Number(column)), (leg as string).toLowerCase(), `${where}: ${leg} in column ${column}`), (looked += 1);
    for (const [, column, leg] of words.matchAll(/\ba(\d+)(?: comes)? from (VCC|GND|SDA|SCL)/g)) assert.equal(legAt(Number(column)), (leg as string).toLowerCase(), `${where}: a${column} from ${leg}`), (looked += 1);
    const lead = step.say.split(/On a plug-in lead/)[1] ?? "";
    const taken: number[] = [];
    for (const [, colour, column] of lead.matchAll(/\b(red|black|yellow|blue)(?: goes)? in a(\d+)/g)) assert.equal(legAt(Number(column)), pluggedLead[colour as string], `${where}: ${colour} in a${column}`), taken.push(Number(column)), (looked += 1);
    if (lead === "") continue;
    assert.equal(taken.length, 4, `${where}: a plug-in lead has four wires`);
    const empty = part.at.map(columnOf).filter((column) => !taken.includes(column)).sort((a, b) => a - b);
    const said = [...(/On a lead, (.+) (?:is|are) empty/.exec(step.done)?.[1] ?? "").matchAll(/a(\d+)/g)].map((found) => Number(found[1])).sort((a, b) => a - b);
    assert.deepEqual(said, empty, `${where}: the holes a lead leaves empty`);
  }
  assert.ok(looked >= 25, String(looked));
});

test("when a wire's in, the words say where to look at both its ends: a pin counted from the USB, the line a rail is printed with, the name or colour on the part", () => {
  const legNames: Readonly<Record<string, RegExp>> = { vin: /\bVIN\b/, vcc: /\bVCC\b/, gnd: /\bGND\b/, scl: /\bSCL\b/, sda: /\bSDA\b/ };
  for (const { guide, step, where } of all()) {
    const wire = wireOf(guide, step);
    const circuit = circuitOf(guide);
    if (wire === undefined || circuit === null) continue;
    for (const hole of [wire.from, wire.to]) {
      const leg = legOf(circuit, hole);
      if (/^[tb]p\d/.test(hole)) assert.match(step.done, /\bred line\b/, where);
      else if (/^[tb]n\d/.test(hole)) assert.match(step.done, /\bminus line\b/, where);
      else if (pinOf(circuit, hole) !== null) assert.equal(countedIn(step.done).includes(pinOf(circuit, hole) as number), true, where);
      else if (leg?.kind === "beam") assert.match(step.done, new RegExp(`\\b${ledColours.beam?.[catalogue.beam.legs.indexOf(leg.leg)]}\\b`), where);
      else if (leg?.kind === "reed") assert.match(step.done, /in line with (?:one of the contact's leads|the contact's other lead)/, where);
      else if (leg?.kind === "pir") assert.match(step.done, leg.leg === "vcc" ? /\bplus, VCC or U\b/ : leg.leg === "gnd" ? /\bminus or GND\b/ : /\bmiddle pin\b/, where);
      else assert.match(step.done, legNames[leg?.leg ?? ""] as RegExp, where);
    }
  }
});

const things = "wires?|leads?|pins?|plugs?|legs?|sockets?|connector|rails?|columns?|holes?|row|screws?|resistor|relays?|sensors?|contact|receiver|Pico|USB|breadboard|boards?|cells|supply|motor|servo|flag|wheels?|buttons?|keys?|step|door|book|drawing";
const seen: readonly [string, RegExp][] = [
  ["counted", new RegExp(`\\b(?:one|two|three|four|five|six|eight|forty)\\b(?! of (?:it|them|those)\\b)|\\brun past \\d+\\b|\\b(?:both|each|no|neither|nothing|none|only)\\b[^.]*\\b(?:${things})\\b`, "i")],
  ["heard on the meter or read off it", /\bbeeps?\b|\bsilent\b|\breads (?:about )?\d|\bvolts\b/i],
  ["read off the part, the page or the shell", /\bbrown, black\b|\bsays?\b|\bshows?\b|\blists?\b|\bprinted\b|\blabelled\b|\bletters\b|\bhas (?:a plus beside Your gadgets|gadget-setup\.py|a moulded plug|a bit of tape)\b/i],
  ["where it is", /\bfinger is on\b|\bin columns? \d+\b|\bin line with\b|\bbeside\b|\bopposite\b|\bat the (?:same|twelfth|first|second|fifth)\b|\btouch(?:es|ing)\b|\bclear of\b|\blevel\b|\bplugged into\b|\bstraight out\b|\bon the (?:desk|laptop|wall|House page)\b|\bswitched off\b|\bin its bag\b|\bin a pile of their own\b|\bback in, and\b|\bis shut\b|\bis under\b|\bcomes from\b/i],
  ["seen to happen", /\bturns?\b|\bstop(?:s|ped)?\b|\bstays?\b|\btwists\b|\btug\b|\b(?:opens|has opened|is open)\b|\bcloses?\b|\bclicks\b|\blights\b|\bmoves\b|\bfollows\b|\bbuzz\b|\bdims\b|\bcovers\b|\bspins\b|\bslip\b|\btip\b|\brolls\b|\bstands still\b|\bclimb\b|\bcomes (?:on|up)\b|\bgoes (?:back|out)\b|\bkeep arriving\b|\bstill work with\b|\btests pass\b|\bcool to a fingertip\b/i],
];
const nothingToSee: readonly string[] = ["You have done it all.", "It's all done.", "Everything works.", "Nothing is wrong.", "All of it is in.", "The whole board is built.", "Every part is where it should be.", "The sensor is fitted.", "The lead is in.", "Both are done.", "All the wiring is finished."];
const onlyRepeats: readonly RegExp[] = [
  /\bYou know\b/,
  /^(?:GP\d+|3V3|VCC|VIN|Pin \d+) (?:meets|is on|has|reaches)\b/,
  /^(?:Its |The )?(?:ground|plus rail|minus rail|sensor|sender|receiver|motion sensor|contact)(?: is| has)? (?:on the (?:plus|minus) rail|the minus rail|ground|grounded|fed|3\.3 volts)\b/i,
  /^Both sensors share\b/,
  /^(?:Two|Three|Five|Six) (?:pins|leads) in\b/,
  /^(?:It follows|The strip is wired)\.$/,
];

test("every step's done is something to see, count, tug, hear or read, never the instruction said back", () => {
  const canSee = (done: string): boolean => seen.some(([, look]) => look.test(done));
  for (const empty of nothingToSee) assert.equal(canSee(empty), false, `"${empty}" is let through`);
  for (const { step, where } of all()) {
    assert.ok(canSee(step.done), `${where}: there's nothing to look for in "${step.done}"`);
    for (const repeat of onlyRepeats) assert.doesNotMatch(step.done, repeat, where);
  }
});

const constants = (file: string, names: readonly string[]): string[] =>
  names.flatMap((name) => {
    const found = new RegExp(`^${name} = (\\(.+\\)|\\d+)$`, "m").exec(boardShared[file] ?? "");
    assert.ok(found, `${file} has no ${name}`);
    return numbersIn(found[1] as string).map((gp) => `GP${gp}`);
  });
const written = (text: string): string[] => [...text.matchAll(/\bPin\((\d+)/g)].map((found) => `GP${found[1]}`);
const programs: Readonly<Record<string, () => string[]>> = {
  room: () => constants("part_sensors.py", ["SDA", "SCL", "MOTION"]),
  "filament-box": () => written(boardShared["filament_box.py"] ?? ""),
  door: () => written(boardShared["door.py"] ?? ""),
  window: () => written(boardShared["window.py"] ?? ""),
  doorway: () => written(boardPrograms.doorway ?? ""),
  "room-box": () => [...constants("part_sensors.py", ["SDA", "SCL", "MOTION"]), ...constants("part_light.py", ["SIGNAL"])],
  "shortcut-pad": () => [...constants("part_keypad.py", ["ROWS", "COLS"]), ...written(boardShared["part_oled.py"] ?? ""), ...written(boardShared["part_dial.py"] ?? ""), ...constants("part_buzz.py", ["PIN"])],
  robot: () => [...constants("part_wheels.py", ["LEFT", "RIGHT", "BACK"]), ...constants("part_sweep.py", ["SERVO", "TRIG", "ECHO"])],
  trolley: () => constants("part_trolley.py", ["COILS", "HOME", "FAR"]),
  "clip-on": () => [...constants("part_wire.py", ["TX", "RX"]), ...written(boardShared["part_oled.py"] ?? "")],
};

test("a build with a program is wired to the pins that program uses, and to no other but power and ground", () => {
  assert.deepEqual(guides.map((guide) => guide.id).filter((id) => programs[id] === undefined), ["strips", "door-opener", "controller", "rover"], "the only builds with nothing new wired to a Pico's pins: the rover's are wired in the robot's");
  for (const [id, used] of Object.entries(programs)) {
    const pins = [...new Set(used())].sort();
    assert.ok(pins.length > 0, id);
    const words = stepsOf(id).map((step) => step.say).join(" ");
    const said = [...[...words.matchAll(/\bGP\d+/g)].map((found) => found[0]), ...sentencesOf(words).filter((sentence) => !/must not beep|never meets|Count (?:pins|down)|[Pp]in 1 (?:in c1|is top left)/.test(sentence)).flatMap(pinsIn).map((pin) => realPins[pin - 1] as string)];
    assert.deepEqual([...new Set(said)].filter((name) => /^GP/.test(name)).sort(), pins, id);
  }
  const told = (id: string, step: string, words: RegExp): string => realPins[Number(words.exec(stepOf(id, step).say)?.[1]) - 1] ?? "nothing";
  const [left, right, back, servo, trig, echo, ...coils] = [...constants("part_wheels.py", ["LEFT", "RIGHT", "BACK"]), ...constants("part_sweep.py", ["SERVO", "TRIG", "ECHO"]), ...constants("part_trolley.py", ["COILS"])];
  assert.deepEqual([told("robot", "left", /orange to pin (\d+)/), told("robot", "right", /orange to pin (\d+)/), told("robot", "three", /pin (\d+) the back/), told("robot", "sweep", /orange to pin (\d+)/), told("robot", "sensor", /Trig to pin (\d+)/), told("robot", "echo", /a wire to pin (\d+)/)], [left, right, back, servo, trig, echo]);
  assert.deepEqual([1, 2, 3, 4].map((coil) => told("trolley", "coils", new RegExp(`IN${coil} to pin (\\d+)`))), coils);
  assert.deepEqual([told("trolley", "pads", /the other to pin (\d+)/), told("trolley", "far-pads", /goes to pin (\d+)/)], constants("part_trolley.py", ["HOME", "FAR"]));
});

test("the keypad's leads are found by keys that really share them, all eight, and the check holds keys on the pins they join", () => {
  const names: readonly string[] = /NAMES = \((.+)\)/.exec(boardShared["part_keypad.py"] ?? "")?.[1]?.match(/\w+/g) ?? [];
  const [rows, cols] = [constants("part_keypad.py", ["ROWS"]), constants("part_keypad.py", ["COLS"])];
  const at = (key: string): { row: number; col: number } => ({ row: Math.floor(names.indexOf(key.toLowerCase()) / 4), col: names.indexOf(key.toLowerCase()) % 4 });
  assert.deepEqual([at("1"), at("2"), at("3"), at("A"), at("4"), at("7"), at("star")], [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 3, col: 0 }]);
  assert.match(stepOf("shortcut-pad", "leads").say, /Hold key 1 and find the two that beep.*Hold 2: the one that beeps again is row 1, its partner column 2\. The other's column 1\.$/);
  assert.match(stepOf("shortcut-pad", "leads-rest").say, /on row 1: keys 3 and A find columns 3 and 4\. Then a probe on column 1: keys 4, 7 and star find rows 2, 3 and 4\./);
  const held = [...stepOf("shortcut-pad", "check").say.matchAll(/Hold key (\w): pin (\d+) to pin (\d+) should/g)];
  assert.equal(held.length, 2);
  for (const [, key, row, col] of held) assert.deepEqual([realPins[Number(row) - 1], realPins[Number(col) - 1]], [rows[at(key as string).row], cols[at(key as string).col]], key);
});

test("the controller's four buttons and its joystick are said as the hub has them, top to bottom", () => {
  const { buttons } = kindDefaults.controller;
  assert.deepEqual([buttons.a?.press?.move, buttons.b?.press?.move, buttons.b?.hold?.move, buttons.x?.press?.move, buttons.y?.press?.move, buttons.y?.hold?.move, buttons.right?.press?.move], ["menu", "close", "home", "tell-me-more", "all-of-it", "talk", "menu-right"]);
  assert.match(stepOf("controller", "menu").say, /From the top, the four buttons are menu, back, tell me more and everything you can do with what's highlighted\. Hold back for home, and the bottom one to talk to me\./);
  assert.match(stepOf("controller", "try").say, /Push the joystick right\.$/);
  assert.equal(stepOf("controller", "try").done, "The highlight on the wall moves.");
});

test("the doorway board's words are in the order its program prints them", () => {
  const program = boardPrograms.doorway ?? "";
  const run = program.slice(program.indexOf("def run():"));
  assert.ok(run.indexOf("gadget_link.join()") < run.indexOf('print("answering on port"') && run.indexOf('print("answering on port"') < run.indexOf("check()") && /def check[\s\S]+print\("beam proven"\)/.test(program));
  assert.match(stepOf("doorway", "try").done, /joined Wi-Fi, then answering on port 80, then beam proven/);
});

const inTheKit: Readonly<Partial<Record<Kind, RegExp>>> = { pico: /Pico W or 2 W with its pins fitted/, sht: /SHT40/, lux: /BH1750/, pir: /motion sensor/, reed: /door contact|window contact/, beam: /beam pair/, bme: /BME280/, veml: /VEML7700/ };

test("a board's kit names every part its drawing has, and a breadboard long enough for its holes, before anything's done with them", () => {
  for (const guide of guides) {
    const circuit = circuitOf(guide);
    if (circuit === null) continue;
    assert.deepEqual(guide.steps.slice(0, 3).map((step) => step.id), ["kit", "breadboard", "pico"], guide.id);
    const kit = guide.steps[0] as GuideStep;
    for (const part of circuit.parts) assert.match(kit.say, inTheKit[part.kind] as RegExp, `${guide.id}: ${part.kind}`);
    const furthest = Math.max(...circuit.parts.flatMap((part) => part.at).map(columnOf));
    assert.ok(furthest > 30, `${guide.id} reaches column ${furthest}, past a half-size breadboard's 30`);
    assert.match(`${kit.say} ${kit.done}`, /full-size breadboard.*numbers run past 60/, guide.id);
    assert.match(kit.say, /a meter and a USB lead that carries data\. No power yet\.$/, guide.id);
    assert.match(guide.steps[1]?.say ?? "", /^Lay the breadboard with column 1 on your left and row a nearest you\./, guide.id);
    assert.match(guide.steps[2]?.say ?? "", /pin 1 in c1, its USB socket pointing off the end/, guide.id);
    assert.match(guide.steps[2]?.done ?? "", /a and b, i and j\.$/, "the rows a Pico in c to h leaves open");
  }
  assert.match(stepOf("shortcut-pad", "kit").say, /a meter.*a transistor, a diode, a 1 kilohm resistor and two lever connectors/);
  assert.match(stepOf("robot", "kit").done, /seven AA cells/);
  assert.match(stepOf("trolley", "kit").done, /two wires as long as the track, two heavy books/);
  for (const guide of guides) {
    const kit = guide.steps.find((step) => step.id === "kit");
    const metered = guide.steps.find((step) => /\bmeter\b/i.test(`${step.say} ${step.done}`) && step !== kit && !/\bIf you have a meter\b/.test(step.say));
    if (kit !== undefined && metered !== undefined) assert.match(`${kit.say} ${kit.done}`, /\ba meter\b/, `${guide.id} ${metered.id} needs a meter its kit never named`);
  }
});

test("nothing uses what an earlier step hasn't put there: MicroPython before the set-up file, the relay's Wi-Fi before its page, the door switched on and opened once before a close", () => {
  const order = (id: string, steps: readonly string[]): void => {
    const at = steps.map((step) => stepsOf(id).findIndex((one) => one.id === step));
    assert.ok(!at.includes(-1) && at.every((one, index) => index === 0 || one > (at[index - 1] as number)), `${id}: ${steps.join(", ")} is ${at.join(", ")}`);
  };
  for (const id of ["room", "filament-box", "door", "window", "room-box"]) order(id, ["check", "look", "server", "run", "flash", "thonny", "add", "setup", "try"]);
  order("doorway", ["check", "look", "run", "flash", "thonny", "files", "copy", "settings", "try", "address", "swap", "swap-kit", "swap-out", "swap-emitter", "swap-supply", "swap-check", "swap-beep", "swap-measure", "swap-receiver", "mount", "hand"]);
  order("strips", ["plus", "power", "check", "look", "flash", "limit", "wifi", "hub", "try"]);
  order("door-opener", ["shelly", "supply", "shelly-wifi", "coil", "relay-setup", "relay", "both-in", "test-power", "board", "test-stop", "test-own", "door-on", "test-refused", "test-shut", "ready"]);
  order("trolley", ["board", "power-wires", "coils", "check", "turn"]);
  assert.match(stepOf("door-opener", "door-on").say, /tap Open once\.$/);
  for (const id of ["test-board", "test-held", "test-quiet", "test-dark"]) assert.match(stepOf("door-opener", id).say, /[Cc]lear the fault/, `${id} leaves a fault that refuses the next close`);
});

test("what could hurt him or a part is said before the hand moves: leads out first, 12 volts beeped out before it's on, two supplies never at once", () => {
  assert.match(stepOf("room-box", "lamp").say, /^Unplug everything first\./);
  assert.match(stepOf("strips", "flash").say, /Then pull the USB lead out: the laptop and the supply never feed it together\.$/);
  for (const id of ["swap-emitter", "swap-supply", "swap-check", "swap-beep"]) assert.match(stepOf("doorway", id).say, /^Still unplugged/, id);
  assert.match(stepOf("doorway", "swap-measure").say, /^Only if all five were silent, plug both in\./);
  assert.match(stepOf("door-opener", "both-in").say, /Stand clear\. Plug the operator in/);
  assert.match(stepOf("door-opener", "test-power").say, /^Stand clear/);
  assert.match(stepOf("door-opener", "force").done, /never from a hand/);
  assert.match(stepOf("robot", "boxes").say, /no motor ever goes on the Pico's 3V3 pin/);
  assert.match(stepOf("robot", "rails").done, /never meets the Pico/);
  for (const guide of guides) {
    const power = guide.steps.findIndex((step) => shapeOf(guide, step).kind === "power");
    const wired = guide.steps.findIndex((step) => step.wire !== undefined && step.show === undefined);
    if (wired >= 0) assert.ok(power > guide.steps.findIndex((step) => step.id === "look"), `${guide.id}: nothing's plugged in before the meter and the look over`);
  }
  assert.ok(powerSteps["door-opener"]?.in.includes("both-in") && powerSteps["door-opener"]?.out.includes("relay"));
});

test("at the door each wire of the 12 volt pair has a hole of its own, clear of the Pico and of what stays on the board, on the pins its program works", () => {
  const circuit = circuitOf(guideById("doorway") as Guide) as Circuit;
  const say = (id: string): string => stepOf("doorway", id).say;
  const holesIn = (text: string): string[] => [...text.matchAll(/\b([a-j])(\d+)\b/g)].map((found) => found[0]);
  const stays = ["contact-signal", "contact-ground"].flatMap((id) => { const wire = wireOf(guideById("doorway") as Guide, stepOf("doorway", id)) as Wire; return [wire.from, wire.to]; }).concat(circuit.parts.find((part) => part.kind === "reed")?.at ?? []);
  const checking = [...["a36", "a37", "a38"], ...holesIn(say("swap-emitter")).filter((hole) => !/^a3[68]$/.test(hole)), ...holesIn(say("swap-supply")), ...holesIn(say("swap-check"))];
  assert.equal(new Set([...stays, ...checking]).size, stays.length + checking.length, checking.join(" "));
  for (const hole of checking) assert.ok(!(/^[c-h]/.test(hole) && columnOf(hole) <= 20) && columnOf(hole) <= 63, `${hole} is under the Pico`);
  const pinsOf = (text: string): string[] => holesIn(text).flatMap((hole) => { const pin = pinOf(circuit, hole); return pin === null ? [] : [realPins[pin - 1] as string]; });
  assert.deepEqual(pinsOf(say("swap-emitter")), ["ground", "GP16"]);
  assert.deepEqual(pinsOf(say("swap-supply")), ["ground"]);
  assert.deepEqual(pinsOf(say("swap-check")), ["3V3"]);
  assert.deepEqual(pinsOf(say("swap-receiver")), ["GP17"]);
  assert.deepEqual([holesIn(say("swap-receiver")).filter((hole) => hole !== "j19"), stepOf("door-opener", "test-wire").say.includes("out of j19")], [["d45", "d49", "e49"], true]);
});

test("no walk-through promises how long an old program stays stopped, because a robot's is back a second after Stop where the others' is back in eight", () => {
  assert.deepEqual(["gadget_link.py", "part_wheels.py"].map((file) => /machine\.WDT\(timeout=(\w+)\)/.exec(boardShared[file] ?? "")?.[1]), ["8000", "DOG_MS"]);
  assert.match(boardShared["part_wheels.py"] ?? "", /^DOG_MS = 1000$/m);
  for (const { step, where } of all()) assert.doesNotMatch(`${step.say} ${step.done}`, /\b(?:8|eight) seconds\b/, where);
  assert.match(stepOf("doorway", "copy").say, /If this Pico's been a gadget, press Stop right before each save: its old program soon restarts\.$/);
  assert.match(stepOf("doorway", "settings").say, /save it onto the Pico as secrets\.py, after Stop if this Pico's been a gadget\./);
  assert.match(stepOf("doorway", "try").say, /press Stop, then Run\.$/);
  assert.match(stepOf("doorway", "settings").done, /list has gadget_link\.py, main\.py and secrets\.py/, "a Pico that's been a gadget has more on it than these");
});

test("the pad's name is only on its small screen for as long as the program leaves it there, so he isn't sent to look for it on a dark one", () => {
  const lit = Number(/^SHOW_MS = (\d+)$/m.exec(boardShared["part_oled.py"] ?? "")?.[1]) / 1000;
  assert.equal(stepOf("shortcut-pad", "try").say, `The small screen shows the pad's name once it has found the hub, then goes dark after ${lit} seconds. Any key lights it again. Press key 1.`);
  assert.match(stepOf("shortcut-pad", "heard").say, /two or three minutes/);
});

test("the filament box is tried with something that lasts longer than the minute between its readings", () => {
  assert.match(boardShared["part_sensors.py"] ?? "", /^EVERY = 60000$/m);
  assert.match(boardShared["part_filament.py"] ?? "", /part_sensors\.begin\(link, mine, filament_box\.sensors\.read\)/, "nothing makes it send early");
  assert.match(stepOf("filament-box", "try").say, /sends once a minute, so cup your hand round the sensor for two whole minutes\.$/);
  assert.match(stepOf("filament-box", "try").done, /the degrees climb while your hand's there, or a minute after\.$/);
  for (const { step, where } of all()) assert.doesNotMatch(step.say, /\bbreathe on\b/i, where);
});

test("a part that has pins of its own is joined by wires with a socket at one end, a thin lead by a lever connector, and a rail that's split half way has its halves joined: each is said, and the kit has them", () => {
  assert.match(stepOf("shortcut-pad", "kit").done, /four or more of the jumper wires have a socket at one end/);
  assert.match(stepOf("shortcut-pad", "screen").say, /Push a socket-ended wire onto each pin\./);
  assert.match(stepOf("doorway", "kit").say, /seven lever connectors/);
  for (const id of ["contact", "beam"]) assert.match(stepOf("doorway", id).say, /Give soft bare ends a lever connector and a jumper wire each\./, id);
  for (const id of ["door", "window"]) assert.match(stepOf(id, "kit").say, /two lever connectors/, id);
  for (const [id, step] of [["room", "power"], ["room-box", "power"], ["shortcut-pad", "rails"]] as const) assert.match(stepOf(id, step).say, /lines have a gap half way, join each rail's (?:two )?halves/, id);
});
