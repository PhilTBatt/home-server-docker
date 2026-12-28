import { kitCode } from "./kit-code.js";
import { footprint, picoPins, type Board, type Circuit, type Hole, type Part, type Wire, type WireColour } from "./model.js";
import { starters } from "./starters.js";
import type { Lesson } from "./lessons.js";

export type KitCheck = { id: string; number: number; group: string; name: string; simulated: boolean; stand: string | null; warn: string[]; read: string[]; wiring: string[]; works: string; trouble: string[]; circuit: Circuit };
type Written = Omit<KitCheck, "number" | "group" | "simulated" | "stand" | "warn" | "read" | "trouble"> & { stand?: string; warn?: string[]; read?: string[]; trouble?: string[] };

export const runWords = "Run on my Pico, on the Code tab, sends this to your board. Play runs it here.";
export const whichPico = "The studio simulates the original Pico, and yours has Wi-Fi and may be a Pico 2 W: something can pass in Play and still differ on the real board.";
export const notHere = "The studio can't simulate this one, so its board shows only the Pico. Go by the words.";
export const onBoard = "Wired up on the studio's board too, so you can try it with Play first.";
export const clearFirst = "First unplug the Pico's USB lead and take off every wire from the last check, the rails too. Keep 5 V (VBUS) and 3.3 V on rails of their own: on these checks' boards 5 V is the bottom one and 3.3 V the top one, but some starters differ.";

const picoAt = footprint("pico", "full", "c1", 0) as Hole[];

function pin(name: string): string {
  const found = picoPins.find((one) => one.name === name);
  if (found === undefined) throw new Error(`the Pico has no pin called ${name}`);
  return `${name} (pin ${found.pin})`;
}

const v3 = pin("3V3(OUT)");
const v5 = pin("VBUS");
const gnd = "any GND pin";

type Wired = readonly [Hole, Hole, WireColour];

function board(parts: readonly Part[], wires: readonly Wired[], code: string, size: Board = "full"): Circuit {
  const made: Wire[] = wires.map(([from, to, colour], index) => ({ id: `w${index + 1}`, from, to, colour }));
  return { v: 1, board: size, parts: [...parts], wires: made, code };
}

const withPico = (parts: readonly Part[], wires: readonly Wired[], code: string) => board([{ id: "pico1", kind: "pico", at: [...picoAt] }, ...parts], wires, code);
const onlyPico = (code: string) => withPico([], [], code);

function fromStarter(id: string, code: string): Circuit {
  const found = starters.find((one) => one.id === id);
  if (found === undefined) throw new Error(`there is no ${id} starter`);
  return { ...found.circuit, code };
}

const fiveOnTp = (circuit: Circuit): Circuit => ({ ...circuit, wires: circuit.wires.map((wire) => ({ ...wire, from: wire.from.replace(/^bp/, "tp"), to: wire.to.replace(/^bp/, "tp") })) });

const on3v3: readonly Wired[] = [["j5", "bp5", "red"], ["j3", "bn3", "black"]];

const switchParts = (load: readonly Part[]): Part[] => [
  { id: "r1", kind: "resistor", at: ["b28", "b32"], value: 330 },
  { id: "q1", kind: "npn", at: ["c31", "c32", "c33"] },
  { id: "d1", kind: "diode", at: ["b33", "tp33"] },
  ...load,
];
const switchWires: readonly Wired[] = [
  ["j1", "tp1", "red"],
  ["b18", "tn18", "black"],
  ["a20", "a28", "orange"],
  ["a31", "tn31", "black"],
];

const divider = (top: Part, below: Part): Circuit["parts"] => [top, below];
const dividerWires: readonly Wired[] = [...on3v3, ["j28", "bp28", "red"], ["j10", "j32", "yellow"], ["j36", "bn36", "black"]];

const transistorSteps = (supply: string, plus: string, minus: string, signal = "GP15", base = "a 330 ohm resistor") => [
  `${pin(signal)} through ${base} to the transistor's base.`,
  `The transistor's emitter to ${gnd}.`,
  `The transistor's collector to ${minus}.`,
  `${plus} to ${supply}.`,
  `A diode across it: the end with the band to ${supply}, the other end to the collector.`,
];
const needsTransistor = "An NPN transistor whose base, emitter and collector you know: do the Transistors check first, then look up the number printed on it.";
const neverMains = "NO MAINS, EVER. Leave the relay's switch side empty: this check is the click and nothing more.";

const start: readonly Written[] = [
  {
    id: "kit-pico",
    name: "The bare Pico",
    wiring: ["Nothing. Just the Pico on its USB lead."],
    works: "Its own light blinks. It says Wi-Fi joined: yes, then the chip's temperature every second. That reads warmer than the room, because it's the chip's own warmth, and it can be several degrees out.",
    trouble: ["Wi-Fi joined: no, in Play: that's right, the simulated Pico has no Wi-Fi.", "The chip's temperature is far out: it's worked out against the 3.3 V supply, and 1 % on that moves it by about 4 °C."],
    circuit: onlyPico(kitCode.pico),
  },
  {
    id: "kit-breadboard",
    name: "The breadboard and jumper wires",
    read: ["Which Pico pin is which: with its USB end up, pin 1 is top left and they count down to 20. 21 is bottom right and they count up to 40, which is top right. The names are printed underneath, where a breadboard hides them. See the board, below, shows every one."],
    wiring: [`A wire from ${pin("GP15")} to an empty column.`, `A second wire from ${gnd} to another hole in the same column.`],
    works: "It says joined while both wires are in the same five holes, and not joined when you move one a column along or across the middle gap. Swap in each jumper wire in turn: one that never says joined is broken.",
    trouble: ["A rail says not joined from one end to the other: some long boards have their rails split half way. A short wire across the split joins them."],
    circuit: withPico([], [["b20", "b30", "yellow"], ["b18", "d30", "black"]], kitCode.joined),
  },
];

const small: readonly Written[] = [
  {
    id: "kit-led",
    name: "LEDs",
    wiring: [`${pin("GP15")} through a 330 ohm resistor to the LED's long leg.`, `The LED's short leg to ${gnd}.`],
    works: "The LED goes on and off with the words. Swap in each one.",
    trouble: ["It stays dark: turn it round. The long leg is plus, and the rim is flat beside the short one. At 3.3 V, being backwards does it no harm.", "Blue and white ones are dim at 3.3 V: they need nearly all of it."],
    circuit: withPico([{ id: "r1", kind: "resistor", at: ["b20", "b24"], value: 330 }, { id: "led1", kind: "led", at: ["c24", "c26"], colour: "red" }], [["b18", "tn18", "black"], ["a26", "tn26", "black"]], kitCode.led),
  },
  {
    id: "kit-resistors",
    name: "Resistors",
    read: ["Find a 10 kilohm one to measure with. Its bands are brown, black, orange with four bands, or brown, black, black, red with five. The gold or brown band on its own is the last."],
    wiring: [`${v3} to one leg of the 10 kilohm resistor.`, `Its other leg to ${pin("GP26")}.`, `The resistor you're checking from ${pin("GP26")} to ${gnd}.`],
    works: "It prints the resistor's ohms: within a few per cent of its bands from 200 ohms to 47 kilohms, and about a tenth high at 100 kilohms. Higher ones need the meter.",
    trouble: ["The number is twice or ten times what you expected: check the 10 kilohm's own bands. If yours is another value, change KNOWN.", "The number wanders with nothing in place: GP26 is reading thin air."],
    circuit: withPico([{ id: "r1", kind: "resistor", at: ["g28", "g32"], value: 10000 }, { id: "r2", kind: "resistor", at: ["h32", "h36"], value: 4700 }], dividerWires, kitCode.resistor),
  },
  {
    id: "kit-buttons",
    name: "Buttons",
    wiring: ["Push the button in across the middle gap.", `${pin("GP14")} to one leg.`, `The leg diagonally opposite to ${gnd}.`],
    works: "It says pressed, then let go. Swap in each button.",
    trouble: ["It says pressed all the time: those two legs are always joined. Use two legs on a diagonal."],
    circuit: withPico([{ id: "btn1", kind: "button", at: ["e28", "e30", "f28", "f30"] }], [["j18", "bn18", "black"], ["a19", "a28", "yellow"], ["j30", "bn30", "black"]], kitCode.button),
  },
  {
    id: "kit-switches",
    name: "The two slide switches",
    wiring: [`The middle leg to ${pin("GP14")}.`, `Either end leg to ${gnd}. The other end leg stays empty.`],
    works: "It says towards the GND leg or away from it as you slide it. Do both switches.",
    trouble: ["It never changes: the wires are on the two end legs. One has to be on the middle one."],
    circuit: withPico([{ id: "sw1", kind: "switch", at: ["c28", "c29", "c30"], set: 0 }], [["a19", "a29", "yellow"], ["a18", "a28", "black"]], kitCode.switch),
  },
  {
    id: "kit-pots",
    name: "The three potentiometers",
    read: ["The value is printed on it: B10K or 103 is 10 kilohms. Any from 1 to 100 kilohms works here."],
    wiring: [`One end leg to ${v3}.`, `The other end leg to ${gnd}.`, `The middle leg to ${pin("GP26")}.`],
    works: "The number follows the knob smoothly from 0 to 100. Do all three.",
    trouble: ["It counts the wrong way: swap the two end legs.", "It jumps, or gets warm: unplug it. The middle leg isn't the one on GP26."],
    circuit: withPico([{ id: "pot1", kind: "pot", at: ["g28", "g29", "g30"], value: 10000, set: 0.5 }], [...on3v3, ["j28", "bn28", "black"], ["j30", "bp30", "red"], ["j10", "j29", "yellow"]], kitCode.pot),
  },
  {
    id: "kit-light",
    name: "The light sensors",
    read: ["They're the small discs with a wavy line on top and two legs. Either way round is fine."],
    wiring: [`${v3} to one leg.`, `The other leg to ${pin("GP26")}.`, `A 10 kilohm resistor from ${pin("GP26")} to ${gnd}.`],
    works: "The number falls when you cover it and climbs when you shine a torch on it. Do each one.",
    trouble: ["It goes the other way: the sensor and the resistor have swapped places."],
    circuit: withPico(divider({ id: "ldr1", kind: "ldr", at: ["g28", "g32"], set: 0.6 }, { id: "r1", kind: "resistor", at: ["h32", "h36"], value: 10000 }), dividerWires, kitCode.light),
  },
  {
    id: "kit-temperature",
    name: "The temperature sensor",
    stand: "The studio has no temperature bead, so a 10 kilohm resistor stands in for it: that's a bead at 25 °C.",
    warn: ["If it has three legs, wire nothing until you've read the number on it. With its power the wrong way round it gets hot at once: unplug it."],
    read: ["Two thin legs and a small bead or disc: a thermistor. The wiring below is for that.", "Three legs and a flat face: read the number on the face with your phone's camera. LM35 or TMP36: put its name in KIND at the top of the code. With the flat face towards you and the legs pointing down, from the left: supply, output, ground. An LM35 needs 4 V or more, so its supply goes to VBUS (pin 40); a TMP36's goes to 3V3(OUT) (pin 36). Its output goes to GP26, with no resistor.", "18B20 on the face: that one talks in a different way and this code can't read it."],
    wiring: [`${v3} to one leg of the bead.`, `Its other leg to ${pin("GP26")}.`, `A 10 kilohm resistor from ${pin("GP26")} to ${gnd}.`],
    works: "It prints about the room's temperature, and climbs when you hold the bead between two fingers.",
    trouble: ["It falls when you warm it: the bead and the resistor have swapped places.", "It's a steady few degrees out: that's normal. The code takes the usual bead, 10 kilohms at 25 °C, and the kit doesn't say what this one is."],
    circuit: withPico(divider({ id: "r2", kind: "resistor", at: ["g28", "g32"], value: 10000 }, { id: "r1", kind: "resistor", at: ["h32", "h36"], value: 10000 }), dividerWires, kitCode.warmth),
  },
  {
    id: "kit-capacitors",
    name: "Capacitors",
    warn: ["A can-shaped one has a stripe down the side: that leg is minus and goes to GND. Backwards, it can burst."],
    read: ["The value is printed on a can, in µF. A small disc has three figures: 104 is 0.1 µF."],
    wiring: [`${pin("GP15")} through a 10 kilohm resistor to ${pin("GP26")}.`, `The capacitor's plus leg to ${pin("GP26")}. A disc goes either way round.`, `Its minus leg, the striped side, to ${gnd}.`],
    works: "It fills the capacitor through the resistor, times it, and prints its µF. Within a fifth of what's printed is good.",
    trouble: ["Over 500 µF takes too long to fill here, and under 0.02 µF is too quick to time."],
    circuit: withPico([{ id: "r1", kind: "resistor", at: ["b20", "b28"], value: 10000 }, { id: "c1", kind: "capacitor", at: ["c28", "c31"], value: 0.0001 }], [["b18", "tn18", "black"], ["a31", "tn31", "black"], ["e28", "j10", "yellow"]], kitCode.capacitor),
  },
  {
    id: "kit-diodes",
    name: "Diodes",
    wiring: [`One leg to ${pin("GP14")}.`, `The other leg to ${pin("GP15")}.`],
    works: "It says works, and which pin the end with the band is on. Check that against the band you can see: that end is minus.",
    trouble: ["It says nothing passes for an LED: that's right, an LED needs more than this gives. Use the LEDs check."],
    circuit: withPico([{ id: "d1", kind: "diode", at: ["c30", "c34"] }], [["b19", "b30", "yellow"], ["b20", "b34", "blue"]], kitCode.diode),
  },
  {
    id: "kit-transistors",
    name: "Transistors",
    read: ["Read the number on the flat face with your phone's camera and look it up: its sheet says which leg is the emitter and which is the collector. The makers' sheets for a PN2222A and an SS8050 give emitter, base, collector; a P2N2222A is the other way round. So never guess from another one."],
    wiring: [`One leg to ${pin("GP13")}.`, `The middle leg to ${pin("GP14")}.`, `The last leg to ${pin("GP15")}.`],
    works: "It says NPN or PNP, and which pin the base is on. Keep the NPN ones together: the buzzers, relay and motors use one. A PNP is wrong for those.",
    trouble: ["No transistor found, with all three legs in: try another. If only one does that, it's broken."],
    circuit: withPico([{ id: "q1", kind: "npn", at: ["c30", "c31", "c32"] }], [["b17", "b30", "green"], ["b19", "b31", "yellow"], ["b20", "b32", "blue"]], kitCode.transistor),
  },
];

const moving: readonly Written[] = [
  {
    id: "kit-buzzers",
    name: "The buzzers",
    warn: ["Never straight off a Pico pin: a buzzer can take more than a pin gives. The transistor does the work.", "This one uses 5 V from VBUS. Only the 330 ohm resistor touches a Pico pin."],
    read: [needsTransistor, "Look at the underside. Sealed over in black: it beeps by itself on steady power. A bare green board: it needs a tone.", "The + is on the top, or it's the longer leg."],
    wiring: transistorSteps(v5, "The buzzer's + leg, through a 100 ohm resistor,", "the buzzer's other leg"),
    works: "A sealed one beeps at steady. An open one only ticks then, and sings at a tone. Both go quiet at quiet.",
    trouble: ["A sealed one is faint or silent: leave the 100 ohm resistor out for that one. Never for an open one.", "Still silent: the transistor's outer two legs are swapped, or it's a PNP.", "It never stops: the base is touching the supply."],
    circuit: withPico(switchParts([{ id: "r2", kind: "resistor", at: ["tp37", "a37"], value: 100 }, { id: "bz1", kind: "buzzer", at: ["d37", "d33"] }]), switchWires, kitCode.buzzer),
  },
  {
    id: "kit-relay",
    name: "The relay",
    warn: [neverMains, "Its coil needs 5 V and far more than a Pico pin gives, so never put it straight on a pin."],
    read: [needsTransistor, "Is it a bare block with five legs, or a block on a small board with a row of three pins? They're wired differently.", "Bare: the coil is the pair of legs a meter reads as roughly 50 to 200 ohms. Its sheet, by the number on top, shows them too.", "On a small board: go by the names printed at its pins. Some of these boards hold their signal pin at 5 V, so never join it to a GP pin."],
    wiring: [...transistorSteps(v5, "One coil leg", "the other coil leg").map((one) => `Bare: ${one}`), `On a small board instead: + (or VCC) to ${v5} and - (or GND) to ${gnd}. Leave its signal pin empty for now.`],
    works: `Plugged in and running, a bare one clicks every two seconds, on and then off. With a small board, unplugged, join its signal pin to GND, then plug in and listen. Unplug, move that wire to ${v3}, and plug in again. One of the two clicks as the power comes on. Tick it at the click and take it apart.`,
    trouble: ["No click from a bare one: you may be on the switch legs. Find the coil with the meter."],
    circuit: onlyPico(kitCode.relay),
  },
  {
    id: "kit-motor",
    name: "The small motor and propeller",
    warn: ["Never straight off a Pico pin: a motor takes many times what a pin gives, and kicks back when it stops. The transistor and the diode are both needed.", "This one uses 5 V from VBUS. Tape the motor down and keep fingers and hair off the propeller."],
    read: [needsTransistor, "Its sheet must give a collector current of 500 mA or more, as a PN2222A's or an SS8050's does. Many small ones, a BC547 for one, are only good for 100 mA and would burn."],
    wiring: transistorSteps(v5, "One of the motor's wires", "the motor's other wire"),
    works: "It speeds up over a second, runs, and stops. If it spins backwards, swap the motor's two wires.",
    trouble: ["It hums and doesn't turn, or it stalls, or the transistor is too hot to touch: unplug it at once. Try it again once with the propeller off. If it still won't start, stop there.", "The Pico restarts as it starts: the motor is pulling USB's 5 V down. Try another USB port or charger."],
    circuit: withPico(switchParts([{ id: "mot1", kind: "motor", at: ["tp37", "e33"] }]), switchWires, kitCode.motor),
  },
  {
    id: "kit-servo",
    name: "The servo",
    warn: ["It needs 5 V, from VBUS, never from 3V3. Its signal wire is an input, so it's safe on a pin.", "Don't turn its arm by hand, and don't hold it still while it runs."],
    read: ["Its three wires: brown or black is GND, red is 5 V, orange, yellow or white is the signal. If yours has other colours, look its number up first."],
    wiring: [`The brown wire to ${gnd}.`, `The red wire to ${v5}.`, `The orange wire to ${pin("GP15")}.`],
    works: "Its arm goes to one end, the middle, the other end and back, a second apart.",
    trouble: ["It buzzes at an end: it can't reach as far as the code asks. That's not a fault: stop it, and don't leave it straining.", "The Pico restarts: it's pulling USB's 5 V down. Try another port or charger."],
    circuit: fromStarter("servo-sweep", kitCode.servo),
  },
  {
    id: "kit-stepper",
    name: "The stepper motor and its driver board",
    warn: ["The motor's power is 5 V, from VBUS. The motor only ever plugs into its driver board, never into the Pico."],
    read: ["Go by the names on the driver board: IN1 to IN4, and + and - beside the power pins. Leave the small plastic jumper cap beside them where it is."],
    wiring: ["Push the motor's white plug into the driver board: it only fits one way.", `+ to ${v5}.`, `- to ${gnd}.`, `IN1 to ${pin("GP10")}.`, `IN2 to ${pin("GP11")}.`, `IN3 to ${pin("GP12")}.`, `IN4 to ${pin("GP13")}.`],
    works: "The shaft turns a quarter of a turn, waits, and comes back. The driver board's four lights flicker as it goes. It gets warm, which is normal.",
    trouble: ["It shivers but doesn't turn: two of the IN wires are swapped.", "The lights flicker and nothing moves: the motor's plug isn't right in."],
    circuit: onlyPico(kitCode.stepper),
  },
];

const senses: readonly Written[] = [
  {
    id: "kit-distance",
    name: "The distance sensor (HC-SR04)",
    warn: ["It needs 5 V and its Echo pin answers at 5 V, which is too much for a Pico pin. The two resistors on Echo bring it down to 3.3 V: never leave them out."],
    wiring: [`VCC to ${v5}.`, `GND to ${gnd}.`, `Trig to ${pin("GP14")}.`, `Echo through a 1 kilohm resistor to ${pin("GP15")}.`, `A 2 kilohm resistor from ${pin("GP15")} to ${gnd}. Two 1 kilohm ones in a row do as well.`],
    works: "It prints the distance in centimetres to what's in front of it, from 2 to about 400. Move a book to and fro.",
    trouble: ["No answer: VCC is on 3V3, or Trig and Echo are swapped.", "Odd jumps: a soft or slanted surface sends the sound elsewhere. Use something flat and hard."],
    circuit: fromStarter("distance-sensor", kitCode.distance),
  },
  {
    id: "kit-motion",
    name: "The kit's motion sensor",
    warn: ["It needs 5 V, from VBUS. Its sheet says its output is 3.3 V, which a pin can take, but copies differ. So when the meter comes, measure OUT against GND before it goes on GP14, while you wave: over 3.4 V, it needs the distance sensor's two resistors."],
    read: ["The three pins' names are on the board, often under the white dome: ease the dome off to read them. VCC, OUT and GND aren't in the same order on every copy."],
    wiring: [`VCC to ${v5}.`, `GND to ${gnd}.`, `OUT to ${pin("GP14")}.`],
    works: "Give it a minute to settle. Then it says movement when you wave, and still some seconds after you stop.",
    trouble: ["It comes and goes by itself in the first minute: that's it settling.", "It stays on movement for minutes: turn the knob for its delay right down, anticlockwise."],
    circuit: onlyPico(kitCode.motion),
  },
  {
    id: "kit-tilt",
    name: "The motion board (GY-521)",
    read: ["Go by the names on the board: VCC, GND, SCL and SDA. The other four stay empty."],
    wiring: [`VCC to ${v3}.`, `GND to ${gnd}.`, `SDA to ${pin("GP4")}.`, `SCL to ${pin("GP5")}.`],
    works: "It says answers at 0x68, then x, y and z. Lying flat, z is about 1.0 and the others about 0. Tip it on its side and the 1.0 moves to another letter.",
    trouble: ["Nothing answers: check SDA and SCL aren't swapped. Its pins may arrive loose in the bag, and then it needs soldering first.", "Still nothing: some want 5 V, and then their SDA and SCL can be too much for the Pico. Unplug the Pico. Take SDA and SCL off it, take VCC's wire right off 3V3(OUT), and only then run VCC to VBUS. Plug in and measure those two pins against GND with a meter. Unplug, and join them again only if both read 3.4 V or less."],
    circuit: withPico([{ id: "imu1", kind: "imu", at: ["a37", "a36", "a35", "a34", "a33", "a32", "a31", "a30"] }], [...on3v3, ["e37", "bp37", "red"], ["e36", "bn36", "black"], ["b7", "c35", "yellow"], ["b6", "b34", "blue"]], kitCode.tilt),
  },
  {
    id: "kit-damp",
    name: "The temperature and humidity sensor (DHT11)",
    warn: ["3.3 V, not 5 V: on VBUS its data pin would sit at 5 V, which is too much for a Pico pin."],
    read: ["Blue, on a small board with three pins: go by the names at the pins, as their order differs. + or VCC, OUT or S or DATA, and - or GND.", "Blue with four legs and no board: look up DHT11 to see which leg is which, and add a resistor of 5 to 10 kilohms from its data leg to 3V3."],
    wiring: [`Its + to ${v3}.`, `Its - to ${gnd}.`, `Its data pin to ${pin("GP14")}.`],
    works: "Every two seconds it prints the temperature and the humidity in whole numbers. Breathe on it and the humidity jumps.",
    trouble: ["One no answer now and then is normal. If it's all of them, two of the three wires are swapped."],
    circuit: onlyPico(kitCode.damp),
  },
  {
    id: "kit-joystick",
    name: "The joystick",
    warn: ["Its pin may be marked +5V. Give it 3.3 V all the same: on 5 V its outputs would be too much for the Pico."],
    wiring: [`GND to ${gnd}.`, `+5V (or VCC) to ${v3}.`, `VRx to ${pin("GP26")}.`, `VRy to ${pin("GP27")}.`, `SW to ${pin("GP16")}.`],
    works: "Let go, both numbers sit near 50. Push it to each side and they run to about 0 and 100. Press it down and the line says pressed.",
    trouble: ["Up counts down, or across and up are swapped: the board is just turned round. That's not a fault."],
    circuit: fromStarter("joystick", kitCode.joystick),
  },
  {
    id: "kit-keypad",
    name: "The 4 by 4 keypad",
    read: ["Eight wires in a row, with nothing on them to say which is which. Hold it with the keys facing you and the tail down, and start from the left. If the keys come out wrong, turn the plug round."],
    wiring: [`The first four wires, the rows, to ${pin("GP2")}, ${pin("GP3")}, ${pin("GP4")} and ${pin("GP5")}.`, `The last four, the columns, to ${pin("GP6")}, ${pin("GP7")}, ${pin("GP8")} and ${pin("GP9")}.`],
    works: "Press each key: it names it and counts how many of the 16 it has seen. The name should match the key.",
    trouble: ["Every key is right but turned, 2 for 4 say: rows and columns are swapped. Swap the two sets of four.", "A whole row or column is missing: one wire is loose."],
    circuit: fromStarter("keypad", kitCode.keypad),
  },
  {
    id: "kit-tags",
    name: "The tag reader (RC522) and its fob",
    warn: ["3.3 V ONLY. 5 V kills it: keep it away from VBUS.", "Its pins probably need soldering on first, so this one may have to wait for the soldering iron."],
    read: ["Go by the names on the board. The one marked SDA is its select pin here, not the SDA of other parts. IRQ stays empty."],
    wiring: [`3.3V to ${v3}.`, `GND to ${gnd}.`, `RST to ${pin("GP20")}.`, `MISO to ${pin("GP16")}.`, `MOSI to ${pin("GP19")}.`, `SCK to ${pin("GP18")}.`, `SDA to ${pin("GP17")}.`],
    works: "It says the reader answers. Hold the fob on it: a tag is on it. Take it away: the tag is gone. It never prints the tag's number, which is private.",
    trouble: ["The reader answers but never sees the fob: hold it flat on the printed coil, within a finger's width."],
    circuit: onlyPico(kitCode.tag),
  },
];

const lights: readonly Written[] = [
  {
    id: "kit-lcd",
    name: "The two-line screen (LCD1602)",
    warn: ["It needs 5 V, from VBUS. RW must go to GND: left loose, the screen can push 5 V into the Pico's pins."],
    read: ["Sixteen holes along the top edge, with 1 and 16 marked at the ends and names underneath: go by those. If it has a small board on its back with four pins, it's another kind and this wiring isn't for it."],
    wiring: [`VSS to ${gnd}.`, `VDD to ${v5}.`, `V0 through a 2.2 kilohm resistor to ${gnd}. Or use a potentiometer: its ends to VDD and VSS, its middle to V0.`, `RS to ${pin("GP10")}.`, `RW to ${gnd}.`, `E to ${pin("GP11")}.`, "D0, D1, D2 and D3 stay empty.", `D4 to ${pin("GP12")}.`, `D5 to ${pin("GP13")}.`, `D6 to ${pin("GP14")}.`, `D7 to ${pin("GP15")}.`, `A through a 220 ohm resistor to ${v5}. The studio's board is drawn without it: fit it all the same.`, `K to ${gnd}.`],
    works: "It says Circuit studio on the top line and counts on the bottom one.",
    trouble: ["Lit but blank, or a row of solid blocks: it's the contrast. Turn the potentiometer, or try another resistor on V0.", "Blocks on the top row only: the code isn't reaching it. Check RS, E and D4 to D7."],
    circuit: fiveOnTp(fromStarter("lcd-screen", kitCode.lcd)),
  },
  {
    id: "kit-matrix",
    name: "The 8 by 8 light square",
    read: ["Turn it over. Sixteen legs in two rows and nothing else: this wiring is for that. On a board with five named pins (VCC, GND, DIN, CS, CLK) it's another kind, and this code isn't for it.", "The side of the body with the number printed on it has legs 1 to 8, and the far side has 9 to 16. With the dots facing up and that side towards you, leg 1 is usually on the left, and 9 is opposite 8. Some have a 1 printed by it."],
    wiring: [`Legs 1 to 8 to GP0 to GP7, in order: leg 1 to ${pin("GP0")}, up to leg 8 to ${pin("GP7")}.`, `Legs 9 to 16 to GP8 to GP15, in order: leg 9 to ${pin("GP8")}, up to leg 16 to ${pin("GP15")}.`, "Put a 330 ohm resistor in the wires of legs 1, 2, 5, 7, 8, 9, 12 and 14. The other eight are plain wires."],
    works: "One dot at a time lights, 64 in all, row by row. It only happens in one of the two passes, and which one tells you the kind: rows high or rows low.",
    trouble: ["Dots light in a muddle: leg 1 is at the other end. Turn the square round and try again.", "A whole row or column stays dark: one wire is loose. One single dot dark: that dot is broken."],
    circuit: onlyPico(kitCode.matrix),
  },
  {
    id: "kit-one-digit",
    name: "The one-digit display",
    read: ["Ten legs, five above and five below. Hold it with the dot at the bottom right: the bottom row is legs 1 to 5 from the left, and the top row is 6 to 10 from the right.", "Its number is on the side. This order of legs is the usual one for this size. If pieces light under the wrong names, look yours up."],
    wiring: [`Leg 7 (a) to ${pin("GP0")}.`, `Leg 6 (b) to ${pin("GP1")}.`, `Leg 4 (c) to ${pin("GP2")}.`, `Leg 2 (d) to ${pin("GP3")}.`, `Leg 1 (e) to ${pin("GP4")}.`, `Leg 9 (f) to ${pin("GP5")}.`, `Leg 10 (g) to ${pin("GP6")}.`, `Leg 5 (the dot) to ${pin("GP7")}.`, `Leg 3 or 8, either, through a 330 ohm resistor to ${pin("GP8")}.`],
    works: "In one of the two passes each piece lights as its name is printed. The pass that works tells you the kind: write it on the bag.",
    trouble: ["Dark in both passes: the resistor isn't on leg 3 or 8."],
    circuit: onlyPico(kitCode.digit),
  },
  {
    id: "kit-four-digits",
    name: "The four-digit display",
    read: ["Twelve legs, six above and six below: this wiring is for that. On a board with four named pins (CLK, DIO, VCC, GND) it's another kind, and this code isn't for it.", "Hold it with the dots at the bottom: the bottom row is legs 1 to 6 from the left, and the top row is 7 to 12 from the right. This order is the usual one for a 5461 or 5641. If yours has another number on the side, look it up first."],
    wiring: [`Leg 11 (a) to ${pin("GP0")}.`, `Leg 7 (b) to ${pin("GP1")}.`, `Leg 4 (c) to ${pin("GP2")}.`, `Leg 2 (d) to ${pin("GP3")}.`, `Leg 1 (e) to ${pin("GP4")}.`, `Leg 10 (f) to ${pin("GP5")}.`, `Leg 5 (g) to ${pin("GP6")}.`, `Leg 3 (the dot) to ${pin("GP7")}.`, `Legs 12, 9, 8 and 6, the four digits, each through its own 330 ohm resistor to ${pin("GP8")}, ${pin("GP9")}, ${pin("GP10")} and ${pin("GP11")}.`],
    works: "In one of the two passes each piece of each digit lights as it's named, left to right. The pass that works tells you the kind.",
    trouble: ["The digits light in the wrong order, or pieces under the wrong names: that number has its legs in another order. Look it up."],
    circuit: onlyPico(kitCode.fourDigits),
  },
  {
    id: "kit-bars",
    name: "The bar of ten lights",
    read: ["Twenty legs, ten a side: each bar has one leg on each side. Nothing on it is sure to say which side is plus, so try it: the wrong way round does no harm here."],
    wiring: [`One side's ten legs to GP0 to GP9, in order: ${pin("GP0")} at one end, ${pin("GP9")} at the other.`, "The other side's ten legs all to one empty rail.", `That rail through a 330 ohm resistor to ${gnd}.`],
    works: "The bars light one at a time from end to end.",
    trouble: ["Nothing lights: lift it out, turn it right round and push it back in."],
    circuit: onlyPico(kitCode.bar),
  },
  {
    id: "kit-shift",
    name: "The three shift registers",
    read: ["Read the number on top: it should have 595 in it. Another number is another chip, and its legs may differ.", "With the notch on the left, leg 1 is at the bottom left. The bottom row is 1 to 8 from the left and the top row is 9 to 16 from the right."],
    wiring: ["Push the chip in across the middle gap.", `Legs 16 and 10 to ${v3}.`, `Legs 8 and 13 to ${gnd}.`, `Leg 14 to ${pin("GP10")}.`, `Leg 11 to ${pin("GP11")}.`, `Leg 12 to ${pin("GP12")}.`, `Leg 9 to ${pin("GP13")}.`, `Leg 15 through a 330 ohm resistor to an LED's long leg, and its short leg to ${gnd}.`],
    works: "It says all eight stages gave their bit back, twice a second or so, and the LED blinks. Swap in each of the three.",
    trouble: ["It got 11111111: leg 9 isn't on GP13, or the chip has no power.", "It got the right figures a place out: check leg 11, the clock."],
    circuit: onlyPico(kitCode.shift),
  },
];

const power: readonly Written[] = [
  {
    id: "kit-power-board",
    name: "The breadboard power board",
    stand: "The studio's own 5 V supply stands in for it.",
    warn: ["Keep the Pico away from this one. Nothing the power board feeds may ever touch a Pico pin, 3V3 or VBUS: use a breadboard with no Pico on it.", "It takes 7 to 12 V in at its round socket, from a DC plug with plus in the middle, and gives 5 V or 3.3 V to the rails."],
    read: ["The small plastic jumper caps by each rail set it to 5 V, 3.3 V or off: go by what's printed beside them.", "Plus in the middle is marked on a plug or its supply by a small drawing: a dot in a ring, with + joined to the dot.", "The + and - printed on it have to line up with the breadboard's red and blue lines."],
    wiring: ["On an empty breadboard: press the power board onto the end, so its pins go into both pairs of rails.", "Set the jumper cap for one side to 5 V.", "That side's + rail through a 330 ohm resistor to an LED's long leg.", "The LED's short leg to the same side's - rail.", "Plug 7 to 12 V into the round socket, or the kit's 9 V battery if its plug fits, and press the board's button."],
    works: "Its own light comes on and so does the LED. Unplug it, move the jumper cap to 3.3 V, and the LED is dimmer. Do the other side the same way. When you've done both sides, take the battery off its clip and lift the power board out. There's no code for this one, because the Pico stays out of it.",
    trouble: ["Its own light is off: press its button, or the battery is flat.", "Its light is on but the LED is dark: that side's jumper cap is on off, or the LED is backwards."],
    circuit: board([{ id: "usb1", kind: "supply", at: ["tp3", "tn3"], value: 1 }, { id: "r1", kind: "resistor", at: ["tp10", "c10"], value: 330 }, { id: "led1", kind: "led", at: ["d10", "d14"], colour: "red" }], [["a14", "tn14", "black"]], "", "half"),
  },
  {
    id: "kit-battery-clip",
    name: "The 9 V battery clip",
    warn: ["No battery for this check. 9 V on any Pico pin kills it, VSYS and VBUS too. The clip is for the power board."],
    read: ["Look at the end of its lead: a round plug, or two bare wires. Red is plus."],
    wiring: [`One end of a wire in ${pin("GP15")}, the other end loose.`, `One end of a second wire in ${gnd}, the other end loose.`],
    works: "Plugged in and running: hold the GP15 wire on the end of the clip's red wire, or in the middle of its round plug, and touch the GND wire on each metal snap in turn. It says joined on one and not joined on the other. Then the same with the black wire, or the outside of the plug: it's the other snap. So the lead isn't broken, and its two wires don't touch.",
    trouble: ["Joined on both snaps: the wires touch somewhere. Don't use it."],
    circuit: onlyPico(kitCode.joined),
  },
  {
    id: "kit-pi-breakout",
    name: "The Raspberry Pi breakout",
    warn: ["It's for a full-size Raspberry Pi, not a Pico. The Pico doesn't plug into it, and its printed names are the big Pi's pins. You don't need it for anything here."],
    read: ["Its legs have names printed beside them, and its 40-way socket or pins are where the big Pi's ribbon goes."],
    wiring: ["Push it into an empty breadboard, with no ribbon on it.", `A wire from ${pin("GP15")} to the hole beside a leg marked GND.`, `A wire from ${gnd} to the hole beside another leg marked GND.`],
    works: "It says joined: the board joins the big Pi's grounds together. Then put it back in its bag.",
    trouble: ["Not joined: some copies leave that joining to the big Pi itself, so it isn't proof of a fault."],
    circuit: onlyPico(kitCode.joined),
  },
];

const gadgets: readonly Written[] = [
  {
    id: "kit-bme280",
    name: "The air sensor (BME280)",
    read: ["It comes with its own lead. Go by the names on the board, not by the lead's colours."],
    wiring: [`VCC to ${v3}.`, `GND to ${gnd}.`, `SDA to ${pin("GP4")}.`, `SCL to ${pin("GP5")}.`, "ADDR and CS stay empty."],
    works: "It says answers at 0x77, or 0x76, then the temperature, humidity and air pressure every two seconds. Breathe on it and the humidity jumps. Pressure is usually between 970 and 1040.",
    trouble: ["It reads a degree or two high: it's next to the Pico, which is warm. Move it to the end of its lead."],
    circuit: fromStarter("weather-sensor", kitCode.weather),
  },
  {
    id: "kit-veml7700",
    name: "The light sensor (VEML7700)",
    read: ["Go by the names on the board. On its plug-in lead red is power, black GND, blue SDA and yellow SCL."],
    wiring: [`VIN to ${v3}.`, `GND to ${gnd}.`, `SCL to ${pin("GP5")}.`, `SDA to ${pin("GP4")}.`, "3Vo stays empty."],
    works: "It says answers at 0x10, then the light in lux. A lit room is roughly 50 to 500. Cover it and it falls to nearly nothing.",
    circuit: fromStarter("light-meter", kitCode.lux),
  },
  {
    id: "kit-oled",
    name: "The small screen (OLED)",
    read: ["Read the four letters printed by its pins before its first wire. The studio's board has VCC first. If yours says GND first, swap those two wires, or tap the screen and pick its order."],
    wiring: [`VCC to ${v3}.`, `GND to ${gnd}.`, `SCL to ${pin("GP5")}.`, `SDA to ${pin("GP4")}.`],
    works: "It says answers at 0x3c, and the screen shows Home Hub, a count and a bar that grows.",
    trouble: ["The picture is two dots across, with a line of specks down one side: it's the other chip, an SH1106. Change SHIFT to 2."],
    circuit: fromStarter("small-screen", kitCode.oled),
  },
  {
    id: "kit-dials",
    name: "The two dial boards",
    warn: ["3.3 V only."],
    read: ["Go by the names on the board. The three little switches set its address: all off for the first, and the first one on for the second."],
    wiring: [`GND to ${gnd}.`, `3V3 to ${v3}.`, `SDA to ${pin("GP4")}.`, `SCL to ${pin("GP5")}.`],
    works: "It says answers at 0x30. Turn it: turned right or left, and a count. Press it: click, and the Pico's own light changes. Then do the other one.",
    trouble: ["The first turns are missed: turn it slowly, it's read fifty times a second."],
    circuit: fromStarter("dial-board", kitCode.dial),
  },
  {
    id: "kit-small-motion",
    name: "The small motion sensor",
    read: ["Three legs. Go by what's printed on it, or on its shop page: the order isn't the same on every make."],
    wiring: [`VCC (or +) to ${v3}.`, `GND (or -) to ${gnd}.`, `OUT to ${pin("GP15")}.`],
    works: "It says movement when you wave and still about two seconds after you stop.",
    trouble: ["It never says movement: give it half a minute after power, then wave closer."],
    circuit: withPico([{ id: "pir1", kind: "pir", at: ["a32", "a31", "a30"], set: 0 }], [...on3v3, ["e32", "bp32", "red"], ["b20", "b31", "green"], ["e30", "bn30", "black"]], kitCode.smallMotion),
  },
  {
    id: "kit-switch-board",
    name: "The switch board (MOSFET) and the wooden light",
    warn: ["The light runs on 5 V from VBUS through the board, never off a pin. It's a USB light: nothing with a mains plug belongs here.", "Unplug the Pico, and the light's own plug, before you touch its wires."],
    read: ["Its lead's three wires: go by the names at the board's socket, V+, GND and In, not by their colours.", "The light only works one way round, and finding its plus wire needs the meter. Until that comes, stop at the LED."],
    wiring: [`V+ to ${v5}.`, `GND to ${gnd}.`, `In to ${pin("GP22")}.`, "An LED and a 330 ohm resistor, in line, between the board's + and - terminals, long leg towards +. Run it, and see that work first.", "Then unplug the Pico and take the LED off. With the light's own plug out of everything, cut its lead a hand's width from the plug and strip 6 mm off both wires of both cut ends.", "Put each of the plug end's two bare wires in a lever connector of its own, so they can't touch. Only then plug it into a USB charger, and with the meter on DC volts put a probe in each connector. When it reads plus 5 V, the red probe is on plus. That wire's colour is plus on the light's side too. Unplug that end and put it away.", "The light's plus wire under the + terminal and its other wire under -. Leave the little round board on the light: that has its own resistor."],
    works: "The LED gets brighter and dimmer, over and over. Then the wooden light does the same.",
    trouble: ["Dark: turn the LED, or the light's two wires, round."],
    circuit: onlyPico(kitCode.lamp),
  },
  {
    id: "kit-buzz-disc",
    name: "The buzz motor disc",
    warn: ["Never straight off a Pico pin: it takes about 60 mA. The transistor and the diode are both needed.", "3.3 V, not 5 V: its maker says 2.5 to 3.8 V."],
    read: [needsTransistor, "Its two wires are hair-thin. Hold each in a lever connector with a jumper wire, or leave it until the soldering iron comes."],
    wiring: transistorSteps(v3, "The disc's red wire", "its blue wire", "GP22", "a 1 kilohm resistor"),
    works: "A short buzz every two seconds, felt more than heard.",
    trouble: ["Nothing: the transistor's outer two legs are swapped, or a thin wire has come loose."],
    circuit: onlyPico(kitCode.buzz),
  },
  {
    id: "kit-pocket-screen",
    name: "The 1.3 inch screens with a stick and buttons",
    warn: ["Unplug the Pico first. The end of the screen board marked USB goes over the Pico's USB socket: the other way round puts power on the wrong pins."],
    wiring: ["No wires. Press the board onto the Pico's pins, USB end to USB end. It covers every pin, so nothing else is on the Pico."],
    works: "Four stripes: red, green, blue and white. Then push the stick each way, press it, and press A, B, X and Y: it names each one and counts to 9. Do the spare as well.",
    trouble: ["Lit but no stripes: it isn't pressed right down.", "Only some buttons count: a Pico pin isn't in its socket. Look along the side."],
    circuit: onlyPico(kitCode.screen),
  },
];

const groups: readonly (readonly [string, readonly Written[]])[] = [
  ["Start here", start],
  ["Small parts", small],
  ["Things that move or make a noise", moving],
  ["Sensors and controls", senses],
  ["Lights and screens", lights],
  ["Power and odds", power],
  ["For your gadgets", gadgets],
];

const simulatedPart = (circuit: Circuit) => circuit.parts.some((part) => part.kind !== "pico") || circuit.wires.length > 0;

export const kitGroups: readonly string[] = groups.map(([name]) => name);
export const kitChecks: readonly KitCheck[] = groups
  .flatMap(([group, list]) => list.map((one) => ({ stand: null, warn: [], read: [], trouble: [], ...one, group })))
  .map((one, index) => ({ ...one, number: index + 1, simulated: one.id === "kit-pico" || simulatedPart(one.circuit) }));

export function kitCheckById(id: string): KitCheck | null {
  return kitChecks.find((one) => one.id === id) ?? null;
}

export function kitCheckAfter(id: string): KitCheck | null {
  const index = kitChecks.findIndex((one) => one.id === id);
  return index < 0 ? null : (kitChecks[index + 1] ?? null);
}

export function kitLesson(id: string): Lesson | null {
  const check = kitCheckById(id);
  return check === null ? null : { id: check.id, number: check.number, title: check.name, about: "", board: check.circuit.board, start: check.circuit, steps: [{ id: "try", say: check.works, done: () => false }], after: check.works, sources: [] };
}
