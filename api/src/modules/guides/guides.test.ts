import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { boardShared } from "../circuits/board-files.js";
import { readCircuit, wireColours, type Part, type Wire } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import { checkSkipped, diagrams, doneMost, endName, firstPower, guideById, guideNamed, guides, heldBetween, mainsLine, poweredBy, powerOut, powerOutFirst, powerOutIfIn, powerSteps, sayMost, shapeOf, shortMost, shownFor, wireLabels, wiresOf, type Guide, type GuideStep } from "./guides.js";

test("there is a walk-through for each sensor board, the light strips and the door opener, each with its own names", () => {
  assert.deepEqual(guides.map((guide) => guide.id), ["room", "filament-box", "door", "window", "doorway", "room-box", "strips", "door-opener", "shortcut-pad", "controller", "robot", "trolley", "clip-on", "rover"]);
  assert.deepEqual(guides.map((guide) => guide.starter), ["room-board", "filament-box-board", "door-board", "window-board", "doorway-board", "room-box-board", null, null, null, null, null, null, null, null]);
  const names = guides.flatMap((guide) => guide.names);
  assert.equal(new Set(names).size, names.length, "no name starts two walk-throughs");
  for (const guide of guides) {
    assert.equal(guideById(guide.id), guide);
    for (const name of guide.names) {
      assert.match(name, /^[a-z]+(?: [a-z]+){0,3}$/);
      assert.equal(guideNamed(`the ${name}`), guide, name);
    }
    assert.ok(guide.steps.length >= 5 && guide.steps.length <= 40, `${guide.id}: the phone's list of walk-throughs takes 40 steps at most`);
    assert.equal(new Set(guide.steps.map((step) => step.id)).size, guide.steps.length, guide.id);
  }
  assert.equal(guideNamed("The Room Board."), guideById("room"));
  assert.equal(guideNamed("kettle"), null);
});

test("Claude's tool names every walk-through there is, so none has to be guessed", () => {
  const tools = readFileSync(new URL("../../../../mcp/src/tools.ts", import.meta.url), "utf8");
  const words = /name: "get_build_guide",\n    description: "([^"]+)"/.exec(tools)?.[1] ?? "";
  assert.match(words, /^The build walk-throughs/);
  for (const { id } of guides) assert.match(words, new RegExp(`[(, ]${id}[,)]`), `${id} isn't in the tool's words`);
});

test("a board's walk-through takes its wiring from the starter: every wire it shows is there, named by its colour and both holes, and every wire and part is shown once", () => {
  for (const guide of guides) {
    if (guide.starter === null) continue;
    const starter = starters.find((one) => one.id === guide.starter);
    assert.ok(starter, guide.id);
    const wires = guide.steps.flatMap((step) => (step.wire === undefined ? [] : [step.wire]));
    assert.deepEqual([...wires].sort(), starter.circuit.wires.map((wire) => wire.id).sort(), `${guide.id} places every wire once`);
    const parts = guide.steps.flatMap((step) => (step.part === undefined ? [] : [step.part]));
    assert.deepEqual([...parts].sort(), starter.circuit.parts.map((part) => part.id).sort(), `${guide.id} places every part once`);
    for (const step of guide.steps) {
      assert.ok(step.wire === undefined || step.part === undefined, `${guide.id} ${step.id} shows one thing`);
      if (step.wire === undefined) continue;
      const wire: Wire | undefined = starter.circuit.wires.find((one) => one.id === step.wire);
      assert.ok(wire, `${guide.id} ${step.id}`);
      assert.ok(step.say.toLowerCase().includes(wire.colour) && step.say.includes(wire.from) && step.say.includes(wire.to), `${guide.id} ${step.id} says ${wire.colour} from ${wire.from} to ${wire.to}`);
      const placed = guide.steps.findIndex((one) => one.id === step.id);
      for (const hole of [wire.from, wire.to]) {
        const part: Part | undefined = starter.circuit.parts.find((one) => one.at.some((at) => at.slice(1) === hole.slice(1) && /^[a-j]/.test(hole) && (/^[a-e]/.test(at) === /^[a-e]/.test(hole))));
        if (part !== undefined) assert.ok(guide.steps.findIndex((one) => one.part === part.id) < placed, `${guide.id} ${step.id}: ${part.id} is placed before a wire reaches it`);
      }
    }
  }
});

test("every step that shows something names a starter or a drawing that exists, and what it lights is in it", () => {
  assert.equal(diagrams.words ?? starters.find((one) => one.id === "words"), undefined, "nothing is drawn by the name that means words alone");
  for (const [id, drawn] of Object.entries(diagrams)) {
    assert.deepEqual(readCircuit(JSON.parse(JSON.stringify(drawn.circuit))), { circuit: drawn.circuit }, id);
    assert.equal(starters.some((one) => one.id === id), false);
  }
  for (const guide of guides) {
    for (const step of guide.steps) {
      const shown = shownFor(guide, step);
      if (step.show === "words" || (step.show === undefined && guide.starter === null)) {
        assert.equal(shown, null);
        assert.ok(step.wire === undefined && step.part === undefined, `${guide.id} ${step.id} has nothing to light`);
        continue;
      }
      assert.ok(shown !== null, `${guide.id} ${step.id}`);
      assert.equal(shown.circuit.code, "", "no program goes to the wall");
      if (step.wire !== undefined) assert.ok(shown.circuit.wires.some((wire) => wire.id === step.wire), `${guide.id} ${step.id}`);
      if (step.part !== undefined) assert.ok(shown.circuit.parts.some((part) => part.id === step.part), `${guide.id} ${step.id}`);
    }
  }
});

test("every colour on every board resolves: each wire has a label, and two wires of a colour never share one", () => {
  const shownOnes = new Map(guides.flatMap((guide) => guide.steps.flatMap((step) => { const shown = shownFor(guide, step); return shown === null ? [] : [[shown.name, shown.circuit] as const]; })));
  assert.deepEqual([...shownOnes.keys()].sort(), ["Door board", "Doorway board", "Filament box board", "Power into a strip", "Room box", "Room sensor board", "The small relay's resting contact", "Window board"]);
  for (const [name, circuit] of shownOnes) {
    for (const colour of wireColours) {
      const found = wiresOf(circuit, colour);
      const labels = wireLabels(circuit, found);
      assert.equal(new Set(labels).size, labels.length, `${name} ${colour}: ${labels.join("; ")}`);
      for (const label of labels) {
        assert.match(label, /^the one (?:from .+ to .+|at [a-z]+\d+)$/);
        assert.equal(label.includes("a part"), false, `${name} ${colour}: every end has a name`);
      }
    }
  }
  const room = (starters.find((one) => one.id === "room-board") as (typeof starters)[number]).circuit;
  assert.equal(endName(room, "b7"), "pin 5");
  assert.equal(endName(room, "j5"), "3V3");
  assert.equal(endName(room, "j3"), "ground");
  assert.equal(endName(room, "bp30"), "the plus rail");
  assert.equal(endName(room, "b33"), "the temperature sensor");
  assert.equal(endName(room, "a60"), "a60");
});

test("the words are the butler's: short, plain, British, with no exclamation, apology or filler, and each step says what done looks like", () => {
  const banned = /!|\b(?:sorry|apolog|certainly|of course|understood|very good|awesome|great job|well done|simply|just)\b|\bcolor\b|\bcenter\b|\bgrey out\b|\bsir\b/i;
  for (const guide of guides) {
    assert.equal(banned.test(guide.title), false);
    for (const step of guide.steps) {
      for (const text of [step.say, step.done]) {
        assert.equal(banned.test(text), false, `${guide.id} ${step.id}: ${text}`);
        assert.match(text, /^[A-Z0-9].*[.?]$/, `${guide.id} ${step.id}`);
        assert.equal(/[\u0000-\u001f<>{}`]/.test(text), false);
      }
      assert.ok(step.say.length <= sayMost, `${guide.id} ${step.id} says ${step.say.length} characters`);
      assert.ok(step.done.length <= doneMost, `${guide.id} ${step.id}`);
    }
  }
});

test("a supply whose leads aren't red and black is measured before it meets a light strip's controller, and a motion sensor goes in by the names on it", () => {
  const say = (guide: string, id: string) => guideById(guide)?.steps.find((step) => step.id === id)?.say ?? "";
  assert.match(say("strips", "plus"), /If the leads aren't red and black, find plus with the meter first, then unplug the supply again/);
  assert.match(say("strips", "power"), /^Still unplugged: .*Backwards kills the controller and the strip\.$/);
  assert.match(say("door-opener", "shelly"), /If the 12 volt supply's leads aren't red and black, find plus with the meter first\. Then with it unplugged/);
  for (const guide of ["room", "room-box"]) assert.match(say(guide, "motion"), /Check the names on yours first: the order differs between makers\./, guide);
});

const setUpHere = ["shortcut-pad", "controller", "robot", "trolley", "clip-on"];

test("a new Pico's file is picked by its name before the file goes on, a wrong one is said to be ignored without a word, and Thonny's port is left on automatic", () => {
  const boards = ["room", "filament-box", "door", "window", "doorway", "room-box"];
  assert.deepEqual(guides.filter((guide) => guide.steps.some((step) => /BOOTSEL/.test(step.say))).map((guide) => guide.id), [...boards, ...setUpHere]);
  for (const id of boards) {
    const [flash, thonny] = ["flash", "thonny"].map((one) => guideById(id)?.steps.find((step) => step.id === one)) as [GuideStep, GuideStep];
    assert.match(flash.say, /From micropython\.org\/download get RPI_PICO_W-20260824-v1\.29\.0\.uf2 if the drive's called RPI-RP2, RPI_PICO2_W-20260824-v1\.29\.0\.uf2 if it's RP2350\. Drag it on\.$/, id);
    assert.match(flash.done, /^The drive went away and stays away.*If it comes back, it ignored the other Pico's file without a word\.$/, id);
    assert.match(thonny.done, /says MicroPython and Raspberry Pi Pico W, or Pico 2 W, .*No W: the wrong file went on\.$/, `${id}: a file with no W goes on the same Pico, and has no Wi-Fi`);
    assert.match(thonny.say, /leave the port on Try to detect port automatically and press OK\. Then press Stop/, id);
  }
  for (const id of setUpHere) {
    const steps = guideById(id)?.steps ?? [];
    const at = steps.findIndex((step) => step.id === "flash");
    assert.deepEqual(steps.slice(at, at + 3).map((step) => step.id), ["flash", "file", "thonny"], id);
    const [flash, file, thonny] = steps.slice(at) as [GuideStep, GuideStep, GuideStep];
    const [drive, own, other, board] = id === "controller" ? ["RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"] : ["RPI-RP2", "RPI_PICO_W", "RPI_PICO2_W", "Pico W"];
    assert.equal(flash.done, `A drive called ${drive} is on the laptop.`, id);
    assert.ok(file.say.startsWith(`On micropython.org/download/${own} get ${own}-20260824-v1.29.0.uf2. One starting ${other} is for `), file.say);
    assert.match(file.say, /ignores it without a word, and the drive comes back/, id);
    assert.equal(file.done, "The drive went away, and it stays away.", id);
    assert.match(thonny.say, /leave the port on Try to detect port automatically and press OK\. Then press Stop/, id);
    assert.ok(thonny.done.includes(`says MicroPython and Raspberry Pi ${board}, then`), thonny.done);
  }
});

test("running the set-up file is Stop and then Run whatever is on the Pico, the red words are said to be normal, and the lead comes out and goes back in", () => {
  for (const id of [...setUpHere, "room", "filament-box", "door", "window", "room-box"]) {
    const steps = guideById(id)?.steps ?? [];
    const at = (step: string): number => steps.findIndex((one) => one.id === step);
    const say = (step: string): string => steps[at(step)]?.say ?? "";
    assert.ok(at("add") < at("open") && at("open") + 1 === at("setup"), id);
    assert.match(say("open"), /open gadget-setup\.py from Downloads\. Don't run it yet\.$/, id);
    assert.match(say("setup"), /^Press Stop, .*on a new Pico too.*press Run straight away.*An old program soon starts itself again\.$/, id);
    assert.match(steps[at("setup")]?.done ?? "", /^It says wrote a few times, then Set up\. Restarting\. No wrote\? Pull the lead out and in, press Stop in the first few seconds, then Run\.$/, id);
    const red = steps[at("setup") + 1];
    assert.equal(red?.id, id === "controller" ? "unplug" : "again", id);
    assert.match(red?.say ?? "", /^Red words come next: PROBLEM IN THONNY'S BACK-END, with EOF in them\. That's normal: .* Close Thonny.* pull the (?:Pico's|USB) lead out/, id);
    assert.ok(at("heard") > at("setup") + 1 && /Delete gadget-setup\.py from the laptop: it holds the Wi-Fi password\./.test(say("heard")), id);
    assert.equal(steps.some((step) => /Connection lost|Don't press Stop/.test(step.say)), false, id);
  }
});

test("the controller's screen board goes on only once the set-up file has replaced whatever program was on the Pico", () => {
  const ids = guideById("controller")?.steps.map((step) => step.id) ?? [];
  assert.deepEqual(ids, ["kit", "plain", "bare", "flash", "file", "thonny", "add", "make", "open", "setup", "unplug", "way", "seat", "heard", "try", "menu", "power", "sleep"]);
  const bare = guideById("controller")?.steps.find((step) => step.id === "bare");
  assert.match(bare?.say ?? "", /^Leave the screen board on the desk.*old program, even after new MicroPython.*GP15 clashes with the A button\. The set-up file replaces it/);
});

test("the shortcut pad's small screen is wired by the four letters printed on it, read before its first wire, red for power and black for ground", () => {
  const step = guideById("shortcut-pad")?.steps.find((one) => one.id === "screen");
  assert.match(step?.say ?? "", /^Read the four letters printed by the small screen's pins before its first wire: some start with VCC and some with GND\. Push a socket-ended wire onto each pin\./);
  for (const words of ["VCC to the plus rail, red.", "GND to the minus rail, black.", "SCL to GP5 on pin 7.", "SDA to GP4 on pin 6."]) assert.ok(step?.say.includes(words), words);
  assert.match(step?.done ?? "", /red wire starts at the letters VCC and the black one at GND/);
});

test("the clip-on's walk-through never sends its power wire's Pico to a computer, puts five volts on pin 40 alone, looks before power, and says the reader hasn't met a real controller", () => {
  const guide = guideNamed("the clip-on") as Guide;
  assert.equal(guide.id, "clip-on");
  const say = (id: string) => (guide.steps.find((step) => step.id === id) as GuideStep).say;
  const at = (id: string) => guide.steps.findIndex((step) => step.id === id);
  assert.match(say("which"), /The reader must never be plugged into a computer while its power wire is on\./);
  assert.ok(at("which") < at("reader") && at("reader") < at("reader-out") && at("reader-out") < at("signal"), "its program goes on while nothing's wired to it");
  assert.ok(at("signal") < at("power-wire") && at("power-wire") < at("look") && at("look") < at("first-power") && at("first-power") < at("controller"));
  assert.match(say("power-wire"), /pin 40 .* pin 40 .* never goes into a computer/);
  assert.match(say("first-power"), /never into the reader/);
  assert.match(say("controller"), /Nobody has tried the reader with a real controller/);
  assert.match(say("lets-go"), /still holding it, pull the controller's lead out/);
  assert.match(boardShared["part_wire.py"] as string, /^RX = 1$/m, "GP1 is pin 2");
});

test("the room box's walk-through says what must be on at the server before the box can join, and its lamp and readings show", () => {
  const steps = guideById("room-box")?.steps ?? [];
  const at = steps.findIndex((step) => step.id === "server");
  assert.ok(at > 0 && at < steps.findIndex((step) => step.id === "run"));
  assert.match(steps[at]?.say ?? "", /PICO_GADGETS, SENSORS and LIGHTS each need to be on.*root certificate is missing, the Gadgets page shows its line/);
});

test("a gadget's set-up file is made in the laptop's browser, where it runs, button by button, and a missing certificate is put right in the box that says so, once it's open", () => {
  const makes = /Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup\.py\.$/;
  for (const id of [...setUpHere, "room", "filament-box", "door", "window", "room-box"]) {
    const steps = guideById(id)?.steps ?? [];
    const at = steps.findIndex((step) => step.id === "add");
    const [add, next] = steps.slice(at) as [GuideStep, GuideStep];
    const kind = { "shortcut-pad": "Shortcut pad", controller: "Controller", robot: "Robot", trolley: "Robot", room: "Room box", "filament-box": "Filament box", door: "Door board", window: "Window board", "room-box": "Room box", "clip-on": "Controller clip-on" }[id];
    assert.ok(add.say.startsWith("In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget)") && add.say.includes(`pick ${kind}`) && /tap Add it\b/.test(add.say), `${id}: ${add.say}`);
    const file = id === "shortcut-pad" || id === "controller" ? next : add;
    assert.match(file.say, makes, id);
    assert.match(file.done, /^The laptop's Downloads has gadget-setup\.py in it/, id);
    assert.equal(steps.some((step) => step.id === "root"), false, id);
    if (file === add) continue;
    assert.equal(add.done, `A box called Set up ${kind} has opened.`);
    assert.match(next.say, /^If that box says One step on the server is missing, run the command it shows, on the server, then tap Look again\./, `${id}: said once the box is open`);
    assert.match(steps.find((step) => step.id === "power")?.say ?? "", /flat minus end/, id);
  }
  assert.equal(guides.some((guide) => guide.steps.some((step) => /phone's Gadgets page|README's gadget steps/.test(step.say))), false);
});

test("every step has a short name for the wall's step bar, sixteen characters at most and said once in its walk-through, and a wire's starts with its own colour", () => {
  assert.equal(guides.reduce((sum, guide) => sum + guide.steps.length, 0), 349);
  for (const guide of guides) {
    const names = guide.steps.map((step) => step.short);
    assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length, `${guide.id} says each short name once`);
    for (const step of guide.steps) {
      assert.match(step.short, /^[A-Z0-9][A-Za-z0-9' :-]+$/, `${guide.id} ${step.id}`);
      assert.ok(step.short.length <= shortMost && step.short === step.short.trim(), `${guide.id} ${step.id}: ${step.short}`);
      if (guide.starter === null || step.wire === undefined) continue;
      const colour = shownFor(guide, step)?.circuit.wires.find((wire) => wire.id === step.wire)?.colour ?? "";
      assert.ok(step.short.toLowerCase().startsWith(`${colour}: `), `${guide.id} ${step.id}: ${step.short} is ${colour}`);
    }
  }
  assert.deepEqual(guideById("door")?.steps.map((step) => step.short), ["The kit", "The breadboard", "Seat the Pico", "Contact", "Yellow: signal", "Black: ground", "Meter check", "Look it over", "On the server", "Plug it in", "MicroPython", "Thonny", "Gadgets page", "Open the file", "Stop then Run", "Lead out and in", "The hub hears it", "Try it", "Fix it up"]);
});

test("the rover's walk-through starts from the little robot's, needs the screws it counts out, and proves it stops before it's on the floor", () => {
  const steps = guideById("rover")?.steps ?? [];
  const ids = steps.map((step) => step.id);
  const step = (id: string) => steps[ids.indexOf(id)];
  const other = /say walk me through the (.+?) and do that one as far as (?:a )?(.+?)\./.exec(step("desk")?.say ?? "");
  const little = guideNamed(other?.[1] ?? "");
  assert.equal(little?.id, "robot");
  assert.ok(little?.steps.some((one) => one.short.toLowerCase().endsWith(other?.[2] ?? "nothing")), "it names a step that is there");
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, six: 6 };
  const used = { 8: 0, 10: 0 } as Record<string, number>;
  for (const one of steps) for (const [, count, long, each] of one.say.matchAll(/\b(two|three|four|six) (8|10) mm screws( each)?/g)) used[long as string] = (used[long as string] ?? 0) + (words[count as string] ?? 0) * (each === undefined ? 1 : 2);
  assert.match(step("sides")?.say ?? "", /a hatch: one screw/);
  assert.deepEqual([used["8"], used["10"]], [16, 12]);
  assert.match(step("half")?.say ?? "", /^Push three 20 mm screws/);
  assert.match(step("kit")?.done ?? "", /9 long screws, 12 of 10 mm and 17 of 8 mm/);
  assert.ok(ids.indexOf("cells") < ids.indexOf("plates") && ids.indexOf("look") < ids.indexOf("aim") && ids.indexOf("stop") === ids.indexOf("air") + 1 && ids.indexOf("stop") < ids.indexOf("floor"), "the battery goes in while the body can still be turned over, and it's proved to stop before it's on the floor");
  assert.match(step("stop")?.say ?? "", /pull the Pico's lead out\. The wheels must stop\..* turn the laptop's Wi-Fi off\. They must stop again\.$/);
  assert.match(step("stop")?.done ?? "", /If they didn't, .* don't go on\.$/);
  for (const id of ["cells", "top", "sides"]) assert.match(step(id)?.say ?? "", /^(?:Take the (?:Pico's )?lead and the red jumper out\.|The Pico's lead out, the red jumper out of its connector,)/, id);
  for (const one of steps) assert.doesNotMatch(one.say + one.done, /red wire/, "it's the jumper that comes out, never the battery's own lead");
});

test("no walk-through tells him to wire mains: where a product needs it, it says the plug-in supply or an electrician", () => {
  const wiring = /\b(?:wire|connect|strip|cut|join|screw|terminal)[a-z]*\b[^.]*\b(?:mains|230|240|live|neutral)\b|\b(?:mains|230|240|live|neutral)\b[^.]*\b(?:wire|connect|join|screw)[a-z]*\b/i;
  for (const guide of guides) {
    for (const step of guide.steps) {
      const told = step.say.split(/(?<=\.)\s+/).filter((sentence) => wiring.test(sentence));
      for (const sentence of told) assert.match(sentence, /Never wire it yourself|put it down|Nothing in this build touches mains/, `${guide.id} ${step.id}: ${sentence}`);
    }
  }
  for (const id of ["strips", "door-opener"]) {
    const guide = guideById(id);
    assert.ok(guide?.steps.some((step) => step.say.includes(mainsLine)), id);
  }
  assert.equal(mainsLine, "use the plug-in supply or get an electrician");
});

test("the door opener's walk-through wires the resting contact that holds the door open with no power, the operator's own sensor first, and ends with the test by hand", () => {
  const guide = guideById("door-opener");
  assert.ok(guide);
  const ids = guide.steps.map((step) => step.id);
  assert.ok(ids.indexOf("own-sensor") < ids.indexOf("relay") && ids.indexOf("hold") < ids.indexOf("relay") && ids.indexOf("coil") < ids.indexOf("relay") && ids.indexOf("relay") < ids.indexOf("test-power") && ids.indexOf("test-power") < ids.indexOf("board") && ids.indexOf("board") < ids.indexOf("test-stop"));
  assert.deepEqual(ids.slice(-12), ["test-stop", "test-own", "door-on", "test-refused", "test-mid", "test-board", "test-wire", "test-held", "test-quiet", "test-dark", "test-shut", "ready"]);
  const first = guide.steps[ids.indexOf("test-stop")];
  assert.match(first?.say ?? "", /rolled-up duvet or a big cushion\. Never a hand, and never a dog\./);
  assert.match(guide.steps[ids.indexOf("relay")]?.say ?? "", /common and normally closed contacts go across the operator's push-button input.*nothing else\. Never its normally open one/);
  assert.match(guide.steps[ids.indexOf("relay-setup")]?.say ?? "", /auto-off and auto-on off, set its state after a power cut to off.*password/);
  assert.match(guide.steps[ids.indexOf("test-power")]?.say ?? "", /A cut wire to the button input would still let it go: only the operator's own stop covers that/);
  assert.match(guide.steps[ids.indexOf("own-sensor")]?.say ?? "", /must work with the hub off/);
  assert.match(guide.steps[ids.indexOf("mount")]?.say ?? "", /maker's manual/);
});

test("at the door the doorway board's bench beam is swapped for a 12 volt pair, its output measured before it meets the Pico, and 12 volts never touches a pin", () => {
  const steps = guideById("doorway")?.steps ?? [];
  const ids = steps.map((step) => step.id);
  assert.deepEqual(ids.slice(ids.indexOf("address")), ["address", "swap", "swap-kit", "swap-out", "swap-emitter", "swap-supply", "swap-check", "swap-beep", "swap-measure", "swap-receiver", "mount", "hand"]);
  const say = (id: string) => steps[ids.indexOf(id)]?.say ?? "";
  assert.match(say("swap"), /half a metre.*76 centimetres.*12 volt pair rated for 5 metres/);
  assert.match(say("swap-out"), /^Pull the board's USB lead and the 12 volt plug first\./);
  assert.match(say("swap-emitter"), /^Still unplugged\. A PN2222A's legs .*emitter, base, collector\..*1 kilohm from d41 to d37: GP16 to the base\. The 12 volt emitter's blue lead goes to the collector, e38\.$/);
  assert.match(say("swap-supply"), /^Still unplugged\. The supply's plus and both brown leads .*none of them goes in the breadboard\. The supply's ground joins a Pico ground pin/);
  assert.match(say("swap-check"), /^Still unplugged\. .*output through 10 kilohms to 3V3 and nowhere else\./);
  assert.match(say("swap-beep"), /^Still unplugged, the meter set to beep\. The plus connector must not beep to the minus one, nor to the Pico's 3V3, GP16, GP17 or VBUS/);
  assert.match(say("swap-measure"), /^Only if all five were silent, plug both in\. .*under 0\.6 broken\..*Above 3\.3, stop there\.$/);
  assert.match(steps[ids.indexOf("swap-measure")]?.done ?? "", /never above 3\.3 volts/);
  const coloursOf = (step: string) => (starters.find((one) => one.id === "doorway-board")?.circuit.wires ?? []).filter((wire) => steps.some((one) => one.id === step && one.wire === wire.id)).map((wire) => wire.colour);
  for (const step of ["sender", "sender-ground", "receiver-power", "receiver-signal", "receiver-ground"]) assert.match(say("swap-out"), new RegExp(`\\b${coloursOf(step)[0]}\\b`, "i"), step);
  for (const step of ["contact-signal", "contact-ground"]) assert.match(steps[ids.indexOf("swap-out")]?.done ?? "", new RegExp(`\\b${coloursOf(step)[0]}\\b`, "i"), step);
  for (const step of ["sender", "sender-ground"]) assert.match(say("swap-emitter"), new RegExp(`\\b${coloursOf(step)[0]}\\b`, "i"), step);
  assert.match(say("swap-receiver"), /^Only if that was right: pull both plugs, .*1 kilohm to GP17: .*j19\. Plus 12 volts never touches a Pico pin\. Then plug both in\.$/);
});

test("every breadboard guide has the meter check, then a look at the whole board, before any power; the written words tell every reader what each step needs and which holes it's about", () => {
  for (const guide of guides) {
    const shapes = guide.steps.map((step) => ({ id: step.id, ...shapeOf(guide, step) }));
    if (guide.starter === null) {
      assert.ok(shapes.every((one) => ["words", "check", "look", "power"].includes(one.kind) && one.mark === null && (one.need === null) === (one.kind !== "check")), `${guide.id} has no breadboard drawing to look at`);
      continue;
    }
    const kinds = shapes.map((one) => one.kind as string);
    assert.deepEqual([kinds.filter((one) => one === "check").length, kinds.filter((one) => one === "look").length, kinds.filter((one) => one === "power").length], [1, 1, 1], guide.id);
    assert.ok(kinds.indexOf("look") === kinds.indexOf("check") + 1 && kinds.slice(kinds.indexOf("look") + 1, kinds.indexOf("power")).every((kind) => kind === "words"), guide.id);
    assert.ok(kinds.indexOf("power") > kinds.indexOf("look") && kinds.lastIndexOf("wire") < kinds.indexOf("check") && kinds.lastIndexOf("part") < kinds.indexOf("check"), guide.id);
    const circuit = starters.find((one) => one.id === guide.starter)?.circuit;
    for (const [index, step] of guide.steps.entries()) {
      const shape = shapes[index];
      const wire = circuit?.wires.find((one) => one.id === step.wire);
      const part = circuit?.parts.find((one) => one.id === step.part);
      if (wire !== undefined) assert.deepEqual([shape?.kind, shape?.need?.name, shape?.mark], ["wire", `${wire.colour} wire`, { holes: [wire.from, wire.to], wire: { from: wire.from, to: wire.to, colour: wire.colour }, part: null }]);
      if (part !== undefined) assert.deepEqual([shape?.kind, shape?.need?.kind, shape?.mark], ["part", part.kind, { holes: part.at, wire: null, part: part.id }]);
    }
    const check = shapes.find((one) => one.id === "check");
    assert.deepEqual([check?.need?.kind, check?.mark?.holes], ["meter", ["h5", "h3"]], "3V3 and ground");
  }
});

test("a step that plugs something in is a power step in every guide, and one that says which leads to pull first stays words", () => {
  const plugs = /(?:^|\. |, |then |and |of |or )(?:plug (?:in the USB lead|the supply in|the USB lead into|the Pico into|the pad back in|the box's lead)|feed the pad)|^The operator runs from the mains|(?:^|\. )Plug (?:the 12 volt supply|the operator) in|flash WLED onto it/i;
  for (const guide of guides) {
    for (const step of guide.steps) {
      const { kind } = shapeOf(guide, step);
      if (plugs.test(step.say)) assert.equal(kind, "power", `${guide.id} ${step.id}: ${step.say}`);
      if (/^(?:Pull|Still unplugged|Only if)/.test(step.say)) assert.equal(kind, "words", `${guide.id} ${step.id}`);
    }
  }
  assert.deepEqual(Object.fromEntries(guides.map((guide) => [guide.id, guide.steps.filter((step) => shapeOf(guide, step).kind === "power").map((step) => step.id)])), {
    room: ["run"], "filament-box": ["run"], door: ["run"], window: ["run"], doorway: ["run"], "room-box": ["run"],
    strips: ["flash", "limit"], "door-opener": ["mains", "supply", "both-in"], "shortcut-pad": ["flash", "open", "buzz", "power"], controller: ["flash", "open", "heard", "power"], robot: ["flash", "open", "spin", "both", "aim", "hand", "floor"], trolley: ["flash", "open", "turn", "touch", "empty"], "clip-on": ["reader", "flash", "open", "screen-on", "first-power"], rover: ["aim", "air", "floor"],
  });
  for (const [id, lists] of Object.entries(powerSteps)) for (const step of [...lists.in, ...lists.out, ...lists.on]) assert.ok(guideById(id)?.steps.some((one) => one.id === step), `${id} ${step}`);
  const swap = guideById("doorway") as Guide;
  const at = (id: string): number => swap.steps.findIndex((step) => step.id === id);
  for (const id of ["swap", "swap-kit", "swap-out", "swap-emitter", "swap-supply", "swap-check", "swap-beep", "swap-measure", "swap-receiver", "mount", "hand"]) assert.equal(shapeOf(swap, swap.steps[at(id)] as Guide["steps"][number]).kind, "words", id);
  assert.equal(powerOut(swap, at("swap-check"), at("swap-emitter")), powerOutFirst, "its board's been powered since it was tried");
});

test("where the power is: in from a power step until a step says the lead's out, and nothing jumps over a check to reach one", () => {
  const pad = guideById("shortcut-pad") as Guide;
  const at = (id: string): number => pad.steps.findIndex((step) => step.id === id);
  assert.equal(firstPower(pad), at("flash"));
  assert.deepEqual(["kit", "flash", "thonny", "unplug", "pico", "check", "open", "heard", "turn", "transistor", "diode", "buzz", "power"].map((id) => poweredBy(pad, at(id))), [-1, at("flash"), at("flash"), -1, -1, -1, at("open"), at("open"), at("open"), -1, -1, at("buzz"), at("power")]);
  assert.deepEqual([powerOut(pad, at("flash"), at("order")), powerOut(pad, at("rails"), at("pico")), powerOut(pad, at("turn"), at("open")), powerOut(pad, at("turn"), at("try"))], [powerOutIfIn, "", powerOutFirst, ""]);
  for (const id of setUpHere) {
    const guide = guideById(id) as Guide;
    const run = guide.steps.findIndex((step) => step.id === "flash");
    const end = guide.steps.findIndex((step) => step.id === (id === "shortcut-pad" || id === "controller" ? "unplug" : "heard"));
    for (let one = run; one < end - (id === "shortcut-pad" || id === "controller" ? 1 : 0); one += 1) assert.equal(powerOut(guide, one, one + 1), "", `${id}: the lead stays in from ${guide.steps[one]?.id} to ${guide.steps[one + 1]?.id}`);
  }
  for (const [id, last] of [["room", "place"], ["filament-box", "place"], ["door", "fix"], ["window", "fix"], ["doorway", "swap-out"], ["room-box", "lamp"]] as const) {
    const guide = guideById(id) as Guide;
    const run = guide.steps.findIndex((step) => step.id === "run");
    const end = guide.steps.findIndex((step) => step.id === last);
    assert.ok(run > 0 && end > run + 5, id);
    for (let to = run + 1; to < end; to += 1) for (let from = to + 1; from <= end; from += 1) assert.equal(powerOut(guide, from, to), "", `${id}: the lead stays in, back from ${guide.steps[from]?.id} to ${guide.steps[to]?.id}`);
    for (const wire of ["pico", "check", "look"]) assert.equal(powerOut(guide, end - 1, guide.steps.findIndex((step) => step.id === wire)), powerOutFirst, `${id}: back to ${wire}`);
  }
  const doorway = guideById("doorway") as Guide;
  const by = (id: string): number => doorway.steps.findIndex((step) => step.id === id);
  for (const [from, to] of [["swap-measure", "swap-beep"], ["swap-receiver", "swap-check"], ["mount", "swap-receiver"], ["hand", "mount"]] as const) assert.equal(powerOut(doorway, by(from), by(to)), powerOutFirst, `both plugs are in by ${from}, and ${to} wants them out`);
  const controller = guideById("controller") as Guide;
  const there = (id: string): number => controller.steps.findIndex((step) => step.id === id);
  assert.deepEqual(["unplug", "way", "seat", "heard", "try"].map((id) => poweredBy(controller, there(id))), [-1, -1, -1, there("heard"), there("heard")], "nothing goes onto the Pico with its lead in");
  assert.deepEqual([heldBetween(pad, at("pico"), at("look")), heldBetween(pad, at("pico"), at("open")), heldBetween(pad, at("open"), at("try"))], [false, true, true]);
  assert.deepEqual([checkSkipped(pad, 0, at("rails")), checkSkipped(pad, at("rails"), at("open")), checkSkipped(pad, at("check"), at("open")), checkSkipped(pad, at("look"), at("open"))], [null, at("check"), at("look"), null]);
});
