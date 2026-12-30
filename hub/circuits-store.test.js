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

const store = await bundled("./src/circuits/store.ts");
const model = await bundled("./src/circuits/model.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const api = await bundled("./src/circuits/api.ts");

/**
 * @param {any} state
 * @param {string} kind
 * @param {string} hole
 */
const placed = (state, kind, hole) => store.place(store.pick(state, kind), kind, hole);
/** @param {any} state */
const ats = (state) => state.circuit.parts.map((/** @type {any} */ part) => `${part.id}:${part.at.join(",")}`);

test("placing drops a part with its catalogue defaults, selects it briefly, empties the hand and is one undoable step", () => {
  const picked = store.pick(store.initialState(), "resistor");
  assert.equal(store.hintOf(picked), "Tap a hole for the resistor's first leg");
  assert.equal(store.hintOf(store.pick(store.initialState(), "pico")), "Tap where the Pico's pin 1 (GP0, USB end) goes");
  assert.equal(store.hintOf(store.pick(store.initialState(), "battery")), "Tap a hole on a + or − rail for the battery's leads");
  const state = store.place(picked, "resistor", "c8");
  assert.deepEqual(state.circuit.parts, [{ id: "r1", kind: "resistor", at: ["c8", "c12"], value: 330 }]);
  assert.deepEqual([state.hand, state.selected, state.brief, state.past.length, store.isDirty(state)], [null, { what: "part", id: "r1" }, true, 1, true]);
  assert.deepEqual(store.undo(state).circuit.parts, []);
  assert.deepEqual(store.redo(store.undo(state)).circuit.parts, state.circuit.parts);
  assert.equal(store.pick(picked, "resistor").hand, null, "tapping the chip again puts it down");
});

test("a part picks a turn that fits, is free and joins two different strips; a battery on a rail takes plus and minus", () => {
  let state = placed(store.initialState(), "battery", "tn3");
  state = placed(state, "resistor", "tp8");
  state = placed(state, "led", "bp5");
  state = placed(state, "button", "b20");
  state = placed(state, "pico", "j29");
  assert.deepEqual(ats(state).slice(0, 4), ["bat1:tp3,tn3", "r1:tp8,c8", "led1:bp5,g5", "btn1:e20,e22,f20,f22"]);
  assert.deepEqual([state.circuit.parts[4].at[0], state.circuit.parts[4].at[39]], ["c11", "h11"], "the Pico is pulled back so all 40 pins fit");
  const blocked = placed(placed(store.initialState(), "resistor", "c12"), "resistor", "c8");
  assert.deepEqual(ats(blocked)[1], "r2:c8,g8", "the hole four along is taken, so it turns a quarter");
  assert.equal(store.placement(blocked.circuit, "led", "c12").problem, store.holeTaken);
  const railed = placed(placed(store.initialState(), "led", "c8"), "resistor", "tp8");
  assert.deepEqual(ats(railed)[1], "r1:tp8,a8", "from a rail, with the usual hole taken, it reaches into the same column rather than along the rail");
  assert.deepEqual(store.placement(placed(store.initialState(), "led", "h5").circuit, "resistor", "bn5").at, ["bn5", "j5"]);
  assert.equal(store.placement(blocked.circuit, "npn", "tp4").problem, "It can't sit on a power rail");
  assert.equal(placed(state, "pico", "c1").say, "There's already a Pico on the board");
  assert.equal(placed(state, "pico", "c1").circuit, state.circuit);
});

test("two taps make a wire in the next colour; a taken hole gives the nearest free one on the same strip; same-strip and full rows are refused in words", () => {
  let state = placed(store.initialState(), "resistor", "c8");
  state = store.tapHole(state, "c8");
  assert.deepEqual([state.wireFrom, state.selected, store.hintOf(state)], ["d8", null, "Tap the hole for the wire's other end (from d8)"]);
  assert.equal(store.tapHole(state, "c8").wireFrom, null, "tapping the start again cancels");
  assert.equal(store.tapHole(state, "e8").say, store.alreadyJoined);
  state = store.tapHole(state, "tp2");
  assert.deepEqual(state.circuit.wires, [{ id: "w1", from: "d8", to: "tp2", colour: "red" }]);
  state = store.tapHole(store.tapHole(state, "c12"), "tn9");
  state = store.tapHole(store.tapHole(state, "f1"), "f2");
  state = store.tapHole(store.tapHole(state, "g1"), "g2");
  assert.deepEqual(state.circuit.wires.map((/** @type {any} */ wire) => wire.colour), ["red", "black", "blue", "green"]);
  let full = store.initialState();
  for (const [from, to] of [["a30", "a20"], ["b30", "b20"], ["c30", "c20"], ["d30", "d20"]]) full = store.tapHole(store.tapHole(full, from), to);
  full = store.tapHole(store.tapHole(full, "e30"), "j1");
  assert.equal(store.tapHole(full, "a30").say, "Column 30 (a–e) is full", "a strip is named by its column and half, never as a row");
  assert.equal(store.tapHole(store.tapHole(full, "j2"), "c30").say, "Column 30 (a–e) is full");
  assert.equal(store.fullWords("tn4"), "The bottom − rail is full");
});

test("tapping a Pico's pin starts the wire beside the Pico, never in a hole its own board covers", () => {
  const state = placed(store.initialState(), "pico", "c1");
  assert.equal(state.circuit.parts[0].at[0], "c1");
  for (const [pin, first, second] of [["c20", "b20", "a20"], ["c1", "b1", "a1"], ["h20", "i20", "j20"], ["h5", "i5", "j5"]]) {
    const one = store.tapHole(store.tapHole(state, pin), "a30");
    assert.equal(one.circuit.wires[0].from, first, pin);
    const two = store.tapHole(store.tapHole(one, pin), "b30");
    assert.equal(two.circuit.wires[1].from, second, `${pin} again`);
    assert.equal(store.tapHole(state, `${pin === "c20" || pin === "c1" ? "d" : "g"}${pin.slice(1)}`).wireFrom, first, "a covered hole gives the open one joined to it");
  }
  assert.equal(store.tapHole(placed(store.initialState(), "resistor", "c20"), "c20").wireFrom, "d20", "with no Pico there, that hole is open");
});

test("tapping selects parts and wires, toggles, and tapping nothing lets go", () => {
  let state = placed(store.initialState(), "led", "c8");
  state = store.tap(state, { what: "nothing" });
  assert.equal(state.selected, null);
  state = store.tap(state, { what: "part", id: "led1" });
  assert.deepEqual([state.selected, state.brief], [{ what: "part", id: "led1" }, false]);
  assert.equal(store.tap(state, { what: "part", id: "led1" }).selected, null);
  assert.equal(store.tap(state, { what: "leg", part: "led1", leg: 0, hole: "c8" }).wireFrom, "d8");
});

test("fields, turn, swap and bin each make one step; a slider drag merges into one; bad values are refused with the range in words", () => {
  let state = placed(store.initialState(), "resistor", "c8");
  const steps = state.past.length;
  state = store.setField(state, "r1", "value", 4700);
  assert.deepEqual([state.circuit.parts[0].value, state.past.length], [4700, steps + 1]);
  assert.equal(store.setField(state, "r1", "value", 0.5).say, "It goes from 1 Ω to 10 MΩ");
  assert.equal(store.setField(state, "r1", "colour", "red"), state);
  state = store.turn(state, "r1");
  assert.deepEqual(state.circuit.parts[0].at, ["c8", "g8"]);
  let pot = placed(store.initialState(), "pot", "d8");
  const before = pot.past.length;
  for (const set of [0.1, 0.2, 0.3]) pot = store.setField(pot, "pot1", "set", set, true);
  assert.deepEqual([pot.circuit.parts[0].set, pot.past.length], [0.3, before + 1]);
  assert.equal(store.undo(pot).circuit.parts[0].set, 0.5);
  pot = store.turn(pot, "pot1");
  assert.deepEqual(pot.circuit.parts[0].at, ["d10", "d9", "d8"]);
  let led = store.swapLegs(placed(store.initialState(), "led", "c8"), "led1");
  assert.deepEqual(led.circuit.parts[0].at, ["c12", "c8"]);
  assert.equal(store.canSwap({ id: "r1", kind: "resistor", at: ["a1", "a5"], value: 330 }), false);
  led = store.bin(led);
  assert.deepEqual([led.circuit.parts.length, led.selected], [0, null]);
  let turned = store.turn(placed(placed(store.initialState(), "button", "e10"), "pico", "c20"), "pico1");
  turned = store.turn(turned, "btn1");
  assert.deepEqual([turned.circuit.parts[1].at[0], turned.circuit.parts[0].at], ["h30", ["f12", "f10", "e12", "e10"]]);
  assert.ok(!("problem" in model.readCircuit(turned.circuit)));
  assert.equal(store.turnSpot(placed(store.initialState(), "battery", "tp3").circuit, "bat1").problem, "Its leads go anywhere: drag one instead");
});

test("moving a part keeps its shape, a leg moves alone, a wire end lands on a free hole of the strip, and what won't fit is refused", () => {
  let state = placed(store.initialState(), "resistor", "c8");
  state = store.movePart(state, "r1", 0, "e11");
  assert.deepEqual(state.circuit.parts[0].at, ["e11", "e15"]);
  assert.equal(store.movePart(state, "r1", 0, "e28").say, store.wontFit);
  state = store.moveLeg(state, "r1", 1, "tn11");
  assert.deepEqual(state.circuit.parts[0].at, ["e11", "tn11"]);
  assert.equal(store.moveLeg(state, "r1", 1, "bn30").say, "Its legs won't stretch that far");
  assert.equal(store.moveLeg(state, "r1", 1, "e11").say, store.holeTaken);
  let button = placed(store.initialState(), "button", "e10");
  button = store.movePart(button, "btn1", 2, "j29");
  assert.deepEqual(button.circuit.parts[0].at, ["e28", "e30", "f28", "f30"], "a button only slides along the gap and stops at the board's end");
  let wired = store.tapHole(store.tapHole(state, "a1"), "a5");
  wired = store.moveWireEnd(wired, "w1", "to", "e11");
  assert.deepEqual(wired.circuit.wires[0], { id: "w1", from: "a1", to: "d11", colour: "blue" });
  assert.equal(store.moveWireEnd(wired, "w1", "to", "b1").say, store.alreadyJoined);
});

test("history holds at most 100 steps and every result still reads as a valid circuit", () => {
  let state = placed(store.initialState(), "pot", "d8");
  for (let turn = 0; turn < 130; turn += 1) state = store.setField(state, "pot1", "set", (turn % 10) / 10 + 0.01);
  assert.equal(state.past.length, store.mostSteps);
  assert.ok(!("problem" in model.readCircuit(state.circuit)));
  let back = state;
  while (store.canUndo(back)) back = store.undo(back);
  assert.equal(back.future.length, store.mostSteps);
});

test("a change from outside is one undoable step with who made it; when both changed the phone's stays and the hub's goes one step back", () => {
  const theirs = { v: 1, board: "half", parts: [{ id: "bz1", kind: "buzzer", at: ["a20", "a24"] }], wires: [], code: "" };
  let clean = placed(store.initialState(), "led", "c8");
  clean = store.savedAs(clean, "0a1b2c3d", 1, clean.edits);
  assert.equal(store.isDirty(clean), false);
  const taken = store.outside(clean, { rev: 2, name: "Example", circuit: theirs, by: "jarvis" });
  assert.deepEqual([taken.circuit, taken.doc.rev, store.isDirty(taken), taken.say], [theirs, 2, false, "Jarvis changed this: Undo goes back"]);
  const undone = store.undo(taken);
  assert.deepEqual([undone.circuit.parts[0].id, undone.say, store.isDirty(undone)], ["led1", "Undid Jarvis's change", true]);
  const dirty = placed(clean, "resistor", "f1");
  const both = store.outside(dirty, { rev: 2, name: "Example", circuit: theirs, by: "jarvis" });
  assert.deepEqual([both.circuit, both.doc.rev, store.isDirty(both), both.say], [dirty.circuit, 2, true, "Jarvis changed this too: Undo shows his version"]);
  assert.deepEqual(store.undo(both).circuit, theirs);
  assert.equal(store.outside(clean, { rev: 3, name: "Example", circuit: clean.circuit, by: "claude" }).past.length, clean.past.length, "the same circuit only moves the rev on");
  assert.equal(store.whoWords("phone"), "Another screen");
});

test("saving bookkeeping: a save that lands late doesn't hide newer edits, retries back off 2, 5, 15 then 30 s, and what's kept for a reload is checked strictly", () => {
  let state = placed(store.initialState(), "led", "c8");
  const sent = state.edits;
  state = placed(state, "resistor", "f1");
  state = store.savedAs(state, "0a1b2c3d", 1, sent);
  assert.deepEqual([state.doc, store.isDirty(state)], [{ id: "0a1b2c3d", name: "Circuit 1", rev: 1 }, true]);
  assert.equal(store.isDirty(store.savedAs(state, "0a1b2c3d", 2, state.edits)), false);
  assert.equal(store.isDirty(store.forgotten(store.savedAs(state, "0a1b2c3d", 2, state.edits))), true);
  assert.deepEqual([0, 1, 2, 3, 9].map(store.retryDelay), [2000, 5000, 15000, 30000, 30000]);
  const kept = JSON.parse(JSON.stringify(store.toKeep(state)));
  assert.deepEqual(store.restored(store.fromKept(kept)).circuit, state.circuit);
  assert.equal(store.isDirty(store.restored(store.fromKept(kept))), true);
  for (const bad of [null, { ...kept, v: 2 }, { ...kept, doc: { ...kept.doc, id: "../x" } }, { ...kept, doc: { ...kept.doc, name: "a‮b" } }, { ...kept, circuit: { ...kept.circuit, extra: 1 } }]) assert.equal(store.fromKept(bad), null);
  const opened = store.openCircuit(state, { id: null, name: "One LED", rev: 0 }, starters[0].circuit, true);
  assert.deepEqual([opened.past.length, store.isDirty(opened), store.isDirty(store.openCircuit(state, state.doc, state.circuit))], [0, true, false]);
});

test("undo and redo say what they took back and point at the part or wire it touched", () => {
  let state = placed(store.initialState(), "led", "c8");
  state = store.turn(state, "led1");
  const undone = store.undo(state);
  assert.equal(undone.say, "Undid: turn LED led1");
  assert.deepEqual(state.past[state.past.length - 1].target, { what: "part", id: "led1" });
  const redone = store.redo(undone);
  assert.equal(redone.say, "Redid: turn LED led1");
  assert.deepEqual(redone.past[redone.past.length - 1].target, { what: "part", id: "led1" });
  const wired = store.tapHole(store.tapHole(state, "a20"), "a24");
  assert.equal(store.undo(wired).say, "Undid: add wire w1 (a20 to a24)");
  const valued = store.setField(placed(store.initialState(), "resistor", "c8"), "r1", "value", 470);
  assert.equal(store.undo(valued).say, "Undid: change resistor r1 to 470 Ω");
  const binned = store.bin(valued);
  assert.equal(store.undo(binned).say, "Undid: bin resistor r1");
  assert.equal(store.stepTarget(binned.past[binned.past.length - 1], binned.circuit), null, "a binned part has nothing to point at until it's back");
  assert.deepEqual(store.stepTarget(binned.past[binned.past.length - 1], valued.circuit), { what: "part", id: "r1" });
  assert.equal(store.undo(placed(store.initialState(), "led", "c8")).say, "Undid: add LED led1");
});

test("each opening counts, so the run stops on a new circuit, while Jarvis's change, an edit or an undo don't", () => {
  const first = store.openCircuit(store.initialState(), { id: null, name: "One LED", rev: 0 }, starters[0].circuit, false);
  const again = store.openCircuit(first, { id: null, name: "One LED 2", rev: 0 }, starters[0].circuit, false);
  assert.deepEqual([store.initialState().opened, first.opened, again.opened], [0, 1, 2]);
  const coded = store.setCode(again, "print(1)");
  const heard = store.outside(store.savedAs(coded, "0a1b2c3d", 1, coded.edits), { rev: 2, name: "One LED 2", circuit: starters[1].circuit, by: "jarvis" });
  assert.deepEqual([coded.opened, store.undo(coded).opened, heard.opened, store.undo(heard).opened], [2, 2, 2, 2]);
});

test("a starter opened without a change is not dirty, so nothing saves until its first change", () => {
  const opened = store.openCircuit(store.initialState(), { id: null, name: "One LED", rev: 0 }, starters[0].circuit, false);
  assert.deepEqual([opened.doc.id, store.isDirty(opened)], [null, false]);
  assert.equal(store.isDirty(store.turn(opened, opened.circuit.parts.find((/** @type {any} */ part) => part.kind === "led").id)), true);
});

test("names follow the hub's rule, free names count up, and code is cleaned the way the model wants it", () => {
  assert.deepEqual([store.readName("  Example  blink "), store.readName(""), store.readName("<b>"), store.readName("x".repeat(41))], ["Example blink", null, null, null]);
  assert.deepEqual([store.freeName("One LED", ["One LED", "One LED 2"]), store.newName(["Circuit 1", "Circuit 3"])], ["One LED 3", "Circuit 2"]);
  const long = `${"x".repeat(37)} yz`;
  const numbered = store.freeName(long, [long]);
  assert.deepEqual([numbered, store.readName(numbered)], [`${"x".repeat(37)} 2`, numbered], "a long name cut at a space is still one the page can read back");
  const cleaned = store.cleanCode("a = 1\r\nb​ = 2\rc\t= 3\u0007");
  assert.equal(cleaned, "a = 1\nb = 2\nc\t= 3");
  assert.ok(!("problem" in model.readCircuit({ ...model.emptyCircuit(), code: cleaned })));
});

test("a program too long to keep is refused whole and says by how much, never cut, and the cursor goes back to where it was", () => {
  const most = model.limits.codeChars;
  const full = "x".repeat(most);
  assert.equal(store.codeRefused("", full), null);
  assert.deepEqual(store.codeRefused("", `${full}yz`), { words: "Not put in: a program here can be 12,000 characters at most, and that would make it 12,002. Nothing here has changed.", at: 0 });
  assert.equal(store.codeRefused("", `${"x\r\n".repeat(most / 2)}`), null, "what's cleaned out of it doesn't count");
  assert.equal(store.codeRefused("", `${full}\u200b\u0007`), null);
  const before = `${"a".repeat(6000)}${"b".repeat(5990)}`;
  const pasted = (/** @type {number} */ from, /** @type {number} */ to, /** @type {string} */ words) => store.codeRefused(before, before.slice(0, from) + words + before.slice(to), from + words.length)?.at;
  assert.deepEqual([pasted(6000, 6000, "c".repeat(20)), pasted(3000, 3000, "a".repeat(20)), pasted(before.length, before.length, "b".repeat(20)), pasted(6000, 6005, "c".repeat(20)), pasted(0, 0, "a".repeat(20))], [6000, 3000, before.length, 6000, 0]);
});

test("every starter is a valid circuit, electrically sensible, with a name the hub will take", () => {
  assert.deepEqual(starters.map((/** @type {any} */ one) => one.name), ["One LED", "Two LEDs, one switch", "Light-up button", "Dimmer", "Charge a capacitor", "Transistor switch", "Pico blink", "Button and LED", "Fading LED", "Rainbow strip", "Tilt sensor", "Night light", "Weather sensor", "Light meter", "Small screen", "Dial", "Joystick", "Keypad", "LCD screen", "Servo sweep", "Distance sensor", "Room sensor board", "Filament box board", "Door board", "Window board", "Doorway board", "Room box", "Practice board"]);
  let batteries = 0;
  for (const starter of starters) {
    const read = model.readCircuit(starter.circuit);
    assert.ok(!("problem" in read), `${starter.name}: ${read.problem}`);
    assert.equal(store.readName(starter.name), starter.name);
    const circuit = starter.circuit;
    const node = (/** @type {string} */ hole) => model.stripOf(hole);
    const joins = new Map();
    const find = (/** @type {string} */ one) => {
      let at = one;
      while (joins.has(at)) at = joins.get(at);
      return at;
    };
    for (const wire of circuit.wires) if (find(node(wire.from)) !== find(node(wire.to))) joins.set(find(node(wire.from)), find(node(wire.to)));
    for (const part of circuit.parts) {
      if (part.kind !== "button") continue;
      for (const leg of [1, 2, 3]) if (find(node(part.at[0])) !== find(node(part.at[leg]))) joins.set(find(node(part.at[0])), find(node(part.at[leg])));
    }
    const battery = circuit.parts.find((/** @type {any} */ part) => part.kind === "battery");
    if (battery) {
      batteries += 1;
      assert.deepEqual([node(battery.at[0]), node(battery.at[1])], ["tp", "tn"], `${starter.name}: the battery sits on the bottom rails`);
      assert.notEqual(find(node(battery.at[0])), find(node(battery.at[1])), `${starter.name}: plus and minus aren't shorted, even with every button pressed`);
    } else {
      assert.ok(circuit.parts.some((/** @type {any} */ part) => part.kind === "pico"), `${starter.name}: a starter without a battery is powered by a Pico`);
    }
    for (const led of circuit.parts.filter((/** @type {any} */ part) => part.kind === "led")) {
      const others = circuit.parts.filter((/** @type {any} */ part) => part.kind === "resistor" && part.at.some((/** @type {string} */ hole) => led.at.some((/** @type {string} */ leg) => find(node(leg)) === find(node(hole)))));
      assert.ok(others.length >= 1 && others.every((/** @type {any} */ part) => part.value >= 220), `${starter.name}: ${led.id} has a resistor of 220 ohms or more in series`);
      if (battery) assert.equal(find(node(led.at[1])), find(node(battery.at[1])), `${starter.name}: ${led.id}'s cathode goes to minus`);
    }
  }
  assert.equal(batteries, 6, "the six battery starters were all checked");
  const motor = starters.find((/** @type {any} */ one) => one.name === "Transistor switch").circuit;
  const diode = motor.parts.find((/** @type {any} */ part) => part.kind === "diode");
  const run = motor.parts.find((/** @type {any} */ part) => part.kind === "motor");
  assert.deepEqual([model.stripOf(diode.at[0]), model.stripOf(diode.at[1])], [model.stripOf(run.at[1]), model.stripOf(run.at[0])], "the diode sits across the motor, cathode to plus");
});

test("the hub's replies are checked before use: lists, saved circuits, the 409's copy and odd answers", async () => {
  const summary = { id: "0a1b2c3d", name: "Example", rev: 3, changed: "2026-12-01T10:00:00.000Z", by: "phone", parts: 2, wires: 1 };
  assert.deepEqual(api.readListing({ circuits: [summary], open: "0a1b2c3d", lessons: [], most: 30 }), { circuits: [summary], open: "0a1b2c3d", most: 30, lessons: [] });
  assert.deepEqual(api.readListing({ circuits: [], open: null, lessons: ["loop", "ohm", "loop", "Not An Id", 7], most: 30 }).lessons, ["loop", "ohm"]);
  assert.deepEqual(api.readListing({ circuits: [], open: null }).lessons, []);
  assert.equal(api.readListing({ circuits: [{ ...summary, id: "nope" }] }), null);
  assert.equal(api.readListing({ circuits: [summary], open: "ffffffff" }).open, null);
  assert.equal(api.readSummary({ ...summary, name: "Ex‮ample" }).name, "Example", "invisible characters never reach the page");
  assert.equal(api.readSaved({ ...summary, circuit: { v: 2 } }), null);
  /** @type {{ method: string, path: string, body: unknown }[]} */
  const asked = [];
  /** @type {(status: number, json: unknown) => any} */
  const hub = (status, json) =>
    api.createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ body) => {
      asked.push({ method, path, body });
      return status === 0 ? null : { status, json };
    });
  const circuit = model.emptyCircuit();
  assert.deepEqual(await hub(200, { circuit: summary, rev: 4 }).save("0a1b2c3d", 3, { circuit }), { ok: true, value: { circuit: summary, rev: 4 } });
  assert.deepEqual(asked[0], { method: "PUT", path: "/api/circuits/0a1b2c3d", body: { rev: 3, circuit } });
  const stale = await hub(409, { error: "That circuit has changed since it was read", current: { rev: 5, name: "Example", circuit, by: "jarvis" } }).save("0a1b2c3d", 3, { circuit });
  assert.deepEqual([stale.ok, stale.why, stale.current.rev, stale.current.by], [false, "stale", 5, "jarvis"]);
  assert.equal((await hub(409, { error: "x", current: { rev: 5, name: "Example", circuit: { v: 9 }, by: "jarvis" } }).save("0a1b2c3d", 3, { circuit })).why, "odd");
  assert.deepEqual(await hub(409, { error: "At most 30 circuits can be saved: remove one first" }).add("Example", circuit), { ok: false, why: "refused", words: "At most 30 circuits can be saved: remove one first" });
  assert.deepEqual([(await hub(0, null).list()).why, (await hub(401, {}).list()).why, (await hub(404, {}).get("0a1b2c3d")).why, (await hub(500, null).list()).words, (await hub(200, { nope: 1 }).list()).why], ["offline", "login", "gone", "the hub didn't answer", "odd"]);
  const sentBefore = asked.length;
  assert.deepEqual(await hub(200, { lessons: ["loop", "ohm"] }).lessons(["loop", "ohm"]), { ok: true, value: ["loop", "ohm"] });
  assert.deepEqual(asked[sentBefore], { method: "PUT", path: "/api/circuits/lessons", body: { done: ["loop", "ohm"] } });
  assert.equal((await hub(200, { nope: 1 }).lessons(["loop"])).why, "odd");
  assert.equal((await hub(500, null).lessons(["loop"])).why, "offline");
  assert.equal(await hub(404, { error: "off" }).drawer(), null);
  assert.deepEqual(await hub(200, { parts: [{ id: "0000a001", name: "330R​ resistors", count: 20, place: "A3" }, { id: 4 }] }).drawer(), [{ id: "0000a001", name: "330R resistors", count: 20, place: "A3" }]);
});

test("a nudge from the pretend hub changes the circuit without adding a step to undo", () => {
  const start = placed(store.initialState(), "pico", "c1");
  const withDial = store.tapHole(store.pick(start, "pot"), "d22");
  const potted = store.place(start, "pot", "d22");
  void withDial;
  const steps = potted.past.length;
  const turned = store.nudged(potted, [{ op: "set", id: "pot1", set: 0.6 }]);
  assert.equal(turned.circuit.parts.find((/** @type {any} */ part) => part.id === "pot1").set, 0.6);
  assert.equal(turned.past.length, steps);
  assert.equal(turned.edits, potted.edits + 1);
  assert.equal(store.nudged(potted, [{ op: "set", id: "nope1", set: 0.6 }]), potted);
  assert.equal(store.undo(turned).circuit.parts.some((/** @type {any} */ part) => part.kind === "pot"), false);
});
