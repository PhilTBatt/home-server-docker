import type { Need, StepKind, StepMark } from "../benchcam/types.js";
import { picoPins, stripOf, type Circuit, type Hole, type Part, type Wire, type WireColour } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import type { Way, Where } from "../pieces/steps.js";
import { calledIn, needMeter, needOf, needOfWire } from "./looks.js";

export type PieceGoes = { pieces: string[]; on: string | null; where: Where; way: Way };
export type GuidePieces = { places: "real" | "rough"; pieces: { id: string; name: string }[] };
export type GuideStep = { id: string; short: string; say: string; done: string; wire?: string; part?: string; show?: string; kind?: StepKind; need?: Need | null; mark?: StepMark | null; goes?: PieceGoes; facts?: [string, string][]; board?: Circuit };
export type Guide = { id: string; title: string; names: readonly string[]; starter: string | null; steps: readonly GuideStep[]; circuit?: Circuit; model?: GuidePieces };
export type StepShape = { kind: StepKind; need: Need | null; mark: StepMark | null };
export type Shown = { kind: "board" | "diagram"; name: string; circuit: Circuit };

export const sayMost = 260;
export const doneMost = 140;
export const shortMost = 16;
export const mainsLine = "use the plug-in supply or get an electrician";

export const diagrams: Readonly<Record<string, { name: string; circuit: Circuit; called?: Readonly<Record<string, string>> }>> = {
  "strip-power": {
    name: "Power into a strip",
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "usb1", kind: "supply", at: ["tp1", "tn1"], value: 3 },
        { id: "px1", kind: "strip", at: ["a10", "a11", "a12"], count: 60 },
      ],
      wires: [
        { id: "w1", from: "tp10", to: "b10", colour: "red" },
        { id: "w2", from: "tn12", to: "b12", colour: "black" },
      ],
      code: "",
    },
  },
  "resting-contact": {
    name: "The small relay's resting contact",
    called: { sw1: "the relay" },
    circuit: {
      v: 1,
      board: "half",
      parts: [
        { id: "sw1", kind: "switch", at: ["c5", "c6", "c7"], set: 1 },
        { id: "btn1", kind: "button", at: ["e12", "e14", "f12", "f14"] },
      ],
      wires: [
        { id: "w1", from: "a6", to: "a12", colour: "white" },
        { id: "w2", from: "a7", to: "a14", colour: "blue" },
      ],
      code: "",
    },
  },
};

export const lookSay = "Still no power. Look over the whole board against the drawing: every wire in its own two holes, every part the right way round, and no bare legs touching.";
export const powerOutFirst = "Take the power out first.";
export const powerOutIfIn = "If the power's in, take it out first.";
export const lookDone = "It matches the drawing, and nothing bare is touching.";

export type PowerSteps = { in: readonly string[]; out: readonly string[]; on: readonly string[] };
export const powerSteps: Readonly<Record<string, PowerSteps>> = {
  strips: { in: ["flash", "limit"], out: [], on: ["hub", "try"] },
  "door-opener": { in: ["mains", "supply"], out: [], on: ["force", "hold", "relay-setup", "test-power", "test-stop", "test-own", "test-refused", "test-mid", "test-board", "test-held", "test-quiet", "test-dark", "ready"] },
  "shortcut-pad": { in: ["flash", "setup", "buzz", "power"], out: ["pico", "transistor"], on: ["try", "turn"] },
  controller: { in: ["flash", "setup", "power"], out: ["unplug"], on: ["try", "menu", "sleep"] },
  robot: { in: ["flash", "setup", "spin", "both", "aim", "hand", "floor"], out: ["board", "right", "sweep", "body", "three"], on: ["still", "lead"] },
  trolley: { in: ["flash", "setup", "turn", "touch", "empty"], out: ["power-wires", "pads", "drum"], on: ["lead", "phone"] },
};
const noPowerSteps: PowerSteps = { in: ["run"], out: [], on: [] };

const boardSteps = {
  pico: (): GuideStep => ({ id: "pico", short: "Seat the Pico", say: "Seat the Pico across the middle gap at the left end of the board, pin 1 in c1 and its USB socket pointing off the end.", done: "All forty pins are in and none is bent under.", part: "pico1" }),
  check: (): GuideStep => ({ id: "check", short: "Meter check", say: "Before any power, put the meter on continuity. 3V3 to ground must not beep, and each wire you fitted should beep end to end.", done: "No beep from 3V3 to ground." }),
  look: (): GuideStep => ({ id: "look", short: "Look it over", say: lookSay, done: lookDone }),
};

const onThePhone = (gadget: string) => `For the real one, add a ${gadget} on the Gadgets page, in the laptop's browser, and run its set-up file once, in Thonny.`;

function run(program: string, real: string, sign: string): GuideStep {
  return { id: "run", short: "Try it", say: `Plug in the USB lead and try it in the circuit studio first: the starter carries ${program}. ${real}`, done: sign };
}

export const guides: readonly Guide[] = [
  {
    id: "room",
    title: "The room board",
    names: ["room board", "room sensor", "room sensor board", "room sensors"],
    starter: "room-board",
    steps: [
      boardSteps.pico(),
      { id: "power", short: "Red: power", say: "Red wire from j5, the Pico's 3V3 pin, to bp5 on the top plus rail. If the rails' printed lines have a gap half way, join each rail's two halves with a short wire.", done: "The plus rail is fed from 3V3, never from VBUS.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from j3, a ground pin, to bn3 on the minus rail.", done: "The minus rail is ground.", wire: "w2" },
      { id: "air", short: "Air sensor", say: "The temperature sensor goes in a34 back to a30, VIN in column 34, so it hangs off the edge of the board.", done: "Five pins in five columns, VIN first.", part: "sht1" },
      { id: "air-power", short: "Red: air", say: "Red wire from e34, the sensor's VIN, to bp34 on the plus rail.", done: "VIN is on the plus rail.", wire: "w3" },
      { id: "air-ground", short: "Black: air", say: "Black wire from e32, the sensor's ground, to bn32 on the minus rail.", done: "Ground is on the minus rail.", wire: "w4" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b31, the sensor's SCL. Yellow is the clock.", done: "GP5 meets SCL.", wire: "w5" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to b30, the sensor's SDA. Blue is the data.", done: "GP4 meets SDA.", wire: "w6" },
      { id: "light", short: "Light sensor", say: "The light sensor goes in a42 back to a37, VIN in column 42.", done: "Six pins in, ADDR left alone.", part: "lux1" },
      { id: "light-power", short: "Red: light", say: "Red wire from e42, the light sensor's VIN, to bp42.", done: "VIN is on the plus rail.", wire: "w7" },
      { id: "light-ground", short: "Black: light", say: "Black wire from e40, its ground, to bn40.", done: "Ground is on the minus rail.", wire: "w8" },
      { id: "light-clock", short: "Yellow: light", say: "A second yellow wire carries the clock on: from c31 to c39, SCL to SCL.", done: "Both sensors share the clock.", wire: "w9" },
      { id: "light-data", short: "Blue: light", say: "A second blue wire carries the data on: from c30 to c38, SDA to SDA.", done: "Both sensors share the data line.", wire: "w10" },
      { id: "motion", short: "Motion sensor", say: "The motion sensor goes in a48 back to a46, its plus pin in column 48. Check the names on yours first: the order differs between makers.", done: "Three pins in, the dome facing the room.", part: "pir1" },
      { id: "motion-power", short: "Red: motion", say: "Red wire from e48 to bp48.", done: "The motion sensor has 3.3 volts.", wire: "w11" },
      { id: "motion-ground", short: "Black: motion", say: "Black wire from e46 to bn46.", done: "Its ground is on the minus rail.", wire: "w12" },
      { id: "motion-out", short: "Green: motion", say: "Green wire from b20, which is GP15, to d47, the motion sensor's middle pin.", done: "GP15 meets OUT.", wire: "w13" },
      boardSteps.check(),
      boardSteps.look(),
      run("the room program", onThePhone("room box"), "It joins the Wi-Fi and posts temperature, humidity, motion and light."),
    ],
  },
  {
    id: "filament-box",
    title: "The filament box board",
    names: ["filament box board", "filament box sensor", "filament board", "filament sensor", "filament box"],
    starter: "filament-box-board",
    steps: [
      boardSteps.pico(),
      { id: "air", short: "Air sensor", say: "The temperature sensor goes in a34 back to a30, VIN in column 34. On the real one it sits inside the box on four thin wires.", done: "Five pins in, VIN first.", part: "sht1" },
      { id: "power", short: "Red: power", say: "Red wire from j5, the Pico's 3V3 pin, to e34, the sensor's VIN.", done: "VIN has 3.3 volts.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b3, a ground pin, to d32, the sensor's ground.", done: "The sensor is grounded.", wire: "w2" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b31, the sensor's SCL.", done: "GP5 meets SCL.", wire: "w3" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to e30, the sensor's SDA.", done: "GP4 meets SDA.", wire: "w4" },
      boardSteps.check(),
      boardSteps.look(),
      run("the filament box program", onThePhone("filament box"), "It posts the box's temperature and humidity once a minute."),
      { id: "place", short: "Where it goes", say: "Keep the Pico outside the box. It runs warm, and warmth inside would make the humidity read low.", done: "Only the sensor is in with the filament." },
    ],
  },
  {
    id: "door",
    title: "The door board",
    names: ["door board", "door sensor", "door sensor board"],
    starter: "door-board",
    steps: [
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: "The door contact's two leads go in a30 and a31. Either way round: a switch has no plus.", done: "Two leads in two columns.", part: "reed1" },
      { id: "signal", short: "Yellow: signal", say: "Yellow wire from b19, which is GP14, to b30, the contact's first lead.", done: "GP14 meets the contact.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b18, the ground pin beside it, to b31, the other lead.", done: "The contact closes GP14 to ground.", wire: "w2" },
      boardSteps.check(),
      boardSteps.look(),
      run("the door program", onThePhone("door board"), "It posts open or shut the moment the magnet moves."),
      { id: "fix", short: "Fix it up", say: "Fix the switch to the frame and the magnet to the door, nearly touching when shut.", done: "Shut reads shut, and a centimetre ajar reads open." },
    ],
  },
  {
    id: "window",
    title: "The window board",
    names: ["window board", "window sensor", "window sensor board"],
    starter: "window-board",
    steps: [
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: "The window contact's two leads go in a30 and a31, either way round.", done: "Two leads in two columns.", part: "reed1" },
      { id: "signal", short: "Green: signal", say: "Green wire from b19, which is GP14, to b30, the contact's first lead.", done: "GP14 meets the contact.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b18, the ground pin beside it, to b31, the other lead.", done: "The contact closes GP14 to ground.", wire: "w2" },
      boardSteps.check(),
      boardSteps.look(),
      run("the window program", onThePhone("window board"), "It posts open or shut the moment the magnet moves."),
      { id: "fix", short: "Fix it up", say: "Fix the switch to the frame and the magnet to the part that opens, nearly touching when shut.", done: "A broken wire reads open, never shut." },
    ],
  },
  {
    id: "doorway",
    title: "The doorway board",
    names: ["doorway board", "doorway sensor", "doorway sensor board", "door beam", "beam board"],
    starter: "doorway-board",
    steps: [
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: "The shut contact's two leads go in a30 and a31, either way round.", done: "Two leads in two columns.", part: "reed1" },
      { id: "contact-signal", short: "Yellow: contact", say: "Yellow wire from b19, which is GP14, to b30, the contact's first lead.", done: "GP14 meets the contact.", wire: "w1" },
      { id: "contact-ground", short: "Black: contact", say: "Black wire from b18, a ground pin, to b31, the contact's other lead.", done: "Shut closes GP14 to ground, so a cut wire reads not shut.", wire: "w2" },
      { id: "beam", short: "Beam pair", say: "The beam pair has five leads, in a36 to a40: the sender's red and black, then the receiver's red, white and black.", done: "Five leads in five columns, in that order.", part: "beam1" },
      { id: "sender", short: "Orange: sender", say: "Orange wire from j20, which is GP16, to e36, the sender's red lead. The Pico feeds the sender itself so it can darken it.", done: "GP16 meets the sender.", wire: "w3" },
      { id: "sender-ground", short: "Purple: sender", say: "Purple wire from j18, a ground pin, to e37, the sender's black lead.", done: "The sender is grounded.", wire: "w4" },
      { id: "receiver-power", short: "Red: receiver", say: "Red wire from j5, the Pico's 3V3 pin, to e38, the receiver's red lead.", done: "The receiver has 3.3 volts.", wire: "w5" },
      { id: "receiver-signal", short: "White: answer", say: "White wire from j19, which is GP17, to e39, the receiver's white lead. That is its answer.", done: "GP17 meets the answer lead.", wire: "w6" },
      { id: "receiver-ground", short: "Green: receiver", say: "Green wire from j13, a ground pin, to e40, the receiver's black lead.", done: "The receiver is grounded.", wire: "w7" },
      boardSteps.check(),
      boardSteps.look(),
      run("the doorway program", "On the real board it is saved as main.py, by hand.", "It prints beam proven, then answering on port 80."),
      { id: "swap", short: "The door's pair", say: "The small beam pair is for the bench: its sellers give it half a metre, and a doorway is about 76 centimetres. At the door a 12 volt pair rated for 5 metres takes its place. The program stays the same.", done: "An emitter and an NPN receiver, both rated 10 to 30 volts." },
      { id: "swap-emitter", short: "Emitter", say: "Pull the board's USB lead and the 12 volt plug first. Orange and purple come off. Emitter: brown to plus 12 volts, blue to a PN2222A's collector. Its emitter leg to ground, its base through 1 kilohm to GP16. The supply's ground joins a Pico ground pin.", done: "Both plugs are out, and the two grounds are joined." },
      { id: "swap-check", short: "Meter first", say: "Still unplugged: red, white and green come off. Receiver: brown to plus 12 volts, blue to ground, output through 10 kilohms to 3V3 and nowhere else. Then plug both in and measure output to ground: near 3.3 volts clear, under 0.6 broken.", done: "Low when broken, let go when clear, and never above 3.3 volts." },
      { id: "swap-receiver", short: "Receiver", say: "Only if that was right: pull both plugs, take the 10 kilohms out, and run the output through 1 kilohm to GP17. Plus 12 volts never touches a Pico pin. Then plug both in.", done: "It prints beam proven again." },
      { id: "mount", short: "Mount it", say: "Mount the emitter and receiver facing each other across the doorway at dog height, on the frame, and the contact where the door meets the frame.", done: "Clear reads clear, and a cushion in the beam reads not clear." },
      { id: "hand", short: "Hand test", say: "The test by hand comes before the dogs do. It is the last part of the door opener walk-through.", done: "You know where the test is." },
    ],
  },
  {
    id: "room-box",
    title: "The room box",
    names: ["room box", "room box sensors", "room gadget"],
    starter: "room-box-board",
    steps: [
      boardSteps.pico(),
      { id: "power", short: "Red: power", say: "Red wire from j5, the Pico's 3V3 pin, to bp5 on the top plus rail. If the rails' printed lines have a gap half way, join each rail's two halves with a short wire.", done: "The plus rail is fed from 3V3, never from VBUS.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from j3, a ground pin, to bn3 on the minus rail.", done: "The minus rail is ground.", wire: "w2" },
      { id: "air", short: "Air sensor", say: "The BME280 goes in a30 to a35, VCC in column 30. The real one sits on its own lead, a hand's width from the Pico.", done: "Six pins in six columns, VCC first.", part: "bme1" },
      { id: "air-power", short: "Red: air", say: "Red wire from e30, the sensor's VCC, to bp30 on the plus rail.", done: "VCC is on the plus rail.", wire: "w3" },
      { id: "air-ground", short: "Black: air", say: "Black wire from e31, the sensor's ground, to bn31 on the minus rail.", done: "Ground is on the minus rail.", wire: "w4" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to b32, the sensor's SDA. Blue is the data.", done: "GP4 meets SDA.", wire: "w5" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b33, the sensor's SCL. Yellow is the clock.", done: "GP5 meets SCL.", wire: "w6" },
      { id: "light", short: "Light sensor", say: "The VEML7700 goes in a41 back to a37, VIN in column 41, so it hangs off the edge of the board. Leave its 3Vo pin alone.", done: "Five pins in, VIN first.", part: "veml1" },
      { id: "light-power", short: "Red: light", say: "Red wire from e41, the light sensor's VIN, to bp41.", done: "VIN is on the plus rail.", wire: "w7" },
      { id: "light-ground", short: "Black: light", say: "Black wire from e39, its ground, to bn39.", done: "Ground is on the minus rail.", wire: "w8" },
      { id: "light-clock", short: "Yellow: light", say: "A second yellow wire carries the clock on: from c33 to c38, SCL to SCL.", done: "Both sensors share the clock.", wire: "w9" },
      { id: "light-data", short: "Blue: light", say: "A second blue wire carries the data on: from c32 to c37, SDA to SDA.", done: "Both sensors share the data line.", wire: "w10" },
      { id: "motion", short: "Motion sensor", say: "The motion sensor goes in a48 back to a46, its plus pin in column 48. Check the names on yours first: the order differs between makers.", done: "Three pins in, the dome facing the room.", part: "pir1" },
      { id: "motion-power", short: "Red: motion", say: "Red wire from e48 to bp48.", done: "The motion sensor has 3.3 volts.", wire: "w11" },
      { id: "motion-ground", short: "Black: motion", say: "Black wire from e46 to bn46.", done: "Its ground is on the minus rail.", wire: "w12" },
      { id: "motion-out", short: "Green: motion", say: "Green wire from b20, which is GP15, to d47, the motion sensor's middle pin.", done: "GP15 meets OUT.", wire: "w13" },
      boardSteps.check(),
      boardSteps.look(),
      { id: "server", short: "On the server", say: "On the server, PICO_GADGETS, SENSORS and LIGHTS each need to be on in the hub's settings, and the hub started again: lesson 21's build guide has the line. If the root certificate is missing, the Gadgets page shows its line when you set a gadget up.", done: "The Gadgets page has Add a gadget on it." },
      run("the room box's own program", onThePhone("room box"), "It joins the Wi-Fi and posts temperature, humidity, pressure, light and motion."),
      { id: "heat", short: "Away from heat", say: "Keep the air sensor on its lead, a hand's width from the Pico and not above it. The Pico runs warm, and the hub shows what the sensor reads, with nothing taken off.", done: "The sensor hangs clear of the Pico and the charger." },
      { id: "lamp", short: "The lamp", say: "The wooden lamp joins through the small switch board: its two wires under the board's load terminals, the board's lead to VBUS, ground and GP22. It is 5 volts from USB, never mains. Unplug everything first. Lesson 21's build guide has each step.", done: "The lamp dims from the phone's slider." },
      { id: "tags", short: "Tag reader last", say: "The tag reader is the one part that needs solder, for its header pins, so it waits for the soldering iron. The box is whole without it. Its seven wires are in lesson 21's build guide.", done: "Everything else works, and the reader is in its bag." },
    ],
  },
  {
    id: "strips",
    title: "More light strips",
    names: ["led strips", "led strip", "light strips", "light strip", "wled strips", "wled strip", "strips", "new strip", "new light strip"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the strip, the controller with WLED on it, and the plug-in 5 volt supply. Nothing is plugged in yet.", done: "Three things on the desk, and the supply unplugged." },
      { id: "mains", short: "No mains", say: `Nothing in this build touches mains. If a supply has bare mains terminals, put it down: ${mainsLine}.`, done: "The supply has a moulded plug and a low-voltage lead." },
      { id: "arrows", short: "Arrows", say: "Find the arrows printed on the strip. Data only travels the way they point, so the controller goes at the end the arrows leave from.", done: "You know which end is the start.", show: "strip-power", part: "px1" },
      { id: "power", short: "Red: power", say: "Supply plus to the controller's plus input and minus to its ground, in its screw terminals. Red is plus. If the leads aren't red and black, find plus with the meter first, then unplug the supply again: backwards kills the controller and the strip.", done: "The controller is fed, with nothing switched on.", show: "strip-power", wire: "w1" },
      { id: "strip", short: "The strip", say: "The strip's 5 volt wire to the controller's plus output, ground to ground, and its data wire to the output marked data.", done: "Three wires, each under its own screw.", show: "strip-power", part: "px1" },
      { id: "inject", short: "Far end", say: "For a run near five metres, feed 5 volts and ground into the far end as well, from the same supply. Power only: the data wire stays where it is.", done: "Both ends of the strip are wired for power.", show: "strip-power", wire: "w2" },
      { id: "check", short: "Meter check", say: "Before any power, put the meter on continuity. 5 volts to ground must not beep at the controller, or at either end of the strip. One short chirp is a capacitor filling.", done: "No beep from 5 volts to ground." },
      { id: "look", short: "Look it over", say: "Still no power. Look over every screw: 5 volts on 5 volts and ground on ground at both ends, data on its own, the arrows pointing away from the controller, and no bare ends touching.", done: "Every wire is under the right screw, and nothing bare is touching." },
      { id: "flash", short: "Flash WLED", say: "If the controller came blank, flash WLED onto it from the WLED web installer, in Chrome on the laptop over USB, with the strip's supply unplugged.", done: "The controller shows a WLED access point." },
      { id: "limit", short: "Limits", say: "Plug the supply in. Join the WLED access point on your phone and give it your Wi-Fi. In LED preferences set the LED count, and the maximum current to a little under what the supply gives.", done: "The strip lights, and its brightness is capped." },
      { id: "hub", short: "On the hub", say: "Give the strip a fixed address on the router, then add it to the hub's list of strips. The README's section on your room's lights has the line.", done: "The strip is on the My room page." },
      { id: "try", short: "Try it", say: "Ask me to turn the new strip on.", done: "It follows." },
    ],
  },
  {
    id: "door-opener",
    title: "The door opener",
    names: ["door opener", "opener", "door operator"],
    starter: null,
    steps: [
      { id: "swing", short: "Swing", say: "Before anything is fixed, check the door swings with one finger and stays put at any angle. An opener can't cure a sticking door.", done: "The door moves freely over its whole swing." },
      { id: "mount", short: "Mount", say: "Mount the operator and its arm exactly as the maker's manual shows for your hinge side and the way the door opens. I can't see your door, so the manual wins.", done: "The operator is fixed, and the door still moves by hand with the power off." },
      { id: "mains", short: "Mains plug", say: `The operator runs from the mains. Use the lead and plug it came with. If it has bare tails or no UK plug, ${mainsLine}. Never wire it yourself.`, done: "It is plugged into a socket by its own lead." },
      { id: "own-sensor", short: "Own sensor", say: "Pull the operator's plug first. Wire its own safety sensor to its closing-side safety input, as the manual shows. That is the first line of safety, and it must work with the hub off.", done: "Plugged back in, the operator won't close with its own sensor blocked." },
      { id: "force", short: "Low force", say: "Set the closing force and closing speed as low as will still shut the door, and the hold-open time to its shortest.", done: "The door closes gently and stops on a light touch." },
      { id: "hold", short: "Hold button", say: "Hold the operator's own push button in. The door must stay open for as long as you hold it. If it doesn't, stop here: the relay wiring that follows is wrong for this operator.", done: "Held means open, for as long as it is held." },
      { id: "supply", short: "12 volt supply", say: "Two relays share one 12 volt plug-in supply: the Shelly, which the hub talks to, and a small 12 volt changeover relay, which touches the operator. Everything after that plug is low voltage.", done: "The Shelly lights up on the 12 volt supply." },
      { id: "coil", short: "Relay coil", say: "Pull the 12 volt plug first. The Shelly's contact feeds the small relay's coil: plus 12 volts through it to one end of the coil, the other end to ground. Use a relay with a diode built in, or put a 1N4007 across the coil, its stripe to the plus side.", done: "Plugged back in: Shelly on, the small relay clicks. Shelly off, it lets go." },
      { id: "relay", short: "Contacts", say: "Pull both plugs first. The small relay's common and normally closed contacts go across the operator's push-button input, like a second button, and nothing else. Never its normally open one: with no power that would let the door go.", done: "With the 12 volts unplugged, the meter beeps across those two contacts.", show: "resting-contact", part: "sw1" },
      { id: "relay-setup", short: "Relay setup", say: "In the Shelly's own page, turn auto-off and auto-on off, set its state after a power cut to off, set its input to detached, and give it a password.", done: "Off means the door is held open. It comes back off after a power cut." },
      { id: "test-power", short: "Power cut", say: "Pull the 12 volt plug, with the operator still on. The small relay falls back to its resting contact and the door opens and stays open. A cut wire to the button input would still let it go: only the operator's own stop covers that.", done: "No power at the relays means the door is held open." },
      { id: "board", short: "Doorway board", say: "Now the hub's own doorway board: the beam across the doorway at dog height and the contact on the frame, with the 12 volt beam. Ask me to walk you through the doorway board for its wiring, then come back.", done: "The hub's door card shows the doorway clear and the door's contact.", show: "doorway-board", part: "beam1" },
      { id: "test-stop", short: "Stop test", say: "The test by hand, with a rolled-up duvet or a big cushion. Never a hand, and never a dog. Hub's door switch off: start a close from the operator's own button with the duvet in the doorway.", done: "The door stops and goes back on a light touch." },
      { id: "test-own", short: "Sensor test", say: "Again, with the duvet breaking the operator's own sensor before the door reaches it.", done: "The door doesn't close at all." },
      { id: "test-refused", short: "Refused test", say: "Now switch the door on in the hub. With the duvet in the hub's beam, tap Close on the phone.", done: "The close is refused." },
      { id: "test-mid", short: "Mid-close", say: "Tap Close with the doorway clear, then put the duvet in the beam.", done: "The door goes back and stays open for ten seconds, and the card says the doorway wasn't clear." },
      { id: "test-board", short: "Lead out", say: "Tap Close, then pull the doorway board's USB lead.", done: "The door goes back, the card shows a fault, and your phone is pinged." },
      { id: "test-held", short: "Held shut", say: "Tap Close and hold the door from shutting with the duvet, clear of both beams.", done: "The operator's own stop sends it back, or the hub opens it with a fault at the time limit." },
      { id: "test-quiet", short: "Hub quiet", say: "Tap Close, then switch the router's Wi-Fi off for a moment. Then once more, stopping the hub's API instead.", done: "Both times the door goes back by itself within about a second." },
      { id: "test-dark", short: "Dark test", say: "Tap Close, and pull the relays' 12 volt plug while the door is moving. Then once more with the door shut.", done: "Both times the door opens and stays open, and putting the plug back doesn't close it." },
      { id: "ready", short: "Ready", say: "Only when every one of those did what it should is the door ready for the dogs. Repeat them after any change to the force, the speed or the wiring.", done: "Every test passed, today." },
    ],
  },
  {
    id: "shortcut-pad",
    title: "The shortcut pad",
    names: ["shortcut pad", "shortcuts pad", "macro pad"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the Pico WH, the keypad with eight jumper wires, the dial board with its lead, the small screen, the buzz motor with a transistor, a diode and a 1 kilohm resistor, and a breadboard.", done: "Everything is on the desk, and no lead is plugged in." },
      { id: "order", short: "The order", say: "The order matters. Everything up to the buzz motor needs no soldering, and the pad works without the motor, so the motor comes last.", done: "You know the motor is the last thing to fit." },
      { id: "flash", short: "MicroPython", say: "Put MicroPython on the Pico first. Hold BOOTSEL, plug the USB lead into the laptop, let go, and drag the Pico W build of version 1.29.0 onto the drive called RPI-RP2. Then pull the lead out again.", done: "The drive went away by itself, and the lead is out." },
      { id: "pico", short: "Seat the Pico", say: "Seat the Pico WH across the middle gap at one end of the breadboard, its USB socket pointing off the end.", done: "All forty pins are in and none is bent under." },
      { id: "rails", short: "Power rails", say: "Pin 36, 3V3 out, goes to the plus rail. Pin 38, a ground, goes to the minus rail. Everything on this pad runs from 3.3 volts, never from VSYS or VBUS.", done: "The plus rail is fed from pin 36 and nothing else." },
      { id: "screen", short: "Small screen", say: "Read the four letters printed by the small screen's pins before its first wire: some boards run VCC, GND, SCL, SDA and some start with GND. Go by the letters. VCC to the plus rail, red. GND to the minus rail, black. SCL to GP5 on pin 7. SDA to GP4 on pin 6.", done: "The red wire starts at the letters VCC and the black one at GND, whichever comes first on your board." },
      { id: "dial", short: "Dial one", say: "The dial board by its lead: red to the plus rail, black to the minus rail, blue to GP4 and yellow to GP5, sharing the screen's two pins. Leave all three of its address switches off.", done: "The dial shares pins 6 and 7 with the screen." },
      { id: "dial-two", short: "Dial two", say: "A second dial is optional. It takes the same four wires, with its first address switch slid on so the hub can tell the two apart.", done: "The second dial's first switch is on, or you have left it out." },
      { id: "leads", short: "Find the leads", say: "The keypad's eight leads are not marked. With the meter on continuity, hold key 1 and find the two leads that beep: row 1 and column 1. Key 2 gives column 2, and key 4 gives row 2. Write them down.", done: "You know which lead is which row and which column." },
      { id: "rows", short: "Keypad rows", say: "The four row leads go to GP6, GP7, GP8 and GP9, which are pins 9 to 12, row 1 first.", done: "Rows 1 to 4 are on pins 9 to 12." },
      { id: "columns", short: "Keypad columns", say: "Pin 13 is a ground, so skip it. The four column leads go to GP10, GP11, GP12 and GP13, which are pins 14 to 17, column 1 first.", done: "Columns 1 to 4 are on pins 14 to 17, and pin 13 is empty." },
      { id: "check", short: "Meter check", say: "Before any power, put the meter on continuity. The plus rail to the minus rail must not beep, and GP4 to GP5 must not beep.", done: "No beep from plus to minus, and none between pins 6 and 7." },
      { id: "look", short: "Look it over", say: "Still no power. Look over the whole pad: every lead on the pin you were told, the plus rail fed from pin 36 and nothing on pins 39 or 40, and no bare ends touching.", done: "Every lead is where it should be, and nothing bare is touching." },
      { id: "root", short: "Certificate", say: "On the server, copy the hub's root certificate into the hub's data folder, once. If it's missing, the Gadgets page shows the line when you set a gadget up.", done: "The set-up box asks for your Wi-Fi, and doesn't say a step is missing." },
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, add a shortcut pad and tick the parts you have fitted. Then make its set-up file: the Wi-Fi's name and password, and the server's address at home. Save it there.", done: "The set-up file is on the laptop." },
      { id: "setup", short: "Run it once", say: "Plug the Pico into the laptop, open the set-up file in Thonny and press Run, once. The Pico restarts, so Thonny says Connection lost in red. That's right. Don't press Stop, which halts it. Close Thonny, then delete the file: it holds the Wi-Fi password.", done: "The shell said Set up, then Restarting, and the file is gone from the laptop." },
      { id: "try", short: "Try a key", say: "Watch the small screen. It shows the pad's name once it has found the hub. Then press key 1.", done: "The screen says what the hub did." },
      { id: "turn", short: "Turn the dial", say: "Turn dial one. The screen shows the lights' level as a large number with a bar under it. Press the dial in to switch the lights on or off.", done: "The number follows the dial." },
      { id: "transistor", short: "The transistor", say: "Now the buzz motor, with the USB lead out. Read the letters on the transistor's flat face. PN2222A, 2N2222, 2N3904 and S8050 are the right kind. S8550 and 2N3906 are the wrong kind: put those back.", done: "You have one of the four right types, and the lead is out." },
      { id: "base", short: "Resistor to base", say: "With the flat face towards you and the legs down, those are emitter, base, collector from left to right. One marked P2N2222A is the other way round. GP22, pin 29, goes through the 1 kilohm resistor to the base. The emitter goes to the minus rail.", done: "The pin reaches the base only through the resistor." },
      { id: "motor", short: "The motor", say: "The motor's thin leads will not stay in a breadboard, so clamp each in a lever connector with a jumper wire. Its blue lead goes to the collector and its red lead to the plus rail. Never straight to a Pico pin.", done: "The motor sits between the plus rail and the collector." },
      { id: "diode", short: "The diode", say: "The diode goes across the motor's two leads, its striped end on the plus rail side. It takes the kick the motor gives when it is switched off. Before the lead goes back in, the plus rail to the minus rail must still not beep.", done: "The stripe faces the plus rail, and there's no beep from plus to minus." },
      { id: "buzz", short: "Try the buzz", say: "Plug the pad back in. On the Gadgets page tap What's fitted, tick Buzz motor, save it, then tap Update now. After it restarts, press a key: one short buzz means it worked, and two mean the hub turned it down. The buzz can be switched off there too.", done: "One short buzz on a key that worked." },
      { id: "power", short: "Where it lives", say: "Unplug the laptop and feed the pad from the battery box or a USB charger. In the box, each cell's flat minus end goes against the spring.", done: "The keys still work with the laptop shut." },
    ],
  },
  {
    id: "controller",
    title: "The controller",
    names: ["controller", "handheld controller", "wall controller", "pico controller"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the Pico 2 W, the screen board with its joystick and four buttons, the battery box, three AA cells and a USB lead that carries data. Nothing is plugged in yet.", done: "Everything is on the desk, and the battery box is switched off." },
      { id: "plain", short: "No solder", say: "This build has no wiring and no soldering. The screen board pushes onto the Pico's pins, and that is the whole circuit.", done: "You know there is nothing to wire." },
      { id: "flash", short: "MicroPython", say: "Put MicroPython on the Pico first, while nothing is plugged onto it. Hold BOOTSEL, plug the USB lead into the laptop, let go, and drag the Pico 2 W build of version 1.29.0 onto the drive called RP2350.", done: "The drive goes away by itself." },
      { id: "unplug", short: "Lead out", say: "Pull the USB lead out again. The screen board never goes on or comes off with power in.", done: "Nothing is plugged into the Pico." },
      { id: "way", short: "Which way", say: "Find the USB mark printed on the screen board. That end goes over the Pico's own USB socket. The wrong way round puts power on the wrong pins.", done: "The mark and the socket are at the same end." },
      { id: "seat", short: "Press it on", say: "Line up all forty pins with the two rows of sockets and press down evenly with both thumbs until the board sits level.", done: "No pin shows beside the sockets and none is bent." },
      { id: "root", short: "Certificate", say: "On the server, copy the hub's root certificate into the hub's data folder, once. If it's missing, the Gadgets page shows the line when you set a gadget up.", done: "The set-up box asks for your Wi-Fi, and doesn't say a step is missing." },
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, add a controller. Then make its set-up file: the Wi-Fi's name and password, and the server's address at home. Save it there.", done: "The set-up file is on the laptop." },
      { id: "setup", short: "Run it once", say: "Plug the Pico into the laptop, open the set-up file in Thonny and press Run, once. The Pico restarts, so Thonny says Connection lost in red. That's right. Don't press Stop, which halts it. Close Thonny, then delete the file: it holds the Wi-Fi password.", done: "The shell said Set up, then Restarting, and the file is gone from the laptop." },
      { id: "try", short: "Try it", say: "Watch the screen. It says what is on the wall. Push the joystick right.", done: "The wall goes to the next page, and the screen names it." },
      { id: "menu", short: "The menu", say: "Press the top button for the menu, move with the joystick, and press the joystick in to pick. From the top, the four buttons are menu, back, tell me more and home. Hold the bottom one to talk to me.", done: "The page you picked is on the wall." },
      { id: "power", short: "Batteries", say: "Put three AA cells in the box while it is switched off, each one's flat minus end against the spring. Unplug the laptop, plug the box's lead into the Pico and switch it on.", done: "The screen comes up with no laptop near." },
      { id: "sleep", short: "Sleeping", say: "Left alone it dims after twenty seconds, turns the screen off after a minute and sleeps after five. Any button wakes it. After a sleep it takes a few seconds to find the Wi-Fi again.", done: "It wakes when you press a button." },
    ],
  },
  {
    id: "robot",
    title: "The robot",
    names: ["robot", "robot board", "robot car", "little robot"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: a Pico WH, a half-size breadboard, two FS90R servos with their wheels, a four AA box with bare leads and a three AA box with a USB lead. From the starter kit, the small servo, the distance sensor, and a 1 and a 2 kilohm resistor.", done: "Those are on the desk, with jumper wires and two lever connectors. For later: tape, cable ties, a tub and a bolt." },
      { id: "boxes", short: "Two boxes", say: "The four AA box is for the motors alone. The three AA box runs the Pico through its USB socket. On one box, a motor starting could make the Pico restart. No cells yet. The small box will want ordinary ones: rechargeable ones are too weak for the sensor.", done: "You know which box is for the motors, and that no motor ever goes on the Pico's 3V3 pin." },
      { id: "flash", short: "MicroPython", say: "If this Pico is new, put MicroPython on it. Hold BOOTSEL, the only button on it, plug it into the laptop with a USB lead that carries data, let go, and drag the Pico W build of version 1.29.0 onto the drive called RPI-RP2.", done: "The drive went away, and the bottom right of Thonny says MicroPython (Raspberry Pi Pico). If not, click there and pick it." },
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, add a robot and leave both its parts ticked. Then make its set-up file: the Wi-Fi's name and password, and the server's address at home. Save it there.", done: "The set-up file is on the laptop, and PICO_GADGETS and DRIVE_MODE are both on at the hub." },
      { id: "setup", short: "Run it once", say: "Plug the Pico into the laptop, open the set-up file in Thonny and press Run, once. The Pico restarts, so Thonny says Connection lost in red. That's right. Don't press Stop, which halts it. Close Thonny, then delete the file: it holds the Wi-Fi password.", done: "The file is gone, and a couple of minutes later the Gadgets page says the robot was heard." },
      { id: "board", short: "Breadboard", say: "Pull the lead out. Seat the Pico across the middle gap, its USB socket at the top. Pin 1 is top left. Count down the left to 20, then up the right from 21 to 40. Each short row of five holes is joined, so a wire in a pin's row reaches that pin.", done: "You can find the rows of pins 1, 2, 3, 5, 31, 32 and 40." },
      { id: "rails", short: "Power rails", say: "Use the long rails on one side only: red is plus, blue is minus. Give each of the motor box's bare leads its own lever connector and a jumper wire: red to the plus rail, black to the minus rail. Then a wire from pin 3, a ground, to the minus rail.", done: "The motor box and the Pico share the minus rail and nothing else. The plus rail never meets the Pico." },
      { id: "left", short: "Left wheel", say: "The first servo is the left wheel. Push a jumper wire into each hole of its plug: red to the plus rail, brown to the minus rail, orange to pin 1. Screw its wheel on, and tape it to the desk's edge with the wheel hanging clear.", done: "Orange is on pin 1, and the wheel touches nothing." },
      { id: "check", short: "Meter check", say: "Before any cells go in, follow each wire on the plus rail with a finger. It meets the motor box's red and the servo's red, and nothing else. If you have a meter, the plus rail to the minus rail must not beep, nor to pins 36, 39 and 40.", done: "Nothing from the plus rail reaches the Pico or the minus rail." },
      { id: "spin", short: "First turn", say: "Put the cells in, each flat end on its spring, and plug the small box's lead into the Pico. Wait half a minute. On your phone open More, Workshop, Drive mode, and tap Start. Put a thumb on the left stick and push up.", done: "The wheel turns while your thumb's on the stick. If not: is the motor box on, and pin 3 on the minus rail?" },
      { id: "still", short: "Standing still", say: "Let go and watch the wheel. If it creeps, tap Menu, Two wheels, Left wheel, then Nudge up or down till it stops. Or gently turn the tiny adjuster in the hole at the servo's far end from the shaft: not a corner screw, and it doesn't go all the way round.", done: "With nothing held, the wheel stands still." },
      { id: "lead", short: "Check it stops", say: "Tape the breadboard down. Keep the stick up and pull the Pico's lead out, with the motor box still on. The wheel must stop. Put the lead back and wait. On the laptop's drive page hold Space and W, and turn its Wi-Fi off. The wheel must stop again.", done: "It stopped both times while you were still pushing. If it didn't, take the cells out and don't go on." },
      { id: "right", short: "Right wheel", say: "Take the cells out of the motor box and pull the Pico's lead, as you do before any wire moves. The second servo is the right wheel: red to the plus rail, brown to the minus rail, orange to pin 2.", done: "Orange is on pin 2, and red meets only the plus rail." },
      { id: "both", short: "Both wheels", say: "Tape them to a box, a wheel over each side: the left one on your left, its front away from you. Power back in, and wait half a minute. Push up, and the tops of both wheels roll away from you. If one doesn't, tap Menu, Two wheels, that wheel, Turn it round.", done: "Up rolls both away. Right rolls the left one away and the right one back. Both stand still when let go." },
      { id: "sweep", short: "Small servo", say: "Take the cells out of the motor box and pull the Pico's lead. The starter kit's servo turns the sensor: red to the plus rail, brown to the minus rail, orange to pin 5. Push a plastic arm onto it and tape it to the desk, standing up.", done: "Orange is on pin 5, and you've picked which side is its front." },
      { id: "sensor", short: "Distance sensor", say: "The sensor's pins need the jumper wires with a socket at one end. VCC goes to pin 40, never the plus rail. Gnd goes to the minus rail, and Trig to pin 31. Leave Echo off for now.", done: "Three wires, each on the name printed beside it." },
      { id: "echo", short: "Echo", say: "Echo is too strong for a Pico, so two resistors share it. Take Echo to an empty short row, and the 1 kilohm from there to a second empty row. From that second row, a wire to pin 32, and the 2 kilohm to the minus rail.", done: "The 1 kilohm is brown, black, red, or brown, black, black, brown. The 2 kilohm is red, black, red, or red, black, black, brown." },
      { id: "look", short: "Look it over", say: "Still no power. This is the one part that can hurt the Pico, so follow each wire: VCC to pin 40 and not the plus rail, Trig to pin 31, Echo to its own row alone. The 1 kilohm joins the two rows, and the 2 kilohm goes from pin 32's row to the minus rail.", done: "All five are right, by the names on the sensor, and no bare legs touch." },
      { id: "aim", short: "Aim the sensor", say: "Cells and lead back in, and wait half a minute. Turn drive mode on and the arm looks from side to side. Turn it off and it stops in its middle. Take the power out again, then fix the sensor on the arm with foam tape, facing the front.", done: "With drive mode off, the sensor faces forwards." },
      { id: "hand", short: "A book in front", say: "Cells and lead back in, wait half a minute, then drive mode on. Push up, and hold a book ten centimetres in front of the sensor. Your hands count as a wall too.", done: "The wheels stop for the book, and start again when it's gone. Pulling back always works." },
      { id: "body", short: "The body", say: "Power out, cells out. Under a tub or thick card, a little behind the middle, tape both servos flat and tie them on, wheels outside. Drill any holes on scrap wood, never towards your hand. Bring the plugs up through one and put each colour back.", done: "Neither servo twists, and every wire is back where it was." },
      { id: "pack", short: "Foot and weight", say: "The front rests on a dome-headed bolt with a nut each side of the floor, set so it's level. Both battery boxes lie low between the wheels and the bolt. The sensor goes at the front, seeing over the rim. An old phone for its eyes goes low, in the middle.", done: "It stands level and doesn't tip when nudged, and no wire can reach a wheel." },
      { id: "floor", short: "On the floor", say: "Check the wires again. Then cells and lead in, on the floor with a clear metre round it, and wait half a minute. Tap Menu, then Slower till the top speed's 20%. Go Faster later, a step at a time. It can't see stairs, curtains or thin legs.", done: "It goes where you push, with a gentle curve at most, and stops by itself before a wall." },
      { id: "three", short: "Three wheels", say: "Take the cells out when you've finished. For later: with a third FS90R and three omni wheels it slides sideways too. Pin 1 is the front left, pin 2 the front right and pin 4 the back. Then tap Menu, Two wheels, Three wheels. It's the same program.", done: "The power's out, and nothing you've built is wasted." },
    ],
  },
  {
    id: "trolley",
    title: "The trolley on a thread",
    names: ["trolley", "trolley board"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: a Pico WH, a breadboard, the starter kit's stepper motor and its driver board, six jumper wires with a socket at one end, a phone charger and a micro-USB lead. Later: two milk lids, a pencil, strong thread, foil, tape and an elastic band.", done: "Those are on the desk, with something small on wheels to carry the phone." },
      { id: "flash", short: "MicroPython", say: "If this Pico is new, put MicroPython on it. Hold BOOTSEL, the only button on it, plug it into the laptop with a USB lead that carries data, let go, and drag the Pico W build of version 1.29.0 onto the drive called RPI-RP2.", done: "The drive went away by itself." },
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, add a robot. Untick its wheels and sweeping sensor, and tick Trolley on a thread. Make its set-up file: the Wi-Fi's name and password, and the server's address at home. Save it there.", done: "The set-up file is on the laptop, and PICO_GADGETS and DRIVE_MODE are both on at the hub." },
      { id: "setup", short: "Run it once", say: "Plug the Pico into the laptop, open the set-up file in Thonny and press Run, once. The Pico restarts, so Thonny says Connection lost in red. That's right. Don't press Stop, which halts it. Close Thonny, then delete the file: it holds the Wi-Fi password.", done: "The file is gone, and a couple of minutes later the Gadgets page says the robot was heard." },
      { id: "power-wires", short: "Motor power", say: "Pull the lead out. Seat the Pico across the breadboard's middle gap. Push the motor's white plug into the driver board. Then two wires: the driver board's plus to pin 40, and its minus to pin 3. Pin 40 is the 5 volts from the lead.", done: "Plus is on pin 40 and not on pin 36, and minus is on pin 3." },
      { id: "coils", short: "Four signals", say: "Four wires from the driver board, in order. IN1 to pin 4, IN2 to pin 5, IN3 to pin 6 and IN4 to pin 7. They sit side by side, next to the minus wire on pin 3.", done: "Pins 3, 4, 5, 6 and 7 each have one wire, in the driver board's own order." },
      { id: "turn", short: "First turn", say: "Put a flag of tape on the motor's shaft. Lead from the charger into the Pico, and wait half a minute. On your phone open More, Workshop, Drive mode, and tap Start. Put a thumb on the left stick and push up.", done: "The flag goes round slowly while you push. If it hums and shakes, two of the four signal wires are swapped." },
      { id: "lead", short: "Check it stops", say: "Do this on the laptop's drive page. Hold Space and W so the flag turns, and turn the laptop's Wi-Fi off while you're still holding them. The flag must stop in under a second.", done: "It stopped while you were still holding the keys. If it didn't, pull the lead out and don't go on." },
      { id: "pads", short: "Two foil pads", say: "Pull the Pico's lead. Tape two strips of foil side by side on the front of a book, a finger's width apart. Tape a wire's bare end under each: one to pin 8, the other to pin 9. That's the motor's end.", done: "The two strips don't touch, and pins 8 and 9 each reach one of them." },
      { id: "far-pads", short: "The far end", say: "Make a second book the same for the far end, with the two long wires. One strip joins pin 8 as well, on another hole of its row, and the other strip goes to pin 10.", done: "Pin 8 reaches one strip on each book, pin 9 the near book and pin 10 the far one." },
      { id: "touch", short: "Try the ends", say: "Lead back in, and wait half a minute. Push up, and lay a piece of foil across the far book's strips. The flag stops, and pulling down turns it back. Then the near book, while you pull down.", done: "Each book stops it. Follow the wires once more: the near book is pin 9 and the far one pin 10." },
      { id: "drum", short: "The drum", say: "Pull the Pico's lead. Make a small hole in the middle of a milk lid and push it onto the motor's shaft, tight. Tape the motor to something heavy, shaft up, with the lid level with the trolley.", done: "Turned gently by hand, the lid grips the shaft and doesn't slip on it." },
      { id: "far-turn", short: "The far turn", say: "At the far end, stand a pencil upright in a tin packed with paper. A second lid with a bigger hole goes over it and spins freely, as high as the first. Stand a book at each end of the track, a little to one side, so the thread can pass it.", done: "The lid spins at a flick, and the tin doesn't slide when you pull at it." },
      { id: "bumpers", short: "Trolley's foil", say: "Wrap a strip of foil across the front of the trolley and another across its back, wide enough to cover both strips on a book. Push it by hand to each book to see that it meets them flat.", done: "At each end the trolley's foil covers both strips at once." },
      { id: "thread", short: "The thread", say: "Put the trolley at the motor's end. Tie thread to the drum, wind a track's length on, then take it to the trolley's back. From its front: an elastic band, thread round the far lid, back to the drum, and tied with two turns wound the other way.", done: "The loop is snug and clear of both books. From now on only the motor moves it: don't push it by hand." },
      { id: "empty", short: "Empty first", say: "With nothing on the trolley, put the lead back in and wait half a minute. Push up. If it tries to go towards the motor, let go and tap Menu, Two wheels, Left wheel, Turn it round. Then drive it to the far end and back.", done: "Up goes away from the motor, and it stops by itself at each end and comes back." },
      { id: "phone", short: "The phone", say: "Stand the old phone on the trolley, low and leaning back, held with a band. On it open the hub's drive camera page, tap Robot, then Get it ready. Then drive. Keep the thread away from feet and dogs, and pull the lead when you've finished.", done: "The drive page shows what the phone sees, and it moves when you push." },
    ],
  },
];

export function guideById(id: string): Guide | null {
  return guides.find((guide) => guide.id === id) ?? null;
}

export function guideNamed(name: string): Guide | null {
  const plain = name.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/ {2,}/g, " ").trim().replace(/^(?:the|my|a|an) /, "");
  return guides.find((guide) => guide.id === plain || guide.names.includes(plain)) ?? null;
}

export function shownFor(guide: Guide, step: GuideStep): Shown | null {
  if (step.board !== undefined) return { kind: "board", name: guide.title, circuit: { ...step.board, code: "" } };
  if (step.show === undefined && guide.circuit !== undefined) return { kind: "board", name: guide.title, circuit: { ...guide.circuit, code: "" } };
  const name = step.show ?? guide.starter;
  if (name === null) return null;
  const drawn = diagrams[name];
  if (drawn !== undefined) return { kind: "diagram", name: drawn.name, circuit: drawn.circuit };
  const starter = starters.find((one) => one.id === name);
  return starter === undefined ? null : { kind: "board", name: starter.name, circuit: { ...starter.circuit, code: "" } };
}

const partNames: Readonly<Partial<Record<Part["kind"], string>>> = { reed: "the contact", beam: "the beam", strip: "the strip", supply: "the supply" };

export function circuitOf(guide: Guide): Circuit | null {
  return guide.circuit ?? starters.find((one) => one.id === guide.starter)?.circuit ?? null;
}

function probes(circuit: Circuit): Hole[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  return pico === undefined ? [] : [pico.at[35] as Hole, pico.at[37] as Hole];
}

function powerStepsOf(guide: Guide): PowerSteps {
  return guide.starter === null ? (powerSteps[guide.id] ?? noPowerSteps) : noPowerSteps;
}

export function shapeOf(guide: Guide, step: GuideStep): StepShape {
  if (step.kind !== undefined) return { kind: step.kind, need: step.need ?? null, mark: step.mark ?? null };
  const circuit = step.show === undefined ? circuitOf(guide) : null;
  const wire = circuit?.wires.find((one) => one.id === step.wire);
  if (wire !== undefined) return { kind: "wire", need: needOfWire(wire), mark: markOfWire(wire) };
  const part = circuit?.parts.find((one) => one.id === step.part);
  if (part !== undefined) return { kind: "part", need: needOf(part), mark: markOfPart(part) };
  if (step.id === "check") return { kind: "check", need: needMeter, mark: circuit === null ? null : { holes: probes(circuit), wire: null, part: null } };
  return { kind: step.id === "look" ? "look" : powerStepsOf(guide).in.includes(step.id) ? "power" : "words", need: null, mark: null };
}

export function markOfWire(wire: Wire): StepMark {
  return { holes: [wire.from, wire.to], wire: { from: wire.from, to: wire.to, colour: wire.colour }, part: null };
}

export function markOfPart(part: Part): StepMark {
  return { holes: [...part.at], wire: null, part: part.id };
}

function needsFirst(guide: Guide, step: GuideStep): string[] {
  const circuit = step.show === undefined ? circuitOf(guide) : null;
  const wire = circuit?.wires.find((one) => one.id === step.wire);
  if (circuit === null || wire === undefined) return [];
  const strips = [stripOf(wire.from), stripOf(wire.to)].filter((strip) => !/^[tb][pn]$/.test(strip));
  return circuit.parts.filter((part) => part.at.some((hole) => strips.includes(stripOf(hole)))).map((part) => part.id);
}

export type PutOff = { kind: "put off"; guide: Guide } | { kind: "no"; why: "first" | "last" | "cant" };

function isPower(guide: Guide, index: number): boolean {
  const step = guide.steps[index];
  return step !== undefined && shapeOf(guide, step).kind === "power";
}

export function firstPower(guide: Guide): number {
  return guide.steps.findIndex((_, index) => isPower(guide, index));
}

export function nextPower(guide: Guide, index: number): number {
  return guide.steps.findIndex((_, at) => at > index && isPower(guide, at));
}

export function poweredBy(guide: Guide, index: number): number {
  const { out } = powerStepsOf(guide);
  for (let at = Math.min(index, guide.steps.length - 1); at >= 0; at -= 1) {
    if (isPower(guide, at)) return at;
    if (out.includes((guide.steps[at] as GuideStep).id)) return -1;
  }
  return -1;
}

export function powerOut(guide: Guide, from: number, to: number): string {
  const power = poweredBy(guide, from);
  if (power < 0 || powerStepsOf(guide).on.includes(guide.steps[to]?.id ?? "")) return "";
  return from === power ? powerOutIfIn : powerOutFirst;
}

export function heldBetween(guide: Guide, from: number, to: number): boolean {
  if (poweredBy(guide, from) >= 0) return true;
  for (let at = from + 1; at <= to; at += 1) if (isPower(guide, at)) return true;
  return false;
}

export function checkSkipped(guide: Guide, from: number, to: number): number | null {
  for (let at = from + 1; at < to; at += 1) if (["check", "look"].includes(shapeOf(guide, guide.steps[at] as GuideStep).kind) && nextPower(guide, at) >= 0) return at;
  return null;
}

export function putOff(guide: Guide, index: number): PutOff {
  const placing = (step: GuideStep | undefined): boolean => step !== undefined && ["part", "wire", "solder"].includes(shapeOf(guide, step).kind);
  const step = guide.steps[index];
  if (step === undefined || !placing(step)) return { kind: "no", why: "cant" };
  let end = index + 1;
  while (placing(guide.steps[end])) end += 1;
  const rest = guide.steps.slice(index + 1, end);
  if (rest.length === 0) return { kind: "no", why: "last" };
  const hangsOff = (one: GuideStep, part: string | undefined): boolean => part !== undefined && needsFirst(guide, one).includes(part);
  const chosen = rest.findIndex((one, at) => !hangsOff(one, step.part) && !rest.slice(0, at).some((before) => hangsOff(one, before.part)));
  if (chosen < 0) return { kind: "no", why: "first" };
  const others = rest.filter((_, at) => at !== chosen);
  const first = others.findIndex((one) => hangsOff(one, step.part));
  const back = first < 0 ? others.length : first;
  return { kind: "put off", guide: { ...guide, steps: [...guide.steps.slice(0, index), rest[chosen] as GuideStep, ...others.slice(0, back), step, ...others.slice(back), ...guide.steps.slice(end)] } };
}

export function drawnNames(circuit: Circuit): Readonly<Record<string, string>> {
  return Object.values(diagrams).find((one) => one.circuit === circuit)?.called ?? {};
}

export function endName(circuit: Circuit, hole: Hole): string {
  const strip = stripOf(hole);
  if (strip === "tp" || strip === "bp") return "the plus rail";
  if (strip === "tn" || strip === "bn") return "the minus rail";
  for (const part of circuit.parts) {
    const leg = part.at.findIndex((at) => stripOf(at) === strip);
    if (leg < 0) continue;
    if (part.kind !== "pico") return drawnNames(circuit)[part.id] ?? partNames[part.kind] ?? calledIn(circuit, part);
    const pin = picoPins[leg];
    if (pin === undefined) continue;
    return pin.role === "gnd" ? "ground" : pin.gpio !== null ? `pin ${pin.gpio}` : pin.name === "3V3(OUT)" ? "3V3" : pin.name;
  }
  return hole;
}

export function wireLabel(circuit: Circuit, wire: Wire): string {
  const from = endName(circuit, wire.from);
  const to = endName(circuit, wire.to);
  return from === to ? `the one at ${wire.from}` : `the one from ${from} to ${to}`;
}

export function wireLabels(circuit: Circuit, wires: readonly Wire[]): string[] {
  const labels = wires.map((wire) => wireLabel(circuit, wire));
  return labels.map((label, index) => (labels.indexOf(label) === labels.lastIndexOf(label) ? label : `the one from ${(wires[index] as Wire).from} to ${(wires[index] as Wire).to}`));
}

export function wiresOf(circuit: Circuit, colour: WireColour): Wire[] {
  return circuit.wires.filter((wire) => wire.colour === colour);
}
