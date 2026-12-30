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
export const wordsAlone = "words";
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
const boardPower: PowerSteps = { in: ["run"], out: [], on: ["flash", "thonny", "add", "open", "setup", "again", "heard", "try"] };
export const powerSteps: Readonly<Record<string, PowerSteps>> = {
  room: boardPower,
  "filament-box": boardPower,
  door: boardPower,
  window: boardPower,
  doorway: { in: ["run"], out: [], on: ["flash", "thonny", "files", "copy", "settings", "try", "address", "swap", "swap-kit"] },
  "room-box": { ...boardPower, on: [...boardPower.on, "heat"] },
  strips: { in: ["flash", "limit"], out: [], on: ["wifi", "hub", "try"] },
  "door-opener": { in: ["mains", "supply", "both-in"], out: ["relay"], on: ["force", "hold", "shelly-wifi", "relay-setup", "test-power", "test-stop", "test-own", "door-on", "test-refused", "test-mid", "test-board", "test-wire", "test-held", "test-quiet", "test-dark", "test-shut", "ready"] },
  "shortcut-pad": { in: ["flash", "open", "buzz", "power"], out: ["unplug", "transistor"], on: ["file", "thonny", "setup", "again", "heard", "try", "turn"] },
  controller: { in: ["flash", "open", "heard", "power"], out: ["unplug"], on: ["file", "thonny", "add", "make", "open", "setup", "try", "menu", "sleep"] },
  robot: { in: ["flash", "open", "spin", "both", "aim", "hand", "floor"], out: ["board", "right", "sweep", "body", "three"], on: ["file", "thonny", "add", "open", "setup", "again", "heard", "still", "lead"] },
  trolley: { in: ["flash", "open", "turn", "touch", "empty"], out: ["board", "pads", "drum"], on: ["file", "thonny", "add", "open", "setup", "again", "heard", "lead", "phone"] },
  "clip-on": { in: ["reader", "flash", "open", "screen-on", "first-power"], out: ["reader-out", "screen", "signal", "case"], on: ["file", "thonny", "add", "open", "setup", "again", "heard", "controller", "buttons", "lets-go"] },
  rover: { in: ["aim", "air", "floor"], out: ["cells", "top", "sides"], on: ["stop"] },
};
const noPowerSteps: PowerSteps = { in: ["run"], out: [], on: [] };

const layBoard = "Lay the breadboard with column 1 on your left and row a nearest you.";
const seated = "All forty pins are in and none is bent under. Two rows of holes show on each side of it: a and b, i and j.";
const beepFirst = "Before any power, set the meter to beep, and touch its probes together to hear it.";
const contactSay = "Set the meter to beep and touch a probe to each of the contact's two leads, its magnet beside it and then away. Give soft bare ends a lever connector and a jumper wire each. Then the leads go in a30 and a31, either way round: a switch has no plus.";
const contactDone = "It beeps with the magnet beside the switch and not with it away, and columns 30 and 31 each have a lead.";
const contactCheck = "Before any power, with the meter still set to beep: 3V3 to ground, the fifth and third pins from the USB on the far side, must not beep. GP14 to the ground beside it, the nineteenth and eighteenth on your side, should beep only with the magnet near.";
const contactChecked = "No beep from 3V3 to ground. GP14 to ground beeps with the magnet near and stops with it away.";
const airOnLead = "On a plug-in lead there's no 3Vo: red goes in a34, black in a32, yellow in a31 and blue in a30.";

type PicoBoard = { drive: string; file: string; shell: string; other: string; otherFor: string };
const picoWH: PicoBoard = { drive: "RPI-RP2", file: "RPI_PICO_W", shell: "Raspberry Pi Pico W", other: "RPI_PICO2_W", otherFor: "a Pico 2 W" };
const pico2W: PicoBoard = { drive: "RP2350", file: "RPI_PICO2_W", shell: "Raspberry Pi Pico 2 W", other: "RPI_PICO_W", otherFor: "a Pico WH" };

const flashSteps = (pico: PicoBoard, first: string): GuideStep[] => [
  { id: "flash", short: "BOOTSEL", say: `${first} Hold BOOTSEL, the only button on it, while you plug it into the laptop with a USB lead that carries data. Then let go.`, done: `A drive called ${pico.drive} is on the laptop.` },
  { id: "file", short: "The right file", say: `On micropython.org/download/${pico.file} get ${pico.file}-20260824-v1.29.0.uf2. One starting ${pico.other} is for ${pico.otherFor}: this one ignores it without a word, and the drive comes back. Drag the right one onto the drive.`, done: "The drive went away, and it stays away." },
  { id: "thonny", short: "Thonny", say: "Open Thonny, from thonny.org. In its Run menu choose Configure interpreter, pick MicroPython (Raspberry Pi Pico), leave the port on Try to detect port automatically and press OK. Then press Stop, the red stop sign.", done: `The bottom of Thonny says MicroPython and ${pico.shell}, then three arrows.` },
];

const makeStep: GuideStep = { id: "make", short: "The set-up file", say: "If that box says One step on the server is missing, run the command it shows, on the server, then tap Look again. Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py.", done: "The laptop's Downloads has gadget-setup.py in it." };
const openStep = (first: string): GuideStep => ({ id: "open", short: "Open the file", say: `${first} In Thonny's File menu choose Open, then This computer if it asks, and open gadget-setup.py from Downloads. Don't run it yet.`, done: "The file is open, and its first line is import machine." });
const setupStep: GuideStep = { id: "setup", short: "Stop then Run", say: "Press Stop, the red stop sign, on a new Pico too: it stops any old program. When three arrows show at the bottom, press Run straight away, the green button with the white arrow, once. An old program soon starts itself again.", done: "It says wrote a few times, then Set up. Restarting. No wrote? Pull the lead out and in, press Stop in the first few seconds, then Run." };
const redWords = "Red words come next: PROBLEM IN THONNY'S BACK-END, with EOF in them. That's normal: the Pico restarted and Thonny lost it.";
const againStep: GuideStep = { id: "again", short: "Lead out and in", say: `${redWords} Close Thonny. Then pull the Pico's lead out, wait a moment and plug it back in, which starts the new program.`, done: "The lead is back in, and Thonny is shut." };
const heardStep: GuideStep = { id: "heard", short: "The hub hears it", say: "Delete gadget-setup.py from the laptop: it holds the Wi-Fi password. Then give the Pico two or three minutes. It joins the Wi-Fi, fetches the rest of its program and restarts, all by itself.", done: "The file is gone, and the Gadgets page says On under its name. If it says Update ready, tap Update now." };

const boardSteps = {
  kit: (parts: string, done: string): GuideStep => ({ id: "kit", short: "The kit", say: `Lay out a Pico W or 2 W with its pins fitted, a full-size breadboard, ${parts}, jumper wires with a pin at each end, a meter and a USB lead that carries data. No power yet.`, done: `The breadboard's numbers run past 60, ${done}, and the USB lead is in nothing.` }),
  board: (): GuideStep => ({ id: "breadboard", short: "The breadboard", say: `${layBoard} Each short column of five holes is joined inside: a to e on your side, f to j on the far side. Nothing crosses the middle gap.`, done: "Your finger is on b7: row b, the second up from your side, and column 7, the seventh from the left." }),
  pico: (): GuideStep => ({ id: "pico", short: "Seat the Pico", say: "Seat the Pico across the middle gap at the left end: pin 1 in c1, its USB socket pointing off the end. Press both ends down evenly. A wire in the same short column as a pin reaches it, so b7 reaches the seventh pin, counted from the USB end.", done: seated, part: "pico1" }),
  rails: (): GuideStep[] => [
    { id: "power", short: "Red: power", say: "Red wire from j5, the Pico's 3V3 pin, to bp5: the top plus rail, the long red line on the far side, by column 5. Any hole on it does. If the rails' printed lines have a gap half way, join each rail's two halves with a short wire.", done: "Red is at the fifth pin from the USB on the far side, and on the red line. The first two pins are 5 volts, and nothing is on those.", wire: "w1" },
    { id: "ground", short: "Black: ground", say: "Black wire from j3, a ground pin, to bn3: the top minus rail, the blue or black line beside the red one.", done: "Black is at the third pin from the USB on the far side, two along from red, and on the minus line.", wire: "w2" },
  ],
  motion: (): GuideStep[] => [
    { id: "motion", short: "Motion sensor", say: "Now the motion sensor. Check the names on yours first: the order differs between makers. No names? Look its picture up: backwards can kill it. It goes in a48 back to a46, its plus pin in column 48, so turn it round if plus is at the other end.", done: "By the names on yours, its plus, VCC or U is in column 48 and its minus or GND in column 46.", part: "pir1" },
    { id: "motion-power", short: "Red: motion", say: "Red wire from e48, the motion sensor's plus, to bp48 on the plus rail.", done: "Red is in line with the pin marked plus, VCC or U, and ends on the red line.", wire: "w11" },
    { id: "motion-ground", short: "Black: motion", say: "Black wire from e46, the motion sensor's minus, to bn46 on the minus rail.", done: "Black is in line with the pin marked minus or GND, two along from red, and ends on the minus line.", wire: "w12" },
    { id: "motion-out", short: "Green: motion", say: "Green wire from b20, which is GP15, to d47, the motion sensor's middle pin.", done: "Green is at the twentieth pin from the USB on your side, the last one, and in line with the sensor's middle pin.", wire: "w13" },
  ],
  check: (say: string, done: string): GuideStep => ({ id: "check", short: "Meter check", say, done }),
  look: (): GuideStep => ({ id: "look", short: "Look it over", say: lookSay, done: lookDone }),
  server: (lesson: number): GuideStep => ({ id: "server", short: "On the server", say: `On the server, PICO_GADGETS and SENSORS each need to be on in the hub's settings, and the hub started again. They may be on already, so look at the Gadgets page first. If not, lesson ${lesson}'s build guide has the line.`, done: "The Gadgets page has a plus beside Your gadgets." }),
  start: (): GuideStep[] => [
    { id: "run", short: "Plug it in", say: "Now the power. Plug the USB lead into the Pico and the laptop. If anything gets hot or smells, pull it straight out and go back to the meter check.", done: "Everything on the breadboard is cool to a fingertip, and nothing smells." },
    { id: "flash", short: "MicroPython", say: "If this Pico is new: pull the lead, hold BOOTSEL, its only button, put the lead back in, let go. From micropython.org/download get RPI_PICO_W-20260824-v1.29.0.uf2 if the drive's called RPI-RP2, RPI_PICO2_W-20260824-v1.29.0.uf2 if it's RP2350. Drag it on.", done: "The drive went away and stays away, or this Pico had MicroPython already. If it comes back, it ignored the other Pico's file without a word." },
    { id: "thonny", short: "Thonny", say: "Open Thonny, from thonny.org. In its Run menu choose Configure interpreter, pick MicroPython (Raspberry Pi Pico), leave the port on Try to detect port automatically and press OK. Then press Stop, the red stop sign.", done: "The bottom of Thonny says MicroPython and Raspberry Pi Pico W, or Pico 2 W, then three arrows. No W: the wrong file went on." },
  ],
  add: (kind: string): GuideStep[] => [
    { id: "add", short: "Gadgets page", say: `In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget), pick ${kind} and tap Add it. Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py.`, done: "The laptop's Downloads has gadget-setup.py in it." },
    openStep("The Pico's lead is still in."),
    setupStep,
    againStep,
    heardStep,
  ],
  works: (then: string, done: string): GuideStep => ({ id: "try", short: "Try it", say: `On your phone open House, Sensors. ${then}`, done }),
};

export const guides: readonly Guide[] = [
  {
    id: "room",
    title: "The room board",
    names: ["room board", "room sensor", "room sensor board", "room sensors"],
    starter: "room-board",
    steps: [
      boardSteps.kit("an SHT40, a BH1750 and a small motion sensor, each with pins or a plug-in lead", "each sensor has pins or a lead"),
      boardSteps.board(),
      boardSteps.pico(),
      ...boardSteps.rails(),
      { id: "air", short: "Air sensor", say: `The temperature sensor, the SHT40, goes in a34 back to a30, VIN in column 34, so it hangs off the edge of the board. ${airOnLead}`, done: "VIN is printed beside column 34 and SDA beside column 30. On a lead, a33 is empty.", part: "sht1" },
      { id: "air-power", short: "Red: air", say: "Red wire from e34, the sensor's VIN, to bp34 on the plus rail.", done: "Red is in line with VIN, or the lead's own red, and ends on the red line.", wire: "w3" },
      { id: "air-ground", short: "Black: air", say: "Black wire from e32, the sensor's ground, to bn32 on the minus rail.", done: "Black is in line with GND, two along from red with nothing between them, and ends on the minus line.", wire: "w4" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b31, the sensor's SCL. Yellow is the clock.", done: "Yellow is at the seventh pin from the USB on your side, and in line with SCL.", wire: "w5" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to b30, the sensor's SDA. Blue is the data.", done: "Blue is at the sixth pin from the USB on your side, beside yellow, and in line with SDA.", wire: "w6" },
      { id: "light", short: "Light sensor", say: "The light sensor, the BH1750, goes in a42 back to a37, VIN in column 42. On a plug-in lead, red goes in a42, black in a40, yellow in a39 and blue in a38. Leave its ADDR pin alone.", done: "VIN is printed beside column 42 and ADDR beside column 37. On a lead, a41 and a37 are empty.", part: "lux1" },
      { id: "light-power", short: "Red: light", say: "Red wire from e42, the light sensor's VIN, to bp42 on the plus rail.", done: "Red is in line with the light sensor's VIN, or its lead's red, and ends on the red line.", wire: "w7" },
      { id: "light-ground", short: "Black: light", say: "Black wire from e40, its ground, to bn40 on the minus rail.", done: "Black is in line with the light sensor's GND, two along from red, and ends on the minus line.", wire: "w8" },
      { id: "light-clock", short: "Yellow: light", say: "A second yellow wire carries the clock on: from c31 to c39, SCL to SCL.", done: "Column 31 has two yellow wires now, and the new one's other end is in line with the light sensor's SCL.", wire: "w9" },
      { id: "light-data", short: "Blue: light", say: "A second blue wire carries the data on: from c30 to c38, SDA to SDA.", done: "Column 30 has two blue wires now, and the new one's other end is in line with the light sensor's SDA.", wire: "w10" },
      ...boardSteps.motion(),
      boardSteps.check(`${beepFirst} 3V3 to ground, the fifth and third pins from the USB on the far side, must not beep. GP4, the sixth on your side, should beep to both SDAs, and GP5, the seventh, to both SCLs.`, "Four beeps: two for SDA and two for SCL. None from 3V3 to ground, and none from GP4 to GP5."),
      boardSteps.look(),
      boardSteps.server(14),
      ...boardSteps.start(),
      ...boardSteps.add("Room box"),
      boardSteps.works("Hold a hand over the light sensor, and wave at the motion sensor, which takes a minute to settle.", "The room box shows degrees, humidity and lux. The lux drops under your hand, and a wave brings up movement now."),
      { id: "place", short: "Where it goes", say: "Pull the lead from the laptop and feed the board from a USB charger, on a shelf with the motion sensor's dome facing the room. The Pico runs warm, so a temperature sensor on a lead hangs a hand's width from it, and never above it.", done: "New readings keep arriving on your phone with the laptop shut." },
    ],
  },
  {
    id: "filament-box",
    title: "The filament box board",
    names: ["filament box board", "filament box sensor", "filament board", "filament sensor", "filament box"],
    starter: "filament-box-board",
    steps: [
      boardSteps.kit("an SHT40 temperature sensor with its pins soldered on or on a plug-in lead", "the sensor has pins or a lead"),
      boardSteps.board(),
      boardSteps.pico(),
      { id: "air", short: "Air sensor", say: `The temperature sensor, the SHT40, goes in a34 back to a30, VIN in column 34, so it hangs off the edge of the board. ${airOnLead}`, done: "VIN is printed beside column 34 and SDA beside column 30. On a lead, a33 is empty.", part: "sht1" },
      { id: "power", short: "Red: power", say: "Red wire from j5, the Pico's 3V3 pin, to e34, the sensor's VIN.", done: "Red is at the fifth pin from the USB on the far side, not the first two, which are 5 volts, and in line with VIN.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b3, a ground pin, to d32, the sensor's ground.", done: "Black is at the third pin from the USB on your side, and in line with GND, two along from red.", wire: "w2" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b31, the sensor's SCL.", done: "Yellow is at the seventh pin from the USB on your side, and in line with SCL.", wire: "w3" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to e30, the sensor's SDA.", done: "Blue is at the sixth pin from the USB on your side, beside yellow, and in line with SDA.", wire: "w4" },
      boardSteps.check(`${beepFirst} 3V3 to ground, the fifth and third pins from the USB on the far side, must not beep. GP4, the sixth on your side, should beep to SDA, and GP5, the seventh, to SCL.`, "Two beeps: one for SDA and one for SCL. None from 3V3 to ground, and none from GP4 to GP5."),
      boardSteps.look(),
      boardSteps.server(15),
      ...boardSteps.start(),
      ...boardSteps.add("Filament box"),
      boardSteps.works("The board sends once a minute, so cup your hand round the sensor for two whole minutes.", "The filament box shows degrees and humidity, and the degrees climb while your hand's there, or a minute after."),
      { id: "place", short: "Where it goes", say: "Pull the lead. The sensor goes inside the box on four thin wires through the lid's seal, the same colours to the same names. Keep the Pico outside the box. It runs warm, and warmth inside would make the humidity read low. Then feed the Pico from a USB charger.", done: "Only the sensor is in with the filament, and your phone has a new reading a minute after the power's back." },
    ],
  },
  {
    id: "door",
    title: "The door board",
    names: ["door board", "door sensor", "door sensor board"],
    starter: "door-board",
    steps: [
      boardSteps.kit("the door contact with its magnet and two lever connectors", "the contact's switch has two leads and its magnet none"),
      boardSteps.board(),
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: contactSay, done: contactDone, part: "reed1" },
      { id: "signal", short: "Yellow: signal", say: "Yellow wire from b19, which is GP14, to b30, the contact's first lead.", done: "Yellow is at the nineteenth pin from the USB on your side, the last but one, and in line with one of the contact's leads.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b18, the ground pin beside it, to b31, the other lead.", done: "Black is at the eighteenth pin from the USB on your side, next to yellow, and in line with the contact's other lead.", wire: "w2" },
      boardSteps.check(contactCheck, contactChecked),
      boardSteps.look(),
      boardSteps.server(16),
      ...boardSteps.start(),
      ...boardSteps.add("Door board"),
      boardSteps.works("Bring the magnet to the switch, then take it away.", "The door board says Shut with the magnet near, and Open as soon as it's taken away."),
      { id: "fix", short: "Fix it up", say: "Pull the lead from the laptop and feed the board from a USB charger by the door. Fix the switch to the frame and the magnet to the door, lined up and nearly touching when shut. A broken wire reads open, never shut.", done: "Your phone says Shut with the door shut, and Open with it a hand's width ajar." },
    ],
  },
  {
    id: "window",
    title: "The window board",
    names: ["window board", "window sensor", "window sensor board"],
    starter: "window-board",
    steps: [
      boardSteps.kit("the window contact with its magnet and two lever connectors", "the contact's switch has two leads and its magnet none"),
      boardSteps.board(),
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: contactSay, done: contactDone, part: "reed1" },
      { id: "signal", short: "Green: signal", say: "Green wire from b19, which is GP14, to b30, the contact's first lead.", done: "Green is at the nineteenth pin from the USB on your side, the last but one, and in line with one of the contact's leads.", wire: "w1" },
      { id: "ground", short: "Black: ground", say: "Black wire from b18, the ground pin beside it, to b31, the other lead.", done: "Black is at the eighteenth pin from the USB on your side, next to green, and in line with the contact's other lead.", wire: "w2" },
      boardSteps.check(contactCheck, contactChecked),
      boardSteps.look(),
      boardSteps.server(17),
      ...boardSteps.start(),
      ...boardSteps.add("Window board"),
      boardSteps.works("Bring the magnet to the switch, then take it away.", "The window board says Shut with the magnet near, and Open as soon as it's taken away."),
      { id: "fix", short: "Fix it up", say: "Pull the lead from the laptop and feed the board from a USB charger by the window. Fix the switch to the frame and the magnet to the part that opens, lined up and nearly touching when shut. A broken wire reads open, never shut.", done: "Your phone says Shut with the window shut, and Open with it a hand's width ajar." },
    ],
  },
  {
    id: "doorway",
    title: "The doorway board",
    names: ["doorway board", "doorway sensor", "doorway sensor board", "door beam", "beam board"],
    starter: "doorway-board",
    steps: [
      boardSteps.kit("the small beam pair, the door contact with its magnet, seven lever connectors", "one eye of the beam pair has two leads and the other three"),
      boardSteps.board(),
      boardSteps.pico(),
      { id: "contact", short: "Contact", say: contactSay, done: contactDone, part: "reed1" },
      { id: "contact-signal", short: "Yellow: contact", say: "Yellow wire from b19, which is GP14, to b30, the contact's first lead.", done: "Yellow is at the nineteenth pin from the USB on your side, the last but one, and in line with one of the contact's leads.", wire: "w1" },
      { id: "contact-ground", short: "Black: contact", say: "Black wire from b18, a ground pin, to b31, the contact's other lead. Shut closes GP14 to ground, so a cut wire reads not shut.", done: "Black is at the eighteenth pin from the USB on your side, next to yellow, and in line with the contact's other lead.", wire: "w2" },
      { id: "beam", short: "Beam pair", say: "The beam pair has five leads, in a36 to a40: the sender's red and black, then the receiver's red, white and black. The sender is the eye with two leads. On some the white one is yellow. Give soft bare ends a lever connector and a jumper wire each.", done: "One eye's two leads are in a36 and a37 and the other's three in a38 to a40, each red first and black last.", part: "beam1" },
      { id: "sender", short: "Orange: sender", say: "Orange wire from j20, which is GP16, to e36, the sender's red lead. The Pico feeds the sender itself so it can darken it.", done: "Orange is at the twentieth pin from the USB on the far side, the last one, and in line with the two-lead eye's red.", wire: "w3" },
      { id: "sender-ground", short: "Purple: sender", say: "Purple wire from j18, a ground pin, to e37, the sender's black lead.", done: "Purple is at the eighteenth pin from the USB on the far side, two along from orange, and in line with that eye's black.", wire: "w4" },
      { id: "receiver-power", short: "Red: receiver", say: "Red wire from j5, the Pico's 3V3 pin, to e38, the receiver's red lead.", done: "Red is at the fifth pin from the USB on the far side, not the first two, which are 5 volts, and in line with the three-lead eye's red.", wire: "w5" },
      { id: "receiver-signal", short: "White: answer", say: "White wire from j19, which is GP17, to e39, the receiver's white lead. That is its answer.", done: "White is at the nineteenth pin from the USB on the far side, between orange and purple, and in line with the white or yellow lead.", wire: "w6" },
      { id: "receiver-ground", short: "Green: receiver", say: "Green wire from j13, a ground pin, to e40, the receiver's black lead.", done: "Green is at the thirteenth pin from the USB on the far side, and in line with the last lead, a black one.", wire: "w7" },
      boardSteps.check(contactCheck, contactChecked),
      boardSteps.look(),
      ...boardSteps.start(),
      { id: "files", short: "Its files", say: "This board is set up by hand, not on the Gadgets page. In the laptop's browser, the hub's address followed by /circuits/boards/ and a name gives each file. Save gadget_link.py, doorway.py and secrets.example.py.", done: "One folder on the laptop has all three files in it." },
      { id: "copy", short: "Onto the Pico", say: "In Thonny, open gadget_link.py and save it onto the Pico under its own name: File, Save as, Raspberry Pi Pico. Then open doorway.py and save it there as main.py. If this Pico's been a gadget, press Stop right before each save: its old program soon restarts.", done: "View, Files lists gadget_link.py and main.py under the Pico." },
      { id: "settings", short: "Wi-Fi settings", say: "Open secrets.example.py, put in your Wi-Fi's name and password, and save it onto the Pico as secrets.py, after Stop if this Pico's been a gadget. Every other line can stay as it is. Then close it without saving it on the laptop.", done: "The Pico's list has gadget_link.py, main.py and secrets.py, and the laptop has no secrets.py." },
      { id: "try", short: "Try it", say: "Stand the two eyes a hand's length apart, facing each other, out of the sun. With main.py open in Thonny, press Stop, then Run.", done: "The shell says joined Wi-Fi, then answering on port 80, then beam proven." },
      { id: "address", short: "Ask it", say: "On the router, give the board a fixed address and write it down: the door opener's walk-through asks for it. In the laptop's browser open that address followed by /doorway, with the magnet beside the switch. Then put a hand in the beam and open it again.", done: "The first time it says clear true and shut true. With your hand in the beam it says clear false." },
      { id: "swap", short: "The door's pair", say: "The small beam pair is for the bench: its sellers give it half a metre, and a doorway is about 76 centimetres. At the door a 12 volt pair rated for 5 metres takes its place. The program stays the same.", done: "An emitter and an NPN receiver are on the desk, both labelled 10 to 30 volts, the receiver with both NO and NC." },
      { id: "swap-kit", short: "The rest of it", say: "Lay out the rest: a PN2222A transistor, two 1 kilohm resistors, one 10 kilohm, two lever connectors that take three wires each, and the plug-in 12 volt supply that feeds the door's two relays.", done: "1 kilohm is brown, black, red and 10 kilohm is brown, black, orange. The transistor says PN2222, not P2N2222." },
      { id: "swap-out", short: "Small pair out", say: "Pull the board's USB lead and the 12 volt plug first. The small pair comes out with its five wires: orange, purple, red, white and green. The contact and its two wires stay.", done: "Both plugs are out, and only yellow and black are left on the breadboard." },
      { id: "swap-emitter", short: "Emitter", say: "Still unplugged. A PN2222A's legs go in a36 to a38, flat face towards you: emitter, base, collector. Purple from j18 to e36. Orange from j20 to e41, then 1 kilohm from d41 to d37: GP16 to the base. The 12 volt emitter's blue lead goes to the collector, e38.", done: "Flat face towards you, purple is at the left leg, blue at the right, and only the resistor reaches the middle one.", show: wordsAlone },
      { id: "swap-supply", short: "12 volts", say: "Still unplugged. The supply's plus and both brown leads share one lever connector, and none of them goes in the breadboard. The supply's ground joins a Pico ground pin: its minus, the receiver's blue lead and a wire to j13 share the other.", done: "A tug frees none of the six, and no brown lead or plus wire is in the breadboard.", show: wordsAlone },
      { id: "swap-check", short: "Receiver first", say: "Still unplugged. The receiver's output, black on most, goes in e45: output through 10 kilohms to 3V3 and nowhere else. So 10 kilohms from d45 to d49, and red from j5 to e49. Its other output, NO or NC, is taped up.", done: "The output shares its column with one resistor leg and nothing else. The nineteenth pin from the USB on the far side is empty.", show: wordsAlone },
      { id: "swap-beep", short: "Beep check", say: "Still unplugged, the meter set to beep. The plus connector must not beep to the minus one, nor to the Pico's 3V3, GP16, GP17 or VBUS: the fifth, twentieth, nineteenth and first pins from the USB on the far side. One short chirp is a capacitor filling.", done: "Silent all five times, past one short chirp.", show: wordsAlone },
      { id: "swap-measure", short: "Meter first", say: "Only if all five were silent, plug both in. Meter on DC volts, black probe on the minus connector, red on the output's resistor leg: near 3.3 volts clear, under 0.6 broken. The other way round, pull both plugs and try its other output. Above 3.3, stop there.", done: "Low when broken, let go when clear but for a dip each second as the Pico blinks the beam, and never above 3.3 volts.", show: wordsAlone },
      { id: "swap-receiver", short: "Receiver", say: "Only if that was right: pull both plugs, take out the 10 kilohms and the red wire, and run the output through 1 kilohm to GP17: 1 kilohm from d45 to d49, white from e49 to j19. Plus 12 volts never touches a Pico pin. Then plug both in.", done: "The board's address followed by /doorway says clear true, and clear false with a cushion in the beam.", show: wordsAlone },
      { id: "mount", short: "Mount it", say: "Pull both plugs. Mount the emitter and receiver facing each other across the doorway at dog height, on the frame, the receiver out of the sun, and the contact where the door meets the frame. Then plug both in.", done: "At its address, clear is true empty and false with a cushion in the beam, and shut is true only with the door shut.", show: wordsAlone },
      { id: "hand", short: "Hand test", say: "The test by hand comes before the dogs do. It is the last part of the door opener walk-through: say walk me through the door opener when you're ready.", done: "The door opener's steps are on the wall, and the dogs are kept away until every test has passed.", show: wordsAlone },
    ],
  },
  {
    id: "room-box",
    title: "The room box",
    names: ["room box", "room box sensors", "room gadget"],
    starter: "room-box-board",
    steps: [
      boardSteps.kit("a BME280 and its lead, a VEML7700 with pins or a lead, a small motion sensor", "each sensor has pins or a lead"),
      boardSteps.board(),
      boardSteps.pico(),
      ...boardSteps.rails(),
      { id: "air", short: "Air sensor", say: "The BME280's six wires go in a30 to a35, VCC in column 30, then GND, SDA, SCL, ADDR and CS. Follow each wire from the name on the board, not its colour. If they end in sockets, push a jumper wire into each. It stays on its lead, a hand's width from the Pico.", done: "Traced back to the board, the wire in a30 comes from VCC, a31 from GND, a32 from SDA and a33 from SCL.", part: "bme1" },
      { id: "air-power", short: "Red: air", say: "Red wire from e30, the sensor's VCC, to bp30 on the plus rail.", done: "Red is in line with the wire from VCC, and ends on the red line.", wire: "w3" },
      { id: "air-ground", short: "Black: air", say: "Black wire from e31, the sensor's ground, to bn31 on the minus rail.", done: "Black is in line with the wire from GND, next to red, and ends on the minus line.", wire: "w4" },
      { id: "data", short: "Blue: data", say: "Blue wire from b6, which is GP4, to b32, the sensor's SDA. Blue is the data.", done: "Blue is at the sixth pin from the USB on your side, and in line with the wire from SDA.", wire: "w5" },
      { id: "clock", short: "Yellow: clock", say: "Yellow wire from b7, which is GP5, to b33, the sensor's SCL. Yellow is the clock.", done: "Yellow is at the seventh pin from the USB on your side, beside blue, and in line with the wire from SCL.", wire: "w6" },
      { id: "light", short: "Light sensor", say: "The light sensor, the VEML7700, goes in a41 back to a37, VIN in column 41, so it hangs off the edge of the board. Leave its 3Vo pin alone. On a plug-in lead there's no 3Vo: red goes in a41, black in a39, yellow in a38 and blue in a37.", done: "VIN is printed beside column 41 and SDA beside column 37. On a lead, a40 is empty.", part: "veml1" },
      { id: "light-power", short: "Red: light", say: "Red wire from e41, the light sensor's VIN, to bp41 on the plus rail.", done: "Red is in line with the light sensor's VIN, or its lead's red, and ends on the red line.", wire: "w7" },
      { id: "light-ground", short: "Black: light", say: "Black wire from e39, its ground, to bn39 on the minus rail.", done: "Black is in line with the light sensor's GND, two along from red, and ends on the minus line.", wire: "w8" },
      { id: "light-clock", short: "Yellow: light", say: "A second yellow wire carries the clock on: from c33 to c38, SCL to SCL.", done: "Column 33 has two yellow wires now, and the new one's other end is in line with the light sensor's SCL.", wire: "w9" },
      { id: "light-data", short: "Blue: light", say: "A second blue wire carries the data on: from c32 to c37, SDA to SDA.", done: "Column 32 has two blue wires now, and the new one's other end is in line with the light sensor's SDA.", wire: "w10" },
      ...boardSteps.motion(),
      boardSteps.check(`${beepFirst} 3V3 to ground, the fifth and third pins from the USB on the far side, must not beep. GP4, the sixth on your side, should beep to both SDAs, and GP5, the seventh, to both SCLs.`, "Four beeps: two for SDA and two for SCL. None from 3V3 to ground, and none from GP4 to GP5."),
      boardSteps.look(),
      { id: "server", short: "On the server", say: "On the server, PICO_GADGETS, SENSORS and LIGHTS each need to be on in the hub's settings, and the hub started again: lesson 21's build guide has the line. If the root certificate is missing, the Gadgets page shows its line when you set a gadget up.", done: "The Gadgets page has a plus beside Your gadgets." },
      ...boardSteps.start(),
      ...boardSteps.add("Room box"),
      boardSteps.works("Hold a hand over the light sensor, and wave at the motion sensor, which takes a minute to settle.", "The room box shows degrees, humidity, hPa and lux. The lux drops under your hand, and a wave brings up movement now."),
      { id: "heat", short: "Away from heat", say: "Keep the air sensor on its lead, a hand's width from the Pico and not above it. The Pico runs warm, and the hub shows what the sensor reads, with nothing taken off.", done: "The sensor hangs clear of the Pico and the charger." },
      { id: "lamp", short: "The lamp", say: "Unplug everything first. The wooden lamp joins through the small switch board: its two wires under the board's load terminals, the board's lead to VBUS, ground and GP22. It is 5 volts from USB, never mains. Lesson 21's build guide has each step.", done: "The lamp dims from the phone's slider." },
      { id: "tags", short: "Tag reader last", say: "The tag reader is the one part that needs solder, for its header pins, so it waits for the soldering iron. The box is whole without it. Its seven wires are in lesson 21's build guide.", done: "Everything else works, and the reader is in its bag." },
    ],
  },
  {
    id: "strips",
    title: "More light strips",
    names: ["led strips", "led strip", "light strips", "light strip", "wled strips", "wled strip", "strips", "new strip", "new light strip"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the strip, the controller with WLED on it, the plug-in 5 volt supply, a small screwdriver and a meter. A supply with a round plug needs a socket with screw terminals to fit it. Nothing is plugged in yet.", done: "The strip and the supply both say 5 volts, and the supply is unplugged." },
      { id: "mains", short: "No mains", say: `Nothing in this build touches mains. If a supply has bare mains terminals, put it down: ${mainsLine}.`, done: "The supply has a moulded plug and a low-voltage lead." },
      { id: "arrows", short: "Arrows", say: "Find the arrows printed on the strip. Data only travels the way they point, so the controller goes at the end the arrows leave from.", done: "With the strip laid out, every arrow points away from the end beside the controller.", show: "strip-power", part: "px1" },
      { id: "plus", short: "Which is plus", say: "Red is plus and black is minus. If the leads aren't red and black, find plus with the meter first, then unplug the supply again: on DC volts, the bare ends apart, 5 with no minus sign means the red probe is on plus.", done: "The plus lead has a bit of tape on it, and the supply is out of its socket." },
      { id: "power", short: "Red: power", say: "Still unplugged: supply plus to the controller's plus input and minus to its ground, in its screw terminals. Go by the names printed beside them. Backwards kills the controller and the strip.", done: "Plus is under the screw marked plus or 5V, and a gentle tug frees neither lead.", show: "strip-power", wire: "w1" },
      { id: "strip", short: "The strip", say: "The strip's 5 volt wire to the controller's plus output, ground to ground, and its data wire to the output marked data. Go by the names printed at the strip's end, not the wires' colours.", done: "Three wires, each under its own screw, and a gentle tug frees none of them.", show: "strip-power", part: "px1" },
      { id: "inject", short: "Far end", say: "For a run near five metres, feed 5 volts and ground into the far end as well, from the same supply. Power only: the data wire stays where it is.", done: "The far end has two wires, 5 volts to 5V and ground to GND, and nothing on its data pad.", show: "strip-power", wire: "w2" },
      { id: "check", short: "Meter check", say: "Before any power, set the meter to beep, and touch its probes together to hear it. 5 volts to ground must not beep at the controller, or at either end of the strip. One short chirp is a capacitor filling.", done: "No beep from 5 volts to ground in any of the three places, past one short chirp." },
      { id: "look", short: "Look it over", say: "Still no power. Look over every screw: 5 volts on 5 volts and ground on ground at both ends, data on its own, the arrows pointing away from the controller, and no bare ends touching.", done: "Every wire is under the right screw, and nothing bare is touching." },
      { id: "flash", short: "Flash WLED", say: "If the controller came blank, flash WLED onto it from the WLED web installer, in Chrome on the laptop over USB, with the strip's supply unplugged. Then pull the USB lead out: the laptop and the supply never feed it together.", done: "The installer said it was done, or it came with WLED on it. Either way no USB lead is in it." },
      { id: "limit", short: "Limits", say: "Plug the supply in. On your phone join the Wi-Fi called WLED-AP, password wled1234, and open 4.3.2.1. Under Config, LED Preferences, set the length to the strip's LED count, and the maximum current to a little under what the supply gives, in milliamps.", done: "The strip lights right to its last LED, and the page shows the current you typed." },
      { id: "wifi", short: "Your Wi-Fi", say: "Under Config, WiFi Setup, type your home Wi-Fi's name and password, then save. Put your phone back on your own Wi-Fi. The router's list of devices has the controller's new address.", done: "WLED's page opens at that address, with your phone on your own Wi-Fi." },
      { id: "hub", short: "On the hub", say: "Give the strip a fixed address on the router, then add it to the hub's list of strips. The README's section on your room's lights has the line.", done: "The strip is on the House page." },
      { id: "try", short: "Try it", say: "Ask me to turn the new strip on, then off.", done: "It comes on when you ask, and goes out when you ask." },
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
      { id: "force", short: "Low force", say: "Set the closing force and closing speed as low as will still shut the door, and the hold-open time to its shortest.", done: "The door closes gently, and stops on a light touch from a rolled-up duvet, never from a hand." },
      { id: "hold", short: "Hold button", say: "Hold the operator's own push button in. The door must stay open for as long as you hold it. If it doesn't, stop here: the relay wiring that follows is wrong for this operator.", done: "Held for a slow count of thirty, the door stays open until you let go." },
      { id: "shelly", short: "The Shelly", say: "The Shelly is the relay the hub talks to. If the 12 volt supply's leads aren't red and black, find plus with the meter first. Then with it unplugged, plus goes to the Shelly's 12 volt terminal and minus to its ground, by the names in its leaflet.", done: "Plus is under 12V and minus under the ground sign. The terminals marked L and N are empty." },
      { id: "supply", short: "12 volt supply", say: "Plug the 12 volt supply in. Two relays share it: the Shelly, and a small 12 volt changeover relay, which comes next and is the one that touches the operator. Everything after that plug is low voltage.", done: "Your phone's list of Wi-Fi networks has a new one beginning Shelly." },
      { id: "shelly-wifi", short: "Shelly's Wi-Fi", say: "On your phone, join that Wi-Fi and open 192.168.33.1, the Shelly's own page. Give it your home Wi-Fi's name and password there, and a fixed address on the router. Then put your phone back on your own Wi-Fi.", done: "The Shelly's page opens at its fixed address, with your phone on your own Wi-Fi." },
      { id: "coil", short: "Relay coil", say: "Pull the 12 volt plug first. The Shelly's contact, I and O, feeds the small relay's coil: plus 12 volts through it to one end of the coil, the other end to ground. Use a relay with a diode built in, or put a 1N4007 across the coil, its stripe to the plus side.", done: "Plugged back in, the small relay clicks as you turn the Shelly on in its own page, and again as you turn it off." },
      { id: "relay-setup", short: "Relay setup", say: "In the Shelly's own page, turn auto-off and auto-on off, set its state after a power cut to off, set its input to detached, and give it a password.", done: "Turn it on there, pull the 12 volt plug and put it back: its page says off, and the small relay hasn't clicked." },
      { id: "relay", short: "Contacts", say: "Pull both plugs first. The small relay's common and normally closed contacts go across the operator's push-button input, like a second button, and nothing else. Never its normally open one: with no power that would let the door go.", done: "With both plugs still out, the meter beeps across those two contacts, marked COM and NC on most.", show: "resting-contact", part: "sw1" },
      { id: "both-in", short: "Both plugs in", say: "Look once more: two wires on common and normally closed, none on normally open, nothing bare. Stand clear. Plug the operator in, then the 12 volts. With the Shelly off the door is held open.", done: "The door opens if it was shut, and then stays open without anyone touching it." },
      { id: "test-power", short: "Power cut", say: "Stand clear, turn the Shelly on in its own page and let the door shut. Then pull the 12 volt plug, with the operator still on. A cut wire to the button input would still let it go: only the operator's own stop covers that.", done: "The door opens by itself and stays open, and still does once the plug is back in." },
      { id: "board", short: "Doorway board", say: "Now the hub's own doorway board: the beam across the doorway at dog height and the contact on the frame, with the 12 volt beam. Ask me to walk you through the doorway board for its wiring, then come back.", done: "In a browser, the board's address followed by /doorway says clear true, and clear false with a cushion in the beam.", show: "doorway-board", part: "beam1" },
      { id: "test-stop", short: "Stop test", say: "The test by hand, with a rolled-up duvet or a big cushion. Never a hand, and never a dog. Hub's door switch off, as it still is: turn the Shelly on in its own page, which lets the door go, with the duvet in the doorway.", done: "The door stops and goes back on a light touch." },
      { id: "test-own", short: "Sensor test", say: "Again, with the duvet breaking the operator's own sensor before the door reaches it. Then turn the Shelly off in its page, so the door is held open again.", done: "The door doesn't close at all." },
      { id: "door-on", short: "Hub's door on", say: "Now switch the door on in the hub's settings: DOOR on, with DOOR_OPENER the Shelly's address, DOOR_SENSOR the doorway board's and DOOR_OPENER_PASSWORD. README's My room's door has each line. On your phone, under House, Door, tap Open once.", done: "The card says Open, with the doorway clear and the door not shut, and it has a Close button." },
      { id: "test-refused", short: "Refused test", say: "With the duvet in the hub's beam, try to tap Close on the phone.", done: "It's greyed out, and the card says Close is off: the doorway isn't clear." },
      { id: "test-mid", short: "Mid-close", say: "Tap Close with the doorway clear, then put the duvet in the beam.", done: "The door goes back and stays open for ten seconds, and the card says the doorway wasn't clear." },
      { id: "test-board", short: "Lead out", say: "Tap Close, then pull the doorway board's USB lead. Afterwards put it back, wait for the card to show the doorway again, and tap Clear the fault. Until you do, the hub refuses every close.", done: "The door goes back, the card shows a fault, and your phone is pinged." },
      { id: "test-wire", short: "Wire off", say: "Pull the board's USB lead and the 12 volt plug, and take its white wire out of j19. Plug both in, wait for the doorway to show, and try to tap Close with nothing in the way. Afterwards pull both plugs, put the wire back, plug both in and clear any fault.", done: "The card says the doorway isn't clear although it's empty, so it never closes: the board caught its own receiver lying." },
      { id: "test-held", short: "Held shut", say: "Tap Close and hold the door from shutting with the duvet, clear of both beams. If the card shows a fault afterwards, tap Clear the fault.", done: "The operator's own stop sends it back, or the hub opens it with a fault at the time limit." },
      { id: "test-quiet", short: "Hub quiet", say: "Tap Close, then switch the router's Wi-Fi off for a moment. Put it back and clear the fault. Then once more, stopping the hub's API instead. Start it again afterwards, clear the fault, and tap Open once.", done: "Both times the door goes back by itself within about a second." },
      { id: "test-dark", short: "Dark test", say: "Tap Close, and pull the relays' 12 volt plug while the door is moving. Put it back, clear the fault and tap Open. Then once more with the door shut.", done: "Both times the door opens and stays open, and putting the plug back doesn't close it." },
      { id: "test-shut", short: "Shut by itself", say: "Last, with the plug back in and any fault cleared, tap Open, then tap Close with nothing in the way, and let it finish.", done: "The card says Closed, with the doorway still clear: the shut door doesn't break its own beam." },
      { id: "ready", short: "Ready", say: "Only when every one of those did what it should is the door ready for the dogs. Repeat them after any change to the force, the speed or the wiring.", done: "You've seen every one of those tests pass, today." },
    ],
  },
  {
    id: "shortcut-pad",
    title: "The shortcut pad",
    names: ["shortcut pad", "shortcuts pad", "macro pad"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the Pico WH, a breadboard, the keypad, the dial board with its lead, the small screen, plenty of jumper wires, a USB lead and a meter. For last: the buzz motor, a transistor, a diode, a 1 kilohm resistor and two lever connectors.", done: "Everything is on the desk, four or more of the jumper wires have a socket at one end, and no lead is plugged in." },
      { id: "order", short: "The order", say: "The order matters. Everything up to the buzz motor needs no soldering, and the pad works without the motor, so the motor comes last.", done: "The motor, transistor, diode, resistor and lever connectors are in a pile of their own, out of the way." },
      ...flashSteps(picoWH, "Put MicroPython on the Pico first."),
      { id: "unplug", short: "Lead out", say: "Close Thonny and pull the USB lead out again. Nothing on this pad is wired with power in.", done: "Thonny is shut, and the Pico's lead is out." },
      { id: "pico", short: "Seat the Pico", say: `${layBoard} Seat the Pico WH across the middle gap at that end: pin 1 in c1, its USB socket pointing off the end. Press both ends down evenly.`, done: seated },
      { id: "pins", short: "Finding a pin", say: "Count pins from the USB end: 1 to 20 along your side, and 40 back down to 21 along the far side. So pin 36 is the fifth on the far side. The two holes beside a pin, in the same short column, are joined to it, and that's where its wires go.", done: "Your finger is on the fifth pin from the USB on the far side: pin 36." },
      { id: "rails", short: "Power rails", say: "Use the far side's long rails only: red line plus, blue or black minus. Red wire from pin 36, 3V3 out, to the plus rail. Black from pin 38, a ground, to the minus rail. If the lines have a gap half way, join each rail's halves by wire. Never use VSYS or VBUS.", done: "Red is at the fifth pin from the USB on the far side and black at the third. The first two, VBUS and VSYS, are empty." },
      { id: "screen", short: "Small screen", say: "Read the four letters printed by the small screen's pins before its first wire: some start with VCC and some with GND. Push a socket-ended wire onto each pin. VCC to the plus rail, red. GND to the minus rail, black. SCL to GP5 on pin 7. SDA to GP4 on pin 6.", done: "The red wire starts at the letters VCC and the black one at GND, whichever comes first on your board." },
      { id: "dial", short: "Dial one", say: "The dial board by its lead, if you have one: the pad works without. Red to the plus rail, black to the minus rail, blue to GP4 on pin 6 and yellow to GP5 on pin 7, sharing the screen's two pins. Leave all three of its address switches off.", done: "Pins 6 and 7, the sixth and seventh from the USB, have two wires each: the screen's and the dial's. Or you've left the dial out." },
      { id: "dial-two", short: "Dial two", say: "A second dial is optional: red and black to the rails, and its first address switch slid on so the hub can tell them apart. Pins 6 and 7 have no hole left. Move each pin's two wires to an empty column, join that to the pin, and add the second dial's there.", done: "Four wires share the column joined to pin 6, and four the one joined to pin 7. Or you've left the second dial out." },
      { id: "leads", short: "Find the leads", say: "The keypad's leads aren't marked. Push a jumper wire into all eight, and set the meter to beep. Hold key 1 and find the two that beep, often first and fifth from the left. Hold 2: the one that beeps again is row 1, its partner column 2. The other's column 1.", done: "Three leads have a flag of tape on them: row 1, column 1 and column 2." },
      { id: "leads-rest", short: "The other five", say: "Keep a probe on row 1: keys 3 and A find columns 3 and 4. Then a probe on column 1: keys 4, 7 and star find rows 2, 3 and 4. On most keypads, keys facing you, they run rows 1 to 4 then columns 1 to 4 from the left.", done: "All eight leads have a flag: rows 1 to 4 and columns 1 to 4, none said twice." },
      { id: "rows", short: "Keypad rows", say: "The four row leads go to GP6, GP7, GP8 and GP9, which are pins 9 to 12, row 1 first. Pin 8 before them is a ground: leave it.", done: "Four flags side by side at the ninth to twelfth pins from the USB on your side, row 1 nearest the USB." },
      { id: "columns", short: "Keypad columns", say: "Pin 13 is a ground, so skip it. The four column leads go to GP10, GP11, GP12 and GP13, which are pins 14 to 17, column 1 first.", done: "Four more flags at the fourteenth to seventeenth pins on your side, with one empty pin between them and the rows." },
      { id: "check", short: "Meter check", say: "Before any power, set the meter to beep. The plus rail to the minus rail must not beep, and GP4 to GP5, pins 6 and 7, must not beep. Hold key 1: pin 9 to pin 14 should. Hold key D: pin 12 to pin 17 should.", done: "No beep from plus to minus, or from pin 6 to pin 7. Key 1 and key D each beep only while they're held." },
      { id: "look", short: "Look it over", say: "Still no power. Look over the whole pad: every lead on the pin you were told, the plus rail fed from pin 36 and nothing on pins 39 or 40, and no bare ends touching.", done: "Every lead is where it should be, and nothing bare is touching." },
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget) and pick Shortcut pad. Tick only the parts you've fitted: Keypad and Small screen are enough. Then tap Add it.", done: "A box called Set up Shortcut pad has opened." },
      makeStep,
      openStep("Plug the Pico into the laptop and open Thonny."),
      setupStep,
      againStep,
      heardStep,
      { id: "try", short: "Try a key", say: "The small screen shows the pad's name once it has found the hub, then goes dark after 20 seconds. Any key lights it again. Press key 1.", done: "The screen says what the hub did." },
      { id: "turn", short: "Turn the dial", say: "If you fitted a dial, turn it. The screen shows the lights' level as a large number with a bar under it. Press the dial in to switch the lights on or off.", done: "The number follows the dial. Or there's no dial on yours." },
      { id: "transistor", short: "The transistor", say: "Now the buzz motor, with the USB lead out. Read the letters on the transistor's flat face. PN2222A, 2N2222, 2N3904 and S8050 are the right kind. S8550 and 2N3906 are the wrong kind: put those back.", done: "Its letters are one of the four right ones, and the USB lead is in nothing." },
      { id: "legs", short: "Its three legs", say: "Push it into three empty columns side by side, its flat face towards you. Its legs are then emitter, base, collector from left to right. One marked P2N2222A is the other way round: collector, base, emitter. A black wire goes from the emitter to the minus rail.", done: "On the meter's diode setting, the red probe on the middle leg reads about 0.6 to each outer leg." },
      { id: "base", short: "Resistor to base", say: "A wire from GP22, pin 29, goes to an empty column, and the 1 kilohm resistor from there to the middle leg, the base. Its bands are brown, black, red, or brown, black, black, brown.", done: "The wire is at the twelfth pin from the USB on the far side, and only the resistor reaches the middle leg." },
      { id: "motor", short: "The motor", say: "The motor's thin leads will not stay in a breadboard, so clamp each in a lever connector with a jumper wire. Its blue lead goes to the collector and its red lead to the plus rail. Never straight to a Pico pin.", done: "Red ends on the plus rail and blue at the collector, and a light tug frees neither from its connector." },
      { id: "diode", short: "The diode", say: "The diode goes across the motor's two leads, its striped end on the plus rail side. It takes the kick the motor gives when it is switched off. Before the lead goes back in, the plus rail to the minus rail must still not beep.", done: "The stripe faces the plus rail, and there's no beep from plus to minus." },
      { id: "buzz", short: "Try the buzz", say: "Plug the pad back in. On the Gadgets page tap the pad, then its three dots. Tap What's fitted, tick Buzz motor, tap Save what's fitted, then Update now. After it restarts, press a key: one short buzz is a yes, two a no. It switches off there too.", done: "One short buzz on a key that worked." },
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
      { id: "plain", short: "No solder", say: "This build has no wiring and no soldering. The screen board pushes onto the Pico's pins, and that is the whole circuit.", done: "The screen board has two rows of twenty sockets on its back, and the Pico has two rows of twenty pins." },
      { id: "bare", short: "Screen stays off", say: "Leave the screen board on the desk until I say. A Pico that's been used may still hold an old program, even after new MicroPython, and one that drives GP15 clashes with the A button. The set-up file replaces it, so that comes first.", done: "Nothing is on the Pico's pins." },
      ...flashSteps(pico2W, "Put MicroPython on the Pico first."),
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget), pick Controller and tap Add it.", done: "A box called Set up Controller has opened." },
      makeStep,
      openStep("Plug the Pico into the laptop if it isn't in, its pins still bare, and open Thonny."),
      setupStep,
      { id: "unplug", short: "Lead out", say: `${redWords} Close Thonny and pull the USB lead out. The screen board never goes on or comes off with power in.`, done: "Thonny is shut, the lead is out, and any old program has been replaced." },
      { id: "way", short: "Which way", say: "Find the USB mark printed on the screen board. That end goes over the Pico's own USB socket. The wrong way round puts power on the wrong pins.", done: "The mark and the socket are at the same end." },
      { id: "seat", short: "Press it on", say: "Line up all forty pins with the two rows of sockets and press down evenly with both thumbs until the board sits level.", done: "No pin shows beside the sockets and none is bent." },
      { id: "heard", short: "First light", say: "Plug the USB lead back into the Pico. The screen says Starting, then what's on the wall. If it can't get on the Wi-Fi it says what's wrong and what to do. Delete gadget-setup.py from the laptop: it holds the Wi-Fi password.", done: "The file is gone, and the Gadgets page says On under the controller within a minute or two." },
      { id: "try", short: "Try it", say: "Watch the screen. It says On the wall, and the page that's up. Push the joystick right.", done: "The highlight on the wall moves." },
      { id: "menu", short: "The menu", say: "Press the top button for the menu, move with the joystick, and press the joystick in to pick. From the top, the four buttons are menu, back, tell me more and everything you can do with what's highlighted. Hold back for home, and the bottom one to talk to me.", done: "The page you picked is on the wall, and the screen names it." },
      { id: "power", short: "Batteries", say: "Put three AA cells in the box while it is switched off, each one's flat minus end against the spring. Unplug the laptop, plug the box's lead into the Pico and switch it on.", done: "The screen comes up with no laptop near." },
      { id: "sleep", short: "Sleeping", say: "Left alone it dims after twenty seconds, turns the screen off after a minute and sleeps after five. Any button wakes it. After a sleep it takes a few seconds to find the Wi-Fi again.", done: "The screen dims by itself, goes dark by itself, and comes back when you press a button." },
    ],
  },
  {
    id: "robot",
    title: "The robot",
    names: ["robot", "robot board", "robot car", "little robot"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: a Pico WH, a half-size breadboard, two FS90R servos with their wheels, a four AA box with bare leads and a three AA box with a USB lead. From the starter kit, the small servo, the distance sensor, and a 1 and a 2 kilohm resistor.", done: "Those are on the desk, with seven AA cells, jumper wires and two lever connectors. For later: tape, cable ties, a tub and a bolt." },
      { id: "boxes", short: "Two boxes", say: "The four AA box is for the motors alone, and no motor ever goes on the Pico's 3V3 pin. The three AA box runs the Pico by USB: a motor starting could restart it on a shared one. No cells yet. It wants ordinary ones: rechargeable are too weak for the sensor.", done: "Both boxes are empty. The one with bare leads is by the servos, the one with a USB lead by the Pico." },
      ...flashSteps(picoWH, "If this Pico is new, put MicroPython on it. If not, skip to the Gadgets page."),
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget), pick Robot, leave both its parts ticked and tap Add it. Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py.", done: "The laptop's Downloads has gadget-setup.py in it, and PICO_GADGETS and DRIVE_MODE are both on at the hub." },
      openStep("Plug the Pico into the laptop if it isn't in, and open Thonny."),
      setupStep,
      againStep,
      heardStep,
      { id: "board", short: "Breadboard", say: "Pull the lead out. Seat the Pico across the middle gap, its USB socket at the top. Pin 1 is top left. Count down the left to 20, then up the right from 21 to 40. Each short row of five holes is joined, so a wire in a pin's row reaches that pin.", done: "Pin 40 is opposite pin 1 at the USB end, and pins 32 and 31 are the ninth and tenth pins down on the right." },
      { id: "rails", short: "Power rails", say: "Use the long rails on one side only: red is plus, blue is minus. Give each of the motor box's bare leads its own lever connector and a jumper wire: red to the plus rail, black to the minus rail. Then a wire from pin 3, a ground, to the minus rail.", done: "One wire on the plus rail, the box's red, and it never meets the Pico. Two on the minus rail: its black, and pin 3's." },
      { id: "left", short: "Left wheel", say: "The first servo is the left wheel. Push a jumper wire into each hole of its plug: red to the plus rail, brown to the minus rail, orange to pin 1. Screw its wheel on, and tape it to the desk's edge with the wheel hanging clear.", done: "Orange is at the first pin down on the left, beside the USB, and the wheel touches nothing." },
      { id: "check", short: "Meter check", say: "Before any cells go in, follow each wire on the plus rail with a finger. It meets the motor box's red and the servo's red, and nothing else. If you have a meter, the plus rail to the minus rail must not beep, nor to pins 36, 39 and 40.", done: "Two wires on the plus rail, both red, and neither goes to the Pico. No beep to the minus rail, or to those three pins." },
      { id: "spin", short: "First turn", say: "Put the cells in, each flat end on its spring, and plug the small box's lead into the Pico. Wait half a minute. On your phone open Workshop, Drive mode, and tap Start. Put a thumb on the left stick and push up.", done: "The wheel turns while your thumb's on the stick. If not: is the motor box on, and pin 3 on the minus rail?" },
      { id: "still", short: "Standing still", say: "Let go and watch the wheel. If it creeps, tap Menu, Two wheels, Left wheel, then Nudge up or down till it stops. Or gently turn the tiny adjuster in the hole at the servo's far end from the shaft: not a corner screw, and it doesn't go all the way round.", done: "With nothing held, the wheel stands still." },
      { id: "lead", short: "Check it stops", say: "Tape the breadboard down. Keep the stick up and pull the Pico's lead out, with the motor box still on. The wheel must stop. Put the lead back and wait. On the laptop's drive page hold Space and W, and turn its Wi-Fi off. The wheel must stop again.", done: "It stopped both times while you were still pushing. If it didn't, take the cells out and don't go on." },
      { id: "right", short: "Right wheel", say: "Take the cells out of the motor box and pull the Pico's lead, as you do before any wire moves. The second servo is the right wheel: red to the plus rail, brown to the minus rail, orange to pin 2.", done: "Its orange is at the second pin down on the left, under the first one's, and its red meets only the plus rail." },
      { id: "both", short: "Both wheels", say: "Tape them to a box, a wheel over each side: the left one on your left, its front away from you. Power back in, and wait half a minute. Push up, and the tops of both wheels roll away from you. If one doesn't, tap Menu, Two wheels, that wheel, Turn it round.", done: "Up rolls both away. Right rolls the left one away and the right one back. Both stand still when let go." },
      { id: "sweep", short: "Small servo", say: "Take the cells out of the motor box and pull the Pico's lead. The starter kit's servo turns the sensor: red to the plus rail, brown to the minus rail, orange to pin 5. Push a plastic arm onto it and tape it to the desk, standing up.", done: "Orange is at the fifth pin down on the left, and a bit of tape marks which side is its front." },
      { id: "sensor", short: "Distance sensor", say: "The sensor's pins need the jumper wires with a socket at one end. VCC goes to pin 40, never the plus rail. Gnd goes to the minus rail, and Trig to pin 31. Leave Echo off for now.", done: "Three wires, each from the name printed beside its pin. VCC's is at the first pin down on the right, and Echo has none." },
      { id: "echo", short: "Echo", say: "Echo is too strong for a Pico, so two resistors share it. Take Echo to an empty short row, and the 1 kilohm from there to a second empty row. From that second row, a wire to pin 32, and the 2 kilohm to the minus rail.", done: "The 1 kilohm is brown, black, red, or brown, black, black, brown. The 2 kilohm is red, black, red, or red, black, black, brown." },
      { id: "look", short: "Look it over", say: "Still no power. This is the one part that can hurt the Pico, so follow each wire: VCC to pin 40 and not the plus rail, Trig to pin 31, Echo to its own row alone. The 1 kilohm joins the two rows, and the 2 kilohm goes from pin 32's row to the minus rail.", done: "All five are right, by the names on the sensor, and no bare legs touch." },
      { id: "aim", short: "Aim the sensor", say: "Cells and lead back in, and wait half a minute. Turn drive mode on and the arm looks from side to side. Turn it off and it stops in its middle. Take the power out again, then fix the sensor on the arm with foam tape, facing the front.", done: "Its two round eyes look straight out of the front, and the power's out." },
      { id: "hand", short: "A book in front", say: "Cells and lead back in, wait half a minute, then drive mode on. Push up, and hold a book ten centimetres in front of the sensor. Your hands count as a wall too.", done: "The wheels stop for the book, and start again when it's gone. Pulling back always works." },
      { id: "body", short: "The body", say: "Power out, cells out. Under a tub or thick card, a little behind the middle, tape both servos flat and tie them on, wheels outside. Drill any holes on scrap wood, never towards your hand. Bring the plugs up through one and put each colour back.", done: "Neither servo twists, and every wire is back where it was." },
      { id: "pack", short: "Foot and weight", say: "The front rests on a dome-headed bolt with a nut each side of the floor, set so it's level. Both battery boxes lie low between the wheels and the bolt. The sensor goes at the front, seeing over the rim. An old phone for its eyes goes low, in the middle.", done: "It stands level and doesn't tip when nudged, and no wire can reach a wheel." },
      { id: "floor", short: "On the floor", say: "Check the wires again. Then cells and lead in, on the floor with a clear metre round it, and wait half a minute. Tap Menu, then Slower till the top speed's 20%. Go Faster later, a step at a time. It can't see stairs, curtains or thin legs.", done: "It goes where you push, with a gentle curve at most, and stops by itself before a wall." },
      { id: "three", short: "Three wheels", say: "Take the cells out when you've finished. For later: with a third FS90R and three omni wheels it slides sideways too. Pin 1 is the front left, pin 2 the front right and pin 4 the back. Then tap Menu, Two wheels, Three wheels. It's the same program.", done: "The motor box is empty, and nothing is plugged into the Pico." },
    ],
  },
  {
    id: "trolley",
    title: "The trolley on a thread",
    names: ["trolley", "trolley board"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: a Pico WH, a breadboard, the starter kit's stepper motor and its driver board, six jumper wires with a socket at one end, a phone charger and a micro-USB lead. Later: two milk lids, a pencil, strong thread, foil, tape and an elastic band.", done: "Those are on the desk, with a meter, two wires as long as the track, two heavy books, and something small on wheels to carry the phone." },
      ...flashSteps(picoWH, "If this Pico is new, put MicroPython on it. If not, skip to the Gadgets page."),
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget) and pick Robot. Tick only Trolley on a thread, tap Add it. Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py.", done: "The laptop's Downloads has gadget-setup.py in it, and PICO_GADGETS and DRIVE_MODE are both on at the hub." },
      openStep("Plug the Pico into the laptop if it isn't in, and open Thonny."),
      setupStep,
      againStep,
      heardStep,
      { id: "board", short: "Breadboard", say: "Pull the lead out. Seat the Pico across the middle gap, its USB socket at the top. Pin 1 is top left. Count down the left to 20, then up the right from 21 to 40. Each short row of five holes is joined, so a wire in a pin's row reaches that pin.", done: "All forty pins are in, and pin 40 is opposite pin 1, beside the USB." },
      { id: "power-wires", short: "Motor power", say: "Push the motor's white plug into the driver board: it goes in one way. Leave the little jumper beside the power pins on. Then two wires: the driver board's plus to pin 40, and its minus to pin 3. Pin 40 is the 5 volts from the lead.", done: "Plus is at the first pin down on the right, not the fifth, which is 3.3 volts. Minus is at the third pin down on the left." },
      { id: "coils", short: "Four signals", say: "Four wires from the driver board, in order. IN1 to pin 4, IN2 to pin 5, IN3 to pin 6 and IN4 to pin 7. They sit side by side, next to the minus wire on pin 3.", done: "Five wires side by side from the third pin down on the left, none crossing another: minus, IN1, IN2, IN3, IN4." },
      { id: "check", short: "Meter check", say: "Before any power, follow each wire with a finger: plus only to pin 40, minus only to pin 3, IN1 to IN4 to pins 4 to 7. Then set the meter to beep: the driver board's plus must not beep to its minus, nor to any of pins 4 to 7.", done: "Silent all five times." },
      { id: "turn", short: "First turn", say: "Put a flag of tape on the motor's shaft. Lead from the charger into the Pico, and wait half a minute. On your phone open Workshop, Drive mode, and tap Start. Put a thumb on the left stick and push up.", done: "The driver board's little lights flicker and the flag goes round slowly while you push. If it hums and shakes, two signal wires are swapped." },
      { id: "lead", short: "Check it stops", say: "Do this on the laptop's drive page. Hold Space and W so the flag turns, and turn the laptop's Wi-Fi off while you're still holding them. The flag must stop in under a second.", done: "It stopped while you were still holding the keys. If it didn't, pull the lead out and don't go on." },
      { id: "pads", short: "Two foil pads", say: "Pull the Pico's lead. Tape two strips of foil side by side on the front of a book, a finger's width apart. Tape a wire's bare end under each: one to pin 8, the other to pin 9. That's the motor's end.", done: "The meter beeps from pin 8 to one strip and from pin 9 to the other, and never from strip to strip." },
      { id: "far-pads", short: "The far end", say: "Make a second book the same for the far end, with the two long wires. One strip joins pin 8 as well, on another hole of its row, and the other strip goes to pin 10.", done: "Pin 8 beeps to one strip on each book, pin 9 to the near book's other strip and pin 10 to the far one's." },
      { id: "touch", short: "Try the ends", say: "Lead back in, and wait half a minute. Push up, and lay a piece of foil across the far book's strips. The flag stops, and pulling down turns it back. Then the near book, while you pull down.", done: "Each book stops it. Follow the wires once more: the near book is pin 9 and the far one pin 10." },
      { id: "drum", short: "The drum", say: "Pull the Pico's lead. Make a small hole in the middle of a milk lid and push it onto the motor's shaft, tight. Tape the motor to something heavy, shaft up, with the lid level with the trolley.", done: "Turned gently by hand, the lid grips the shaft and doesn't slip on it." },
      { id: "far-turn", short: "The far turn", say: "At the far end, stand a pencil upright in a tin packed with paper. A second lid with a bigger hole goes over it and spins freely, as high as the first. Stand a book at each end of the track, a little to one side, so the thread can pass it.", done: "The lid spins at a flick, and the tin doesn't slide when you pull at it." },
      { id: "bumpers", short: "Trolley's foil", say: "Wrap a strip of foil across the front of the trolley and another across its back, wide enough to cover both strips on a book. Push it by hand to each book to see that it meets them flat.", done: "At each end the trolley's foil covers both strips at once." },
      { id: "thread", short: "The thread", say: "Put the trolley at the motor's end. Tie thread to the drum, wind a track's length on, then take it to the trolley's back. From its front: an elastic band, thread round the far lid, back to the drum, and tied with two turns wound the other way.", done: "The loop is snug and clear of both books. From now on only the motor moves it: don't push it by hand." },
      { id: "empty", short: "Empty first", say: "With nothing on the trolley, put the lead back in and wait half a minute. Push up. If it tries to go towards the motor, let go and tap Menu, Two wheels, Left wheel, Turn it round. Then drive it to the far end and back.", done: "Up goes away from the motor, and it stops by itself at each end and comes back." },
      { id: "phone", short: "The phone", say: "Stand the old phone on the trolley, low and leaning back, held with a band. On it open the hub's drive camera page, tap Robot, then Get it ready. Then drive. Keep the thread away from feet and dogs, and pull the lead when you've finished.", done: "The drive page shows what the phone sees, and it moves when you push." },
    ],
  },
  {
    id: "clip-on",
    title: "The controller's clip-on",
    names: ["clip on", "clipon", "controller clip on", "clip on screen", "controller screen", "xbox clip on"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: two Pico WHs, the 0.96 inch screen, seven jumper wires with a socket at both ends, a phone charger, a micro-USB lead, your Xbox controller with its USB-C lead, and an adapter from micro-USB to a full size USB socket.", done: "Those are on the desk, and the adapter is the sort sold for plugging things into a phone, called OTG." },
      { id: "which", short: "Which is which", say: "Put tape on one Pico. It's the reader: the controller plugs into it. The other one has the screen. The reader gets its power from the other, by one wire. The reader must never be plugged into a computer while its power wire is on.", done: "One Pico has tape on it, and you know why its power wire comes off before it goes near the laptop." },
      { id: "reader", short: "The reader", say: "Do the reader first, while nothing's wired to it. Its program is controller-reader.uf2, the one from 28 December. Hold BOOTSEL, plug it into the laptop, let go, and drag that file onto the drive called RPI-RP2.", done: "The drive goes away by itself, and it stays away." },
      { id: "reader-out", short: "Lead out", say: "Pull the lead out of the reader and put it to one side. It doesn't go back into the laptop once it's wired.", done: "Nothing is plugged into the Pico with tape on it." },
      ...flashSteps(picoWH, "Now the other Pico. If it's new, put MicroPython on it. If not, skip to the Gadgets page."),
      { id: "add", short: "Gadgets page", say: "In the laptop's browser, on the hub's Gadgets page, tap the plus (Add a gadget), pick Controller clip-on, leave both parts ticked and tap Add it. Type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py.", done: "The laptop's Downloads has gadget-setup.py in it, and PICO_GADGETS is on at the hub." },
      openStep("Plug the Pico with no tape on it into the laptop if it isn't in, and open Thonny."),
      setupStep,
      againStep,
      heardStep,
      { id: "screen", short: "The screen", say: "Pull the lead out. Hold the Pico with its USB socket at the top: pin 1 is top left, and the right side counts up from 21 at the bottom to 40 at the top. Go by the names on the screen: GND to pin 38, VCC to pin 36, SCL to pin 7, SDA to pin 6.", done: "Nothing is on pin 40. That one is five volts, and the screen never goes there." },
      { id: "screen-on", short: "Screen first", say: "Put the lead back in the Pico with the screen. It says what's wrong if it can't find the Wi-Fi or the hub.", done: "It shows the page that's on the wall, big, and small under it, Can't hear the reader." },
      { id: "signal", short: "Two wires", say: "Pull the lead out. One wire from the reader's pin 1 to the other Pico's pin 2: the reader talks on that one and the other listens. Then the reader's pin 3 to the other's pin 3. Both of those are ground.", done: "Pin 1 goes to pin 2, and pin 3 to pin 3. If your reader's program talks on another pin, it's that one and not pin 1." },
      { id: "power-wire", short: "Power wire", say: "Last, the power wire: pin 40 on the Pico with the screen to pin 40 on the reader. It feeds the reader, and the controller through it. From now on the reader never goes into a computer unless this wire is off first, at both ends.", done: "It goes from one pin 40 to the other, and no other wire is on either." },
      { id: "look", short: "Look it over", say: "Still no power. Follow all seven wires. Screen: 38, 36, 7 and 6. Between the Picos: 1 to 2, 3 to 3, 40 to 40. The one that matters is 40: on the wrong pin, five volts can kill a Pico.", done: "All seven are right, and nothing bare is touching." },
      { id: "first-power", short: "First power", say: "Leave the controller off for now. Put the charger's lead into the Pico with the screen, never into the reader, and watch the screen. It goes dark 20 seconds after anything last changed, which is right.", done: "Within ten seconds or so it says No controller. If it says Can't hear the reader, look at pins 1, 2 and 3." },
      { id: "controller", short: "The controller", say: "Push the adapter into the reader, the USB-C lead into the adapter, and the other end into the controller. Nobody has tried the reader with a real controller yet, so this is the step that finds out.", done: "No controller goes. If it says Not a controller I know, the reader's program doesn't know yours." },
      { id: "buttons", short: "Try the buttons", say: "With the wall up, press down on the D-pad twice, then A, B, X and Y. A picks what's highlighted, B goes back, X opens the menu and Y goes Home.", done: "Down twice moved twice. If it says Same button: press another first, the reader still has its older program." },
      { id: "lets-go", short: "Check it stops", say: "Go to a page with a lot on it, and hold down on the D-pad so the highlight keeps moving. While you're still holding it, pull the controller's lead out.", done: "The highlight stopped by itself, and the screen says No controller. If it didn't stop, pull the power and don't use it." },
      { id: "case", short: "The case", say: "Pull the charger out. The case is in the Design studio, under Cases to print. Nobody has printed it, so measure what it lists first. The Pico with the screen goes at the end marked POWER, and the reader at PAD.", done: "The lid's on, the picture shows through it, and the charger is in the end marked POWER." },
    ],
  },
  {
    id: "rover",
    title: "The printed rover",
    names: ["rover", "rover board", "printed rover", "printed robot", "little rover"],
    starter: null,
    steps: [
      { id: "kit", short: "The kit", say: "Lay out the kit: the little robot's Pico, breadboard, two battery boxes, small servo and distance sensor, and three FS90R servos. Then M3 screws 8, 10 and 20 mm long, 1.75 mm filament, thin double-sided tape, glue, and a short micro-USB lead.", done: "It's on the desk, with 9 long screws, 12 of 10 mm and 17 of 8 mm. The motors' own small screws are still in their bags." },
      { id: "desk", short: "On the desk", say: "Get it going on the desk before it has a body. If you haven't yet, say walk me through the robot board and do that one as far as a book in front. It sets up the Pico, two motors and the sensor. Then come back and say walk me through the rover.", done: "On the desk, the wheels stop for a book and stand still when you let go." },
      { id: "wheel", short: "Print a wheel", say: "One wheel first, to see that it works. In the Design studio tap the three dots, then Take things apart, and print three files once each: Rover wheel rollers, Rover wheel hub and Rover wheel cap. As they lie, 0.2 mm layers, three walls, no supports.", done: "You have twelve rollers, two halves, a motor cap and an orange cap." },
      { id: "pins", short: "Pins and rollers", say: "Cut twelve bits of filament 22 mm long. Off the reel they're bent, so roll each one under something flat until it lies straight. Then slide a roller on to each.", done: "Every roller turns freely on its pin. If they all stick, print the rollers again with the gap 0.05 bigger." },
      { id: "half", short: "First half", say: "Push three 20 mm screws up through the orange cap from its smooth side, and stand it on their heads, a penny under each. Lay six pins in its grooves. Lower a wheel half over them on to the screws, its own grooves down.", done: "The half sits flat on the cap, and its six rollers still turn." },
      { id: "close", short: "Close it up", say: "The other half goes on with its grooves up. It only fits over the screws one way. Lay the other six pins in it, then the motor cap on top, grooves down. That's where the screws bite: tighten them a bit at a time, going round.", done: "Every roller spins at a flick, and from the side the edge is one round circle." },
      { id: "rest", short: "Print the rest", say: "Print the two other wheels and make them the same way. Then the rest, once each: motor plates, body, deck and battery door, top, trim, and phone holder. Set your phone's three sizes in Sizes before you print the holder.", done: "Three wheels made, and every other part is on the desk." },
      { id: "cells", short: "Motor battery", say: "The Pico's lead out, the red jumper out of its connector, and the motors' plugs off their wires. Screw the battery door under the body with four 8 mm screws. Fill the four AA box and lower it into the square hole from above, open side down.", done: "It sits level on the door, and each of its two leads is in a connector of its own, with no bare end showing." },
      { id: "plates", short: "Motor plates", say: "Push each FS90R through its plate from the side that was on top as it printed, until its two ears lie flat. Two small screws from its own bag hold it.", done: "Three plates, each with a shaft poking out of its smooth side." },
      { id: "body", short: "Into the body", say: "Front is the end with the open mouth. Slide a plate down the slot behind each wheel's gap, shaft outwards. On the front two, the long end of the servo points to the back, so the front right one goes in upside down. Keep the body the right way up.", done: "They're level with the tops of their slots. The back one leans in a little till the deck holds it." },
      { id: "servo", short: "Small servo", say: "Stand the starter kit's servo on the floor of the body, left of the two posts at the front, its shaft end forwards. Slide it in between them, so its ears sit on both and its lead comes out underneath. Two screws from its bag hold it.", done: "It stays put when you tug it, its shaft points straight up, and its lead isn't pinched." },
      { id: "deck", short: "The deck", say: "Bring each wire up through the nearest notch in the deck's edge: the back motor's goes to one of the two at the back corners. Lower the deck on, ribs down, and put in four 10 mm screws. The front two sink below the surface.", done: "No wire is pinched, and none hangs in a wheel's gap." },
      { id: "shelf", short: "On the deck", say: "Stick the breadboard level with the deck's back edge, the Pico's USB socket to the left and the Pico five rows in from that end, so its plug has room. The three AA box goes in front of it, cover up and switched on, on thin double-sided tape.", done: "Both lie flat, and the Pico's plug points left." },
      { id: "wires", short: "Motor wires", say: "Put the wires back as on the desk, but on the two long rails at the very back, and the two resistors past the Pico's far end. Orange goes by where the motor sits: front left to pin 1, front right to pin 2, back to pin 4. The red jumper stays out.", done: "Three oranges, on pins 1, 2 and 4, and the motor box's red connector is at the left, beside the Pico's plug." },
      { id: "check", short: "Meter check", say: "Before any power, follow each wire on the plus rail with a finger. It meets the red jumper to the motor box and the four servos' reds, and nothing else. If you have a meter, the plus rail must not beep to the minus rail, nor to pins 36, 39 and 40.", done: "Nothing from the plus rail reaches the Pico or the minus rail." },
      { id: "look", short: "Look it over", say: "Still no power. The small servo's orange is on pin 5. The sensor's VCC is on pin 40, Gnd on the minus rail, Trig on pin 31, and Echo in its own row. The 1 kilohm goes from that row to pin 32's, and the 2 kilohm from pin 32's to the minus rail.", done: "All of them are right, by the names on the sensor, and no bare legs touch." },
      { id: "head", short: "Sensor's head", say: "Slide the sensor down the grooves in its head from above, its pins at the bottom, and put a bit of tape over the top to keep it there. Put a double-ended arm from the small servo's bag in the groove underneath, with a dab of glue.", done: "The sensor's two round cans sit in their slots, and the arm sits flat in its groove." },
      { id: "aim", short: "Aim it", say: "Red jumper in its connector, lead in the Pico, and wait half a minute. Tap Menu, Two wheels, then Three wheels. Turn drive mode on and off, so the small servo stops in its middle. Then both back out, and press the head on, facing ahead.", done: "It faces straight ahead. Power it once more with drive mode on: it looks from side to side and touches nothing." },
      { id: "top", short: "The top", say: "Take the Pico's lead and the red jumper out. Put in the arm's tiny middle screw. Lower the top on, six 10 mm screws. Then the hood, four 8 mm screws, and the phone holder in front of it, two 10 mm screws.", done: "There's no gap between the top and the body. The roof and the two sides are still off." },
      { id: "wheels", short: "Wheels on", say: "Push each wheel on to its shaft, the motor cap side first. The servo's own small screw goes in through the hole in the middle of the wheel.", done: "Each wheel is firm on its shaft, with a gap all round it." },
      { id: "air", short: "In the air", say: "Stand it on a mug, so all three wheels hang clear. Red jumper and lead back in, and wait half a minute. Turning right, all three wheels roll the same way. Going forwards, the front two turn and the back one doesn't.", done: "They do both. If one goes backwards, tap Menu, Three wheels, that wheel, Turn it round." },
      { id: "stop", short: "Check it stops", say: "Keep the stick up and pull the Pico's lead out. The wheels must stop. Put it back and wait. On the laptop's drive page hold Space and W, and turn the laptop's Wi-Fi off. They must stop again.", done: "They stopped both times while you were still pushing. If they didn't, take the red jumper out and don't go on." },
      { id: "sides", short: "Roof and sides", say: "Take the lead and the red jumper out. The roof and the right side panel go on with four 8 mm screws each. The left panel is a hatch: one screw, in a top corner, so it swings up. Behind it are the lead and the red connector, to switch it off.", done: "The left panel stays where you put it, and you can reach the lead and the connector." },
      { id: "floor", short: "On the floor", say: "Slide the phone in, its back to the front. Red jumper and lead back in, on the floor, with a clear metre all round, and wait half a minute. Tap Menu, then Slower till the top speed's 20%. The left stick slides it any way, and the right one spins it.", done: "It stops by itself before a wall, but it can't see stairs. When you've finished, the lead and the red jumper come out." },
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
  return powerSteps[guide.id] ?? noPowerSteps;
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
