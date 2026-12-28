import { gadgetProgramWith, hubPosts, type HubPost } from "./board-files.js";
import { breadboardPart, feedRails, jumperPart, meterPart, railsApart, railsVolts, seatPico } from "./guide-lines.js";
import { footprint } from "./model.js";
import type { Circuit, Hole, Part, Wire } from "./model.js";
import type { BuildGuide, Lesson, Seen } from "./lessons.js";

export const shortcutParts = ["keypad", "dial", "oled", "buzz"] as const;
export const shortcutCode = gadgetProgramWith(shortcutParts);
export const shortcutPins = {
  i2c: { bus: 0, sda: 4, scl: 5 },
  addresses: { oled: 0x3c, dial: 0x30, dialtwo: 0x31 },
  keypadRows: [6, 7, 8, 9],
  keypadColumns: [10, 11, 12, 13],
  buzz: 22,
} as const;
export const shortcutPretend = "The hub is pretend, and so is the Wi-Fi: a simulated Pico has no radio. Each press is shown here and goes nowhere, and the pretend hub just counts a level up and down.";

const picoAt = footprint("pico", "full", "c1", 0) as Hole[];
const dataWire = "w9";

const parts: readonly Part[] = [
  { id: "pico1", kind: "pico", at: [...picoAt] },
  { id: "oled1", kind: "oled", at: ["a31", "a30", "a32", "a33"], set: 0 },
  { id: "dial1", kind: "dial", at: ["a36", "a37", "a38", "a39"], value: 48 },
  { id: "kp1", kind: "keypad", at: ["j46", "j47", "j48", "j49", "j50", "j51", "j52", "j53"] },
  { id: "r1", kind: "resistor", at: ["i23", "i27"], value: 330 },
  { id: "led1", kind: "led", at: ["h27", "h29"], colour: "yellow" },
];

const wires: readonly Wire[] = [
  { id: "w1", from: "j5", to: "bp5", colour: "red" },
  { id: "w2", from: "j3", to: "bn3", colour: "black" },
  { id: "w3", from: "e30", to: "bp30", colour: "red" },
  { id: "w4", from: "e31", to: "bn31", colour: "black" },
  { id: "w5", from: "b7", to: "b32", colour: "yellow" },
  { id: "w6", from: "b6", to: "b33", colour: "blue" },
  { id: "w7", from: "e36", to: "bn36", colour: "black" },
  { id: "w8", from: "e37", to: "bp37", colour: "red" },
  { id: dataWire, from: "c33", to: "c38", colour: "blue" },
  { id: "w10", from: "c32", to: "c39", colour: "yellow" },
  { id: "w11", from: "j29", to: "bn29", colour: "black" },
  { id: "w12", from: "b9", to: "i46", colour: "green" },
  { id: "w13", from: "b10", to: "i47", colour: "green" },
  { id: "w14", from: "b11", to: "i48", colour: "green" },
  { id: "w15", from: "b12", to: "i49", colour: "green" },
  { id: "w16", from: "b14", to: "i50", colour: "white" },
  { id: "w17", from: "b15", to: "i51", colour: "white" },
  { id: "w18", from: "b16", to: "i52", colour: "white" },
  { id: "w19", from: "b17", to: "i53", colour: "white" },
  { id: "w20", from: "j12", to: "j23", colour: "orange" },
];

export function shortcutCircuit(without: readonly string[] = []): Circuit {
  return { v: 1, board: "full", parts: parts.map((part) => ({ ...part, at: [...part.at] })), wires: wires.filter((wire) => !without.includes(wire.id)).map((wire) => ({ ...wire })), code: shortcutCode };
}

function linesOf(seen: Seen): string[] {
  return seen.pico === null ? [] : seen.pico.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
}

function coding(seen: Seen): boolean {
  return seen.running && seen.frame !== null && seen.frame.solved && seen.pico !== null && seen.pico.error === null;
}

function pressesOf(seen: Seen): (HubPost & { button: string; action: string })[] {
  if (seen.pico === null || !coding(seen)) return [];
  return hubPosts(seen.pico.text.replace(/\r/g, "")).flatMap((post) => {
    const body = post.body as { button?: unknown; action?: unknown } | null;
    return typeof body === "object" && body !== null && typeof body.button === "string" && typeof body.action === "string" ? [{ ...post, button: body.button, action: body.action }] : [];
  });
}

function flashes(seen: Seen): number {
  return seen.events.filter((event) => event.kind === "lit" && event.part === "led1").length;
}

const oledBoard = { title: "SSD1306 datasheet (Adafruit-hosted copy)", url: "https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf" };
const sh1106 = { title: "SH1106 datasheet (Pololu-hosted copy)", url: "https://www.pololu.com/file/0J1813/SH1106.pdf" };
const dialBoard = { title: "Soldered: rotary encoder board, hardware", url: "https://docs.soldered.com/rotary-encoder/hardware/" };
const picoW = { title: "MicroPython download: Raspberry Pi Pico W", url: "https://micropython.org/download/RPI_PICO_W/" };
const pinout = { title: "Pico pinout", url: "https://pico.pinout.xyz/" };
const transistor = { title: "onsemi PN2222A datasheet", url: "https://www.onsemi.com/pdf/datasheet/pn2222a-d.pdf" };
const otherTransistor = { title: "onsemi P2N2222A datasheet", url: "https://www.onsemi.com/pdf/datasheet/p2n2222a-d.pdf" };
const flyback = { title: "Wikipedia: Flyback diode", url: "https://en.wikipedia.org/wiki/Flyback_diode" };
const motorDisc = { title: "Adafruit: vibrating mini motor disc", url: "https://www.adafruit.com/product/1201" };
const framebufDocs = { title: "MicroPython: framebuf", url: "https://docs.micropython.org/en/latest/library/framebuf.html" };

function guideOf(meter: string[]): BuildGuide {
  return {
    title: "The real shortcut pad",
    intro: "A Pico WH with the kit's 16-key keypad, one dial or two, the small screen and the buzz motor. Each key and dial sends a press to the hub, and the hub decides what it does, so changing a key on the phone never needs a new program. Build it in this order: everything up to the buzz motor needs no soldering, and it works without the motor.",
    parts: [
      { what: "Raspberry Pi Pico WH", count: 1, note: "The H means its pins are already soldered on. The W is the Wi-Fi." },
      { what: "4 by 4 membrane keypad from the starter kit", count: 1, note: "Its ribbon ends in an 8-way socket: eight plug-to-plug jumper wires join it to the breadboard. No soldering." },
      { what: "Dial board (rotary encoder, I2C)", count: 1, note: "A second one is optional. No soldering: each has a lead of its own, below. For the second, slide its first address switch on, so it answers at 0x31, not 0x30." },
      { what: "STEMMA QT to jumper-pin lead", count: 1, note: "One for each dial. Red is 3.3 V, black ground, blue SDA and yellow SCL." },
      { what: "0.96 inch OLED, 128 by 64, four pins", count: 1, note: "Its pins come fitted. Read the four letters printed by them before you wire it: some boards have VCC first and some GND." },
      { what: "Vibrating mini motor disc", count: 1, note: "Its two leads are thin bare wire that won't stay in a breadboard: clamp each in a lever connector with a jumper wire, or solder them. This is the only part that may want soldering, so it is the last step." },
      { what: "Small NPN transistor, a diode and a 1 kilohm resistor", count: 1, note: "From the kit. The transistor's type has to be found first: see the checks. 1 kilohm has bands brown, black, red, then gold, or brown, black, black, brown, brown with five." },
      { what: "Lever connectors", count: 2, note: "One for each of the buzz motor's leads." },
      breadboardPart("The printed case is drawn round a half size one, about 83 by 55 mm. It has 30 columns and the Pico takes 20. A long one is easier while it's on the desk."),
      jumperPart(22),
      meterPart,
      { what: "Micro-USB lead that carries data", count: 1 },
      { what: "USB charger, or a 3 AA battery box with a USB lead and three AA cells", count: 1, note: "For where it will live." },
    ],
    wiring: [
      seatPico,
      feedRails,
      "The I2C bus is I2C0: a wire from GP4 (pin 6) to an empty column to the right of the Pico, which is now the SDA column, and one from GP5 (pin 7) to the next empty column, the SCL column. A Pico pin has only two free holes beside it, and the screen and two dials want three. So wherever it says SDA to GP4 below, use the SDA column, and for SCL to GP5 the SCL column. Done when: the meter beeps from pin 6 to the SDA column and from pin 7 to the SCL column, and not from one column to the other.",
      "The small screen (OLED). Before its first wire, read the four letters printed by its pins. The drawing has VCC first. If yours says GND first, swap those two wires, or tap the screen in the studio and pick its order. Wire by the letters: VCC to the plus rail, GND to the minus rail, SDA to GP4, SCL to GP5. It answers at 0x3C. Done when: the meter beeps from pin 36 to the screen's own VCC, from pin 38 to its GND, from pin 6 to its SDA and from pin 7 to its SCL.",
      "Dial 1, if you have one, by its lead (the pad works without a dial): red to the plus rail (3.3 V only), black to the minus rail, blue (SDA) to GP4, yellow (SCL) to GP5. All three switches off: 0x30. Done when: blue is beside the screen's SDA wire, yellow beside its SCL wire, and the dial's three little switches all sit the same way, at off.",
      "Dial 2, if you fit it: the same four wires, with its first address switch on: 0x31. Done when: its first switch is the only one that differs from dial 1's.",
      "Find out which of the keypad's leads is which before it joins the Pico: push a jumper wire into each of its eight holes. Hold key 1 and find the two leads that beep together. Hold key 2: one of those two beeps again, now with a third lead. That one is row 1, the third lead is column 2, and the one of the first two that stayed quiet is column 1. Keys 3 and A then give columns 3 and 4, and keys 4, 7 and * give rows 2, 3 and 4. Write all eight down. Done when: holding key 5 beeps between the leads you've called row 2 and column 2, and between no others.",
      "Keypad: rows 1 to 4 go to GP6, GP7, GP8, GP9 (pins 9 to 12) and columns 1 to 4 to GP10, GP11, GP12, GP13 (pins 14 to 17). Pin 13 between them is a ground: skip it. On most of these keypads, with the keys facing you and the ribbon at the bottom, the eight leads are in just that order from left to right. Go by what the meter said. Done when: there are four leads on each side of an empty pin 13.",
      "Real push buttons work in the keypad's place, sixteen or only a few, and nothing in the program changes. Skip this line and the next if you're using the keypad. Each button joins its key's row to its key's column, with no resistor. The rows: 1 2 3 A on GP6, 4 5 6 B on GP7, 7 8 9 C on GP8, * 0 # D on GP9. The columns: 1 4 7 * on GP10, 2 5 8 0 on GP11, 3 6 9 # on GP12, A B C D on GP13. So key 1 goes between GP6 and GP10, and key 6 between GP7 and GP12. Done when: you've written two GP numbers beside each button you want.",
      "A button with two legs goes either way round. One with four has them joined inside in two pairs: pressed in across the breadboard's middle gap, the two legs that face each other across the gap are a pair, as the studio's own button is drawn. So use two legs on a diagonal, one to the row's pin and the other to the column's. A pin has two free holes, so run a wire from one button to the next along a row, and down a column. Sixteen want a breadboard of their own. Done when: the meter beeps from the row's pin to the column's pin while you hold that button, and stops when you let go.",
      "Stop here and do the checks and the set-up, as far as Where it will live. The pad is whole without the motor: the lines below are the motor's, and the set-up says when. Done when: a key does something, and the dial if you fitted one.",
      "The buzz motor, last, with the USB lead out. First find the transistor's three legs, as the checks say. GP22 (pin 29) through the 1 kilohm resistor to the transistor's base. The transistor's emitter to the minus rail. Its collector to the motor's blue lead. The motor's red lead to the plus rail, 3.3 V: the maker rates it for 2.5 to 3.8 V, where it takes about 60 mA. Each motor lead is clamped in a lever connector with a jumper wire. Done when: on ohms the meter reads about 1000 from pin 29 to the base, and on continuity it beeps from the emitter to pin 38.",
      "The diode goes across the two motor leads, its striped end on the plus rail side. It takes the kick the motor gives when it is switched off. Done when: the stripe is towards the plus rail, the other end is with the motor's blue lead, and the plus rail to the minus rail still doesn't beep.",
      "Never join the motor straight to a Pico pin: it wants about 60 mA and a pin gives a few. The pin only switches the transistor. Done when: the resistor is the only thing on pin 29.",
    ],
    meter,
    checks: [
      railsApart,
      "Continuity, power still off: GP4 to the OLED's SDA and each dial's SDA beeps, GP5 to each SCL beeps, and GP4 to GP5 does not.",
      "The keypad or your buttons, power still off: with key 1 held, GP6 to GP10 beeps (pins 9 and 14). Key 5 is GP7 to GP11 (pins 10 and 15), key 9 is GP8 to GP12 (pins 11 and 16) and key D is GP9 to GP13 (pins 12 and 17). With nothing held, none of them beeps. A key that beeps between two other pins: swap the leads.",
      railsVolts,
      "The buzz motor's parts, when you come to it: the rest of these are for its transistor and its diode, off the board and joined to nothing.",
      "The transistor: read the letters on its flat face. PN2222A, 2N2222, 2N3904 and S8050 are NPN and right for this. S8550 and 2N3906 are PNP and wrong: put those back. With the flat face towards you and the legs pointing down, those four are emitter, base, collector from left to right. Two are the other way round, collector, base, emitter: one marked P2N2222A, with a P in front, and a BC547.",
      "No letters you can read: on the meter's diode setting, find the leg that reads about 0.6 to 0.7 to both other legs with the red probe on it. That is the base, and red-on-base means NPN. Of the other two, the one that reads slightly higher is the emitter. Black-on-base reading 0.6 means PNP: not this one. Do this even when you can read the letters: if the two disagree, believe the meter.",
      "The diode: on the diode setting it reads about 0.6 one way and nothing the other. The striped end is the one the black probe is on when it reads.",
    ],
    setup: [
      "On the laptop: from micropython.org/download/RPI_PICO_W get the v1.29.0 .uf2 file. Done when: the file is in Downloads.",
      "On the Pico WH: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive called RPI-RP2 appears.",
      "On the laptop: drag the .uf2 file onto the RPI-RP2 drive. Done when: the drive goes away by itself. Once per board.",
      "On the laptop: install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. Done when: the shell at the bottom shows >>>.",
      "On the server, in ~/docker: PICO_GADGETS and LIGHTS (dial 1 dims the room's lights) each need to be on in api/.env, then docker compose up -d --wait api. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows. Done when: the Gadgets page has Add a gadget on it.",
      "On the laptop, the hub's Gadgets page: tap Add a gadget and pick Shortcut pad. Untick Buzz motor until it's wired, and tick Second dial if you've fitted one. Tap Add it. Done when: the box says Set up Shortcut pad.",
      "On the laptop: make its set-up file in that box, save it, and open it in Thonny with the Pico plugged in. Press Run once. Done when: Thonny prints Set up. Restarting. Straight after, Thonny says Connection lost in red: that is the Pico restarting, not a fault. Don't press Stop, which halts the Pico: close Thonny and leave the lead in. Then delete the file from the laptop: it holds the Wi-Fi password.",
      "On the Pico: it joins the Wi-Fi, asks the hub what it is, and fetches its parts' files. Done when: the small screen shows the gadget's name.",
      "On the breadboard: press key 1. Done when: the screen says what the hub did. Once the motor is fitted, it gives one short buzz too.",
      "On the phone, the Gadgets page: press all sixteen keys in turn, from 1 to D, and watch the pad's drawing. Each one does what it's set to, so the lights and the music may change. Done when: each one lights the key of the same name there, and only that one.",
      "If you fitted dial 1, turn it. Done when: the screen shows Lights and a number that follows the dial, with a bar under it.",
      "For the buzz motor, once it's wired: its last lines in the wiring and its checks are all done with the USB lead out. Then plug the pad back in, and on the Gadgets page tap What's fitted under it, tick Buzz motor and tap Save what's fitted. When it says Update ready, tap Update now. Done when: a key that works gives one short buzz.",
      "Where it will live: unplug the laptop and feed it from a USB charger, or from the battery box with three AA cells in it, each one's flat minus end against the spring. Done when: keys still work with the laptop shut.",
      "A case: on the phone, More, Workshop, Models, Design something with Claude, then pick Shortcut pad case and knob under Start from a board case (needs MODEL_DESIGN on) and tap Start. Done when: the keypad, the dial's shaft and the screen all show through the lid.",
    ],
    code: shortcutCode,
    trouble: [
      "The screen stays dark: VCC and GND are the other way round on some of these boards, so go by the printed names. Press Stop, then straight away type from machine import I2C, Pin; I2C(0, sda=Pin(4), scl=Pin(5)).scan() in Thonny's shell: it should list 60.",
      "The picture is two dots to one side with a stripe of noise at the edge: the screen is the SH1106 kind. On the Gadgets page, under the pad's Options, tick The small screen's picture sits two dots to one side (an SH1106 screen), then pull the pad's lead out and put it back.",
      "A dial does nothing: the same line in the shell should list 48 for the first and 49 for the second. Two dials both at 48 means the second one's address switch is still off.",
      "A turn goes the wrong way: nothing is wired wrong. Which way the board counts is one of the things under Couldn't confirm, and putting it right is one line in part_dial.py.",
      "One key gives another's name, or a whole row is dead: two keypad leads are swapped or one is out. Redo the meter check for that key.",
      "It says Key 5 is stuck, or another key's name: that one has read as down for half a minute. The rest still work. Press it a few times to free it. If a whole row or column is named, it's a wire touching another, or a ground pin.",
      "A key answers a moment late, or nothing answers with the keys' leads bundled up: noise on the wires. The pad takes longer to believe a key while it hears any. Keep the eight leads short, and away from a charger's lead.",
      "It says Too many keys at once: three keys held in an L look the same as four on a keypad like this, so the pad takes neither of the two it can't tell apart. Two keys together are fine.",
      "The motor never buzzes, or only weakly: the transistor's collector and emitter are swapped, or GP22 isn't reaching its base. It buzzes all the time and stops for a key: the transistor is a PNP. It never stops at all: the base is touching the plus rail.",
      "Two buzzes on every key: the hub refused the press. The screen says why in the hub's own words.",
      "It shows That isn't my hub or Can't find the hub: the same checks as any gadget: set it up again from the Gadgets page.",
      "Thonny loses the board about 8 seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang, and nothing can switch it off. Type what you need straight after Stop, or press Stop again once it is back. For a new set-up file the same: Stop, then Run straight after. Nothing on the Pico changes until the shell says wrote.",
    ],
    notCovered: [
      "The buzz motor. The studio has no buzz motor: its only motor is a far bigger DC one, the wrong part for a 60 mA disc. So a yellow LED on GP22 stands in for it: one flash is one buzz.",
      "The transistor and the diode. An LED needs neither, so on this board GP22 drives it through a resistor. The real motor always goes through both.",
      "Push buttons in the keypad's place. The studio looks at its own buttons a few dozen times a second and the pad's program checks each row far quicker than that, so buttons drawn in place of the keypad do nothing when you press Play. On a real Pico a button and a key are the same thing: two pins joined.",
      "Wi-Fi and the encrypted connection. The studio's network, socket and ssl are stand-ins, and the pretend hub only counts a level up and down.",
      "Bounce and noise. Real keys chatter for a few thousandths of a second and real wires pick up noise; the program believes a key that's there in eight readings running, 3 ms apart, which the studio never needs.",
    ],
    safety: [
      "Everything here runs from USB's 5 V, three AA cells and the Pico's 3.3 V. Nothing in this build touches mains.",
      "Wire with the USB lead out and the battery box switched off and unplugged, every time you move a wire. The checks with the power off come before the first power-up.",
      "The dials, the screen and the motor go to 3V3(OUT), never VSYS or VBUS: the Pico's pins are not 5 V tolerant, and the dial board is a 3.3 V part.",
      "The motor goes through the transistor with the diode across it, never straight from a pin.",
      "If you solder the motor's leads: that waits for the soldering iron, glasses on, and the board unplugged.",
    ],
    unconfirmed: [
      "Which way the dial's count goes for a clockwise turn, and how many counts one click is: both are from the maker's code, never tried on the board.",
      "Which of the keypad's eight leads is which. Membrane keypads of this kind usually run rows then columns, but check with the meter.",
      "The transistor types in the kit, and their pin order: the PN2222A's and the P2N2222A's are from onsemi's data sheets, the rest from general knowledge, none measured. The motor's 60 mA at 3 V is the maker's figure.",
      "Whether your screen is an SSD1306 or an SH1106. The program takes either, chosen on the Gadgets page.",
      "That all of this fits in a Pico WH's memory beside the encrypted connection: measured on a desktop build of the same MicroPython, never on a board.",
      "Thonny's menu words: read in the source of Thonny 5.0.1, not seen on a screen. Another version may word them differently.",
    ],
  };
}

export function shortcutLesson(number: number, meter: string[]): Lesson {
  return {
    id: "shortcut-pad",
    number,
    title: "Build the shortcut pad",
    about: "A keypad, a dial, a small screen and a buzz on one Pico, each press sent to the hub.",
    board: "full",
    start: shortcutCircuit([dataWire]),
    steps: [
      {
        id: "bus",
        say: "This is the pad's real program: it joins the Wi-Fi, asks the hub what is fitted, then starts each part. The dial's blue SDA wire is missing. Run it: the screen comes up and the dial doesn't. Then wire SDA from the screen's column 33 to the dial's column 38 and run it again.",
        hint: "A blue wire from c33 to c38. The print box then says dial-1 at 0x30.",
        points: { hole: "c38" },
        done: (seen) => coding(seen) && linesOf(seen).includes("dial-1 at 0x30") && linesOf(seen).includes("small screen at 0x3c as an SSD1306"),
      },
      {
        id: "turn",
        say: "The dial board counts its own clicks. The program reads the count 30 times a second, keeps the difference itself and sends it as one turn, so a fast spin is a few sends. Tap the dial and turn it. The hub answers with the new level, and the screen draws it large.",
        points: { part: "dial1" },
        done: (seen) => pressesOf(seen).some((press) => press.button === "dial-1" && press.action === "turn" && press.status === 200),
      },
      {
        id: "press",
        say: "Now press the dial. A click is sent as a press, the screen says what the hub did, and the pad buzzes once because it worked. The studio has no buzz motor, so the yellow LED on GP22 stands in for it: one flash is one buzz.",
        points: { part: "dial1" },
        done: (seen) => pressesOf(seen).some((press) => press.button === "dial-1" && press.action === "down" && press.status === 200) && flashes(seen) >= 1,
      },
      {
        id: "keys",
        say: "The keypad is the kit's own, wired as the real pad is: its four rows on GP6 to GP9 and its four columns on GP10 to GP13. The program pulls one row low at a time and looks along the columns, and sends a key by the name printed on it. Hold key 5.",
        hint: "Hold the 5 among the keys below the board while it runs. The print box shows the press it would post, with the button key-5, and the LED flashes once.",
        points: { part: "kp1" },
        done: (seen) => pressesOf(seen).some((press) => press.button === "key-5" && press.action === "down" && press.status === 200) && flashes(seen) >= 1,
      },
      {
        id: "refused",
        say: "A press the hub turns down buzzes twice. On the pretend hub pick Wrong token, then press the dial again. The screen says the hub refused, and the LED flashes twice.",
        points: { part: "dial1" },
        done: (seen) => pressesOf(seen).some((press) => press.action === "down" && press.status === 401) && flashes(seen) >= 2,
      },
    ],
    after: "That is the pad: parts that only time presses and turns, and a hub that decides what each one means. All sixteen keys go the way key 5 did, each under its own name. The build guide puts it on a real Pico WH, in an order that leaves the one part that may need soldering, the buzz motor, until last.",
    sources: [dialBoard, oledBoard, sh1106, framebufDocs, picoW, pinout, transistor, flyback, motorDisc, otherTransistor],
    guide: guideOf(meter),
  };
}
