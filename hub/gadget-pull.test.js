// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bundled } from "./forge-rig.js";

const { made, leadsOf, curve, flattened, pulled, ribbonAt, headerTall } = await bundled("./src/gadget/made.ts");
const { framed, homeLook, turned, nearer, lookLimits, cornersOf } = await bundled("./src/gadget/frame.ts");
const { project } = await bundled("./src/forge/camera.ts");
const { shortcutPad, started, edited, labelOf, robot } = await bundled("./src/gadget/ready.ts");
const { kindFor, fittedFor, notesFor, guessWords, isRobot, robotNeeds, wiringNotes, programWords, assemblyWords, finalSteps, printWords } = await bundled("./src/gadget/words.ts");
const { placed } = await bundled("./src/gadget/copies.ts");
const { partIds, measures } = await bundled("./src/gadget/format.ts");
const { caseRules, boards } = await bundled("./src/gadget/case.ts");
const { readMm } = await bundled("./src/gadget/ui/sheets.tsx");

const { circuitFor, motorIds } = await bundled("./src/gadget/layout.ts");
const { picoPins } = await bundled("./src/circuits/model.ts");

const pad = made(shortcutPad);
/** @param {string[]} parts */
const madeOf = (parts) => made(started("Example", parts).gadget);

test("the pad's leads run from its own pins to its own holes, one for each wired pin, in its wires' colours", () => {
  const leads = leadsOf(pad);
  const of = (/** @type {string} */ id) => leads.filter((/** @type {any} */ one) => one.part === id);
  assert.equal(of("keypad").length, 8);
  assert.deepEqual(of("oled").map((/** @type {any} */ one) => one.colour), ["#d9382e", "#262a30", "#e8c21f", "#2f6fe0"], "power, ground, clock and data, left to right");
  const [x, y] = pad.shell.inside.board;
  for (const lead of leads) {
    assert.ok(Math.abs(lead.to[0] - x) < boards.half[0] / 2 && Math.abs(lead.to[1] - y) < boards.half[1] / 2, "every one ends on the breadboard");
    assert.ok(lead.from[2] < pad.shell.inside.top && lead.from[2] > caseRules.floor, "and starts under the lid");
  }
  const holes = of("keypad").map((/** @type {any} */ one) => one.to[0]);
  assert.deepEqual(holes, [...holes].sort((a, b) => a - b), "the ribbon's wires don't cross");
});

test("a pin that joins nothing has no lead, and a door contact's two wires go out through the wall", () => {
  assert.equal(leadsOf(madeOf(["air"])).length, 4);
  const door = leadsOf(madeOf(["door"]));
  assert.equal(door.length, 2);
  for (const lead of door) assert.ok(lead.from[0] > madeOf(["door"]).shell.outside[0] / 2 && lead.rides === false);
});

test("closed, the ribbon and every wire stay inside the box; open, the lid clears the board", () => {
  assert.ok(pad.shell.inside.top - ribbonAt(0) - headerTall > caseRules.floor + 9);
  assert.deepEqual(pulled(pad.shell, 0), { board: 0, lid: 0 });
  const open = pulled(pad.shell, 1);
  assert.ok(open.board + caseRules.floor > pad.shell.inside.top, "the breadboard is out of the box");
  assert.ok(open.lid > open.board);
  const path = [[0, 9.6, 0], [5, 50, 0], [10, 9.6, 0]];
  assert.deepEqual(flattened(path, 9.6, 17), [[0, 9.6, 0], [5, 26.6, 0], [10, 9.6, 0]]);
  assert.deepEqual(flattened([[0, 9.6, 0], [1, 12, 0]], 9.6, 17), [[0, 9.6, 0], [1, 12, 0]], "a low one is left alone");
});

test("a lead starts and ends exactly where it's joined, and leaves both straight", () => {
  const path = curve([0, 0, 100], [20, 10, 40]);
  assert.deepEqual(path[0], [0, 0, 100]);
  assert.deepEqual(path.at(-1), [20, 10, 40]);
  assert.ok(path[1][2] < 100 && path.at(-2)[2] > 40);
});

test("the whole gadget is in the picture on a tall phone and a wide wall, whichever way it's turned", () => {
  const points = cornersOf([-44, -64, 0], [44, 64, 130]);
  for (const screen of [{ width: 412, height: 330 }, { width: 1490, height: 960 }, { width: 300, height: 700 }]) {
    for (const look of [homeLook, { ...homeLook, yaw: 100, pitch: 10 }]) {
      const cam = framed(points, look, screen);
      const spots = points.map((/** @type {any} */ one) => project(cam, one, screen));
      for (const spot of spots) assert.ok(spot.x >= 0 && spot.x <= screen.width && spot.y >= 0 && spot.y <= screen.height);
      const used = Math.max(...spots.map((/** @type {any} */ one) => Math.max(Math.abs(one.x / screen.width - 0.5), Math.abs(one.y / screen.height - 0.5)))) * 2;
      assert.ok(used > 0.85, `and it fills it: ${used}`);
    }
  }
});

test("turning stops short of upside down, and a pinch has an end", () => {
  assert.equal(turned(homeLook, 0, 9999).pitch, lookLimits.most);
  assert.equal(turned(homeLook, 0, -9999).pitch, lookLimits.least);
  assert.equal(nearer(homeLook, 100).closer, lookLimits.near);
  assert.equal(nearer(homeLook, 0.01).closer, lookLimits.far);
});

test("the Gadgets page is asked for the kind that can hold those parts", () => {
  assert.equal(kindFor(["keypad", "oled"]), "Shortcut pad");
  assert.equal(kindFor(["air", "light"]), "Room box");
  assert.equal(kindFor(["door"]), "Door board");
  assert.equal(kindFor(["keypad", "air"]), "Test board");
  assert.deepEqual(fittedFor(["oled", "air", "light"]), ["Small screen", "Room sensors"]);
  assert.deepEqual([kindFor(["wheels", "phone"]), fittedFor(["wheels", "phone"])], ["Robot", ["Wheels"]]);
});

test("the kinds and the names of what's fitted are the Gadgets page's own", async () => {
  const pico = await import("node:fs").then((fs) => fs.readFileSync(new URL("../api/src/modules/gadgets/pico.ts", import.meta.url), "utf8"));
  const kinds = { "Shortcut pad": "shortcuts", "Room box": "roombox", "Door board": "doorboard", "Test board": "test", Robot: "robot" };
  for (const [name, id] of Object.entries(kinds)) assert.ok(pico.includes(`${id}: "${name}"`), name);
  for (const parts of [["keypad"], ["oled"], ["dial"], ["dial", "dialtwo"], ["air"], ["light"], ["door"], ["keypad", "air"], ["oled", "door"], ["wheels", "phone"]]) {
    for (const fitted of fittedFor(parts)) {
      const line = pico.split("\n").find((one) => one.includes(`name: "${fitted}"`)) ?? "";
      assert.ok(line.includes(`"${kinds[/** @type {keyof typeof kinds} */ (kindFor(parts))]}"`), `${fitted} on a ${kindFor(parts)}`);
    }
  }
});

test("what's still a guess is counted and named, and goes once it's measured", () => {
  assert.match(guessWords(shortcutPad), /^6 sizes are still a guess: keypad and small screen\./);
  const all = Object.fromEntries(["keypad", "oled"].map((id) => [id, Object.fromEntries(measures[id].map((/** @type {any} */ one) => [one.size, one.guess]))]));
  assert.equal(guessWords({ ...shortcutPad, sizes: all }), null);
});

test("the notes say the second dial's switch, the warm Pico by the air sensor, and that no movement means no sensor", () => {
  const ids = (/** @type {string[]} */ parts) => notesFor({ parts }).map((/** @type {any} */ one) => one.id);
  assert.deepEqual(ids(["dial"]), ["dial"]);
  assert.deepEqual(ids(["keypad", "oled", "dial", "dialtwo"]), ["glue", "keypad", "dial", "dialtwo"]);
  assert.deepEqual(ids(["air", "light"]), ["glue", "air", "motion"]);
});

test("taking a size back out goes back to the guess, and a wrong one is refused", () => {
  const measured = edited(shortcutPad, { do: "size", id: "oled", size: "wide", mm: 30 }).gadget;
  assert.equal(measured.sizes.oled.wide, 30);
  assert.equal(edited(measured, { do: "size", id: "oled", size: "wide", mm: null }).gadget.sizes.oled.wide, undefined);
  assert.match(edited(shortcutPad, { do: "size", id: "oled", size: "wide", mm: 300 }).problem, /20 to 45 mm/);
  const measure = { size: "right", what: "", guess: 0, least: -8, most: 8 };
  assert.deepEqual([readMm("", measure), readMm("-1,5", measure), readMm("2 mm", measure)], [{ mm: null }, { mm: -1.5 }, { mm: 2 }]);
  for (const text of ["9", "two", "1e1", "0x2", "-"]) assert.ok("problem" in readMm(text, measure), text);
});

test("every mix of parts that's allowed makes a whole gadget or says why it can't", () => {
  let whole = 0;
  for (let mix = 0; mix < 2 ** partIds.length; mix += 1) {
    const parts = partIds.filter((/** @type {string} */ _, /** @type {number} */ at) => (mix >> at) & 1);
    const start = started("Example", parts);
    if ("problem" in start) continue;
    const all = made(start.gadget);
    if ("problem" in all) assert.match(all.problem, /^(Those parts need|The case would be)/);
    else {
      whole += 1;
      assert.equal(new Set(leadsOf(all).map((/** @type {any} */ one) => one.part)).size, parts.filter((/** @type {string} */ id) => id !== "phone").length, parts.join("+"));
    }
  }
  assert.ok(whole > 40, String(whole));
});

test("a copy in another studio is updated when it's as it was left, and otherwise a new one is made", async () => {
  /** @type {string[]} */
  const did = [];
  /** @param {any} there @param {any} [save] */
  const place = (there, save = { ok: true, value: { id: "a", rev: 3 } }) => ({ studio: "Circuit studio", get: async () => there, add: async () => (did.push("add"), { ok: true, value: { id: "b", rev: 1 } }), save: async () => (did.push("save"), save) });
  const copy = { id: "a", rev: 2 };
  const same = { ok: true, value: { rev: 2, thing: { x: 1 } } };
  const run = async (/** @type {any} */ where, /** @type {any} */ from, /** @type {any} */ thing) => {
    did.length = 0;
    const reply = await placed(where, from, "Example", thing);
    return [did.join(), reply.ok ? reply.copy.id : reply.words, reply.ok ? reply.news !== null : false];
  };
  assert.deepEqual(await run(place(same), undefined, { x: 2 }), ["add", "b", false]);
  assert.deepEqual(await run(place(same), copy, { x: 1 }), ["", "a", false], "nothing's sent when nothing changed");
  assert.deepEqual(await run(place(same), copy, { x: 2 }), ["save", "a", false]);
  assert.deepEqual(await run(place({ ok: true, value: { rev: 7, thing: { x: 9 } } }), copy, { x: 2 }), ["add", "b", true]);
  assert.deepEqual(await run(place(same, { ok: false, why: "stale", words: "no" }), copy, { x: 2 }), ["save,add", "b", true]);
  assert.deepEqual(await run(place({ ok: false, why: "gone", words: "no" }), copy, { x: 2 }), ["add", "b", false]);
  assert.deepEqual(await run(place({ ok: false, why: "offline", words: "the hub didn't answer" }), copy, { x: 2 }), ["", "It couldn't be read from the Circuit studio: the hub didn't answer.", false]);
});

/** @param {string[]} parts */
const robotSays = (parts) => {
  const gadget = { parts, first: "vcc" };
  const end = finalSteps(gadget).flatMap((/** @type {any} */ step) => step.notes);
  return { gadget, wiring: wiringNotes(gadget).map((/** @type {any} */ one) => one.say), notes: notesFor(gadget).map((/** @type {any} */ one) => one.id), end: end.map((/** @type {any} */ one) => one.id), endWords: end.map((/** @type {any} */ one) => one.say).join(" ") };
};

const poweredOff = /the cells out of the motors' box and the lead out of the Pico/;
const pinsChecked = /the plus rail must not beep to the minus rail, or to the Pico's pins 36, 39 or 40/;
/** @param {{ id: string, say: string }[]} notes @param {string} id */
const noteOf = (notes, id) => notes.find((one) => one.id === id)?.say ?? "";

test("a robot's words keep the motors off the Pico's power, and it's powered off before a wire moves", () => {
  const { gadget, wiring } = robotSays(["wheels", "phone"]);
  assert.match(wiring[0], poweredOff);
  assert.match(wiring[1], /never from the Pico\. Nothing goes from the plus rail to the Pico/);
  assert.match(programWords(gadget), /^Untick Sweeping distance sensor/);
  assert.match(assemblyWords(gadget), poweredOff);
  assert.match(assemblyWords(gadget), /leave the lid and the phone off until it has passed its stop check/);
  assert.doesNotMatch(assemblyWords({ parts: ["wheels"] }), /phone/);
  assert.deepEqual(["3V3(OUT)", "VSYS", "VBUS"].map((name) => picoPins.findIndex((/** @type {any} */ pin) => pin.name === name) + 1), [36, 39, 40]);
});

test("the motors' box is joined with no cells in it, then the wiring stops, and each motor's step is named by its hole", () => {
  const wiring = wiringNotes({ parts: ["wheels"], first: "vcc" });
  assert.match(noteOf(wiring, "battery"), /^Do the step called Battery in with no cells in the box/);
  assert.match(noteOf(wiring, "first"), /^Then stop, before the step called Plug it in\./);
  assert.match(noteOf(wiring, "first"), pinsChecked);
  assert.match(noteOf(wiring, "sides"), /goes in b1 is the left motor\. The one that goes in b2 is the right motor/);
  const { circuit } = circuitFor(robot);
  const orange = (/** @type {string} */ id) => circuit.parts.find((/** @type {any} */ one) => one.id === id).at[2];
  assert.deepEqual([orange(motorIds.left), orange(motorIds.right)], ["b1", "b2"]);
  const looks = readFileSync(new URL("../api/src/modules/guides/looks.ts", import.meta.url), "utf8");
  const make = readFileSync(new URL("../api/src/modules/guides/make.ts", import.meta.url), "utf8");
  assert.ok(looks.includes('battery: "Battery in"') && make.includes('short: "Plug it in"'), "the steps are still called that");
});

test("the wires are checked again once they've been moved into the body, and the skid is on before the boxes go in", () => {
  const notes = notesFor({ parts: ["wheels", "phone"] });
  assert.deepEqual(notes.map((/** @type {any} */ one) => one.id), ["skid", "motors", "wheels", "boxes", "join", "check", "loop", "clear"]);
  assert.match(noteOf(notes, "check"), pinsChecked);
  assert.match(noteOf(notes, "skid"), /flat end up.*down through the floor/);
  assert.match(noteOf(notes, "motors"), /one motor at a time.*shaft at the end nearest the front/);
  assert.match(noteOf(notes, "join"), /b1 for the left motor or b2 for the right/);
});

test("the first go is with the wheels in the air: forwards, then a turn that shows up swapped leads, then the stop check, all before the lid, the phone or the floor", () => {
  const { gadget, end } = robotSays(["wheels", "phone"]);
  const steps = finalSteps(gadget);
  assert.deepEqual(steps.map((/** @type {any} */ one) => one.title), ["First go, with its wheels in the air", "Close it up", "On the floor"]);
  assert.deepEqual(end, ["switch", "prop", "pull", "ways", "turn", "still", "stops", "off", "holder", "lid", "camera", "phone", "again", "slow", "done"]);
  const [first, close] = steps.map((/** @type {any} */ one) => one.notes);
  assert.match(noteOf(first, "ways"), /If both go backwards, power off and check that the two orange leads aren't swapped.*If only one does.*Turn it round/);
  assert.match(noteOf(first, "turn"), /^Push right: the left wheel goes forwards and the right one goes back/);
  assert.match(noteOf(first, "stops"), /both wheels must stop.*If either fails, it doesn't go on the floor\.$/);
  assert.match(noteOf(first, "switch"), /DRIVE_MODE=on/);
  assert.match(noteOf(close, "off"), poweredOff);
  assert.match(noteOf(close, "camera"), /docs\/drive-cameras\.md/);
  assert.match(noteOf(close, "again"), /pull the loop with the lid on\. Both wheels must stop/);
});

test("a robot is never told about a keypad, a screen or a servo it hasn't got, and the phone's words come only with the phone", () => {
  for (const parts of [["wheels"], ["wheels", "phone"]]) {
    const { gadget, wiring, end, endWords } = robotSays(parts);
    const print = printWords(gadget, ["body", "lid and skid"]);
    const needs = robotNeeds(gadget);
    const count = (/** @type {RegExp} */ of) => needs.find((/** @type {any} */ one) => of.test(one.words))?.count ?? 0;
    const all = [...wiring, ...notesFor(gadget).map((/** @type {any} */ one) => one.say), endWords, assemblyWords(gadget), ...Object.values(print), ...needs.map((/** @type {any} */ one) => one.words)].join(" ");
    assert.doesNotMatch(all, /keypad|dial|screen|SG90|both boxes off|both battery boxes/i);
    const phone = parts.includes("phone");
    assert.deepEqual(["holder", "camera", "phone"].map((id) => end.includes(id)), [phone, phone, phone]);
    assert.deepEqual([count(/^AA cells/), count(/^M3 screws, 10 mm/), count(/crosshead/), count(/micro-USB lead that carries data/), count(/spare phone/), count(/cable ties/)], [7, phone ? 6 : 2, 1, 1, phone ? 1 : 0, phone ? 2 : 0]);
    assert.match(print.untried, /No robot body from here has been printed yet.*meant to be tight/);
    assert.equal(print.about, "2 prints: body, lid and skid. The size is the body alone, without its wheels.");
  }
});

test("undo names the wheels' and the phone's sizes as they're said", () => {
  const label = (/** @type {string} */ id) => labelOf({ do: "size", id, size: "long", mm: 1 });
  assert.deepEqual([label("wheels"), label("phone"), label("oled")], ["the wheels' size", "the phone's size", "the small screen's size"]);
});

test("an ordinary gadget keeps its own words, and none of a robot's", () => {
  const gadget = { parts: ["oled"], first: "vcc" };
  assert.deepEqual([isRobot(gadget), robotNeeds(gadget), finalSteps(gadget), programWords(gadget)], [false, [], [], null]);
  assert.match(assemblyWords(gadget), /The lid presses on and clicks/);
  assert.match(printWords(gadget, ["both"]).about, /side by side in one print/);
  assert.match(printWords(gadget, ["bottom", "lid"]).about, /each its own print/);
});
