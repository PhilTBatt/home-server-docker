import { boardPrograms, boardSaid, gadgetProgram, hubPosts, type BoardSaid, type HubPost } from "./board-files.js";
import { footprint, humidityOf, luxOf, picoPins, pressureOf, stripOf } from "./model.js";
import { breadboardPart, feedRails, jumperPart, meterPart, railsApart, railsVolts, seatPico } from "./guide-lines.js";
import { kitLesson } from "./kit-checks.js";
import { shortcutLesson, shortcutPretend } from "./shortcut-lesson.js";
import { boardParts, boardWires, roomBoxCode } from "./starters.js";
import type { Board, Circuit, Hole, LedColour, Part, Wire, WireColour } from "./model.js";
import type { PinReport } from "./pico-protocol.js";
import type { PartReading, RunFrame } from "./runner.js";

export type LessonEvent = { kind: "burnt" | "smoking" | "pressed" | "released" | "lit" | "dark" | "ran" | "stopped" | "error" | "fault" | "wall"; part?: string; detail?: string; at: number };
export type WandSignal = { kind: "move"; x: number; y: number } | { kind: "gesture"; name: "tap" | "flick-up" | "flick-down" | "twist" | "hold-start" | "hold-end" };
export type PicoSeen = { running: boolean; pins: readonly PinReport[]; text: string; strips: readonly { gpio: number; pixels: Uint8Array }[]; error: { line: number | null; message: string } | null; wand: readonly WandSignal[] };
export type Seen = { circuit: Circuit; frame: RunFrame | null; running: boolean; events: readonly LessonEvent[]; pico: PicoSeen | null };
export type LessonPoint = { part?: string; hole?: string };
export type LessonStep = { id: string; say: string; hint?: string; points?: LessonPoint; done: (seen: Seen) => boolean };
export type BuildGuide = { title: string; intro: string; parts: { what: string; count: number; note?: string }[]; wiring: string[]; meter: string[]; checks: string[]; setup: string[]; code: string; trouble: string[]; notCovered: string[]; safety: string[]; unconfirmed: string[] };
export type Lesson = { id: string; number: number; title: string; about: string; board: Board; start: Circuit; steps: LessonStep[]; after: string; sources: { title: string; url: string }[]; guide?: BuildGuide };
export type PadSignal = { kind: "key"; key: number; down: boolean } | { kind: "mute"; on: boolean };

export const wandKeep = 600;
export const textKeep = 2000;
export const gestureNames = ["tap", "flick-up", "flick-down", "twist", "hold-start", "hold-end"] as const;
export const hubModes = ["normal", "bedtime", "away", "gaming", "coding", "guest"] as const;

const movePattern = /^move (-?[01](?:\.\d{1,3})?) (-?[01](?:\.\d{1,3})?)$/;

export function parseWandLine(line: string): WandSignal | null {
  const text = line.trim();
  const move = movePattern.exec(text);
  if (move !== null) {
    const x = Number(move[1]);
    const y = Number(move[2]);
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return null;
    return { kind: "move", x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
  }
  if (!text.startsWith("gesture ")) return null;
  const name = gestureNames.find((one) => one === text.slice(8));
  return name === undefined ? null : { kind: "gesture", name };
}

export function parsePadLine(line: string): PadSignal | null {
  const text = line.trim();
  const key = /^key ([1-9]) (down|up)$/.exec(text);
  if (key !== null) return { kind: "key", key: Number(key[1]), down: key[2] === "down" };
  if (text === "mute on") return { kind: "mute", on: true };
  if (text === "mute off") return { kind: "mute", on: false };
  return null;
}

export function parseModeLine(line: string): string | null {
  const text = line.trim();
  if (!text.startsWith("mode ")) return null;
  return hubModes.find((one) => one === text.slice(5)) ?? null;
}

export function modeLine(mode: string): string | null {
  return hubModes.some((one) => one === mode) ? `mode ${mode}\n` : null;
}

function isActive(reading: PartReading | undefined): boolean {
  return reading !== undefined && (reading.state === "lit" || reading.state === "sounding" || reading.state === "spinning");
}

function pixelOn(rgb: readonly number[] | undefined, index: number): boolean {
  if (rgb === undefined) return false;
  return (rgb[index * 3] ?? 0) + (rgb[index * 3 + 1] ?? 0) + (rgb[index * 3 + 2] ?? 0) > 0;
}

export function eventsBetween(before: RunFrame | null, after: RunFrame): LessonEvent[] {
  const events: LessonEvent[] = [];
  const at = after.time;
  const earlier = new Map((before?.parts ?? []).map((reading) => [reading.id, reading] as const));
  for (const reading of after.parts) {
    const last = earlier.get(reading.id);
    if (reading.rgb !== undefined) {
      const count = Math.floor(reading.rgb.length / 3);
      for (let index = 0; index < count; index += 1) {
        const now = pixelOn(reading.rgb, index);
        if (now !== pixelOn(last?.rgb, index)) events.push({ kind: now ? "lit" : "dark", part: reading.id, detail: String(index), at });
      }
      continue;
    }
    if (reading.state === "burnt" && last?.state !== "burnt") events.push({ kind: "burnt", part: reading.id, at });
    if (reading.state === "smoking" && last?.state !== "smoking") events.push({ kind: "smoking", part: reading.id, at });
    if (isActive(reading) && !isActive(last)) events.push({ kind: "lit", part: reading.id, at });
    if (!isActive(reading) && isActive(last)) events.push({ kind: "dark", part: reading.id, at });
  }
  const known = new Set((before?.faults ?? []).map((fault) => `${fault.part} ${fault.kind}`));
  for (const fault of after.faults) {
    if (!known.has(`${fault.part} ${fault.kind}`)) events.push({ kind: "fault", part: fault.part, detail: fault.kind, at });
  }
  return events;
}

const picoHoles = footprint("pico", "half", "c1", 0) as Hole[];

function pico(): Part {
  return { id: "pico1", kind: "pico", at: [...picoHoles] };
}

function led(id: string, from: Hole, to: Hole, colour: LedColour): Part {
  return { id, kind: "led", at: [from, to], colour };
}

function resistor(id: string, from: Hole, to: Hole, value: number): Part {
  return { id, kind: "resistor", at: [from, to], value };
}

function button(id: string, column: number): Part {
  return { id, kind: "button", at: [`e${column}`, `e${column + 2}`, `f${column}`, `f${column + 2}`] };
}

function circuit(board: Board, parts: Part[], wires: readonly (readonly [Hole, Hole, WireColour])[], code = ""): Circuit {
  const made: Wire[] = wires.map(([from, to, colour], index) => ({ id: `w${index + 1}`, from, to, colour }));
  return { v: 1, board, parts, wires: made, code };
}

function live(seen: Seen): seen is Seen & { frame: RunFrame } {
  return seen.running && seen.frame !== null && seen.frame.solved;
}

function reading(seen: Seen, id: string): PartReading | null {
  return seen.frame?.parts.find((one) => one.id === id) ?? null;
}

function part(seen: Seen, id: string): Part | null {
  return seen.circuit.parts.find((one) => one.id === id) ?? null;
}

function isLit(seen: Seen, id: string): boolean {
  return live(seen) && reading(seen, id)?.state === "lit";
}

function ampsOf(seen: Seen, id: string): number {
  return Math.abs(reading(seen, id)?.amps ?? 0);
}

function hasFault(seen: Seen, kind: string): boolean {
  return live(seen) && seen.frame.faults.some((fault) => fault.kind === kind);
}

function clean(seen: Seen): boolean {
  return live(seen) && seen.frame.faults.length === 0;
}

function thisRun(seen: Seen): LessonEvent[] {
  let from = 0;
  seen.events.forEach((event, index) => {
    if (event.kind === "ran") from = index;
  });
  return seen.events.slice(from);
}

function settled(seen: Seen): LessonEvent[] {
  const events = thisRun(seen);
  const ran = events[0]?.kind === "ran" ? events[0].at : -Infinity;
  return events.filter((event) => !((event.kind === "lit" || event.kind === "dark") && event.at < ran + 0.1));
}

function linesOf(seen: Seen): string[] {
  if (seen.pico === null) return [];
  return seen.pico.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
}

function coding(seen: Seen): seen is Seen & { frame: RunFrame; pico: PicoSeen } {
  return live(seen) && seen.pico !== null && seen.pico.error === null;
}

function inOrder(lines: readonly string[], wanted: readonly string[]): boolean {
  let next = 0;
  for (const line of lines) {
    if (line === wanted[next]) next += 1;
    if (next === wanted.length) return true;
  }
  return wanted.length === 0;
}

function pinOf(seen: Seen, gpio: number): PinReport | null {
  return seen.pico?.pins.find((pin) => pin.gpio === gpio) ?? null;
}

function pixelsOf(seen: Seen, id: string): number[][] {
  const rgb = reading(seen, id)?.rgb ?? [];
  const pixels: number[][] = [];
  for (let index = 0; index + 2 < rgb.length; index += 3) pixels.push([rgb[index] ?? 0, rgb[index + 1] ?? 0, rgb[index + 2] ?? 0]);
  return pixels;
}

function total(pixel: readonly number[]): number {
  return pixel.reduce((sum, one) => sum + one, 0);
}

function matches(event: LessonEvent, kind: LessonEvent["kind"], id: string, detail?: string): boolean {
  return event.kind === kind && event.part === id && (detail === undefined || event.detail === detail);
}

function follows(events: readonly LessonEvent[], buttonId: string, lightId: string, within: number, detail?: string): number {
  const presses = events.filter((event) => matches(event, "pressed", buttonId));
  const releases = events.filter((event) => matches(event, "released", buttonId));
  const lit = events.filter((event) => matches(event, "lit", lightId, detail));
  const dark = events.filter((event) => matches(event, "dark", lightId, detail));
  const near = (times: readonly LessonEvent[], from: number): boolean => times.some((event) => event.at >= from - 1e-9 && event.at <= from + within);
  if (lit.some((event) => !presses.some((press) => event.at >= press.at - 1e-9 && event.at <= press.at + within))) return 0;
  let good = 0;
  for (const press of presses) {
    const release = releases.find((event) => event.at >= press.at);
    if (release !== undefined && near(lit, press.at) && near(dark, release.at)) good += 1;
  }
  return good;
}

function steady(events: readonly LessonEvent[], id: string, gap: number, slack: number, count: number): boolean {
  const flips = events.filter((event) => matches(event, "lit", id) || matches(event, "dark", id));
  let run = 0;
  for (let index = 1; index < flips.length; index += 1) {
    const between = (flips[index] as LessonEvent).at - (flips[index - 1] as LessonEvent).at;
    run = Math.abs(between - gap) <= slack ? run + 1 : 0;
    if (run >= count) return true;
  }
  return false;
}

function numbersAfter(line: string, word: string, count: number): number[] | null {
  if (!line.startsWith(`${word} `)) return null;
  const values = line.slice(word.length + 1).split(/\s+/).map(Number);
  return values.length === count && values.every((value) => Number.isFinite(value)) ? values : null;
}

function lastWall(seen: Seen): LessonEvent | null {
  for (let index = seen.events.length - 1; index >= 0; index -= 1) {
    const event = seen.events[index] as LessonEvent;
    if (event.kind === "wall") return event;
  }
  return null;
}

function lastMode(seen: Seen): string | null {
  const lines = linesOf(seen);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const mode = parseModeLine(lines[index] as string);
    if (mode !== null) return mode;
  }
  return null;
}

function inMode(seen: Seen, mode: string): boolean {
  return coding(seen) && seen.pico.running && lastMode(seen) === mode && lastWall(seen)?.detail === `mode ${mode}`;
}

function degrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

const vishayLed = { title: "Vishay TLHR540x / TLHY540x 5 mm LED datasheet", url: "https://wwwlegacy.vishay.com/docs/83012/tlhr540x_tlhy540x.pdf" };
const blueLed = { title: "Kingbright WP7113QBC/D blue 5 mm LED datasheet", url: "https://www.kingbrightusa.com/images/catalog/SPEC/WP7113QBC-D.pdf" };
const yageo = { title: "Yageo CFR carbon film resistor specification", url: "https://cdn.sparkfun.com/assets/a/9/3/0/e/yageo-cfr_datasheet.pdf" };
const eSeries = { title: "Wikipedia: E series of preferred numbers", url: "https://en.wikipedia.org/wiki/E_series_of_preferred_numbers" };
const breadboardGuide = { title: "SparkFun: How to use a breadboard", url: "https://learn.sparkfun.com/tutorials/how-to-use-a-breadboard" };
const breadboardBasics = { title: "Adafruit: Breadboards for beginners", url: "https://learn.adafruit.com/breadboards-for-beginners/breadboards" };
const breadboardWiki = { title: "Wikipedia: Breadboard", url: "https://en.wikipedia.org/wiki/Breadboard" };
const pullUps = { title: "SparkFun: Pull-up resistors", url: "https://learn.sparkfun.com/tutorials/pull-up-resistors/all" };
const rp2040 = { title: "RP2040 datasheet, section 5.5.3", url: "https://pip-assets.raspberrypi.com/categories/814-rp2040/documents/RP-008371-DS-2-rp2040-datasheet.pdf" };
const picoSheet = { title: "Raspberry Pi Pico datasheet", url: "https://pip-assets.raspberrypi.com/categories/610-raspberry-pi-pico/documents/RP-008307-DS-3-pico-datasheet.pdf" };
const picoPinout = { title: "Pico pinout", url: "https://pico.pinout.xyz/" };
const pinDocs = { title: "MicroPython: machine.Pin", url: "https://docs.micropython.org/en/latest/library/machine.Pin.html" };
const timeDocs = { title: "MicroPython: time", url: "https://docs.micropython.org/en/latest/library/time.html" };
const quickRef = { title: "MicroPython: quick reference for the RP2", url: "https://docs.micropython.org/en/latest/rp2/quickref.html" };
const i2cDocs = { title: "MicroPython: machine.I2C", url: "https://docs.micropython.org/en/latest/library/machine.I2C.html" };
const neopixelDocs = { title: "MicroPython: neopixel", url: "https://docs.micropython.org/en/latest/library/neopixel.html" };
const selectDocs = { title: "MicroPython: select", url: "https://docs.micropython.org/en/latest/library/select.html" };
const usbLib = { title: "micropython-lib: USB device packages", url: "https://github.com/micropython/micropython-lib/blob/master/micropython/usb/README.md" };
const debouncing = { title: "Adafruit: Debouncing", url: "https://learn.adafruit.com/make-it-switch/debouncing" };
const omron = { title: "Omron B3F tactile switch datasheet", url: "https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf" };
const capacitors = { title: "SparkFun: Capacitors", url: "https://learn.sparkfun.com/tutorials/capacitors" };
const pn2222a = { title: "onsemi PN2222A datasheet", url: "https://www.onsemi.com/pdf/datasheet/pn2222a-d.pdf" };
const irlz44n = { title: "Infineon IRLZ44NPbF datasheet", url: "https://www.infineon.com/dgdl/irlz44npbf.pdf?fileId=5546d462533600a40153567217c32725" };
const buzzerSheet = { title: "TMB12A05 active buzzer datasheet", url: "https://www.electrokit.com/upload/quick/0a/0c/a15b_41037353-tds.pdf" };
const flyback = { title: "Wikipedia: Flyback diode", url: "https://en.wikipedia.org/wiki/Flyback_diode" };
const motorLesson = { title: "Adafruit: DC motors, breadboard layout", url: "https://learn.adafruit.com/adafruit-arduino-lesson-13-dc-motors/breadboard-layout" };
const pololuMotor = { title: "Pololu 1117: 130-size brushed DC motor", url: "https://www.pololu.com/product/1117" };
const ws2812b = { title: "WS2812B datasheet (Adafruit-hosted copy)", url: "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf" };
const ws2812bNew = { title: "Worldsemi WS2812B-V5/W datasheet", url: "https://learn.watterott.com/kb/ws281x/WS2812B-v5.pdf" };
const stripPractice = { title: "Adafruit NeoPixel Uberguide: best practices", url: "https://learn.adafruit.com/adafruit-neopixel-uberguide/best-practices" };
const stripPower = { title: "Adafruit NeoPixel Uberguide: powering NeoPixels", url: "https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels" };
const stripBasics = { title: "Adafruit NeoPixel Uberguide: basic connections", url: "https://learn.adafruit.com/adafruit-neopixel-uberguide/basic-connections" };
const levelShifter = { title: "Adafruit 1787: 74AHCT125 level shifter", url: "https://www.adafruit.com/product/1787" };
const usbWiki = { title: "Wikipedia: USB hardware", url: "https://en.wikipedia.org/wiki/USB_hardware" };
const wireTable = { title: "PowerStream: wire gauge table", url: "https://www.powerstream.com/Wire_Size.htm" };
const fuseWiki = { title: "Wikipedia: Fuse (electrical)", url: "https://en.wikipedia.org/wiki/Fuse_(electrical)" };
const meter = { title: "SparkFun: How to use a multimeter", url: "https://learn.sparkfun.com/tutorials/how-to-use-a-multimeter" };
const mpuSpec = { title: "TDK MPU-6000/6050 product specification", url: "https://product.tdk.com/system/files/dam/doc/product/sensor/mortion-inertial/imu/data_sheet/mpu-6000-datasheet1.pdf" };
const mpuRegisters = { title: "MPU-6000/6050 register map", url: "https://cdn.sparkfun.com/datasheets/Sensors/Accelerometers/RM-MPU-6000A.pdf" };
const gy521 = { title: "GY-521 module page", url: "https://protosupplies.com/product/mpu-6050-gy-521-3-axis-accel-gryo-sensor-module/" };
const filterArticle = { title: "Pieter-Jan: the complementary filter", url: "https://www.pieter-jan.com/node/11" };
const aaWiki = { title: "Wikipedia: AA battery", url: "https://en.wikipedia.org/wiki/AA_battery" };
const greenLed = { title: "Vishay TLHG540x green 5 mm LED datasheet (older revision)", url: "https://www.farnell.com/datasheets/2049542.pdf" };
const brightGreenLed = { title: "Kingbright WP7113VGC/Z green 5 mm LED datasheet", url: "https://www.mouser.com/datasheet/2/216/wp7113vgc-z-1173778.pdf" };
const p2n2222a = { title: "onsemi P2N2222A datasheet", url: "https://www.onsemi.com/pdf/datasheet/p2n2222a-d.pdf" };
const pwmDocs = { title: "MicroPython: machine.PWM", url: "https://docs.micropython.org/en/latest/library/machine.PWM.html" };
const colourCode = { title: "Wikipedia: Electronic color code", url: "https://en.wikipedia.org/wiki/Electronic_color_code" };
const ahct125 = { title: "TI SN74AHCT125 datasheet", url: "https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf" };
const picoMicroPython = { title: "Raspberry Pi: MicroPython on the Pico", url: "https://www.raspberrypi.com/documentation/microcontrollers/micropython.html" };
const firmware = { title: "MicroPython download: Raspberry Pi Pico", url: "https://micropython.org/download/RPI_PICO/" };
const firmwareW = { title: "MicroPython download: Raspberry Pi Pico W", url: "https://micropython.org/download/RPI_PICO_W/" };
const firmware2 = { title: "MicroPython download: Raspberry Pi Pico 2", url: "https://micropython.org/download/RPI_PICO2/" };
const picoSeries = { title: "Raspberry Pi: Pico-series microcontrollers", url: "https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html" };
const bootDocs = { title: "MicroPython: reset and boot sequence", url: "https://docs.micropython.org/en/latest/reference/reset_boot.html" };
const thonny = { title: "Thonny", url: "https://thonny.org/" };
const thonnyPico = { title: "Thonny wiki: MicroPython", url: "https://github.com/thonny/thonny/wiki/MicroPython" };
const setupSources = [picoMicroPython, firmware, firmwareW, firmware2, picoSeries, bootDocs, thonny, thonnyPico];

const picoSetup = [
  "Get the firmware the studio runs: on micropython.org/download/RPI_PICO, the v1.29.0 .uf2 file (RPI_PICO-20260824-v1.29.0.uf2). It is for the original Pico, with the RP2040 chip. A Pico W takes the v1.29.0 file from the RPI_PICO_W page instead.",
  "Hold the BOOTSEL button on the Pico while you plug its USB lead into the laptop. Let go when a drive called RPI-RP2 appears.",
  "If the drive is called RP2350 instead, it is a Pico 2, a different chip. It needs the v1.29.0 file from the RPI_PICO2 page, RPI_PICO2-20260824-v1.29.0.uf2, not the Pico's. The studio simulates the original Pico (RP2040) only.",
  "Drag the .uf2 file onto RPI-RP2. The drive goes away and the Pico restarts running MicroPython. This is needed once per Pico.",
  "Install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. The shell at the bottom should show the >>> prompt.",
  "Copy the code below into a new Thonny file and press Run: printed lines appear in the shell. Ctrl-C in the shell stops it.",
  "To keep it, save it onto the Pico, not the laptop, as main.py. MicroPython runs main.py at every power-up, so it then starts without Thonny. Stop it before saving a new version.",
];

const meterPrimer = [
  "Black lead in COM, red in the socket marked V (often mAVΩ), never 10 A. Set the dial before the probes touch anything: on mA or A the meter is a near short, and across a supply it blows its fuse or, on a cheap meter whose 10 A socket has none, harms the meter. These builds never need current.",
  "Continuity: the setting marked with a diode symbol and sound waves. Touch the probes together and it beeps. Use it with the power off. To reach a pin of a Pico that's in a breadboard, touch its soldered pad on top of the Pico.",
  "DC volts: V with a straight line. Black probe on ground, red on the point you are reading. A minus sign means the probes are the other way round.",
  "Ohms: Ω, power off. Other parts wired across the one you measure change the reading; lift one leg if the number looks wrong.",
  "Diode: a triangle against a bar, often the same place on the dial as continuity and changed with a button. Across a diode it shows about 0.6 one way round and nothing the other. Use it with the power off.",
];

const pullCode = `from machine import Pin
import time

key = Pin(15, Pin.IN)

while True:
    print("key", key.value())
    time.sleep_ms(100)
`;

const countCode = `from machine import Pin
import time

key = Pin(15, Pin.IN, Pin.PULL_UP)
presses = 0

while True:
    if key.value() == 0:
        presses += 1
        print("presses", presses)
    time.sleep_ms(10)
`;

const driveCode = `from machine import Pin
import time

drive = Pin(15, Pin.OUT)

while True:
    drive.on()
    time.sleep_ms(1500)
    drive.off()
    time.sleep_ms(500)
`;

const blinkCode = `from machine import Pin
import time

red = Pin(15, Pin.OUT)

while True:
    red.toggle()
    time.sleep_ms(500)
`;

const blockingCode = `from machine import Pin
import time

a = Pin(16, Pin.IN, Pin.PULL_UP)
b = Pin(17, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)
yellow = Pin(14, Pin.OUT)

while True:
    if a.value() == 0:
        red.toggle()
        while a.value() == 0:
            time.sleep_ms(10)
    if b.value() == 0:
        yellow.on()
        time.sleep_ms(2000)
        yellow.off()
    time.sleep_ms(10)
`;

const stripCode = `from machine import Pin
import neopixel, time

np = neopixel.NeoPixel(Pin(0), 8)
np[0] = (40, 0, 0)
np.write()

while True:
    time.sleep_ms(100)
`;

const powerCode = `from machine import Pin
import neopixel, time

COUNT = 30
LEVEL = 255

np = neopixel.NeoPixel(Pin(0), COUNT)
np.fill((LEVEL, LEVEL, LEVEL))
np.write()

while True:
    time.sleep_ms(200)
`;

const padCode = `from machine import Pin
import neopixel, time

KEYS = [16, 17, 18, 19]
MUTE = 4

pins = [Pin(n, Pin.IN, Pin.PULL_UP) for n in KEYS]
np = neopixel.NeoPixel(Pin(0), len(KEYS))
state = [1] * len(KEYS)
since = [time.ticks_ms()] * len(KEYS)
muted = False

def down(key):
    print("key", key, "down")

def up(key):
    print("key", key, "up")

while True:
    now = time.ticks_ms()
    for i, pin in enumerate(pins):
        level = pin.value()
        if level != state[i] and time.ticks_diff(now, since[i]) > 20:
            state[i] = level
            since[i] = now
            if level == 0:
                down(i + 1)
            else:
                up(i + 1)
    time.sleep_ms(5)
`;

const padGuideCode = `from machine import Pin
import neopixel, time

KEYS = [16, 17, 18, 19]
MUTE = 4
DIM = (0, 12, 20)
RED = (30, 0, 0)
OFF = (0, 0, 0)

pins = [Pin(n, Pin.IN, Pin.PULL_UP) for n in KEYS]
np = neopixel.NeoPixel(Pin(0), len(KEYS))
state = [1] * len(KEYS)
since = [time.ticks_ms()] * len(KEYS)
muted = False

def show(key, colour):
    np[key - 1] = colour
    np.write()

def down(key):
    global muted
    print("key", key, "down")
    if key == MUTE:
        muted = not muted
        print("mute", "on" if muted else "off")
        show(key, RED if muted else DIM)
    else:
        show(key, DIM)

def up(key):
    print("key", key, "up")
    if key == MUTE and muted:
        return
    show(key, OFF)

np.fill(OFF)
np.write()

while True:
    now = time.ticks_ms()
    for i, pin in enumerate(pins):
        level = pin.value()
        if level != state[i] and time.ticks_diff(now, since[i]) > 20:
            state[i] = level
            since[i] = now
            if level == 0:
                down(i + 1)
            else:
                up(i + 1)
    time.sleep_ms(5)
`;

const lightsCode = `from machine import Pin
import neopixel, select, sys, time

COUNT = 30
LOOKS = {
    "normal": (255, 180, 100),
    "bedtime": (255, 180, 100),
    "away": (255, 180, 100),
    "gaming": (255, 60, 0),
    "coding": (60, 80, 130),
    "guest": (50, 130, 80),
}

np = neopixel.NeoPixel(Pin(0), COUNT)
listen = select.poll()
listen.register(sys.stdin, select.POLLIN)
typed = ""

def heard(line):
    return None

def read_mode():
    global typed
    while listen.poll(0):
        letter = sys.stdin.read(1)
        if letter != "\\n":
            typed = (typed + letter)[-24:]
            continue
        name = heard(typed)
        typed = ""
        if name is not None:
            return name
    return None

def show(name):
    np.fill(LOOKS[name])
    np.write()

mode = "normal"
show(mode)
print("mode", mode)

while True:
    now = read_mode()
    if now is not None and now != mode:
        mode = now
        print("mode", mode)
        show(mode)
    time.sleep_ms(5)
`;

const lightsGuideCode = `from machine import Pin
import neopixel, select, sys, time

COUNT = 60
SUPPLY_MA = 2000
LOOKS = {
    "normal": (255, 180, 100),
    "bedtime": (40, 12, 0),
    "away": (0, 0, 0),
    "gaming": (255, 60, 0),
    "coding": (60, 80, 130),
    "guest": (50, 130, 80),
}

np = neopixel.NeoPixel(Pin(0), COUNT)
listen = select.poll()
listen.register(sys.stdin, select.POLLIN)
typed = ""

def heard(line):
    words = line.split()
    if len(words) == 2 and words[0] == "mode" and words[1] in LOOKS:
        return words[1]
    return None

def read_mode():
    global typed
    while listen.poll(0):
        letter = sys.stdin.read(1)
        if letter != "\\n":
            typed = (typed + letter)[-24:]
            continue
        name = heard(typed)
        typed = ""
        if name is not None:
            return name
    return None

def capped(colour):
    r, g, b = colour
    each = 1 + (r + g + b) * 20 / 255
    most = SUPPLY_MA * 0.8 / COUNT
    if each <= most:
        return colour
    scale = (most - 1) / (each - 1)
    return (int(r * scale), int(g * scale), int(b * scale))

def show(name):
    np.fill(capped(LOOKS[name]))
    np.write()

head = 0
drawn = time.ticks_ms()

def chase():
    global head
    dim = capped(LOOKS["gaming"])
    low = (dim[0] // 8, dim[1] // 8, dim[2] // 8)
    for i in range(COUNT):
        np[i] = dim if (i - head) % COUNT < 6 else low
    np.write()
    head = (head + 1) % COUNT

mode = "normal"
show(mode)
print("mode", mode)

while True:
    now = read_mode()
    if now is not None and now != mode:
        mode = now
        print("mode", mode)
        show(mode)
    if mode == "gaming" and time.ticks_diff(time.ticks_ms(), drawn) >= 50:
        drawn = time.ticks_ms()
        chase()
    time.sleep_ms(5)
`;

const gloveCode = `from machine import Pin, I2C
import struct, time, math

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
grab = Pin(16, Pin.IN, Pin.PULL_UP)
ADDR = 0x68
GYRO = 131

print("found", bus.scan())

def read():
    raw = struct.unpack(">7h", bus.readfrom_mem(ADDR, 0x3B, 14))
    ax, ay, az = raw[0] / 16384, raw[1] / 16384, raw[2] / 16384
    gx, gy, gz = raw[4] / GYRO, raw[5] / GYRO, raw[6] / GYRO
    return ax, ay, az, gx, gy, gz

while True:
    ax, ay, az, gx, gy, gz = read()
    print("acc", ax, ay, az)
    time.sleep_ms(100)
`;

const gloveGuideCode = `from machine import Pin, I2C
import struct, time, math

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
grab = Pin(16, Pin.IN, Pin.PULL_UP)
ADDR = 0x68
GYRO = 65.5
STEP = 20

if ADDR not in bus.scan():
    raise OSError("no sensor at 0x68: check SDA, SCL and power")
bus.writeto_mem(ADDR, 0x6B, b"\\x00")
bus.writeto_mem(ADDR, 0x1B, b"\\x08")
time.sleep_ms(100)

def read():
    raw = struct.unpack(">7h", bus.readfrom_mem(ADDR, 0x3B, 14))
    ax, ay, az = raw[0] / 16384, raw[1] / 16384, raw[2] / 16384
    gx, gy, gz = raw[4] / GYRO, raw[5] / GYRO, raw[6] / GYRO
    return ax, ay, az, gx, gy, gz

bias = [0.0, 0.0, 0.0]
for n in range(50):
    sample = read()
    for k in range(3):
        bias[k] += sample[3 + k] / 50
    time.sleep_ms(10)

pitch = 0.0
roll = 0.0
yaw = 0.0
level = 0.0
last = time.ticks_ms()
sent = None
was = 1
went = last
holding = False
flicked = time.ticks_add(last, -1000)
twisting = False
flipped = False

while True:
    now = time.ticks_ms()
    dt = time.ticks_diff(now, last) / 1000
    last = now
    ax, ay, az, gx, gy, gz = read()
    gx -= bias[0]
    gy -= bias[1]
    gz -= bias[2]
    if az < -0.5:
        flipped = True
    elif flipped and az > 0.5:
        flipped = False
        pitch = math.degrees(math.atan2(ay, az))
        roll = math.degrees(math.atan2(ax, az))
        level = pitch
        yaw = 0.0
        print("centre")
    if not flipped:
        pitch = 0.98 * (pitch + gx * dt) + 0.02 * math.degrees(math.atan2(ay, az))
        roll = 0.98 * (roll - gy * dt) + 0.02 * math.degrees(math.atan2(ax, az))
        yaw += gz * dt
        x = max(-1, min(1, -yaw / 25))
        y = max(-1, min(1, -(pitch - level) / 15))
        point = (round(x, 2), round(y, 2))
        if point != sent:
            sent = point
            print("move %.2f %.2f" % point)
        if abs(gx) > 300 and time.ticks_diff(now, flicked) > 700:
            flicked = now
            print("gesture", "flick-up" if gx > 0 else "flick-down")
        if not twisting and abs(roll) > 35:
            twisting = True
        elif twisting and abs(roll) < 15:
            twisting = False
            print("gesture twist")
    pressed = grab.value()
    if pressed != was and time.ticks_diff(now, went) > 20:
        was = pressed
        went = now
        if pressed == 1:
            print("gesture", "hold-end" if holding else "tap")
            holding = False
    if was == 0 and not holding and time.ticks_diff(now, went) > 300:
        holding = True
        print("gesture hold-start")
    time.sleep_ms(STEP)
`;

const scanCode = `from machine import I2C, Pin
import time

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)

while True:
    print("found", [hex(address) for address in i2c.scan()])
    time.sleep(1)
`;

const reedCode = `from machine import Pin
import time

reed = Pin(14, Pin.IN, Pin.PULL_UP)

while True:
    time.sleep_ms(500)
    print("open", reed.value() == 1)
`;

function boardStart(id: string, without: readonly string[], code: string, tweak: (part: Part) => Part = (part) => part): Circuit {
  return {
    v: 1,
    board: "full",
    parts: (boardParts[id] ?? []).map((one) => tweak({ ...one, at: [...one.at] })),
    wires: (boardWires[id] ?? []).filter((wire) => !without.includes(wire.id)).map((wire) => ({ ...wire })),
    code,
  };
}

function postsOf(seen: Seen): HubPost[] {
  return seen.pico === null ? [] : hubPosts(seen.pico.text.replace(/\r/g, ""));
}

function readingsOf(post: HubPost | undefined, board: string): Record<string, unknown> | null {
  if (post === undefined || typeof post.body !== "object" || post.body === null) return null;
  const body = post.body as Record<string, unknown>;
  const readings = body.readings;
  if (body.v !== 1 || body.board !== board || typeof body.uptime !== "number" || typeof readings !== "object" || readings === null) return null;
  return readings as Record<string, unknown>;
}

function taken(seen: Seen, board: string, keys: readonly string[], test: (readings: Record<string, unknown>) => boolean = () => true): boolean {
  if (!coding(seen)) return false;
  return postsOf(seen).some((post) => {
    const readings = readingsOf(post, board);
    return post.status === 204 && readings !== null && Object.keys(readings).sort().join() === [...keys].sort().join() && test(readings);
  });
}

function lastTaken(seen: Seen, board: string): Record<string, unknown> | null {
  const posts = postsOf(seen);
  const last = posts[posts.length - 1];
  return coding(seen) && last !== undefined && last.status === 204 ? readingsOf(last, board) : null;
}

function found(seen: Seen, wanted: string): boolean {
  const lines = linesOf(seen).filter((line) => line.startsWith("found "));
  return coding(seen) && lines[lines.length - 1] === `found ${wanted}`;
}

function airLine(seen: Seen, test: (temp: number, humidity: number) => boolean = () => true): boolean {
  const sensor = part(seen, "sht1");
  if (!coding(seen) || sensor === null) return false;
  const lines = linesOf(seen).filter((line) => line.startsWith("air "));
  const air = numbersAfter(lines[lines.length - 1] ?? "", "air", 2);
  if (air === null) return false;
  const [temp, humidity] = air as [number, number];
  return Math.abs(temp - (sensor.value ?? 0)) <= 0.2 && Math.abs(humidity - humidityOf(sensor.set ?? 0)) <= 0.5 && test(temp, humidity);
}

function lastLine(seen: Seen, word: string): string | null {
  const lines = linesOf(seen).filter((line) => line.startsWith(`${word} `));
  return lines.length === 0 ? null : (lines[lines.length - 1] as string).slice(word.length + 1);
}

function joinedToGround(seen: Seen, hole: Hole): boolean {
  const nets = new Map<string, string>();
  const find = (strip: string): string => {
    let top = strip;
    while (nets.has(top)) top = nets.get(top) as string;
    return top;
  };
  for (const wire of seen.circuit.wires) {
    const a = find(stripOf(wire.from));
    const b = find(stripOf(wire.to));
    if (a !== b) nets.set(a, b);
  }
  const board = part(seen, "pico1");
  if (board === null) return false;
  return picoPins.some((pin) => pin.role === "gnd" && find(stripOf(board.at[pin.pin - 1] as Hole)) === find(stripOf(hole)));
}

const sensorHub = "The hub is pretend, and so is the Wi-Fi: a simulated Pico has no radio. Each post is shown here and goes nowhere.";
const pico2w = { title: "The Pi Hut: Raspberry Pi Pico 2 W", url: "https://thepihut.com/products/raspberry-pi-pico-2-w" };
const firmware2w = { title: "MicroPython download: Raspberry Pi Pico 2 W", url: "https://micropython.org/download/RPI_PICO2_W/" };
const sht40Board = { title: "The Pi Hut: Adafruit Sensirion SHT40", url: "https://thepihut.com/products/adafruit-sensirion-sht40-temperature-humidity-sensor-stemma-qt-qwiic" };
const bh1750Board = { title: "The Pi Hut: Adafruit BH1750 light sensor", url: "https://thepihut.com/products/adafruit-bh1750-light-sensor-stemma-qt-qwiic" };
const miniPir = { title: "The Pi Hut: breadboard-friendly mini PIR motion sensor", url: "https://thepihut.com/products/breadboard-friendly-mini-pir-motion-sensor-with-3-pin-header" };
const doorContact = { title: "The Pi Hut: magnetic contact switch (door sensor)", url: "https://thepihut.com/collections/adafruit-sensors/products/magnetic-contact-switch-door-sensor" };
const dryFilament = { title: "Bambu Lab wiki: drying filament", url: "https://wiki.bambulab.com/en/filament-acc/filament/dry-filament" };
const sensorSources = [pico2w, firmware2w, quickRef, pinDocs, meter, picoMicroPython, picoSeries, bootDocs, thonny, thonnyPico];

const boardFirst: readonly string[] = [
  "On the laptop: from micropython.org/download/RPI_PICO2_W get RPI_PICO2_W-20260824-v1.29.0.uf2. It is MicroPython v1.29.0, the version the studio runs, built for the Pico 2 W. Done when: the file is in Downloads.",
  "On the Pico 2 W: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive called RP2350 appears on the laptop.",
  "On the laptop: drag the .uf2 file onto the RP2350 drive. Done when: the drive goes away by itself. This is needed once per board.",
  "On the laptop: install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. Done when: the shell at the bottom shows >>>.",
];

type BoardGadget = { kind: string; ticked?: string; shows: string };

const bareCase = "It is drawn for a bare Pico lying flat. Yours has pins under it with wires pushed onto them, so measure how far those hang down, and under What should change? say so.";

function sensorSetup(gadget: BoardGadget, box: string, place: string): string[] {
  return [
    ...boardFirst,
    "On the server, in ~/docker, once for all your boards: PICO_GADGETS and SENSORS need to be on in api/.env, then docker compose up -d --wait api. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows. Done when: the Gadgets page has Add a gadget on it.",
    `On the laptop: open the hub's Gadgets page, tap Add a gadget, pick ${gadget.kind}${gadget.ticked === undefined ? "" : ` (${gadget.ticked} is ticked already)`} and tap Add it. Then make its set-up file: type the Wi-Fi's name and password and the server's address at home, and save it. Done when: gadget-setup.py is in the laptop's Downloads.`,
    "In Thonny: open gadget-setup.py and press Run, once. That is the only file this board needs. Done when: the shell prints Set up. Restarting. Straight after, Thonny says Connection lost in red: that is the Pico restarting, not a fault. Don't press Stop, which halts the Pico: close Thonny and leave the lead in.",
    "On the laptop: delete gadget-setup.py. It holds your Wi-Fi password and the board's token. Done when: it is nowhere on the laptop or in the repo.",
    `On the phone: give it two or three minutes. The board fetches its own program from the hub by itself and restarts once more. Then look at the Gadgets page. Done when: the ${gadget.kind.toLowerCase()} says Heard just now, and the version it runs is the newest. If it says Update ready instead, the set-up file was made more than fifteen minutes before it ran: tap Update now and it fetches the files then.`,
    `On the phone: open My room, then Sensors. Done when: the ${gadget.kind.toLowerCase()} is there and shows ${gadget.shows}.`,
    "Where it will live: unplug it from the laptop and feed it from any USB charger. It starts by itself, and from now on a new version of its program comes over the Wi-Fi: the Gadgets page says Update ready and you tap it. Done when: readings keep arriving with the laptop shut.",
    place,
    `A case: search the models page for "Pico 2 W case", or on the phone, More, Workshop, Models, Design something with Claude, then pick ${box} under Start from a board case (needs MODEL_DESIGN on) and tap Start. ${bareCase} Done when: the board sits in it, pins and wires too, with its USB socket reachable.`,
  ];
}

const sensorTrouble = [
  "The Gadgets page never says Heard just now: the Wi-Fi's name or password, or the server's address at home, was wrong in the set-up file, or the board is out of range. A Pico 2 W joins 2.4 GHz networks only. Make a new set-up file on the Gadgets page and run that one.",
  "It was heard and has gone quiet: it has lost its power or its Wi-Fi, and tries again by itself, or a newer set-up file was made for it, which stops the older one's token. Run the newest file.",
  "It prints not my hub: the certificate the set-up file carried isn't the one your hub shows, or the board's clock is wrong. Make a new set-up file on the Gadgets page and run it. The board never sends its token until that check passes.",
  "Thonny loses the board about 8 seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang, and nothing can switch it off. Type what you need straight after Stop, or press Stop again once it is back. For a new set-up file the same: Stop, then Run straight after. Nothing on the Pico changes until the shell says wrote.",
  "The hub has this board already, set up by hand with its own lines in secrets.py: the Gadgets page lists it as having no updates over Wi-Fi. Add it again there, not as a new one: it keeps its name and its past readings, and works as it is until its set-up file has run.",
];

const sensorBus = "It says Heard just now, yet My room has no reading from it: a wire is off or SDA and SCL are swapped. Open Thonny, press Stop, then straight away type from machine import I2C, Pin; I2C(0, sda=Pin(4), scl=Pin(5)).scan() in the shell: it should list";
const reedTrouble = "It says open with the magnet beside the switch: one of the two wires is off, or the magnet is too far away. A broken wire reads as open, never as shut.";

const sensorNotCovered = [
  "Wi-Fi and the encrypted connection. The studio's network, socket and ssl are stand-ins that always join, check nothing and only print the post. The real ones take seconds and can fail.",
  "The Pico 2 W itself. The studio simulates the original Pico (RP2040). This code uses nothing that differs between them, but it has not run on a real Pico 2 W.",
  "The hub's side. The pretend hub answers 204, 401 or 500 as you tell it, and checks only the address and the token's shape.",
  "The set-up file and updates over Wi-Fi. In the studio this program runs by itself. On the real board your gadgets' own program reads the same sensors and does the posting.",
  "A sensor's warm-up, drift and placement. A real SHT40 near a warm Pico reads high, and a PIR takes up to a minute to settle after power-up.",
];

const sensorSafety = [
  "Everything here runs from USB's 5 V and the Pico's 3.3 V. Nothing in this build touches mains.",
  "Wire with the USB lead out, and pull it before you move a wire. Do the meter's checks in their order: every one with the power off comes before the first power-up.",
  "A sensor's pins go to 3V3(OUT), never VBUS, unless its own board says it takes 5 V: the Pico's pins are not 5 V tolerant.",
  "gadget-setup.py holds your Wi-Fi password and the board's token. Delete it from the laptop once it has run. Never put it in the repo or send it to anyone.",
];

const sensorUnconfirmed = [
  "How long the encrypted connection takes to open on a real Pico, and that it fits beside the rest in a Pico W's memory: both were measured on a desktop build of the same MicroPython, never on a board.",
  "The SHT40 and BH1750 formulas, written from memory of the datasheets. Check the first readings against a thermometer and a bright window.",
  "The pin order on your breakout boards. Go by the names printed on the board, not by position.",
  "That the watchdog allows 8 seconds on a Pico 2 W as it does on the original Pico.",
  "Thonny's menu words: read in the source of Thonny 5.0.1, not seen on a screen. Another version may word them differently.",
];

function sensorGuide(title: string, intro: string, parts: { what: string; count: number; note?: string }[], wiring: string[], checks: string[], board: string, gadget: BoardGadget, trouble: readonly string[], box: string, place: string): BuildGuide {
  return {
    title,
    intro,
    parts: [{ what: "Raspberry Pi Pico 2 W with header pins fitted", count: 1, note: "The W matters: it is the one with Wi-Fi." }, ...parts, breadboardPart("Half size has 30 columns and the Pico takes 20 of them. Sensors pushed into the board by their own pins want the long one, 63 columns."), jumperPart(wiring.includes(feedRails) ? 12 : 4), meterPart, { what: "Micro-USB lead that carries data", count: 1 }, { what: "USB charger", count: 1 }],
    wiring,
    meter: meterPrimer,
    checks,
    setup: sensorSetup(gadget, box, place),
    code: boardPrograms[board] ?? "",
    trouble: [...trouble, ...sensorTrouble],
    notCovered: sensorNotCovered,
    safety: sensorSafety,
    unconfirmed: sensorUnconfirmed,
  };
}

const roomGuide = sensorGuide(
  "The real room board",
  "A Pico 2 W on a shelf in your room with three sensors, fed by a USB charger. It joins your Wi-Fi and posts to the hub once a minute, and at once when something moves.",
  [
    { what: "Adafruit SHT40 temperature and humidity sensor", count: 1, note: "Its header comes loose: solder it, or use a STEMMA QT to jumper-pin lead." },
    { what: "Adafruit BH1750 light sensor", count: 1, note: "The same: solder the header or use a STEMMA QT to jumper-pin lead." },
    { what: "STEMMA QT to jumper-pin lead", count: 2, note: "One for each sensor. Red is 3.3 V, black ground, blue SDA and yellow SCL. Not needed for a sensor whose header you've soldered." },
    { what: "Mini PIR motion sensor, 3 pins", count: 1 },
  ],
  [
    seatPico,
    feedRails,
    "SHT40, by its lead: VIN (red) to the plus rail, GND (black) to the minus rail, SDA (blue) to GP4 (pin 6), SCL (yellow) to GP5 (pin 7). With a soldered header, push it into the board, each pin in a column of its own, and run the same four wires by the names printed on it. Its 3V pin stays empty: 3.3 V comes out of that one. Done when: the meter beeps from pin 6 to the sensor's SDA and from pin 7 to its SCL.",
    "BH1750 the same way, to the same places: VIN to the plus rail, GND to the minus rail, SDA to GP4, SCL to GP5. The two sensors share those two pins, and each pin has two free holes beside it, so both wires fit. Leave ADDR and 3Vo alone. Done when: pin 6 beeps to both sensors' SDA, pin 7 to both sensors' SCL, and pin 6 to pin 7 doesn't.",
    "Motion sensor: its plus pin to the plus rail, its minus pin to the minus rail, OUT to GP15 (pin 20). Read the three names on yours before it goes in: the order differs between makers. If only the plus pin is marked, its shop page has the rest: the Pi Hut's has a U on plus, then OUT, then ground. Done when: the meter beeps from pin 36 to its plus pin, from pin 38 to its minus pin and from pin 20 to OUT.",
  ],
  [
    railsApart,
    "Continuity, power still off: GP4 to both SDA pins beeps, GP5 to both SCL pins beeps, and GP4 to GP5 does not.",
    railsVolts,
  ],
  "room",
  { kind: "Room box", ticked: "Room sensors", shows: "a temperature, humidity, light and whether anything moved" },
  [`${sensorBus} 68 for the SHT40 and 35 for the BH1750.`],
  "Room board case",
  "On the shelf: keep the SHT40 a hand's width from the Pico, which runs warm, and out of the sun, and turn the motion sensor's dome to face the room. Done when: after half an hour the temperature in My room, Sensors is within a degree or so of a thermometer beside it, and walking past shows as movement.",
);

const filamentGuide = sensorGuide(
  "The real filament box board",
  "A Pico 2 W outside the dry box with the SHT40 inside it, on four thin wires through the lid's seal. It posts the box's temperature and humidity once a minute.",
  [
    { what: "Adafruit SHT40 temperature and humidity sensor", count: 1, note: "Its header comes loose: solder it, or use a STEMMA QT to jumper-pin lead. A BME280 does as well, on the same four wires, and adds the air pressure: the board finds out which one it has." },
    { what: "STEMMA QT to jumper-pin lead", count: 1, note: "These are the four thin wires that go through the lid's seal. Red is 3.3 V, black ground, blue SDA and yellow SCL. If it's too short, or you've soldered the header, use jumper wires with a socket at one end." },
  ],
  [
    seatPico,
    "SHT40 VIN (red) to 3V3(OUT), pin 36, and its GND (black) to a Pico GND, pin 3. Go by the names printed on the sensor. Its 3V pin stays empty: 3.3 V comes out of that one. Done when: the meter, on continuity, beeps from pin 36 to VIN and from pin 3 to GND, and not from VIN to GND.",
    "SHT40 SDA (blue) to GP4 (pin 6), SCL (yellow) to GP5 (pin 7). Done when: the meter beeps from pin 6 to SDA and from pin 7 to SCL, and not from pin 6 to pin 7.",
  ],
  [
    "Continuity, power off: VIN to GND on the sensor must not beep. If it does, find the wrong wire before any lead goes in.",
    "Continuity, power still off: GP4 to SDA beeps, GP5 to SCL beeps, and GP4 to GP5 does not.",
    "Only then the power: plug the USB lead into the laptop or a charger. DC volts, black probe on the sensor's GND and red on its VIN, reads 3.2 to 3.4 V. Anything else: pull the lead and go over the wiring again. Pull it out either way, because the set-up starts with it out.",
  ],
  "filament-box",
  { kind: "Filament box", shows: "a temperature and a humidity" },
  [`${sensorBus} 68 for an SHT40, or 119 for a BME280 (118 with ADDR on GND).`],
  "Filament box board case",
  "At the filament box, its USB lead out: put the sensor inside, bring its four wires out through the lid's seal and shut the lid. Keep the Pico outside: it is warm, and warmth inside would make the humidity read low. Then plug it back in. Done when: My room, Sensors still shows the filament box, and over an hour or two its humidity drops well below the room's. If it doesn't, the beads want drying or the lid lets air in.",
);

function reedGuide(title: string, where: string, board: string, box: string): BuildGuide {
  return sensorGuide(
    title,
    `A Pico 2 W by the ${where} with a magnet switch: the switch on the frame, the magnet on the part that moves, within about a centimetre when shut. It posts open or shut the moment it changes.`,
    [
      { what: "Magnetic contact switch (wired door sensor), normally open", count: 1, note: "Any wired alarm door contact is the same part, if it beeps with the magnet beside it: the wiring starts with that check." },
      { what: "Lever connectors", count: 2, note: "Only if the switch's wires won't hold in the breadboard, or are too short: each joins one of them to a jumper wire or to a longer wire." },
    ],
    [
      seatPico,
      "The switch is the half with two wires and the magnet is the plain half. Before it goes in, put the meter, on continuity, across the two wires. Done when: it beeps with the magnet beside the switch and stops when you take the magnet away. If it beeps only with the magnet away, it is the normally closed kind, and this board would say open for shut: get the other kind.",
      "One of the switch's wires to GP14 (pin 19), the other to the GND next to it (pin 18). Either way round: a switch has no plus. No resistor: the code turns on the Pico's own pull-up. Done when: the meter beeps from pin 19 to pin 18 only while the magnet is beside the switch.",
    ],
    [
      "Continuity, power off: 3V3(OUT), pin 36, to GND, pin 38, must not beep.",
      "Continuity, power still off: 3V3(OUT), pin 36, to GP14, pin 19, must not beep, with the magnet near or away.",
      "After the set-up steps, plugged in and running: DC volts, GP14 to GND reads about 3.3 V with the magnet away and 0 V with it near. Before the set-up it reads about 0 V either way, because the program turns the pull-up on.",
    ],
    board,
    { kind: `${where === "door" ? "Door" : "Window"} board`, shows: "Shut, and Open the moment you move the magnet away" },
    [reedTrouble],
    box,
    `At the ${where}, its USB lead out: fix the switch to the frame and the magnet to the ${where}, lined up and nearly touching when it's shut. Then plug the board back in. Done when: My room, Sensors says Shut with the ${where} shut, and Open once the magnet is a couple of centimetres from the switch.`,
  );
}

export const controllerCode = `import part_screen\n${gadgetProgram}`;
export const controllerKeys: readonly { id: string; name: string; gpio: number; from: Hole }[] = [
  { id: "btn1", name: "up", gpio: 2, from: "a4" },
  { id: "btn2", name: "down", gpio: 18, from: "j17" },
  { id: "btn3", name: "left", gpio: 16, from: "j20" },
  { id: "btn4", name: "right", gpio: 20, from: "j15" },
  { id: "btn5", name: "press", gpio: 3, from: "a5" },
  { id: "btn6", name: "a", gpio: 15, from: "a20" },
  { id: "btn7", name: "b", gpio: 17, from: "j19" },
  { id: "btn8", name: "x", gpio: 19, from: "j16" },
  { id: "btn9", name: "y", gpio: 21, from: "j14" },
];

function controllerStart(): Circuit {
  const parts: Part[] = [{ id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] }];
  const wires: Wire[] = [{ id: "w1", from: "a3", to: "tn3", colour: "black" }];
  controllerKeys.forEach((key, index) => {
    const column = 24 + index * 4;
    parts.push({ id: key.id, kind: "button", at: [`e${column}`, `e${column + 2}`, `f${column}`, `f${column + 2}`] as Hole[] });
    wires.push({ id: `w${index * 2 + 2}`, from: key.from, to: `${key.from[0]}${column}` as Hole, colour: "yellow" });
    wires.push({ id: `w${index * 2 + 3}`, from: `a${column + 2}` as Hole, to: `tn${column + 2}` as Hole, colour: "black" });
  });
  return { v: 1, board: "full", parts, wires, code: controllerCode };
}

function screenSaid(seen: Seen): string {
  if (!coding(seen)) return "";
  const lines = seen.pico.text.replace(/\r/g, "").split("\n").filter((line) => line.startsWith("screen: "));
  return (lines[lines.length - 1] ?? "").slice(8);
}

const screenBoard = { title: "Waveshare: Pico-LCD-1.3", url: "https://www.waveshare.com/wiki/Pico-LCD-1.3" };
const sleepDocs = { title: "MicroPython: machine, lightsleep", url: "https://docs.micropython.org/en/latest/library/machine.html" };
const wlanDocs = { title: "MicroPython: network.WLAN", url: "https://docs.micropython.org/en/latest/library/network.WLAN.html" };
const picoWSheet = { title: "Raspberry Pi: Pico W datasheet", url: "https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf" };

const controllerGuide: BuildGuide = {
  title: "The real controller",
  intro: "A Pico 2 W with the 1.3 inch screen board plugged on top: a joystick, four buttons and a small screen that shows what's on the wall and the menu. It runs from a 3 x AA battery box or any USB charger. No wiring and no soldering.",
  parts: [
    { what: "Raspberry Pi Pico 2 W with header pins fitted", count: 1, note: "A Pico WH runs the same program." },
    { what: "Waveshare Pico-LCD-1.3 screen board", count: 1, note: "240 by 240, with a joystick and buttons A, B, X and Y." },
    { what: "Battery box for three AA cells, with a USB lead and a switch", count: 1, note: "Or any USB charger." },
    { what: "AA cell", count: 3, note: "Only for the battery box. One kind and age together." },
    { what: "Micro-USB lead that carries data", count: 1, note: "For the laptop, once." },
  ],
  wiring: [
    "There are no wires: the screen board's two rows of sockets take all forty of the Pico's pins. Put MicroPython on the Pico first, while nothing is plugged onto it: that is the first four set-up steps below, so do those now and come back. Its BOOTSEL button stays in reach afterwards: the Pico plugs in pins first, so its button side faces away from the screen. Done when: those four steps are done and the USB lead is out again.",
    "With the USB lead out, find the USB mark printed on the screen board and turn that end to the Pico's own USB socket. Done when: the mark and the socket are at the same end.",
    "Line all forty pins up with the two rows of sockets and press the board down evenly until it sits level. The wrong way round puts power on the wrong pins, so look twice before any lead goes in. Done when: no pin shows beside the sockets, none is bent, and the two USB ends are still together.",
  ],
  meter: ["No meter is needed: nothing is wired by hand.", "If you want one check, power off: continuity from the Pico's pin 38 (GND) to the USB socket's metal shell beeps.", "Never probe between the pins with the screen board on: a slip shorts two of them."],
  checks: [
    "By eye, from the side: no pin shows beside the sockets, and none is bent.",
    "By eye, from above: the screen board's USB mark and the Pico's USB socket are at the same end.",
    "Powered, once it has been set up and has fetched its screen's files: the screen lights within a second or two and says Starting, then what's on the wall, or No Wi-Fi if it can't join in about ten seconds.",
  ],
  setup: [
    ...boardFirst,
    "On the Pico 2 W: unplug it and fit the screen board, as the wiring steps say. Done when: it sits level with the USB ends together.",
    "On the server, in ~/docker: PICO_GADGETS needs to be on in api/.env, then docker compose up -d --wait api. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows. Done when: the Gadgets page has Add a gadget on it.",
    "On the laptop: open the hub's Gadgets page, tap Add a gadget, pick Controller and tap Add it. Then make its set-up file: type the Wi-Fi's name and password and the server's address at home, tap Make the file, then Save gadget-setup.py. Done when: the file is in the laptop's Downloads. It holds the Wi-Fi password and this gadget's token.",
    "Plug the Pico back into the laptop. In Thonny: open gadget-setup.py and press Run, once. Done when: the shell prints wrote six times (secrets.py, main.py, three files in a folder called a, and slot), then Set up. Restarting. Straight after, Thonny says Connection lost in red: that is the Pico restarting, not a fault. Don't press Stop, which halts the Pico: close Thonny and leave the lead in. Then delete gadget-setup.py from the laptop.",
    "On the Pico: nothing to do. It joins the Wi-Fi, fetches the screen's two files (st7789.py and part_screen.py) from the hub by itself, checks them and restarts once more. Done when: after two or three minutes the Gadgets page says Heard just now under the controller, and the screen draws. If it's heard but the screen stays dark, the set-up file was made more than fifteen minutes before it ran: tap Update now for the controller on that page.",
    "On the Pico: watch the screen. Done when: it shows On the wall and the page the wall is on, and the joystick moved right moves the highlight on the wall.",
    "Where it will live: with the battery box switched off, put three AA cells in it, each one's flat minus end against the spring. Plug its USB lead into the Pico and switch it on. Done when: the screen comes up with no laptop near.",
    'A case: on the phone, More, Workshop, Models, Design something with Claude, then pick Controller case under Start from a board case (needs MODEL_DESIGN on) and tap Start. Done when: the joystick and the four buttons can be reached and the USB lead still goes in.',
  ],
  code: gadgetProgram,
  trouble: [
    "The screen stays dark at its very first start: the screen's two files come over Wi-Fi, so until it has joined once there is nothing to show on. Look in Thonny's shell: joining Wi-Fi over and over means the name or password in the set-up file was wrong, or it is out of range.",
    "The screen stays dark after that, with power in: the screen board is the wrong way round or not pressed home. Unplug before you move it.",
    "It says No Wi-Fi: it is out of range, the router is off, or the Wi-Fi's password has changed. A Pico joins 2.4 GHz networks only. It keeps trying by itself; if the password changed, make a new set-up file on the Gadgets page and run it again.",
    "Thonny loses the board about 8 seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang, and nothing can switch it off. Type what you need straight after Stop, or press Stop again once it is back. For a new set-up file the same: Stop, then Run straight after. Nothing on the Pico changes until the shell says wrote.",
    "It says Can't find the hub: the server's address at home in the set-up file is wrong, or the server is off. It tries the server's name, the name with .local, then the address.",
    "It says That isn't my hub: something answered with a certificate that isn't your hub's, even after the Pico set its clock again. If it stays that way, make a new set-up file. It never sends its token until that check passes.",
    "It says Locked down or Guest mode: that is the hub's state, undone on the phone. Muted means Jarvis is muted, so hold to talk waits; everything else works.",
    "It went dark by itself: it dims after 20 s, turns the screen off after a minute and sleeps after five. Any button wakes it; after a sleep it takes a few seconds to rejoin the Wi-Fi.",
  ],
  notCovered: [
    "The screen itself. The studio has no such board: nine buttons stand in for the joystick and keys on the same pins, the screen's bytes go to the simulated SPI pins, and what it would show is printed instead.",
    "Wi-Fi, the encrypted connection and the hub. The studio's are stand-ins, and its pretend hub knows ten made-up pages.",
    "Sleeping. The simulated Pico has no Wi-Fi chip to turn off, so there it only dims and turns the screen off.",
    "The Pico 2 W itself. The studio simulates the original Pico (RP2040).",
  ],
  safety: [
    "Everything here runs from USB's 5 V. Nothing in this build touches mains.",
    "Fit and remove the screen board with every lead out, and check which way round it is before power.",
    "Use AA cells of one kind and age together, and take them out if it will sit unused for months: old alkaline cells leak.",
    "The set-up file holds your Wi-Fi password and the gadget's token. Delete it from the laptop once it has run, and never put it in the repo.",
  ],
  unconfirmed: [
    "All of it on real hardware: this program has run on the studio's simulated Pico and on a desktop build of the same MicroPython, never on a Pico with the screen fitted.",
    "Which way up the picture is, and that A is the top button: taken from the maker's own demo, not seen.",
    "That BOOTSEL stays in reach with the screen board on, and where the board's USB mark is: worked out from the pins and from pictures, not seen.",
    "Sleep: that turning the Wi-Fi chip off and waking every 100 ms to read the buttons saves what the datasheets suggest, and that Wi-Fi comes back cleanly after it.",
    "How long the batteries last: an estimate from datasheet currents and a guessed battery box, in docs/circuits.md.",
    "Batteries low is not shown: behind a USB battery box the Pico only ever sees 5 V until the box gives up.",
  ],
};

const breakBeam = { title: "Adafruit: IR breakbeam sensors", url: "https://learn.adafruit.com/ir-breakbeam-sensors" };

function lastSaid(seen: Seen): BoardSaid | null {
  if (!coding(seen)) return null;
  const said = boardSaid(seen.pico.text.replace(/\r/g, ""));
  return said[said.length - 1] ?? null;
}

function doorwaySaid(seen: Seen): { clear: boolean; shut: boolean } | null {
  const last = lastSaid(seen);
  if (last === null || last.status !== 200 || typeof last.body !== "object" || last.body === null) return null;
  const { clear, shut } = last.body as Record<string, unknown>;
  return typeof clear === "boolean" && typeof shut === "boolean" ? { clear, shut } : null;
}

function caughtThenAsked(seen: Seen): boolean {
  if (seen.pico === null) return false;
  const caught = seen.pico.text.lastIndexOf("the receiver sees light with the sender dark");
  return caught >= 0 && seen.pico.text.lastIndexOf("board said: ") > caught;
}

export const doorwayHandTest: readonly string[] = [
  "At the door, the hub's door switch off: put a rolled-up duvet or a big cushion in the doorway, never a hand or a dog, then turn the Shelly on in its own page, which lets the door go. (With the Shelly off the door is held open, so the opener's own button can't start a close.) Done when: the door stops and goes back on a light touch.",
  "At the door, the hub's door switch off: do it again with the duvet breaking the opener's own beam before the door reaches it. Then turn the Shelly off in its page, so the door is held open again. Done when: the door doesn't close at all.",
  "On the phone, once the door is switched on (DOOR set to on in api/.env, then docker compose up -d --wait api, in ~/docker on the server; My room's door in the README has the settings it needs): tap Close with the duvet in this board's beam. Done when: the close is refused.",
  "On the phone: tap Close with the doorway clear, then put the duvet in the beam. Done when: the door goes back and stays open for ten seconds, and the card says the doorway wasn't clear.",
  "At the board: tap Close, then pull this board's USB lead. Done when: the door goes back, the card shows a fault and the phone is pinged.",
  "At the board, both supplies off: take the receiver's output wire off GP17. Put both on with the doorway clear, wait until the laptop's browser gets an answer from the board again, and tap Close. Done when: the close is refused, because the board caught its own receiver lying. Then turn both supplies off again and put the wire back.",
  "At the door: tap Close and hold the door from shutting with the duvet clear of both beams. Done when: the opener's own stop sends it back, and if it still isn't shut by the time limit the hub opens it with a fault.",
  "At the router: tap Close, then switch the Wi-Fi off for a moment. Done when: the door goes back by itself within about a second.",
  "At the door: tap Close, then pull the plug of the relays' 12 V supply while the door is moving, and once more with the door shut. Done when: both times the door opens and stays open, and putting the plug back doesn't close it.",
  "On the server, in ~/docker: type docker compose stop api and don't press Enter yet. Tap Close on the phone, then press Enter. Done when: the door goes back by itself within about a second. Start the hub again with docker compose up -d --wait api.",
  "On the phone: tap Close with nothing in the way and let it finish. Done when: the card says the doorway is clear and the door shut, which shows the shut door doesn't break the beam itself. Only when every one of these does what it says is the door ready for daily use.",
];

const doorwayGuide: BuildGuide = {
  title: "The real doorway board",
  intro: "A Pico 2 W by the door frame with an infrared beam across the doorway at dog height and a magnet contact that says shut. The hub asks it before and all through a close. It is the hub's second line: the opener's own stop and its own sensor come first.",
  parts: [
    { what: "Raspberry Pi Pico 2 W with header pins fitted", count: 1, note: "The W matters: it is the one with Wi-Fi." },
    { what: "Infrared break beam pair, 5 mm, 3.3 V: a sender with two leads and a receiver with three", count: 1, note: "For the bench and this lesson. Its sellers give it about 50 cm, and that is at 5 V: it works across a desk, not across a door. The receiver's answer lead is white or yellow. Open collector: it only ever pulls low." },
    { what: "Through-beam sensor pair for the door, 10 to 30 V DC, rated for 5 m or more: an emitter and a matching NPN receiver, sold separately", count: 1, note: "The receiver must pull its output low when the beam is broken and let go when it is clear (dark switching). One with a single fixed output is often the wrong way round, so buy one with both NO and NC outputs, or one that can be switched between them, and let the meter check at the door decide. Example: RS PRO stock numbers 202-4445, the emitter, and 202-4441, the receiver, both 10 m. That receiver has one output, switched over by holding its button for 5 to 8 seconds." },
    { what: "PN2222A transistor, two 1 kΩ resistors and one 10 kΩ", count: 1, note: "For the door's pair: the transistor switches the emitter, and the 10 kΩ is for one meter check. 1 kΩ has bands brown, black, red, then gold, or brown, black, black, brown, brown with five. 10 kΩ has bands brown, black, orange, then gold, or brown, black, black, red, brown with five." },
    { what: "Plug-in 12 V DC supply", count: 1, note: "The same one that feeds the door's two relays. It is a sealed plug with a low-voltage lead. If that lead ends in a round plug, a matching socket with screw terminals gives you its two wires." },
    { what: "Magnetic contact switch (wired door sensor), normally open", count: 1, note: "Any wired alarm door contact is the same part." },
    breadboardPart("Half size has 30 columns and the Pico takes 20 of them, which leaves room for the transistor."),
    jumperPart(12, "Plug to plug."),
    { what: "Lever connectors, or screw terminals", count: 7, note: "On the bench, one for each of the small beam's five thin leads, with a jumper wire, if they won't hold in the breadboard. At the door, one for everything on +12 V and one for everything on ground: those two need five ways." },
    meterPart,
    { what: "Micro-USB lead that carries data", count: 1 },
    { what: "USB charger", count: 1 },
  ],
  wiring: [
    seatPico,
    "Sender, the one with two leads: red lead to GP16 (pin 21), black lead to a Pico GND (pin 23). The Pico feeds the sender itself so it can turn it off to check the receiver. Done when: the red lead is in the last column of the Pico's far side, pin 21, and the black one two columns to its left.",
    "Receiver, the one with three: red lead to 3V3(OUT) (pin 36), black lead to a Pico GND (pin 28), white lead (yellow on some) to GP17 (pin 22). Done when: the white lead is in the column beside the sender's red one, and the meter, on continuity, is silent from pin 36 to pin 28.",
    "Contact: one wire to GP14 (pin 19), the other to the GND next to it (pin 18). Either way round. Done when: the meter beeps from pin 19 to pin 18 only while the magnet is beside the contact.",
    "On the bench, no resistors: the code turns on the Pico's own pull-ups, and the sender has its resistor built in. Stand the sender and the receiver 10 to 20 cm apart, looking straight at each other. Then stop here and go on to the checks and the set-up: the lines below are for the door, and the set-up says when. Done when: the small pair and the contact are wired and nothing else is.",
    "At the door, later, with every plug out: the small pair comes off and the 12 V pair takes its place. The program doesn't change. The contact stays as it is. Done when: pins 21, 22 and 36 have nothing on them.",
    "At the door, the 12 V supply's plus: plug the supply in with nothing joined to it, its two ends kept apart, and put the meter on DC volts across them. With no minus sign the red probe is on plus. Unplug it again. Done when: it reads about 12 V, you've marked which end is plus, and the plug is out.",
    "At the door, the transistor's legs: hold the PN2222A with its flat face towards you and its legs down, and they are emitter, base, collector from left to right. One marked P2N2222A is the other way round. On the meter's diode setting, with the red probe on the base, the other two read about 0.6 to 0.7, and the emitter is the one that reads slightly higher. Done when: the meter and the letters agree on all three legs.",
    "At the door, the emitter: brown lead to +12 V, blue lead to the collector of the PN2222A. The transistor's emitter leg to GND, and its base through 1 kΩ to GP16 (pin 21), so the Pico can still turn the beam off once a second. Done when: on ohms the meter reads about 1000 from pin 21 to the base, and pin 21 doesn't beep to the brown lead.",
    "At the door, the receiver: brown lead to +12 V, blue lead to GND, and its output lead, black on most, through 1 kΩ to GP17 (pin 22), where the Pico's own pull-up holds it high. The 1 kΩ is there in case the blue lead ever comes off. The output goes to GP17 only after the meter check on it: the set-up has the order. Done when: on ohms the meter reads about 1000 from pin 22 to the output lead, and pin 22 doesn't beep to the brown lead.",
    "At the door, the 12 V supply's GND joins a Pico GND (pin 38). +12 V never touches the Pico: not a pin, not VSYS, not 3V3. Done when: with both supplies out, the meter beeps from the supply's minus to pin 38, and not from its plus to pins 21, 22, 36, 39 or 40.",
    "At the door, mount the pair facing each other across the doorway, 150 to 250 mm off the floor, on the frame and not on the door. Shade the receiver from a window: sunlight has infrared in it. Done when: the door swings its whole way, and sits shut, without coming between them.",
    "At the door, fix the contact to the frame and its magnet to the door's closing edge, nearly touching when the door is fully shut and well apart when it is ajar. Done when: the meter beeps across the contact's two wires with the door fully shut, and not with it a couple of centimetres ajar.",
  ],
  meter: meterPrimer,
  checks: [
    "Continuity, power off: 3V3(OUT), pin 36, to GND, pin 38, must not beep. If it does, find the wrong wire before any lead goes in.",
    "Continuity, power still off: GP16, pin 21, to GP17, pin 22, must not beep, and neither beeps to 3V3(OUT), pin 36.",
    "After the set-up's Run step, plugged in and running: DC volts, GP17 to GND reads about 3.3 V with the beam clear and about 0 V with a hand in it.",
    "Still running: DC volts, GP16 to GND reads about 3 V, dipping for a moment once a second.",
    "At the door, before the receiver's output goes near the Pico: 10 kΩ from the output lead to 3V3(OUT), and measure the output to GND. About 3.3 V with the beam clear and under 0.6 V with it broken is right. The other way round, it switches on light: switch it over if it can be (the example's button, held 5 to 8 seconds until its two lights blink together), take its other output if it has two, and measure again. If it's still the other way round, it is the wrong receiver. Above 3.3 V means it has a pull-up of its own: don't connect it.",
  ],
  setup: [
    "On the laptop: from micropython.org/download/RPI_PICO2_W get RPI_PICO2_W-20260824-v1.29.0.uf2. It is MicroPython v1.29.0, the version the studio runs, built for the Pico 2 W. Done when: the file is in Downloads.",
    "On the Pico 2 W: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive called RP2350 appears on the laptop.",
    "On the laptop: drag the .uf2 file onto the RP2350 drive. Done when: the drive goes away by itself. This is needed once per board.",
    "On the laptop: install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. Done when: the shell at the bottom shows >>>.",
    "On the laptop: get the files from the hub's repo, folder hub/circuits/boards, or in a browser from the hub's own address followed by /circuits/boards/ and the name: gadget_link.py, doorway.py and secrets.example.py. Done when: all three are in one folder on the laptop.",
    "In Thonny: this board is set up by hand, not on the Gadgets page. It is asked by the hub, holds no token and has no updates over Wi-Fi, so its program only changes with a USB lead in it. Open each file and save it onto the Pico (File, Save as, Raspberry Pi Pico), gadget_link.py under its own name and doorway.py as main.py. Done when: View, Files shows gadget_link.py and main.py on the Pico.",
    "In Thonny: open secrets.example.py, put in your Wi-Fi's name and password, and save it onto the Pico as secrets.py. This board posts nothing, so every other line can stay as it is. Done when: secrets.py is on the Pico and nowhere on the laptop or in the repo.",
    "On the Pico: with main.py open, press Run. Done when: the shell prints joined Wi-Fi, then beam proven, then answering on port 80.",
    "On the router: find the board in its list of what's connected (it's the new one) and give it a fixed address on your home network, a reserved address for its MAC. Done when: a browser on the laptop shows clear and shut at that address followed by /doorway, clear goes false with a hand in the beam, and shut goes true with the magnet beside the contact.",
    "On the server, in ~/docker: the hub's setting for this board is DOOR_SENSOR in api/.env. Look for the line first: change it if it's there, add it if it isn't. It takes the board's address and nothing else, and does nothing until DOOR is on. Done when: grep DOOR_SENSOR api/.env prints one line, with that address.",
    "Where it will live: unplug it from the laptop and feed it from a USB charger by the door. main.py starts by itself. Done when: the browser still gets an answer with the laptop's lead out.",
    "At the door, every plug out: put up the contact, the emitter and the receiver, as the last two wiring lines say. Done when: the door swings and shuts without coming between the pair, and the meter beeps across the contact only when it's shut.",
    "At the door, the board unplugged and the 12 V supply off: take the small beam pair off and wire the 12 V emitter and its transistor as in the wiring above, with the receiver's output going through the 10 kΩ to 3V3(OUT) and nowhere else. Done when: with both supplies on, the meter check on the receiver's output gives the right answer clear and broken.",
    "At the door, both supplies off again: take the 10 kΩ out and run the receiver's output through 1 kΩ to GP17. Done when: with both supplies on, the laptop's browser shows clear true with the doorway empty and false with a cushion in the beam, and shut true only with the door fully shut.",
    `A case: search the models page for "Pico 2 W case", or on the phone, More, Workshop, Models, Design something with Claude, then pick Doorway board case under Start from a board case (needs MODEL_DESIGN on) and tap Start. ${bareCase} Done when: the board sits in it, pins and wires too, with its USB socket reachable and the beam's leads out through the slot.`,
    ...doorwayHandTest,
  ],
  code: boardPrograms.doorway ?? "",
  trouble: [
    "It never prints beam proven: the receiver isn't seeing the sender. Line them up, check the sender's red lead is on GP16, and shade the receiver from daylight.",
    "It prints the receiver sees light with the sender dark: the white or black lead is off, the receiver has lost its 3.3 V, or daylight is reaching it. The board answers not clear until it is put right.",
    "At the door it never prints beam proven, and it says the receiver sees light with the sender dark only while you block the beam: the receiver is the other kind, which pulls low when it sees light. With the sender dark it reads the same as a clear doorway, which is what the once-a-second check catches, so it is never believed and the door never closes. Switch it over if it can be (the example's button, held 5 to 8 seconds), do the meter check on its output again, or swap it for a dark-switching one.",
    "The hub says the sensor is silent: check the board's address from the laptop's browser, and that it is the one in the hub's setting.",
    "It prints joining Wi-Fi over and over: the name or password in secrets.py is wrong, or the board is out of range. A Pico 2 W joins 2.4 GHz networks only.",
    "Shut never reads true: the magnet is too far from the contact when the door is shut. A close then ends in a fault with the door open, which is the safe way to fail.",
    "Thonny loses the board a few seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang. Press Stop again once it is back.",
  ],
  notCovered: [
    "Wi-Fi and the socket. The studio's network and socket are stand-ins: the pretend hub's question is handed straight to the program. The real ones take time and can fail, which the hub reads as not clear.",
    "The Pico 2 W itself. The studio simulates the original Pico (RP2040). This code uses nothing that differs between them, but it has not run on a real Pico 2 W.",
    "The beam's reach and aim. The studio's beam is the small pair, clear or broken. A real one fades with distance and misalignment, and a tail or a paw beyond the one line isn't seen.",
    "The 12 V pair at the door. The studio has no 12 V, no transistor in front of the emitter and no such receiver: that wiring is only written here, from the makers' pages, and nobody has built it.",
    "The door. Nothing here moves it or stops it: the opener's own obstacle stop and its own sensor are the first line, and they are tested by hand.",
  ],
  safety: [
    "The board runs from USB's 5 V and the Pico's 3.3 V, and the beam at the door from a plug-in 12 V supply. Nothing in this build touches mains, and it is never wired into the opener.",
    "+12 V on any Pico pin destroys the Pico. Wire with both supplies off, and do the receiver's meter check before its output goes to GP17.",
    "This board is the hub's second line. Wire the opener's own safety sensor to the opener first, and test that with the hub off.",
    "Test with a rolled-up duvet or a big cushion. Never a hand, and never a dog.",
    "Repeat the whole test by hand after any change to the opener's force, speed or wiring, or to this board.",
    "secrets.py holds your Wi-Fi password. It lives on the board only. Never put it in the repo or send it to anyone.",
  ],
  unconfirmed: [
    "The door's beam. A standard inside door is about 76 cm wide, past the small pair's reach, which its sellers give as about 50 cm at 5 V. The 12 V pair's 5 m, 10 to 30 V and answer in under 10 ms are from the makers' pages. None of it has been tried.",
    "How long the 12 V emitter takes to light again each time the Pico turns its power back on. The code waits a quarter of a second for it. If it needs longer, the board reads not clear for a moment once a second, and a close is stopped.",
    "Which way round the example receiver comes: its sheet says one NPN output, NO or NC, switched over with its button, and not which of the two lets go while the beam is clear, nor its wires' colours. The meter check decides. On a receiver with two outputs, the other is left unconnected.",
    "That a Pico pin feeds the small sender well enough on the bench. The beam's page gives about 9 mA at 3.3 V, inside a pin's 12 mA.",
    "The lead colours on your beam pair. Go by the seller's page: the sender has two leads and the receiver three.",
    "That the watchdog allows 8 seconds on a Pico 2 W as it does on the original Pico, and that sockets behave on it as the MicroPython documents say.",
    "That gadget_link, which this board imports for its Wi-Fi and watchdog only, loads on a real Pico 2 W: it has only run in the studio and on a desktop build of the same MicroPython.",
  ],
};

const doorGuide = reedGuide("The real door board", "door", "room-door", "Room door board case");
const windowGuide = reedGuide("The real window board", "window", "room-window", "Room window board case");

function allPixels(seen: Seen, id: string, test: (pixel: readonly number[]) => boolean): boolean {
  const pixels = pixelsOf(seen, id);
  return pixels.length === (part(seen, id)?.count ?? -1) && pixels.every(test);
}

function tiltPairs(seen: Seen): { good: number; bad: number; most: number } {
  const lines = linesOf(seen);
  let good = 0;
  let bad = 0;
  let most = 0;
  for (let index = 0; index + 1 < lines.length; index += 1) {
    const acc = numbersAfter(lines[index] as string, "acc", 3);
    const tilt = numbersAfter(lines[index + 1] as string, "tilt", 2);
    if (acc === null || tilt === null) continue;
    const pitch = degrees(Math.atan2(acc[1] as number, acc[2] as number));
    const roll = degrees(Math.atan2(acc[0] as number, acc[2] as number));
    if (Math.abs(pitch - (tilt[0] as number)) <= 2 && Math.abs(roll - (tilt[1] as number)) <= 2) {
      good += 1;
      most = Math.max(most, Math.abs(pitch), Math.abs(roll));
    } else {
      bad += 1;
    }
  }
  return { good, bad, most };
}

function aimPairs(seen: Seen): { close: number; moved: boolean } {
  const lines = linesOf(seen);
  let close = 0;
  let moved = false;
  for (let index = 0; index + 1 < lines.length; index += 1) {
    const tilt = numbersAfter(lines[index] as string, "tilt", 2);
    const aim = numbersAfter(lines[index + 1] as string, "aim", 2);
    if (tilt === null || aim === null) continue;
    const gap = Math.max(Math.abs((tilt[0] as number) - (aim[0] as number)), Math.abs((tilt[1] as number) - (aim[1] as number)));
    close = gap <= 8 ? close + 1 : 0;
    if (gap >= 0.05) moved = true;
  }
  return { close, moved };
}

function moves(seen: Seen): { x: number; y: number }[] {
  const all: { x: number; y: number }[] = [];
  for (const signal of seen.pico?.wand ?? []) if (signal.kind === "move") all.push({ x: signal.x, y: signal.y });
  return all;
}

function gestures(seen: Seen): string[] {
  const all: string[] = [];
  for (const signal of seen.pico?.wand ?? []) if (signal.kind === "gesture") all.push(signal.name);
  return all;
}

function spread(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.max(...values) - Math.min(...values);
}

function chased(events: readonly LessonEvent[], id: string, count: number, length: number): boolean {
  const lit = events.filter((event) => event.kind === "lit" && event.part === id).map((event) => Number(event.detail));
  let run = 1;
  for (let index = 1; index < lit.length; index += 1) {
    run = lit[index] === ((lit[index - 1] as number) + 1) % count ? run + 1 : 1;
    if (run >= length) return true;
  }
  return false;
}

function deafToA(seen: Seen): boolean {
  if (!live(seen)) return false;
  const events = thisRun(seen);
  const now = seen.frame.time;
  for (const second of events.filter((event) => matches(event, "pressed", "btn2"))) {
    for (const first of events.filter((event) => matches(event, "pressed", "btn1"))) {
      if (first.at <= second.at || first.at >= second.at + 1.8 || now < first.at + 0.3) continue;
      const answered = events.some((event) => (matches(event, "lit", "led1") || matches(event, "dark", "led1")) && event.at >= first.at && event.at <= first.at + 0.3);
      if (!answered) return true;
    }
  }
  return false;
}

function awakeToA(seen: Seen): boolean {
  if (!coding(seen)) return false;
  const events = thisRun(seen);
  for (const second of events.filter((event) => matches(event, "pressed", "btn2"))) {
    const cameOn = events.some((event) => matches(event, "lit", "led2") && event.at >= second.at && event.at <= second.at + 0.2);
    const wentOff = events.some((event) => matches(event, "dark", "led2") && Math.abs(event.at - second.at - 2) <= 0.3);
    if (!cameOn || !wentOff) continue;
    for (const first of events.filter((event) => matches(event, "pressed", "btn1"))) {
      if (first.at <= second.at || first.at >= second.at + 1.7) continue;
      if (events.some((event) => (matches(event, "lit", "led1") || matches(event, "dark", "led1")) && event.at >= first.at && event.at <= first.at + 0.2)) return true;
    }
  }
  return false;
}

function heldOff(seen: Seen): boolean {
  if (!coding(seen)) return false;
  const events = thisRun(seen);
  const mine = events.filter((event) => event.part === "btn1" && (event.kind === "pressed" || event.kind === "released"));
  const last = mine[mine.length - 1];
  if (last === undefined || last.kind !== "pressed") return false;
  const now = seen.frame.time;
  if (now < last.at + 1 || now > last.at + 3) return false;
  if (isLit(seen, "led1") || isLit(seen, "led2")) return false;
  return events.some((event) => event.kind === "dark" && (event.part === "led1" || event.part === "led2") && event.at >= last.at + 0.8 && event.at <= last.at + 1.4);
}

function gamingThenAway(seen: Seen): boolean {
  if (!inMode(seen, "away")) return false;
  const events = thisRun(seen);
  const walls = events.filter((event) => event.kind === "wall");
  const away = walls[walls.length - 1];
  const gaming = walls[walls.length - 2];
  if (away === undefined || gaming === undefined || gaming.detail !== "mode gaming" || away.at < gaming.at + 1) return false;
  const flickers = events.filter((event) => (event.kind === "lit" || event.kind === "dark") && event.part === "px1");
  if (flickers.filter((event) => event.at > gaming.at + 0.2 && event.at < away.at).length < 10) return false;
  if ((seen.frame?.time ?? 0) < away.at + 0.5 || flickers.some((event) => event.at > away.at + 0.4)) return false;
  return allPixels(seen, "px1", (pixel) => total(pixel) === 0);
}

function recentred(seen: Seen): boolean {
  if (!coding(seen)) return false;
  const lines = linesOf(seen);
  const centre = lines.lastIndexOf("centre");
  if (centre < 0) return false;
  const far = lines.slice(0, centre).some((line) => {
    const signal = parseWandLine(line);
    return signal !== null && signal.kind === "move" && (Math.abs(signal.x) >= 0.3 || Math.abs(signal.y) >= 0.3);
  });
  const after = lines.slice(centre + 1).map(parseWandLine).filter((signal) => signal !== null && signal.kind === "move");
  const first = after[0];
  return far && first !== undefined && first !== null && first.kind === "move" && Math.abs(first.x) <= 0.15 && Math.abs(first.y) <= 0.15;
}

const padGuide: BuildGuide = {
  title: "The real button pad",
  intro: "Four keys on a breadboard, a Pico, and a short strip for the lights. It talks by printing lines down the USB lead. Nothing on the hub listens yet, so this gets you a working pad and a serial port to watch.",
  parts: [
    { what: "Raspberry Pi Pico with header pins fitted", count: 1, note: "The original Pico (RP2040), not a Pico 2. It has no radio, and needs none here. A Pico H comes with its pins fitted; a plain Pico needs them soldered." },
    { what: "Micro-USB lead that carries data", count: 1, note: "A charge-only lead has no data wires, and the Pico never shows up on the laptop." },
    { what: "Breadboard, 63 columns", count: 1, note: "The long one. The Pico takes 20 columns and each switch four." },
    { what: "Tactile push switch", count: 4, note: "Up to six fit: add a pin number to KEYS for each." },
    { what: "WS2812B strip cut to one LED per key", count: 1, note: "Cut only on the marked line between pads. Solder three wires to the pads at its input end, marked DIN, 5V and GND." },
    { what: "Jumper wire to cut in half, plug to plug", count: 3, note: "For the strip's three leads: the cut end is soldered to the strip and the plug end goes in the breadboard. A cut piece of strip has nothing that pushes into one." },
    { what: "Soldering iron and solder", count: 1, note: "For those three joints and nothing else." },
    { what: "Resistor, 330 Ω", count: 1, note: "For the strip's data line. Anything from 300 to 500 Ω. Bands orange, orange, brown, then gold, or orange, orange, black, black, brown with five. Check it on ohms: about 330." },
    { what: "Capacitor, 10 µF, 6.3 V or higher", count: 1, note: "Across the strip's power. Four dim LEDs need little, and USB limits how much current a device may take to fill capacitors at plug-in." },
    jumperPart(12, "Plug to plug."),
    meterPart,
  ],
  wiring: [
    "Solder the three wires to the strip's input end: the pads marked DIN (or DI), 5V and GND, at the end its printed arrows point away from. Note which colour is DIN. Done when: each wire holds when you tug it, and the meter, on continuity, gives no steady tone between any two of the three pads.",
    `With the USB lead unplugged: ${seatPico[0]?.toLowerCase()}${seatPico.slice(1)}`,
    "Run a wire from a Pico GND (pin 18) to the minus rail on the side nearest you. If the line printed along that rail has a gap half way, join the rail's two halves with a short wire. Done when: the meter beeps from pin 18 to the far end of the rail.",
    "Before fitting a switch, meter on continuity: find two legs that beep only while it is pressed. Diagonally opposite legs usually do. Fit it across the centre gap and wire those two. Done when: all the switches sit across the gap to the right of the Pico, and no two share a column.",
    "One of those legs goes to the minus rail. The other goes to GP16, GP17, GP18 and GP19 in turn (pins 21, 22, 24 and 25). Pin 23 between them is a ground: skip it. Done when: the meter beeps from each key's pin to the rail while that key is held, and stops when you let go.",
    "Strip ground to the minus rail first. Then strip 5 V to VBUS, pin 40. Follow the labels printed on the strip. Done when: the 5V wire is in the first column of the Pico's far side, pin 40, and not in 3V3's, pin 36.",
    "GP0 (pin 1) through the 330 Ω resistor to the strip's DIN, with the resistor at the strip end: a wire from pin 1 to an empty column, the resistor from there to another, and the strip's DIN wire in that one. Done when: on ohms the meter reads about 330 from pin 1 to the strip's DIN pad.",
    "Capacitor across the strip's 5 V and ground: one leg beside the 5V wire in VBUS's column, pin 40, and the other two columns along in a GND, pin 38. If it has a stripe, the stripe goes to ground: backwards, that kind can burst. Done when: the striped leg is the one in pin 38's column.",
  ],
  meter: meterPrimer,
  checks: [
    "Meter on continuity, power off. Between 3V3 (pin 36) and GND: no tone. If there is one, find the wrong wire before any lead goes in.",
    "Between VBUS (pin 40) and GND: no steady tone. A short blip is the capacitor filling.",
    "Between each key's pin and GND: a tone only while the key is held.",
    "Between GP0 and the strip's DIN: no tone, because the resistor is in the way. On ohms it reads about 330.",
    "Only then plug in. Meter on DC volts, black on GND: VBUS (pin 40) reads about 5 V, 3V3 (pin 36) about 3.3 V. Anything else: pull the lead and go over the wiring again. Pull it out either way, because the set-up starts with it out.",
  ],
  setup: [
    ...picoSetup,
    "With the program running: press each key in turn. Nothing shows until the first press. Done when: the shell says key 1 down and key 1 up as you press and let go, that key's own light is a dim blue while it's held, and 2 and 3 do the same.",
    "Still running: press key 4 twice. Done when: the shell says mute on and its light stays red after you let go, then says mute off and it goes dark.",
  ],
  code: padGuideCode,
  trouble: [
    "No Pico in Thonny's list of ports: the lead may be charge-only. A lead that carries data makes a port appear.",
    "A drive called RPI-RP2 appears instead of a port: MicroPython is not on the Pico yet. See Getting the code onto the Pico.",
    "One key never reports: meter from its GP pin to GND while holding it. No tone means a wire is not in the switch's row, a leg is not seated, or the switch is dead. Reseat the legs and wires, then try another switch.",
    "One key reports down at the start and never up: the switch is a quarter-turn out, so its pin is always grounded. Turn it 90°, or wire diagonal legs.",
    "The strip stays dark: is the data wire at DIN, the end the arrows point away from? Do the strip's own 5V and GND pads read about 5 V? Is the resistor in the data line, not the 5 V?",
    "The first LED flickers or shows the wrong colour: the 3.3 V data is marginal. Shorten the data wire; if that fails, use a 74AHCT125 as in the room lights.",
    "The Pico resets when keys light: too much on VBUS. Keep the colours dim.",
    "An error in the shell names a line: compare that line with the guide's code. A lost indent is the usual cause.",
  ],
  notCovered: [
    "Bounce. The studio's keys close cleanly; real contacts chatter for a few milliseconds. The 20 ms guard in the code is there for that and has only ever been tested against clean keys.",
    "The data level. The Pico sends 3.3 V and the strip's datasheet asks for 3.5 V. The studio accepts it without question.",
    "How much your strip really draws. The studio charges 60 mA an LED at full white; newer chips take nearer 36.",
    "Contact resistance and loose jumpers. Every joint in the studio is perfect.",
    "Whatever reads the serial port. The hub panel in the studio is pretend.",
  ],
  safety: [
    "USB 5 V only. Nothing here goes near the mains.",
    "Four LEDs at full white could ask for 240 mA, inside a USB port's 500 mA. The code keeps them far dimmer; leave it that way.",
    "Ground first when connecting the strip, ground last when disconnecting.",
    "Unplug before moving wires.",
  ],
  unconfirmed: [
    "Which legs of your tactile switch are joined inside. The datasheet shows it in a drawing I could not read. Two hobbyists' pages say it is the two that face each other across the gap, which makes a diagonal pair the switched one. Find the pair with the meter.",
    "Whether your strip accepts 3.3 V data. It is below the original datasheet's 0.7 × 5 V. It usually works on a short wire; a 74AHCT125 makes it certain.",
    "Sending real key presses as a USB keyboard. MicroPython has packages for it; which version they need was not confirmed.",
    "The computer's side. A small program reading the serial port is my design, not something from a source, and it is not built.",
    "The 10 µF. Adafruit's 500 to 1000 µF is for whole strips. That USB allows about 10 µF at plug-in is from memory: the page I opened says USB limits the current at plug-in and gives no figure.",
    "Thonny's menu words: read in the source of Thonny 5.0.1, not seen on a screen. Another version may word them differently.",
    "That a Pico H comes with its pins fitted is from memory, not from a page I opened.",
  ],
};

const lightsGuide: BuildGuide = {
  title: "The real room lights",
  intro: "A metre of strip on its own 5 V supply, with the Pico sending data. This is the one build that moves real current: 60 LEDs can ask for 3.6 A. Read the safety list before buying a thing.",
  parts: [
    { what: "Raspberry Pi Pico with header pins fitted", count: 1, note: "The original Pico (RP2040), not a Pico 2." },
    { what: "WS2812B strip, 5 V, 60 LEDs a metre", count: 1 },
    { what: "5 V DC supply, enclosed, rated for the strip", count: 1, note: "4 A runs 60 LEDs near full white: the code caps the strip at 80% of the supply, 3.2 A. A 2 A one needs the code's cap, which is set for it. Set SUPPLY_MA in the code to its label: 2000 for 2 A, 4000 for 4 A." },
    { what: "Barrel socket to screw terminal adapter", count: 1, note: "To match the supply's plug, often 5.5 × 2.1 mm. Check yours." },
    { what: "Inline fuse holder and fuse", count: 1, note: "In the plus lead, at the supply. 2.5 A for a 2 A supply, 5 A for a 4 A one: a rule of thumb, not sourced (see Couldn't confirm)." },
    { what: "Electrolytic capacitor, 1000 µF, 6.3 V or higher", count: 1, note: "10 V or 16 V gives more margin." },
    { what: "Resistor, 330 Ω", count: 1, note: "For the data line. 300 to 500 Ω. Bands orange, orange, brown, then gold, or orange, orange, black, black, brown with five. Check it on ohms: about 330." },
    { what: "74AHCT125 level shifter", count: 1, note: "Lifts the 3.3 V data to 5 V. Buy the 14-pin through-hole one, often sold as SN74AHCT125N." },
    { what: "Ceramic capacitor, 0.1 µF", count: 1, note: "Across the 74AHCT125's power pins, as TI's sheet recommends. Often marked 104." },
    { what: "Breadboard, half size", count: 1, note: "For the Pico and the 74AHCT125 only. No strip current goes through it." },
    jumperPart(16, "Plug to plug: these are the thin wires below."),
    { what: "Lever connectors, 5-way", count: 2, note: "One joins everything on the strip's 5 V, the other everything on its ground." },
    meterPart,
    { what: "Power wire, 0.5 to 0.8 mm² (AWG 20 to 18)", count: 2, note: "One red, one black, as short as the room allows." },
    { what: "Micro-USB lead that carries data", count: 1 },
  ],
  wiring: [
    "Everything unplugged. Strips usually arrive with a 3-pin plug and two loose power wires at the input end, the end the printed arrows point away from; use the loose pair for power. Supply minus to the strip's ground, in the thick wire, meeting in a lever connector: the ground connector. Done when: the meter, on continuity, beeps from the adapter's minus terminal to the strip's GND pad.",
    "Supply plus to the fuse holder, fuse holder to the strip's 5 V, in the thick wire, meeting in the other lever connector: the 5 V connector. None of this goes through a breadboard. Done when: with the fuse in, the meter beeps from the adapter's plus terminal to the strip's 5V pad, and not from the plus terminal to the minus one.",
    "Capacitor across the strip's 5 V and ground at the strip: a leg in each lever connector, stripe to ground. Backwards, it can burst. Done when: the striped leg is in the ground connector.",
    "Seat the Pico and the 74AHCT125 on the small breadboard, each across the centre gap, the Pico's USB socket off the left end, the chip to its right and the chip's notch toward the left end. With the notch at the top, the sheet numbers pins 1 to 7 down the left side and 8 to 14 up the right; turned notch-left, pin 1 is bottom left and pin 14 top left. The Pico is the same way round: its pin 1 is bottom left and its pin 40 top left. Done when: the notch is on the left, and no leg of either is bent under.",
    "A thin wire from the ground connector, so from the strip's ground, to the breadboard's minus rail, and one from that rail to a Pico GND (pin 38). Without it the data line means nothing. Done when: the meter beeps from the strip's GND pad to the Pico's pin 38.",
    "74AHCT125, from TI's pinout; check your chip's own sheet. The chip's pin 14 (VCC) to the 5 V connector, by a thin wire, its pin 7 (GND) to the minus rail and its pin 1 (/OE, the enable) to the minus rail. The Pico's GP0 (pin 1) to the chip's pin 2, the input. The chip's pin 3, the output, through the 330 Ω resistor to the strip's DIN. Done when: on ohms the meter reads about 330 from the chip's pin 3 to the strip's DIN, and the 5 V connector doesn't beep to any pin of the Pico.",
    "Tie the three spare buffers to ground so nothing floats: their inputs, the chip's pins 5, 9 and 12, and their enables, pins 4, 10 and 13. Their outputs, pins 6, 8 and 11, stay empty. Done when: the minus rail beeps to the chip's pins 1, 4, 5, 7, 9, 10, 12 and 13, and to no others.",
    "The 0.1 µF capacitor from the chip's pin 14 to ground, as close to the chip as the board allows. Either way round. Done when: the meter gives no steady tone from pin 14 to the minus rail.",
    "Power the Pico from its own USB lead. Leave the strip's 5 V off the Pico altogether. Done when: nothing is wired to the Pico's VSYS (pin 39) or VBUS (pin 40).",
  ],
  meter: meterPrimer,
  checks: [
    "Meter on continuity, everything unplugged. Between the strip's 5 V and ground: no steady tone. A short blip is the capacitor.",
    "Between supply minus, strip ground and a Pico GND pin: a tone on all three.",
    "GP0's wire to the chip's pin 2: a tone. GP0's wire to the strip's 5 V: no tone. 5 V on a Pico pin is past its absolute maximum.",
    "Through the fuse holder with the fuse in: a tone.",
    "Disconnect the strip: lift the levers on the two thick wires from the supply and take those two out, their bare ends kept apart. Then plug in the supply alone, meter on DC volts, and measure across the two. It must read about 5 V and the right way round. A minus sign means the leads are swapped.",
    "Unplug the supply again. Only then connect the strip, ground first, and plug the supply in last.",
  ],
  setup: [
    "Before anything else, read your supply's label. In the code below SUPPLY_MA is its amps as milliamps, 2000 for 2 A or 4000 for 4 A, and COUNT is how many LEDs your strip has. Change them when you've copied it, before the first Run. Done when: both numbers match what's in front of you.",
    ...picoSetup,
    "With the program running and the supply plugged in: look at the strip. Done when: the shell says mode normal and the whole strip is a warm white, as bright at the far end as at the near one.",
    "Still running: type mode gaming in the shell and press Enter, then mode away. Done when: a short orange block runs along a dim strip, and then the strip goes dark.",
  ],
  code: lightsGuideCode,
  trouble: [
    "Supply on, strip dark: meter on the strip's own 5 V and GND pads. Nothing means the fuse or a loose terminal. A minus sign means the leads are swapped.",
    "5 V at the strip but still dark: check the data end (DIN), the thin ground to the Pico, and the 74AHCT125: pin 14 about 5 V, pins 1 and 7 at 0 V, GP0 on pin 2.",
    "Random colours or flicker: the grounds are not joined, or the data wire is long.",
    "The far end goes dim and orange: voltage drop. Use thicker wire, or feed both ends.",
    "The fuse blows at once: a short between 5 V and ground downstream. Unplug and repeat the continuity checks.",
    "Modes do nothing: the code acts only on a whole line. With the program running, type mode gaming in Thonny's shell and press Enter. A typo is ignored by design.",
    "The supply cuts out at white: SUPPLY_MA is above what the supply gives.",
  ],
  notCovered: [
    "Voltage drop along the strip and the wire. 3.6 A through a metre each way of 0.5 mm² wire loses about a quarter of a volt; the far end of a long strip goes dim and orange. Feed long strips at both ends.",
    "The data line. Long wires, the level shifter and the exact timing a strip wants are all assumed perfect in the studio.",
    "Heat, in the supply, the wire and the strip.",
    "Who sends the modes. The code reads lines like mode gaming from the USB lead, the same lines the studio's pretend hub sends. Until the hub does it, type them in a serial terminal such as Thonny's shell, one per line.",
    "The hub itself. Nothing on the real hub sends modes to a Pico yet.",
  ],
  safety: [
    "5 V DC from an enclosed supply only. Never open a supply, and never wire anything on its mains side.",
    "Size the supply for the worst case or cap the code to fit it: 60 LEDs at full white is 3.6 A. More amps on the label is fine. More volts never is.",
    "The fuse goes in the plus lead at the supply, so a short anywhere downstream opens it. Its voltage rating must cover 5 V; car blade fuses are rated 32 V.",
    "Thin jumper wire and breadboard clips are not for strip current. A clip is good for about 1 A.",
    "Do not set SUPPLY_MA higher than the label on your supply.",
  ],
  unconfirmed: [
    "How to size the fuse. No source I could open gives a rule. The rule of thumb used here: well above the most the code will draw, since a fuse run near its rating for hours can blow on a good circuit. The code caps the strip at 1.6 A on a 2 A supply, so a 2.5 A fuse; at 3.2 A on a 4 A one, so 5 A.",
    "Wire thickness for strips specifically. The 0.5 to 0.8 mm² figure comes from a general table that calls itself a rule of thumb.",
    "What one LED draws on your strip. 60 mA at full white is Adafruit's planning figure; the original datasheet does not state it and newer chips are tested at 12 mA a colour.",
    "A breadboard clip's 1 A. That is a typical figure for unbranded boards; one maker rates theirs at 2 A.",
    "Reading sys.stdin through select.poll on a Pico. The select page describes poll for streams and does not name USB serial. In the simulator, on MicroPython v1.29.0, this exact code was sent mode lines over the simulated USB serial and followed them. It is still unconfirmed on a real Pico.",
    "The supply's plug size and the strip's 3-pin plug with a loose power pair. Both are typical, from memory; check what you have.",
    "Thonny's menu words: read in the source of Thonny 5.0.1, not seen on a screen. Another version may word them differently.",
  ],
};

const gloveGuide: BuildGuide = {
  title: "The real glove",
  intro: "The sensor on the back of the hand, a contact between thumb and finger, a Pico on the wrist and the power off the hand. One thing first: a plain Pico has no radio. This glove sends its lines down a USB lead, or it needs a Pico W, which the studio cannot simulate.",
  parts: [
    { what: "Raspberry Pi Pico with header pins fitted", count: 1, note: "The original Pico (RP2040), not a Pico 2." },
    { what: "Breadboard, half size or longer", count: 1, note: "For building it flat first, off the glove." },
    jumperPart(8, "Plug to plug, for the breadboard."),
    { what: "GY-521 board (MPU-6050)", count: 1, note: "Usually ships with its header loose: solder it on, short pins through the board." },
    { what: "Soldering iron and solder", count: 1, note: "For the GY-521's header, and for the joints on the glove." },
    meterPart,
    { what: "Conductive tape or two small metal pads", count: 2, note: "One for the thumb, one for the finger." },
    { what: "Thin flexible wire", count: 6 },
    { what: "Micro-USB lead that carries data, long enough to move in", count: 1 },
    { what: "USB power bank, or a holder for 3 AA cells", count: 1, note: "Worn on the belt or left on the desk. Never on the hand." },
    { what: "AA cell", count: 3, note: "Only with the AA holder." },
    { what: "Schottky diode, 1N5817 or similar", count: 1, note: "Only with the AA holder. It stops the USB lead pushing current back into the cells." },
    { what: "Heat-shrink sleeve or insulating tape", count: 1, note: "Enough for every joint." },
    { what: "A glove you do not mind sewing into, with needle and thread", count: 1 },
  ],
  wiring: [
    `Build and test it flat on a breadboard before any of it goes near a glove. ${seatPico}`,
    "Push the GY-521 into the board to the right of the Pico, each pin in a column of its own. Its GND to a Pico GND (pin 23). Done when: the meter, on continuity, beeps from pin 23 to the pin marked GND.",
    "GY-521 VCC to 3V3(OUT), pin 36, as in its kit check. If it never answers there, do what that check says before trying 5 V. Done when: the meter beeps from pin 36 to VCC, and not from VCC to GND.",
    "GY-521 SDA to GP4 (pin 6), SCL to GP5 (pin 7). Leave XDA, XCL, AD0 and INT alone. Done when: the meter beeps from pin 6 to SDA and from pin 7 to SCL, and not from SDA to SCL.",
    "Thumb pad to GP16 (pin 21). Finger pad to a GND, pin 18. On the breadboard two loose wire ends do for the pads. Done when: the meter beeps from pin 21 to pin 18 only while the two touch.",
    "Later, once it works from USB, and only with the 3 AA holder: measure it before it joins anything. Put three fresh cells in, and DC volts across it reads about 4.8 V (4.5 V is their nominal figure, and they fall towards it and below as they run down). Anything over 5.5 V must not reach VSYS. Take the cells out again. Done when: it read between 4 and 5.5 V, you know which wire is plus, and the cells are out.",
    "Later, the holder with its cells still out: holder plus to the diode's plain end, the diode's striped end to VSYS, pin 39, stripe toward VSYS. The holder's minus to GND (pin 38). Done when: on the meter's diode setting, red probe on the holder's plus and black on pin 39 reads about 0.2 to 0.4, and the other way round reads nothing.",
  ],
  meter: meterPrimer,
  checks: [
    "Meter on continuity, power off. Between VBUS and GND, and between 3V3 and GND: no steady tone. If there is one, find the wrong wire before any lead goes in.",
    "Between GP16 and GND: a tone only while thumb and finger touch.",
    "Between SDA and SCL: no tone.",
    "Only then plug the USB lead in, meter on DC volts. On the Pico's 3V3 pin: about 3.3 V. On the GY-521's SDA and SCL pins: about 3.3 V, never 5. If either reads near 5, unplug at once and keep that board off the Pico. Pull the lead out either way, because the set-up starts with it out.",
    "The AA holder, later, once it works from USB: USB lead out, holder connected through the diode, cells in. VSYS (pin 39) to GND reads about 0.3 V below the holder. The same as the holder means the diode is missing or shorted; nothing at all means it is the wrong way round.",
  ],
  setup: [
    ...picoSetup,
    "With the program running, the board flat on the desk: hold it still for a second each time it starts, because the code measures the gyro's resting drift in the first half second. Then tip it and turn it. Done when: the shell prints lines starting move while it moves, and all but stops when it's still.",
    "Still running: touch the two pad wires together for a moment, then again for a second. Done when: the shell says gesture tap, then gesture hold-start, then gesture hold-end as they part.",
    "For the AA holder, if you use it: take the USB lead out, wire the holder as the last two wiring lines say and do its check. Done when: the check reads right. The glove's lines only ever go down the USB lead, so with no lead in there is nothing else to see.",
    "On the glove, every lead out and no cells in: mount the board flat on the back of the hand, its X arrow across the knuckles and its Y arrow along the fingers, a pad on the thumb and one on the finger, and the Pico on the wrist. Swap each jumper wire for a soldered flexible one, the same pins to the same pins. Done when: every check with the power off gives the same answers as it did on the breadboard.",
    "On the glove: cover every joint and every bare pin, then fix the wires so that pulling the glove off pulls nothing tight. Done when: plugged in again, tipping the hand up and down changes the second number on the move lines, turning it left and right changes the first, and the glove comes off in one pull.",
  ],
  code: gloveGuideCode,
  trouble: [
    "The shell says no sensor at 0x68: SDA and SCL swapped (SDA is GP4, pin 6), or VCC or GND loose.",
    "No sensor at 0x68 though the wiring checks out: type bus.scan() in the shell. [105] is 0x69, which means AD0 is pulled high; leave it unconnected.",
    "An OSError mid-run: a joint lost contact as the hand moved. Take the USB lead out and the cells out of the holder first, then re-solder it and take the strain off it.",
    "The pointer creeps at rest: that is yaw drift. Recentre with palm up and back; hold still at the start.",
    "Up moves the pointer down: the board is mounted turned. Swap the sign of y in the code, or of x for sideways.",
    "No tap, or hold-start on its own: the contact is noisy. Meter GP16 to GND while pinching; lengthen the 20 ms guard.",
    "Fine on USB, dies on the power bank: the bank switches off at low load. Use the AA holder.",
  ],
  notCovered: [
    "Reaching the wall. The studio's wall is pretend. The real one takes these signals over the network, a plain Pico has no network, and nothing that passes them on is built.",
    "Noise. A hand shakes and a sensor on fabric shifts. The studio's sensor is as steady as the phone you tilt.",
    "The real size of the drift. The studio adds one to three degrees a second; the datasheet allows up to twenty before any correction.",
    "Which way your board is mounted. If up moves the wall down, swap a sign in the code rather than re-sewing.",
    "The contact. Skin, sweat and tape make a worse switch than the studio's button. Expect to lengthen the 20 ms guard.",
    "A Pico W or a Pico 2. The studio simulates the original Pico (RP2040) only.",
    "The AA holder on VSYS. The studio treats VSYS as unconnected, so a battery there neither powers its Pico nor raises a fault; the wiring and checks above are the only guide.",
  ],
  safety: [
    "USB 5 V or AA cells only. No mains, and no loose lithium cells: they need protection against over-charge, over-discharge and short circuit that a bare cell does not have.",
    "Never the bare holder and the USB lead together. With USB in, VBUS also feeds VSYS, and without the diode it would charge the cells. Alkaline cells are not made to be charged: they leak and can burst.",
    "The power source stays off the hand: on the belt or the desk, on a lead.",
    "Three AA cells, not four. Four alkaline cells are over 6 V fresh and VSYS stops at 5.5 V.",
    "Every joint covered. Nothing bare against skin.",
    "It must come off in one pull. No wire wound round a finger or the wrist.",
  ],
  unconfirmed: [
    "Whether your GY-521 runs with 3.3 V on VCC. The module page gives 5 V into its own regulator, so 3.3 V may leave the chip a little short. Its kit check settles it. 3.3 V comes first because on some copies 5 V there puts 5 V on SDA and SCL, which the Pico can't take.",
    "The 1N5817's drop. About 0.3 V at the tens of milliamps the glove draws is from memory, not from a sheet I opened. The Pico's datasheet asks for a Schottky diode here and names no part.",
    "The value of the GY-521's pull-up resistors. The page says they go to 3.3 V and gives no figure.",
    "When a power bank switches off. Many cut out when the load is small, and a Pico with this sensor draws only tens of milliamps. No figure was confirmed; if yours cuts out, use the AA holder.",
    "That yaw drifts. It follows from two facts, no compass in the chip and gravity saying nothing about turning on the spot, rather than from a sentence I can point to.",
    "That a GY-521 ships with its header loose. Typical, from memory.",
    "Thonny's menu words: read in the source of Thonny 5.0.1, not seen on a screen. Another version may word them differently.",
  ],
};

const bme280Sheet = { title: "Bosch Sensortec: BME280 data sheet", url: "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf" };
const veml7700Note = { title: "Vishay: Designing the VEML7700 Into an Application (document 84323)", url: "https://www.vishay.com/docs/84323/designingveml7700.pdf" };
const mosfetDriver = { title: "Adafruit: MOSFET driver for motors, solenoids and LEDs (product 5648)", url: "https://www.adafruit.com/product/5648" };
const mfrc522Sheet = { title: "NXP: MFRC522 data sheet", url: "https://www.nxp.com/docs/en/data-sheet/MFRC522.pdf" };

export const roomBoxPins: readonly { what: string; pin: string; solder: boolean }[] = [
  { what: "BME280 and VEML7700 SDA", pin: "GP4 (pin 6)", solder: false },
  { what: "BME280 and VEML7700 SCL", pin: "GP5 (pin 7)", solder: false },
  { what: "Both sensors' power, the motion sensor's and the tag reader's", pin: "3V3(OUT) (pin 36)", solder: false },
  { what: "Motion sensor OUT", pin: "GP15 (pin 20)", solder: false },
  { what: "Lamp switch board signal", pin: "GP22 (pin 29)", solder: false },
  { what: "Lamp switch board power", pin: "VBUS (pin 40)", solder: false },
  { what: "Tag reader MISO", pin: "GP16 (pin 21)", solder: true },
  { what: "Tag reader SDA, its chip select", pin: "GP17 (pin 22)", solder: true },
  { what: "Tag reader SCK", pin: "GP18 (pin 24)", solder: true },
  { what: "Tag reader MOSI", pin: "GP19 (pin 25)", solder: true },
  { what: "Tag reader RST", pin: "GP20 (pin 26)", solder: true },
];

const boxPin = (what: string): string => roomBoxPins.find((one) => one.what === what)?.pin ?? "";

export const roomBoxSolder = "NEEDS SOLDER, so it comes last and the box is whole without it";

const roomBoxGuide: BuildGuide = {
  title: "The real room box",
  intro: "A Pico on a shelf in your room, fed by a USB charger: a BME280 for temperature, humidity and air pressure, a VEML7700 for light and a small motion sensor, and the wooden lamp through a small switch board. It is one of your gadgets, so it joins through the gadget link and takes only the parts you say are fitted. The tag reader is the one part that needs solder, so it comes last.",
  parts: [
    { what: "Raspberry Pi Pico WH, or the Pico 2 W until the WHs come", count: 1, note: "With its header pins fitted. The W matters: it is the one with Wi-Fi." },
    { what: "Waveshare BME280 temperature, humidity and pressure sensor, with its own lead", count: 1, note: "No solder: the lead plugs onto the board." },
    { what: "Adafruit VEML7700 light sensor and a STEMMA QT to pin lead", count: 1, note: "No solder with the lead." },
    { what: "Small motion sensor (AM312 type), 3 pins", count: 1, note: "No solder. 3.3 V is fine for this one, unlike the kit's bigger motion sensor, which needs 5 V." },
    breadboardPart("The printed case is drawn round a half size one, about 83 by 55 mm, with 30 columns. The Pico takes 20 of them, the motion sensor three, and the other two sensors stay on their leads."),
    jumperPart(16),
    meterPart,
    { what: "Micro-USB lead that carries data", count: 1 },
    { what: "USB charger", count: 1 },
    { what: "Adafruit MOSFET driver board with screw terminals, and a 3-pin JST PH lead for it", count: 1, note: "This is the switch board in the steps below. No solder: the lead plugs in and the lamp's two wires go under its screw terminals." },
    { what: "Wooden USB light base, with the frosted dome printed for it", count: 1, note: "5 V from USB, never mains. Its lead is cut, so check you are happy to before you start." },
    { what: "Lever connectors", count: 2, note: "For finding the plus wire, and if the lamp's wires don't reach the board." },
    { what: "RC522 tag reader with its fob, from the kit", count: 1, note: `${roomBoxSolder}: its header pins come loose in the bag.` },
    { what: "Soldering iron and solder", count: 1, note: "Only for the tag reader's pins." },
  ],
  wiring: [
    seatPico,
    feedRails,
    `BME280: VCC to the plus rail, GND to the minus rail, SDA to ${boxPin("BME280 and VEML7700 SDA")}, SCL to ${boxPin("BME280 and VEML7700 SCL")}. Leave ADDR and CS alone: it then answers at 0x77. With ADDR on GND it answers at 0x76, and the box finds it at either. Done when: the meter beeps from pin 36 to its VCC, from pin 38 to its GND, from pin 6 to its SDA and from pin 7 to its SCL.`,
    "VEML7700 by its STEMMA QT lead: red to the plus rail, black to the minus rail, blue (SDA) to GP4 (pin 6) and yellow (SCL) to GP5 (pin 7). The two sensors share those two pins, and each pin has two free holes beside it, so both wires fit. Done when: pin 6 beeps to both sensors' SDA, pin 7 to both sensors' SCL, and pin 6 to pin 7 doesn't.",
    `Motion sensor: its plus pin to the plus rail, its minus pin to the minus rail, OUT to ${boxPin("Motion sensor OUT")}. Read the three names on yours before it goes in: the order differs between makers. If they aren't printed on it, its shop page has them. Done when: the meter beeps from pin 36 to its plus pin, from pin 38 to its minus pin and from pin 20 to OUT.`,
    "Keep the BME280 on its lead, a hand's width from the Pico and not above it. The Pico runs warm, which would make the temperature read high and the humidity low. The hub shows what the sensor reads, with nothing taken off, so where the sensor sits is the whole fix. Done when: it hangs clear, beside the Pico and not over it.",
    "Stop here and do the checks and the set-up, as far as Where it will live. The box is whole without the rest: the lines below are the lamp's and the tag reader's, and the set-up says when. Done when: My room, Sensors shows the room box's readings.",
    "The lamp, with everything unplugged first: the Pico's USB lead out, and the lamp's own plug out of any charger. It is a 5 V USB light. Nothing here is mains, and nothing with a mains plug on it is part of this. Done when: both plugs are lying on the desk where you can see them.",
    "Cut the lamp's lead a hand's width from its USB plug and strip 6 mm from the two wires on both cut ends. The round white board with the 43 ohm resistor stays on the lamp, in line, as it is: it is what limits the LED's current. Done when: you have four bare ends, and the white board is still on the lamp's side of the cut.",
    "Find the lamp's plus wire. Put each of the plug end's two bare wires in a lever connector of its own, so they can't touch. Only then plug it into a USB charger, and with the meter on DC volts put a probe in each connector: when it reads plus 5 V, the red probe is on plus. That wire's colour is plus on the lamp's side too. Unplug the offcut and put it away. Done when: you've written down which wire is plus, and the offcut is out of the charger.",
    "Lamp to the switch board's screw terminals, the two marked for the load: plus wire to its plus, the other to its minus. If the wires don't reach, join each to a length of wire with a lever connector. Tug each one: it must not pull out. Done when: both hold, plus is under the +, and no bare wire shows outside a terminal.",
    `The switch board's 3-pin lead to the Pico: its power wire to ${boxPin("Lamp switch board power")}, its ground wire to GND (pin 38), its signal wire to ${boxPin("Lamp switch board signal")}. Go by the names printed beside the board's socket, not by wire colour. VBUS is the USB's own 5 V, so the lamp is fed by whatever feeds the Pico. Done when: the meter beeps from pin 40 to the board's V+, from pin 38 to its GND and from pin 29 to its In, and not from its V+ to its GND.`,
    "What needs solder for the lamp: nothing, if its wires hold in the screw terminals or the lever connectors. If they are too thin to grip, they need tinning or a soldered joint, so leave the lamp until the soldering iron arrives. Never twist and tape them. Done when: every joint of the lamp's is in a terminal, a lever connector or solder.",
    `${roomBoxSolder}: the RC522 tag reader. Solder its 8-pin header first. Then 3.3V to the plus rail and GND to the minus rail, SDA (its chip select) to ${boxPin("Tag reader SDA, its chip select")}, SCK to ${boxPin("Tag reader SCK")}, MOSI to ${boxPin("Tag reader MOSI")}, MISO to ${boxPin("Tag reader MISO")} and RST to ${boxPin("Tag reader RST")}. Leave IRQ alone. Never give it 5 V: that kills the reader. Done when: the meter beeps from each of those pins to the reader's own pin of that name, and VBUS (pin 40) beeps to none of them.`,
  ],
  meter: meterPrimer,
  checks: [
    railsApart,
    "Continuity, power still off: GP4 to both SDA pins beeps, GP5 to both SCL pins beeps, and GP4 to GP5 does not.",
    railsVolts,
    "The lamp, later, every plug out: continuity from the lamp's plus wire to its other wire must not beep, and neither wire beeps to a Pico GND pin.",
    "The lamp, after its set-up step, powered and switched on at full from the phone: DC volts across the switch board's two load terminals reads 4.5 to 5.2 V. Switched off: under half a volt.",
    "With the tag reader fitted, plugged in: DC volts, its 3.3V pin to its GND pin reads 3.2 to 3.4 V, never 5.",
  ],
  setup: [
    "On the laptop: from micropython.org/download/RPI_PICO_W get the v1.29.0 .uf2 for a Pico WH, or from micropython.org/download/RPI_PICO2_W the one for the Pico 2 W. It is MicroPython v1.29.0, the version the studio runs. Done when: the file is in Downloads.",
    "On the Pico: hold BOOTSEL while you plug its USB lead into the laptop, then let go. Done when: a drive called RPI-RP2 appears (RP2350 for the Pico 2 W).",
    "On the laptop: drag the .uf2 file onto that drive. Done when: the drive goes away by itself. This is needed once per board.",
    "On the laptop: install Thonny from thonny.org. In Run, Configure interpreter..., choose MicroPython (Raspberry Pi Pico), leave the port on < Try to detect port automatically > and press OK. Done when: the shell at the bottom shows >>>.",
    "On the server, in ~/docker: PICO_GADGETS, SENSORS and LIGHTS each need to be on in api/.env, then docker compose up -d --wait api. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows. Done when: the Gadgets page has Add a gadget on it.",
    "On the laptop: open the hub's Gadgets page, tap Add a gadget, pick Room box (Room sensors is ticked already) and tap Add it. Then make its set-up file and save it. Done when: gadget-setup.py is in the laptop's Downloads.",
    "In Thonny: open gadget-setup.py and press Run, once. It puts the link, the box's own token and the hub's certificate on the Pico and restarts it. The box then fetches its sensors' files from the hub by itself and restarts once more. Done when: the shell prints Set up. Restarting. Straight after, Thonny says Connection lost in red: that is the Pico restarting, not a fault. Don't press Stop, which halts the Pico: close Thonny and leave the lead in.",
    "On the phone: give it two or three minutes, then look at the Gadgets page. Done when: the box says Heard just now, and the version it runs is the newest. If it says Update ready instead, the set-up file was made more than fifteen minutes before it ran: tap Update now and it fetches the files then.",
    "On the laptop: delete gadget-setup.py. It holds your Wi-Fi password and the box's token. Done when: it is nowhere on the laptop or in the repo.",
    "On the phone: open My room, then Sensors. Breathe on the BME280, cover the light sensor and wave at the motion sensor. Done when: the room box shows a temperature, humidity, pressure, light and whether anything moved, and within a minute or so the humidity, the light and the movement have each changed.",
    "Where it will live: unplug it from the laptop and feed it from any USB charger. It starts by itself. Done when: readings keep arriving with the laptop shut.",
    "For the lamp: wire it as the lamp's lines say, do its check with every plug out, and plug the box back in. Then on the Gadgets page tap What's fitted under the box, tick Light and tap Save what's fitted. When it says Update ready, tap Update now: the box fetches the lamp's file by itself and restarts. Done when: My room, Lights shows Wooden lamp with a slider, the slider dims the real lamp, and Turn off puts it out.",
    `After the soldering iron arrives: with the USB lead out, wire the tag reader, then plug the box back in, and on the Gadgets page tap What's fitted, tick Tag reader and tap Save what's fitted. When it says Update ready, tap Update now: the box fetches the reader's two files by itself and restarts. Done when: you tap a tag or the fob and it shows on the Gadgets page, under Its tags, as Tag and two characters, ready to be given something to do.`,
    'A case: on the phone, More, Workshop, Models, Design something with Claude, then pick Room box case under Start from a board case (needs MODEL_DESIGN on) and tap Start. Done when: the board sits in it with its USB socket reachable and the BME280 in the pocket at its far end, on its lead, a wall away from the Pico.',
  ],
  code: gadgetProgram,
  trouble: [
    "It prints not my hub: the certificate the set-up file carried isn't the one your hub shows, or the board's clock is wrong. Make a new set-up file on the Gadgets page and run it again. The box never sends its token until that check passes.",
    "It prints joining Wi-Fi over and over: the name or password you gave the set-up file is wrong, or the box is out of range. A Pico joins 2.4 GHz networks only.",
    "It prints no sensor answers yet: a wire is off or SDA and SCL are swapped. Press Stop, then straight away type from machine import I2C, Pin; I2C(0, sda=Pin(4), scl=Pin(5)).scan() in the shell: it should list 16 for the VEML7700 and 119 for the BME280, or 118 with ADDR on GND.",
    "The temperature reads a degree or two high: the sensor is too near the Pico or above it. Move it along its lead. Nothing in the program takes anything off.",
    "It says movement all the time with no motion sensor fitted: GP15 is pulled low inside the Pico, so on a Pico WH something else is on GP15. A Pico 2 W may do it by itself: its early chips (before the version marked A4) have a fault that lets a pulled-low pin drift high. Fit the sensor, or join GP15 to GND through 8.2 kilohms or less.",
    "It prints part tags not started: no tag reader answers: the reader has no power, a wire is on the wrong pin, or its header isn't soldered through. The rest of the box carries on without it.",
    "A tag does nothing: the hub has never been told what it's for. Tap it once, then give it something to do on the Gadgets page.",
    "The lamp never lights: the load wires are the wrong way round (an LED only lights one way: swap them), or the signal wire isn't on GP22. After a restart it goes back to the level it had, unless the hub has restarted too: then it stays off until you switch it on from the phone.",
    "Thonny loses the board about 8 seconds after you press Stop: that is the watchdog restarting it, as it would after a real hang, and nothing can switch it off. Type what you need straight after Stop, or press Stop again once it is back. For a new set-up file the same: Stop, then Run straight after. Nothing on the Pico changes until the shell says wrote.",
    "The lamp shows as not answering on the phone: the box isn't running, or Light isn't ticked for it. The hub drops a change the lamp doesn't pick up within three seconds, so nothing switches it on later by surprise.",
  ],
  notCovered: [
    "Wi-Fi and the encrypted connection. The studio's network, socket and ssl are stand-ins that always join, check nothing and only print the post. The real ones take seconds and can fail.",
    "The wooden lamp. The studio has no switch board, so the Room box starter runs the sensors only and nothing there lights. The lamp's own program has only run on the simulated Pico in the hub's tests.",
    "The tag reader. The studio has no RC522, so its driver was only run against a pretend reader on a desktop build of the same MicroPython.",
    "The real Pico. The studio simulates the original Pico (RP2040). This code uses nothing that differs on a Pico WH or a Pico 2 W, but it has not run on either.",
    "A sensor's warm-up, drift and placement. A real BME280 near a warm Pico reads high, and a motion sensor takes up to a minute to settle after power-up.",
  ],
  safety: [
    "Everything here runs from USB's 5 V and the Pico's 3.3 V. Nothing in this build touches mains.",
    "Wire with the USB lead out, and pull it before you move a wire. Do the meter's checks in their order: every one with the power off comes before the first power-up.",
    "Every sensor here is fed from 3V3(OUT), never VBUS: the Pico's pins are not 5 V tolerant, and 5 V kills the tag reader. Only the lamp's switch board takes VBUS, and only its signal wire meets a Pico pin.",
    "The lamp is 5 V from USB and stays that way. Unplug the Pico and the lamp before touching its wires, keep bare ends apart, and never join it to anything with a mains plug.",
    "A tag's number never leaves the box. The box turns it into a name with a key it made itself and keeps to itself, and only that name is sent, so the hub can't show, log or leak the number.",
    "gadget-setup.py holds your Wi-Fi password and the box's token. Delete it from the laptop once it has run. Never put it in the repo or send it to anyone.",
  ],
  unconfirmed: [
    "None of this has met a real Pico, sensor or tag. The sensors' drivers were run on the studio's simulated BME280 and VEML7700; the tag reader's against a pretend reader on a desktop.",
    "The pin order and wire colours on your BME280's lead, the motion sensor and the tag reader. Go by the names printed on each board, not by position.",
    "The tag reader's driver follows NXP's data sheet for the MFRC522. Copies of that chip are common in kits and may answer a little differently.",
    "That the link, the sensors and the tag reader all fit in a Pico WH's memory together: measured only on a desktop build of the same MicroPython.",
    "The VEML7700's bright-light correction is Vishay's own formula, used above 100 lux; a first check against a bright window is worth doing.",
    "The lamp: which of its wires is plus, the colour of its LED and what it draws (about 40 mA is a guess from the 43 ohm resistor), and how even its dimming looks. The meter settles the first; the rest waits for the real lamp.",
    "The switch board's lead: Adafruit's pinouts page gives the socket's order (V+, GND, In), the terminals' marks (+ and -) and the limits (3 to 30 V, a 3 to 20 V signal, a built-in diode), but which colour your lead gives each wire isn't on it.",
    "The exact file names on micropython.org's download pages, and Thonny's menu words for the Pico.",
  ],
};

export const lessons: readonly Lesson[] = [
  {
    id: "loop",
    number: 1,
    title: "A loop, and what a resistor is for",
    about: "Close a circuit, lose an LED, then fit the part that would have saved it.",
    board: "half",
    start: circuit("half", [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, led("led1", "c8", "c12", "red")], [["tp8", "a8", "red"]]),
    steps: [
      {
        id: "close",
        say: "A circuit is a loop: out of the battery's plus, through things, back to its minus. This one stops at the LED. Press play: nothing. Now wire column 12, the LED's right leg, to the bottom minus rail and watch closely.",
        hint: "Any hole from a to e in column 12: those five are joined underneath, which lesson 3 shows. Then to any hole on the bottom minus rail.",
        points: { hole: "a12" },
        done: (seen) => reading(seen, "led1")?.state === "burnt",
      },
      {
        id: "resistor",
        say: "An LED holds about 2 V and passes whatever current the rest of the loop allows, so on 9 V nothing stopped it. Fit a new one and put a resistor in the loop. The LED keeps its 2 V; the resistor gets the other 7 and sets I = 7 / R. For 15 mA: 7 / 0.015 ≈ 470 Ω.",
        hint: "On the LED's card, tap Fit a new one. Then swap the red wire for a 470 Ω resistor from the plus rail to column 8.",
        points: { part: "led1" },
        done: (seen) => isLit(seen, "led1") && ampsOf(seen, "led1") <= 0.02 && clean(seen),
      },
      {
        id: "too-small",
        say: "The LED's absolute maximum is 30 mA. Go past it: change the resistor to 100 Ω, which makes I = 7 / 100 = 70 mA. Give it a few seconds.",
        hint: "Tap the resistor and set its value to 100.",
        points: { part: "r1" },
        done: (seen) => reading(seen, "led1")?.state === "burnt",
      },
      {
        id: "mend",
        say: "The resistor was suffering too. Power is volts times amps: 7 V × 70 mA = 0.49 W, in a quarter-watt part. Set it between 390 Ω and 3.3 kΩ, fit a new LED, and tap each part to read its numbers.",
        hint: "390 Ω gives about 18 mA, 3.3 kΩ about 2 mA. Much above that it only glows, and this step wants 2 mA or more.",
        points: { part: "r1" },
        done: (seen) => isLit(seen, "led1") && ampsOf(seen, "led1") >= 0.002 && ampsOf(seen, "led1") <= 0.02 && (reading(seen, "r1")?.watts ?? 1) < 0.25 && clean(seen),
      },
    ],
    after: "Every LED from here on gets the same sum: R = (supply - LED voltage) / current. 20 mA is the datasheet's test current and plenty; 30 mA is the ceiling. Resistors come in fixed steps, so pick the next value up. On a real LED the longer leg is plus, the anode; that holds on every one I know of, but no datasheet I opened confirms it.",
    sources: [vishayLed, yageo, eSeries],
  },
  {
    id: "ohm",
    number: 2,
    title: "Volts, amps and ohms",
    about: "Change each of the three and predict what the other two do.",
    board: "half",
    start: circuit("half", [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, resistor("r1", "tp8", "a8", 470), led("led1", "c8", "c12", "red")], [["a12", "tn12", "black"]]),
    steps: [
      {
        id: "five",
        say: "A voltage is a difference, always across something: about 7 across the resistor, 2 across the LED, 9 across both. Current is not used up: the same amps leave plus and come back to minus. Tap both parts to see. Now set the resistor so the LED carries 5 mA, give or take one.",
        hint: "R = 7 / 0.005 = 1400. The nearest standard value is 1.5 kΩ.",
        points: { part: "r1" },
        done: (seen) => isLit(seen, "led1") && ampsOf(seen, "led1") >= 0.004 && ampsOf(seen, "led1") <= 0.006,
      },
      {
        id: "three-volts",
        say: "Same resistor, smaller battery. Change it to 3 V. The LED still takes nearly 2 V, so about 1 V is left to push current through the resistor. Predict the current, then run it.",
        hint: "Tap the battery and choose 3 V. Expect about 1 / 1500 ≈ 0.7 mA: a third of the volts, a seventh of the current, because the LED's 2 V comes off first.",
        points: { part: "bat1" },
        done: (seen) => live(seen) && part(seen, "bat1")?.value === 3 && ampsOf(seen, "led1") < 0.0015 && ampsOf(seen, "led1") > 0.00005,
      },
      {
        id: "ten",
        say: "Get 10 mA out of the 3 V battery. At 10 mA the LED keeps about 1.9 V, barely less than at 20: its voltage hardly moves when the current halves. The resistor drops the rest.",
        hint: "R = (3 - 1.9) / 0.01 = 110. 100 Ω or 120 Ω will do.",
        points: { part: "r1" },
        done: (seen) => isLit(seen, "led1") && part(seen, "bat1")?.value === 3 && ampsOf(seen, "led1") >= 0.008 && ampsOf(seen, "led1") <= 0.0125,
      },
      {
        id: "blue",
        say: "Now make the LED blue and run it. A blue one wants about 3.3 V for its 20 mA. On 3 V it only glows, whatever the resistor.",
        hint: "Tap the LED and change its colour to blue.",
        points: { part: "led1" },
        done: (seen) => live(seen) && part(seen, "led1")?.colour === "blue" && part(seen, "bat1")?.value === 3 && ampsOf(seen, "led1") < 0.002,
      },
      {
        id: "blue-lit",
        say: "Voltage first, then current. Give the blue LED a battery that clears 3.3 V with room to spare, then a resistor that holds it between 5 and 20 mA. Do the sum before you press play.",
        hint: "On 9 V: R = (9 - 3.3) / 0.015 = 380. Use 390 Ω or 470 Ω.",
        points: { part: "bat1" },
        done: (seen) => isLit(seen, "led1") && part(seen, "led1")?.colour === "blue" && ampsOf(seen, "led1") >= 0.005 && ampsOf(seen, "led1") <= 0.02 && clean(seen),
      },
    ],
    after: "The LED's voltage is the fixed point; you work the other numbers around it. Red and yellow sit near 2 to 2.4 V, blue and white near 3.3. Green comes both ways: older ones near 2.4, bright ones near 3.2, so read the sheet. Power, P = I × V, matters too: a quarter-watt resistor means it.",
    sources: [vishayLed, blueLed, greenLed, brightGreenLed, yageo],
  },
  {
    id: "breadboard",
    number: 3,
    title: "Reading a breadboard",
    about: "Which holes are joined, which are not, and the mistake everyone makes once.",
    board: "half",
    start: circuit(
      "half",
      [
        { id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 },
        resistor("r1", "tp8", "a10", 470),
        led("led1", "b10", "d10", "red"),
        resistor("r2", "bp20", "j20", 470),
        led("led2", "d20", "d24", "green"),
      ],
      [
        ["a14", "tn14", "black"],
        ["j24", "bn24", "black"],
      ],
    ),
    steps: [
      {
        id: "same-column",
        say: "Run it. The red LED is dark and there is nothing wrong with it. Both legs are in column 10, and holes a to e of one column are a single strip of metal. Move one leg to column 14, where a wire to minus is waiting.",
        hint: "Move the LED so it sits from b10 to b14.",
        points: { part: "led1" },
        done: (seen) => isLit(seen, "led1"),
      },
      {
        id: "gap",
        say: "The green LED is in row d; its resistor and ground wire are in row j. Same columns, but the centre gap cuts every column in two: a to e is one strip, f to j another. Move the LED up to rows f to j, then run it. It stays dark until the next step.",
        hint: "Move the LED so it sits from g20 to g24.",
        points: { part: "led2" },
        done: (seen) => live(seen) && isLit(seen, "led1") && (part(seen, "led2")?.at ?? []).every((hole) => /^[f-j]/.test(hole)),
      },
      {
        id: "rails",
        say: "The green LED is fed from the top rails, and those are joined to nothing. A rail is one conductor along the whole board, but the top pair and the bottom pair are strangers. Join plus to plus and minus to minus.",
        hint: "Two wires: any bottom plus hole to any top plus hole, and the same for minus.",
        points: { part: "led2" },
        done: (seen) => isLit(seen, "led1") && isLit(seen, "led2") && clean(seen),
      },
      {
        id: "short",
        say: "Now the mistake everyone makes once. Run a single wire from a plus rail straight to a minus rail.",
        hint: "Any plus rail hole to any minus rail hole.",
        done: (seen) => hasFault(seen, "short"),
      },
      {
        id: "unshort",
        say: "The wire joins plus to minus with almost no resistance, so the rails sit at nearly the same voltage and the LEDs get none. Only the battery's own resistance limits the current: amps, not milliamps. Remove the wire: tap it, then Bin.",
        hint: "Tap the wire you just added and remove it.",
        done: (seen) => isLit(seen, "led1") && isLit(seen, "led2") && clean(seen),
      },
    ],
    after: "The gap is what lets a chip or a button straddle the board without shorting its own legs. Real boards add two surprises: some long ones split each rail halfway, and tired clips grip badly. A meter on continuity settles both.",
    sources: [breadboardGuide, breadboardBasics, breadboardWiki],
  },
  {
    id: "pull-up",
    number: 4,
    title: "Buttons, and the pull-up",
    about: "An input joined to nothing reads nothing useful. Give it something to rest against.",
    board: "half",
    start: circuit(
      "half",
      [pico(), button("btn1", 22)],
      [
        ["a20", "a22", "yellow"],
        ["j24", "j18", "black"],
      ],
      pullCode,
    ),
    steps: [
      {
        id: "floating",
        say: "The Pico gets its own lesson later; for now it reads a pin and prints it. The button joins GP15 to ground when pressed and to nothing when released. Run it and press a few times: 0 either way. A real floating pin picks up whatever is near, a finger included, at random.",
        hint: "Press play, then press and release the button. The studio parks a floating pin at 0; a real one wanders.",
        points: { part: "btn1" },
        done: (seen) => {
          const events = thisRun(seen);
          const lines = linesOf(seen);
          return coding(seen) && pinOf(seen, 15)?.pull === "none" && events.some((event) => matches(event, "pressed", "btn1")) && events.some((event) => matches(event, "released", "btn1")) && lines.includes("key 0") && !lines.includes("key 1");
        },
      },
      {
        id: "internal",
        say: "Give the pin a default. Add Pin.PULL_UP as a third argument: a weak resistor, 50 to 80 kΩ inside the chip, to 3.3 V. Released, it holds the pin at 1. Pressed, the button joins the pin to ground through almost nothing and wins: 0. Run it and press.",
        hint: "key = Pin(15, Pin.IN, Pin.PULL_UP)",
        done: (seen) => coding(seen) && pinOf(seen, 15)?.pull === "up" && inOrder(linesOf(seen), ["key 1", "key 0", "key 1"]),
      },
      {
        id: "external",
        say: "Now by hand, to see what it costs. Take PULL_UP out again and fit a 10 kΩ resistor from GP15's column, 20, to the 3V3 pin's, 5. Pressed, it passes 3.3 / 10,000 = 0.33 mA to ground. That is the price of a defined level.",
        hint: "Resistor from b20, GP15's column, to b26, then a wire from a26 to j5, which is the 3V3 pin's column.",
        points: { hole: "b20" },
        done: (seen) => coding(seen) && pinOf(seen, 15)?.pull === "none" && inOrder(linesOf(seen), ["key 1", "key 0", "key 1"]),
      },
    ],
    after: "Pressed reads 0, and that is normal: a switch to ground needs one wire, and the chip brings its own pull-up. Never wire a button from 3V3 to ground with no resistor: that is a short circuit with a handle. The studio's button always joins the legs facing across the gap; meter a real switch's pairs first.",
    sources: [pullUps, rp2040, pinDocs],
  },
  {
    id: "capacitor",
    number: 5,
    title: "Capacitors, and why buttons bounce",
    about: "Time a capacitor filling, then use one to calm a switch.",
    board: "half",
    start: circuit(
      "half",
      [pico(), resistor("r1", "i26", "i28", 1000), { id: "c1", kind: "capacitor", at: ["g28", "g30"], value: 0.0001 }, button("btn1", 22)],
      [
        ["j5", "j26", "red"],
        ["j30", "j18", "black"],
        ["a20", "a22", "yellow"],
        ["g24", "i18", "black"],
      ],
      countCode,
    ),
    steps: [
      {
        id: "tau",
        say: "A capacitor fills through a resistor with current (3.3 - V) / R, so the fuller it gets, the slower it fills: V = 3.3 × (1 - e^(-t/RC)). At t = RC it is 63% full. Here RC = 1 kΩ × 100 µF = 0.1 s. Change one value to make it a second, then play.",
        hint: "10 kΩ with 100 µF, or 1 kΩ with 1000 µF. Reset, then play, after changing it, so the capacitor starts empty.",
        points: { part: "c1" },
        done: (seen) => {
          if (!live(seen)) return false;
          const share = (reading(seen, "c1")?.volts ?? 0) / 3.3;
          return seen.frame.time >= 0.9 && seen.frame.time <= 1.1 && share >= 0.55 && share <= 0.7;
        },
      },
      {
        id: "count",
        say: "Now the button on GP15. The code should count presses and instead counts every pass of the loop while the button is down. Make it count only the change from 1 to 0. Run it and press three times.",
        hint: "Keep the last reading in a variable. Count when the new one is 0 and the last one was 1.",
        points: { part: "btn1" },
        done: (seen) => {
          if (!coding(seen)) return false;
          const counts = linesOf(seen).map((line) => numbersAfter(line, "presses", 1)).filter((one) => one !== null);
          const last = counts[counts.length - 1];
          const pressed = thisRun(seen).filter((event) => matches(event, "pressed", "btn1")).length;
          return last !== undefined && last !== null && (last[0] as number) >= 3 && (last[0] as number) <= pressed;
        },
      },
      {
        id: "bounce",
        say: "Real switches chatter: Omron allows 5 ms. Your loop looks every 10 ms, so it never counts one press twice; a faster loop would. Cures: code that ignores changes for 20 ms, as the pad's will, or a capacitor. Fit 0.1 µF from the pin's column, 20, to ground, then press once.",
        hint: "A 0.1 µF capacitor from b20, GP15's column, to b18, a GND pin's. With the 50 to 80 kΩ pull-up, τ is 5 to 8 ms. A contact gap must last about that long to lift the pin past 2 V, where it reads 1.",
        points: { hole: "b20" },
        done: (seen) => {
          if (!coding(seen) || pinOf(seen, 15)?.level !== 1) return false;
          const events = thisRun(seen);
          if (!events.some((event) => matches(event, "pressed", "btn1")) || !events.some((event) => matches(event, "released", "btn1"))) return false;
          return seen.circuit.parts.some((one) => one.kind === "capacitor" && one.id !== "c1" && (one.value ?? 0) >= 4.7e-8 && (one.value ?? 0) <= 1e-6 && Math.abs(reading(seen, one.id)?.volts ?? 0) >= 3);
        },
      },
    ],
    after: "Either cure works, and the code one costs nothing. The studio cannot prove a 20 ms guard, because nothing here chatters; a real switch will. Big capacitors are electrolytic: stripe on the minus leg, and fitted backwards they can bulge, burst and then act as a short. Small ceramic ones do not care.",
    sources: [debouncing, omron, capacitors, rp2040],
  },
  {
    id: "transistor",
    number: 6,
    title: "A transistor as a switch",
    about: "A pin can steer more current than it can give. Make it steer.",
    board: "half",
    start: circuit(
      "half",
      [pico(), { id: "bz1", kind: "buzzer", at: ["b20", "b24"] }, { id: "q1", kind: "npn", at: ["b26", "b27", "b28"] }],
      [
        ["a24", "a18", "black"],
        ["a26", "b18", "black"],
        ["j1", "a30", "red"],
      ],
      driveCode,
    ),
    steps: [
      {
        id: "direct",
        say: "The buzzer wants up to 30 mA at 5 V. A Pico pin offers 3.3 V and is set up for 4 mA; even at its strongest setting its voltage is only promised to 12 mA. It is wired straight to GP15 anyway. Run it and see what the pin makes of that.",
        hint: "Press play and wait for the pin to go high.",
        points: { part: "bz1" },
        done: (seen) => hasFault(seen, "pin-over") || thisRun(seen).some((event) => event.kind === "fault" && event.detail === "pin-over"),
      },
      {
        id: "switch",
        say: "Let the pin steer and the transistor carry: base current lets 75 times or more through the collector. Base to emitter is a diode holding 0.7 V. A firm switch takes a tenth of the 25 mA load: (3.3 - 0.7) / 2.5 mA ≈ 1 kΩ, pin to base. Buzzer: plus to 5 V, minus to the collector.",
        hint: "Buzzer from d30 to d28. A 1 kΩ resistor from b20 to c27. The emitter at column 26 already goes to ground.",
        points: { part: "bz1" },
        done: (seen) => live(seen) && reading(seen, "bz1")?.state === "sounding" && !hasFault(seen, "pin-over") && Math.abs(seen.frame.pins.find((pin) => pin.gpio === 15)?.amps ?? 1) <= 0.006,
      },
      {
        id: "motor",
        say: "A motor is the same job with a sting. It is a coil, and a coil cut off mid-current kicks back with a spike that can kill the transistor. Swap the buzzer for the motor, and put a diode across it, stripe toward 5 V, for the kick to go round.",
        hint: "Remove the buzzer. Motor from e30 to e28. Diode from c28 to c30: it must sit backwards across the motor, doing nothing while the motor runs. On the bench, flat face toward you, legs down, numbered left to right: 1, 2, 3 are E-B-C on a PN2222A but C-B-E on a P2N2222A, sold under the same name. An IRLZ44N, printed face toward you: G-D-S.",
        points: { part: "bz1" },
        done: (seen) => {
          if (!live(seen) || hasFault(seen, "pin-over")) return false;
          const motor = seen.frame.parts.find((one) => one.state === "spinning");
          if (motor === undefined || motor.volts < 1) return false;
          return seen.circuit.parts.some((one) => one.kind === "diode" && Math.abs((reading(seen, one.id)?.volts ?? 0) + motor.volts) < 0.3);
        },
      },
    ],
    after: "The studio forgives a missing diode; a transistor will not. A stalled motor wants 500 to 800 mA, which at a tenth needs 50 mA or more of base: four times a pin's strongest setting. Use a logic-level MOSFET, whose gate takes voltage, not current; the IRLZ44N's sheet promises it fully on from 4 V, so 3.3 V usually works.",
    sources: [pn2222a, p2n2222a, buzzerSheet, flyback, motorLesson, pololuMotor, rp2040, irlz44n],
  },
  {
    id: "pico",
    number: 7,
    title: "The Pico: out, in, and both",
    about: "Blink a light, read a button, then do both without either waiting for the other.",
    board: "half",
    start: circuit(
      "half",
      [pico(), resistor("r1", "b20", "b24", 330), led("led1", "c28", "c24", "red"), resistor("r2", "b19", "b25", 330), led("led2", "c25", "c29", "yellow"), button("btn1", 21)],
      [
        ["b18", "tn18", "black"],
        ["a28", "tn28", "black"],
        ["a29", "tn29", "black"],
        ["a23", "tn23", "black"],
        ["j21", "j20", "yellow"],
      ],
      blinkCode,
    ),
    steps: [
      {
        id: "blink",
        say: "An output pin is a 3.3 V supply your code can switch. With 330 Ω a red LED gets (3.3 - 2) / 330 ≈ 4 mA, inside the 4 mA a pin is set up for. Run it: red stays dark. An LED is a diode, one way only, and the studio's + marks its anode. Turn it round.",
        hint: "Move the red LED so it sits from c24 to c28.",
        points: { part: "led1" },
        done: (seen) => {
          const events = thisRun(seen);
          return coding(seen) && events.filter((event) => matches(event, "lit", "led1")).length >= 2 && events.filter((event) => matches(event, "dark", "led1")).length >= 2;
        },
      },
      {
        id: "dim",
        say: "Brightness by timing: PWM switches a pin on and off faster than you can see, and the duty is the share of time it is on. The LED's average current is duty × its full current. duty_u16 counts that share out of 65535. Make red glow steadily at half.",
        hint: "from machine import PWM, then red = PWM(Pin(15), freq=1000, duty_u16=32768) in place of the blink loop, and a loop that just sleeps.",
        points: { part: "led1" },
        done: (seen) => coding(seen) && pinOf(seen, 15)?.use === "pwm" && Math.abs((pinOf(seen, 15)?.duty ?? 0) - 0.5) <= 0.1 && isLit(seen, "led1"),
      },
      {
        id: "button",
        say: "Inputs next. The button grounds GP16, through the yellow wire, when pressed. Make red a plain Pin(15, Pin.OUT) again, read GP16 with a pull-up and light red only while the button is held. Press it twice to prove it.",
        hint: "key = Pin(16, Pin.IN, Pin.PULL_UP), then in the loop red.value(not key.value()) and a 10 ms sleep.",
        points: { part: "btn1" },
        done: (seen) => coding(seen) && follows(settled(seen), "btn1", "led1", 0.2) >= 2,
      },
      {
        id: "both",
        say: "Both at once: red blinks every half second by itself, yellow on GP14 follows the button. A loop that sleeps 500 ms is deaf for 500 ms. Sleep 10 ms instead and ask ticks_ms and ticks_diff whether half a second has gone.",
        hint: "Keep the time of the last toggle. When ticks_diff(now, last) reaches 500, toggle red and set last to now.",
        points: { part: "led2" },
        done: (seen) => coding(seen) && steady(thisRun(seen), "led1", 0.5, 0.15, 3) && follows(thisRun(seen), "btn1", "led2", 0.2) >= 2,
      },
    ],
    after: "That loop, short sleep, check the clock, check the inputs, is the shape of everything from here. ticks_ms wraps round, so never subtract two readings yourself; ticks_diff does it properly. And yellow carries less than red on the same resistor because it keeps more of the 3.3 V.",
    sources: [pinDocs, pwmDocs, timeDocs, quickRef, rp2040, picoPinout],
  },
  {
    id: "no-blocking",
    number: 8,
    title: "Several buttons, nobody waiting",
    about: "Take the sleeps out, keep the timing, and add a long press for free.",
    board: "half",
    start: circuit(
      "half",
      [pico(), resistor("r1", "b20", "b22", 330), led("led1", "c22", "c24", "red"), resistor("r2", "b19", "b26", 330), led("led2", "c26", "c28", "yellow"), button("btn1", 21), button("btn2", 25)],
      [
        ["b18", "tn18", "black"],
        ["a24", "tn24", "black"],
        ["a28", "tn28", "black"],
        ["a23", "tn23", "black"],
        ["a27", "tn27", "black"],
        ["j21", "j20", "yellow"],
        ["j25", "j19", "blue"],
      ],
      blockingCode,
    ),
    steps: [
      {
        id: "deaf",
        say: "Button A, on the left, toggles red. Button B lights yellow for two seconds. Run it, press B, then press A while yellow is still on. A is ignored: the code is asleep inside B's two seconds.",
        hint: "Press B, then A within a second or so. Watch red do nothing.",
        points: { part: "btn2" },
        done: (seen) => deafToA(seen),
      },
      {
        id: "awake",
        say: "Take out every wait: the 2 s sleep and the loop that waits for A to be let go. When B goes down, note ticks_ms and switch yellow on; each pass, switch it off once ticks_diff says 2000 ms. Catch A's change from 1 to 0 instead. Then press B, and A while yellow is on.",
        hint: "Two remembered things: A's last reading, and the time yellow came on (or None). One sleep_ms(10) at the bottom of the loop.",
        done: (seen) => awakeToA(seen),
      },
      {
        id: "hold",
        say: "One more behaviour and no more buttons: hold A for a full second and both lights go out. It is the same trick. Note when A went down, and compare the clock for as long as it stays down.",
        hint: "With red off, press and hold A. Red comes on at the press, and both go out a second later while you are still holding.",
        points: { part: "btn1" },
        done: (seen) => heldOff(seen),
      },
    ],
    after: "No interrupts, no threads, one loop that never waits: a few remembered values, and each pass decides what changes. That is a state machine; it scales to six keys as it did to two. The 10 ms sleep doubles as a crude debounce: bounce is over in about 5 ms, so a loop that looks every 10 never sees it twice.",
    sources: [timeDocs, pinDocs, debouncing],
  },
  {
    id: "strip",
    number: 9,
    title: "Addressable lights",
    about: "One data wire, many LEDs, each with its own colour.",
    board: "half",
    start: circuit("half", [pico(), { id: "px1", kind: "strip", at: ["j1", "a2", "a3"], count: 8 }], [], stripCode),
    steps: [
      {
        id: "data",
        say: "A WS2812B strip has three wires: 5 V, ground and data. Data is timed pulses, long for 1 and short for 0, 800,000 a second. Each LED keeps the first 24 bits it hears and passes the rest on. The code talks on GP0; the data lead is in GP1's column. Fix one and run it.",
        hint: "Move the strip so its middle lead is at a1, or change Pin(0) to Pin(1).",
        points: { part: "px1" },
        done: (seen) => coding(seen) && total(pixelsOf(seen, "px1")[0] ?? []) > 0,
      },
      {
        id: "order",
        say: "Position on the wire is the index. You write (red, green, blue); the strip wants green first and the driver swaps them. write() sends every pixel's bits in one burst, and the pause after it tells each LED to show what it kept. Make pixels 0, 1 and 2 red, green and blue.",
        hint: "np[1] = (0, 40, 0) and np[2] = (0, 0, 40), before np.write().",
        done: (seen) => {
          const [first, second, third] = pixelsOf(seen, "px1");
          if (!coding(seen) || first === undefined || second === undefined || third === undefined) return false;
          const only = (pixel: readonly number[], channel: number): boolean => pixel.every((value, index) => (index === channel ? value > 0 : value === 0));
          return only(first, 0) && only(second, 1) && only(third, 2);
        },
      },
      {
        id: "chase",
        say: "Now movement. One lit pixel walking the length of the strip, ten steps a second, round and round. Clear the old one, light the next, write, sleep 100 ms.",
        hint: "Keep an index. Each pass: np[i] = (0, 0, 0), then i = (i + 1) % 8, then np[i] = a colour, then write().",
        done: (seen) => coding(seen) && chased(thisRun(seen), "px1", 8, 9) && pixelsOf(seen, "px1").filter((pixel) => total(pixel) > 0).length <= 2,
      },
    ],
    after: "Four things for a real strip. Data goes in at DIN, the end its printed arrows point away from; the other end ignores you. Its input wants 0.7 × 5 V = 3.5 V and the Pico gives 3.3: short wires usually cope, a 74AHCT125 makes it certain. 300 to 500 Ω in the data line, at the strip. Ground first.",
    sources: [neopixelDocs, ws2812b, ws2812bNew, stripPractice, stripBasics, levelShifter],
  },
  {
    id: "power",
    number: 10,
    title: "Power for a strip",
    about: "Work out what a strip draws, starve it, then feed it properly.",
    board: "half",
    start: circuit("half", [pico(), { id: "px1", kind: "strip", at: ["j1", "a1", "a3"], count: 30 }, { id: "usb1", kind: "supply", at: ["tp30", "tn30"], value: 1 }], [["b3", "tn3", "black"]], powerCode),
    steps: [
      {
        id: "starve",
        say: "Thirty LEDs at full white is 30 × 60 mA = 1.8 A. The strip's 5 V lead is on the Pico's VBUS pin, which is your USB port: 500 mA. Run it and see who wins. Studio only: never try this on a real Pico.",
        hint: "Press play. Then tap the strip to read its voltage.",
        points: { part: "px1" },
        done: (seen) => hasFault(seen, "supply-limited"),
      },
      {
        id: "budget",
        say: "Each colour runs at a fixed current and the chip scans it 2,000 times a second, so LEVEL / 255 works as a duty: it averages that share of 20 mA, plus about 1 mA idle. Lower LEVEL until all thirty fit in 400 mA, 80% of the port. Tap the strip to read what it draws.",
        hint: "Per LED: 1 + 59 × LEVEL / 255 mA. LEVEL = 50 comes to about 0.38 A.",
        points: { part: "px1" },
        done: (seen) => coding(seen) && clean(seen) && allPixels(seen, "px1", (pixel) => total(pixel) > 0) && ampsOf(seen, "px1") <= 0.4 && part(seen, "px1")?.count === 30,
      },
      {
        id: "own-supply",
        say: "For full brightness the strip needs its own supply, on the bottom rails: move the strip's 5 V lead to the plus rail. Data is a voltage, so both ends must agree where 0 V is; that is why the grounds are joined. LEVEL back to 255, and size the supply for 1.8 A.",
        hint: "Move the strip's first lead to tp29. Tap the supply and choose 2 A. Studio only: on a bench, 1.8 A never goes through a breadboard.",
        points: { part: "px1" },
        done: (seen) => coding(seen) && clean(seen) && part(seen, "px1")?.count === 30 && allPixels(seen, "px1", (pixel) => total(pixel) >= 700) && ampsOf(seen, "usb1") >= 1.5,
      },
      {
        id: "sixty",
        say: "A metre is 60 LEDs: 3.6 A at full white, more than this supply's 3 A setting. Set the strip and COUNT to 60, the supply to 3 A, and lower LEVEL until the worst case is under 80% of it. That cap is a budget, not a fuse: it does nothing about a short.",
        hint: "60 × (1 + 59 × LEVEL / 255) mA must stay under 2400. LEVEL = 165 comes to about 2.35 A.",
        points: { part: "usb1" },
        done: (seen) => coding(seen) && clean(seen) && part(seen, "px1")?.count === 60 && allPixels(seen, "px1", (pixel) => total(pixel) >= 300) && ampsOf(seen, "usb1") <= 2.4,
      },
    ],
    after: "3.6 A at 5 V is 18 W, most of it heat in the strip. On a bench its power goes straight to the supply in wire of 0.5 to 0.8 mm², never through a breadboard, whose clips take about 1 A, typically. A fuse goes in the plus lead, 500 to 1000 µF across the strip. 60 mA is a planning figure; newer strips draw nearer 36.",
    sources: [stripPower, stripPractice, usbWiki, breadboardWiki, wireTable, fuseWiki, ws2812bNew],
  },
  {
    id: "pad",
    number: 11,
    title: "Build the button pad",
    about: "Four keys, a light for each, and one that mutes Jarvis.",
    board: "full",
    start: circuit(
      "full",
      [pico(), { id: "px1", kind: "strip", at: ["j1", "a1", "a3"], count: 4 }, button("btn1", 23), button("btn2", 27), button("btn3", 31), button("btn4", 35)],
      [
        ["b18", "tn18", "black"],
        ["a25", "tn25", "black"],
        ["a29", "tn29", "black"],
        ["a33", "tn33", "black"],
        ["j23", "j20", "yellow"],
        ["j27", "j19", "yellow"],
        ["j31", "j17", "yellow"],
        ["j35", "j16", "yellow"],
      ],
      padCode,
    ),
    steps: [
      {
        id: "ground",
        say: "Four keys, each from a pin to ground, each pin pulled up inside the chip. Run it and press them in turn. Three report and one says nothing: key 4 has no way to ground. Give it one, then press it.",
        hint: "A wire from a37 to the bottom minus rail.",
        points: { part: "btn4" },
        done: (seen) => coding(seen) && inOrder(linesOf(seen), ["key 4 down", "key 4 up"]),
      },
      {
        id: "rollover",
        say: "Hold key 1 and tap key 2. Both must report while 1 is still down. That is what a loop with no long sleeps buys, and the 20 ms guard on each key is for the chatter a real switch adds.",
        hint: "Press 1, press 2, release 2, release 1.",
        points: { part: "btn1" },
        done: (seen) => coding(seen) && inOrder(linesOf(seen), ["key 1 down", "key 2 down", "key 2 up", "key 1 up"]),
      },
      {
        id: "lights",
        say: "A light per key: the strip's four pixels on one data wire, in place of four pins and four resistors. Light a key's pixel in down() and clear it in up(). Keep it dim. Then press two different keys.",
        hint: "np[key - 1] = (0, 12, 20) then np.write() in down(); the same with (0, 0, 0) in up().",
        points: { part: "px1" },
        done: (seen) => {
          if (!coding(seen)) return false;
          const events = thisRun(seen);
          return [1, 2, 3, 4].filter((key) => follows(events, `btn${key}`, "px1", 0.25, String(key - 1)) >= 1).length >= 2;
        },
      },
      {
        id: "mute",
        say: "Key 4 is the mute. Each press flips it and prints mute on or mute off, and its pixel stays red while muted. The hub panel beside the board is pretend: it only reads these lines. Press key 4 twice.",
        hint: "In down(): if key == MUTE, flip muted (it needs global muted) and print. In up(): leave pixel 4 alone while muted.",
        points: { part: "btn4" },
        done: (seen) => {
          if (!coding(seen) || !inOrder(linesOf(seen), ["mute on", "mute off"])) return false;
          const events = thisRun(seen);
          const releases = events.filter((event) => matches(event, "released", "btn4"));
          const first = releases[0];
          if (first === undefined) return false;
          return !events.some((event) => matches(event, "dark", "px1", "3") && event.at >= first.at - 0.05 && event.at <= first.at + 0.3) && total(pixelsOf(seen, "px1")[3] ?? [1]) === 0;
        },
      },
    ],
    after: "That is the pad, as far as a simulator can take it. The lines it prints are the whole protocol: key N down, key N up, mute on, mute off. The real pad reaching the real Jarvis needs something on the hub to listen, and that is a later job with its own decision.",
    sources: [pinDocs, neopixelDocs, usbLib, omron, stripPractice, stripPower, stripBasics, picoSheet, meter, colourCode, usbWiki, ...setupSources],
    guide: padGuide,
  },
  {
    id: "lights",
    number: 12,
    title: "Build the room lights",
    about: "A strip that follows the hub's modes, inside what its supply can give.",
    board: "half",
    start: circuit(
      "half",
      [pico(), { id: "px1", kind: "strip", at: ["tp29", "a1", "a3"], count: 30 }, { id: "usb1", kind: "supply", at: ["tp30", "tn30"], value: 1 }],
      [["b3", "tn3", "black"]],
      lightsCode,
    ),
    steps: [
      {
        id: "read",
        say: "The hub panel is pretend but talks the real way: each button sends a line such as mode gaming down the USB lead. read_mode() gathers letters into lines and hands each to heard(), which returns None. Make it return the mode's name, then tap two other modes.",
        hint: "words = line.split(), then if len(words) == 2 and words[0] == \"mode\" and words[1] in LOOKS: return words[1]. Otherwise return None.",
        done: (seen) => {
          const modes = new Set(linesOf(seen).map(parseModeLine).filter((mode) => mode !== null));
          const now = lastMode(seen);
          return now !== null && modes.size >= 3 && inMode(seen, now);
        },
      },
      {
        id: "budget",
        say: "Normal is a warm white: 30 LEDs asking 1.27 A of a 1 A supply, so the supply holds back at 1 A and sags to about 4 V; the strip reads 3.9. Set the supply to 2 A, or scale the colour down in code. In a real room you do both. Then choose normal.",
        hint: "Tap the supply and choose 2 A. Or make normal (180, 127, 70), which draws about 0.9 A.",
        points: { part: "usb1" },
        done: (seen) => inMode(seen, "normal") && clean(seen) && allPixels(seen, "px1", (pixel) => total(pixel) >= 300),
      },
      {
        id: "bedtime",
        say: "Bedtime wants a low amber: no blue at all, and red, green and blue adding to 76 or less, a tenth of full. Change its look, run it and choose bedtime.",
        hint: "(40, 12, 0) is a dim amber. After changing the code, tap Restart on the Code tab.",
        done: (seen) => inMode(seen, "bedtime") && clean(seen) && allPixels(seen, "px1", (pixel) => total(pixel) > 0 && total(pixel) <= 76 && pixel[2] === 0 && (pixel[0] ?? 0) > (pixel[1] ?? 0)),
      },
      {
        id: "away",
        say: "Away wants darkness. Make its look black, run it and choose away. Tap the strip afterwards: dark still costs something, 0.6 mA an LED on the newer datasheet and 1 in the studio, because each one keeps a chip awake to listen.",
        hint: "\"away\": (0, 0, 0)",
        points: { part: "px1" },
        done: (seen) => inMode(seen, "away") && allPixels(seen, "px1", (pixel) => total(pixel) === 0),
      },
      {
        id: "gaming",
        say: "Gaming should move: a block of light running along a dark strip, one frame every 50 ms from the main loop, no long sleeps, so a mode change lands at once. Choose gaming, let it run a second or two, then away.",
        hint: "Keep a head index and the time of the last frame. In gaming, when 50 ms have gone: clear, light six pixels from the head, write, move the head on.",
        done: (seen) => gamingThenAway(seen),
      },
    ],
    after: "The build guide's code reads the mode lines exactly as yours does. Nothing on the hub sends modes to a Pico yet; that is a later job, and until then a serial terminal can type them. Before building, read the guide's safety list: this is the one with real amps in it.",
    sources: [stripPower, stripPractice, stripBasics, levelShifter, ahct125, ws2812bNew, wireTable, fuseWiki, breadboardWiki, picoSheet, rp2040, quickRef, selectDocs, capacitors, meter, colourCode, ...setupSources],
    guide: lightsGuide,
  },
  {
    id: "glove",
    number: 13,
    title: "Build the motion glove",
    about: "A sensor on the back of the hand, turned into the same signals the phone wand sends.",
    board: "half",
    start: circuit(
      "half",
      [pico(), { id: "imu1", kind: "imu", at: ["j22", "j23", "j24", "j25", "j26", "j27", "j28", "j29"] }, button("btn1", 21)],
      [
        ["i22", "j5", "red"],
        ["i23", "j18", "black"],
        ["i24", "a7", "yellow"],
        ["j21", "j20", "green"],
      ],
      gloveCode,
    ),
    steps: [
      {
        id: "wake",
        say: "I2C is two wires, clock and data, each pulled up as in lesson 4; chips only ever pull them low. Data is missing: wire SDA, column 25, to GP4 in column 6. The chip powers up asleep and reads zeros: write 0 to register 0x6B. Flat, it reads about 0, 0, 1 g.",
        hint: "A wire from i25 to a6. Then, before the loop: bus.writeto_mem(ADDR, 0x6B, b\"\\x00\")",
        points: { hole: "i25" },
        done: (seen) =>
          coding(seen) &&
          linesOf(seen).some((line) => {
            const acc = numbersAfter(line, "acc", 3);
            const size = acc === null ? 0 : Math.hypot(...acc);
            return size >= 0.85 && size <= 1.15;
          }),
      },
      {
        id: "tilt",
        say: "Held still, the sensor reads 1 g pointing up, and how that splits across the axes gives two angles for nothing: pitch = atan2(ay, az), roll = atan2(ax, az), in degrees. Print them as tilt, pitch then roll, straight after each acc line. Then tilt the phone past 15 degrees.",
        hint: "print(\"tilt\", math.degrees(math.atan2(ay, az)), math.degrees(math.atan2(ax, az)))",
        done: (seen) => {
          const pairs = tiltPairs(seen);
          return coding(seen) && pairs.good >= 5 && pairs.bad === 0 && pairs.most >= 15;
        },
      },
      {
        id: "smooth",
        say: "Accel angles are right on average and jumpy; the gyro is smooth and drifts. Each 20 ms: angle = 0.98 × (angle + rate × dt) + 0.02 × accel angle, a weighted average that leans 2% toward gravity a step: τ ≈ 1 s. Print tilt, then aim with the blended pair; drop acc. Move the phone.",
        hint: "Pitch's rate is gx. Roll's is -gy with these axes. dt is the 20 ms step in seconds, better measured with ticks_diff than assumed. Each pass: print(\"tilt\", accel pitch, accel roll), then print(\"aim\", pitch, roll) with the blended two.",
        done: (seen) => {
          const pairs = aimPairs(seen);
          return coding(seen) && pairs.close >= 12 && pairs.moved;
        },
      },
      {
        id: "moves",
        say: "Now the pointer, as the phone wand does it: x = -yaw / 25 and y = -pitch / 15, clamped to -1..1, so 25° of turn reaches the wall's edge and 15° of tilt its top. Yaw has no gravity to lean on: it is gz added up. Print move x y to two decimals, only on change, and nothing else.",
        hint: "yaw += gz * dt. print(\"move %.2f %.2f\" % (x, y)). At 20 ms a step that is 50 a second at most; the wall takes up to 60.",
        done: (seen) => {
          const all = moves(seen);
          return coding(seen) && all.length >= 20 && spread(all.map((one) => one.x)) >= 0.5 && spread(all.map((one) => one.y)) >= 0.5;
        },
      },
      {
        id: "grab",
        say: "The thumb-to-finger contact is a switch on GP16; here it is the button. Closed and opened inside 300 ms is a tap. Held longer it is hold-start at 300 ms and hold-end on release. Print gesture and the name. No sleeping while you wait.",
        hint: "Note when it closed. In the loop: still closed after 300 ms and not yet holding, print gesture hold-start. On opening: hold-end if holding, else tap.",
        points: { part: "btn1" },
        done: (seen) => {
          const all = gestures(seen);
          const start = all.indexOf("hold-start");
          return coding(seen) && all.includes("tap") && start >= 0 && all.indexOf("hold-end", start) > start;
        },
      },
      {
        id: "flicks",
        say: "Three more. Pitch rate past 300°/s is flick-up or flick-down, at most one per 700 ms. Roll past 35° and back under 15° is twist: two thresholds, so it cannot chatter. By default the gyro reads no further than ±250°/s: write 0x08 to register 0x1B for ±500 and divide by 65.5.",
        hint: "bus.writeto_mem(ADDR, 0x1B, b\"\\x08\") and GYRO = 65.5. gx above 300 is flick-up, below -300 is flick-down.",
        done: (seen) => {
          const all = gestures(seen);
          return coding(seen) && all.includes("flick-up") && all.includes("flick-down") && all.includes("twist");
        },
      },
      {
        id: "centre",
        say: "Yaw drifts, so the aim needs a way home. Turn the palm up and back: az goes negative, which rarely happens by accident. When it comes back, zero yaw, take the present pitch as level, and print centre. Send no moves while flipped.",
        hint: "Flag it when az < -0.5. When the flag is set and az > 0.5 again: yaw = 0, level = pitch, print(\"centre\"), and use pitch - level for y.",
        done: (seen) => recentred(seen),
      },
    ],
    after: "Those lines are the phone wand's signals, so the wall would need nothing new. The wall beside the board is pretend, and so is the wireless: a plain Pico has no radio. The real glove needs a USB lead to something that passes the lines on, or a Pico W, which the studio cannot simulate.",
    sources: [mpuSpec, mpuRegisters, gy521, filterArticle, i2cDocs, picoSheet, stripPower, aaWiki, pullUps, meter, ...setupSources],
    guide: gloveGuide,
  },
  {
    id: "room-sensors",
    number: 14,
    title: "Build the room board",
    about: "Temperature, humidity, light and motion from one Pico, posted to the hub.",
    board: "full",
    start: boardStart("room", ["w6"], scanCode),
    steps: [
      {
        id: "bus",
        say: "Two of these sensors share I2C: SCL, the clock, and SDA, the data. Yellow SCL is in. Run the code: it calls every address and nobody answers. Then wire SDA, from GP4 in column 6 to the SHT40's SDA in column 30, and run it again.",
        hint: "A wire from b6 to b30. The light sensor's SDA already follows on from column 30.",
        points: { hole: "b30" },
        done: (seen) => found(seen, "['0x23', '0x44']"),
      },
      {
        id: "air",
        say: "0x44 is the SHT40. To ask it: write the byte 0xFD, wait 10 ms, read 6 bytes: two numbers, each with a check byte. sht40.py does that. In the loop, print air, then the temperature and the humidity it gives.",
        hint: "import sht40 at the top. Before the loop: air = sht40.SHT40(i2c). In the loop: temp, humidity = air.read() and then print(\"air\", temp, humidity)",
        points: { part: "sht1" },
        done: (seen) => airLine(seen),
      },
      {
        id: "warm",
        say: "The studio's room is yours to change. While it runs, tap the sensor and slide the temperature past 25 °C. The next reading follows it.",
        points: { part: "sht1" },
        done: (seen) => airLine(seen, (temp) => temp >= 25),
      },
      {
        id: "light",
        say: "0x23 is the BH1750: write 0x20, wait 180 ms, read two bytes, divide by 1.2 for lux. bh1750.py does it. The PIR needs no bus: OUT, on GP15, is high while it sees movement. Print light and the lux, then motion and True or False.",
        hint: "import bh1750. Before the loop: light = bh1750.BH1750(i2c) and pir = Pin(15, Pin.IN). In the loop: print(\"light\", light.lux()) and print(\"motion\", pir.value() == 1)",
        points: { part: "lux1" },
        done: (seen) => {
          const lux = Number(lastLine(seen, "light"));
          const wanted = luxOf(part(seen, "lux1")?.set ?? 0);
          return coding(seen) && Number.isFinite(lux) && Math.abs(lux - wanted) <= Math.max(1, wanted * 0.02) && lastLine(seen, "motion") === (part(seen, "pir1")?.set === 1 ? "True" : "False");
        },
      },
      {
        id: "post",
        say: "Now the hub. gadget_link.py joins the Wi-Fi named in secrets.py, then every 60 s posts what read() returns, with this board's own token. Swap the loop for a read() that returns temp, humidity, motion and light, and hand it over: gadget_link.run(\"room\", read).",
        hint: "import gadget_link. def read(): temp, humidity = air.read() then return {\"temp\": temp, \"humidity\": humidity, \"motion\": pir.value() == 1, \"light\": light.lux()}. Last line: gadget_link.run(\"room\", read)",
        done: (seen) => taken(seen, "room", ["temp", "humidity", "motion", "light"], (readings) => typeof readings.temp === "number" && typeof readings.humidity === "number" && typeof readings.motion === "boolean" && typeof readings.light === "number"),
      },
      {
        id: "motion",
        say: "Movement can't wait a minute. Give run() a third thing, a function that says whether anything is moving: when its answer changes, the board posts at once, at most once every 5 s. Then tap the PIR and pick Movement.",
        hint: "def moving(): return pir.value() == 1. Then gadget_link.run(\"room\", read, moving). Run it, wait for the first post, then pick Movement on the PIR.",
        points: { part: "pir1" },
        done: (seen) => part(seen, "pir1")?.set === 1 && lastTaken(seen, "room")?.motion === true && postsOf(seen).length >= 2,
      },
    ],
    after: "That is the whole board: read, join, post, and post early when something changes. The Room sensor board starter is this, finished. The build guide puts it on a real Pico 2 W, where the Wi-Fi and the hub are real.",
    sources: [sht40Board, bh1750Board, miniPir, i2cDocs, ...sensorSources],
    guide: roomGuide,
  },
  {
    id: "filament-sensor",
    number: 15,
    title: "Build the filament box board",
    about: "How dry the filament box is, once a minute.",
    board: "full",
    start: boardStart("filament-box", ["w2"], scanCode, (one) => (one.kind === "sht" ? { ...one, set: 0.55 } : one)),
    steps: [
      {
        id: "ground",
        say: "The SHT40 has 3.3 V, clock and data, and no way back: its GND goes nowhere, so no current flows and it stays asleep. Run the code: the scan finds nobody. Then wire a Pico GND, column 3, to the sensor's GND in column 32, and run it again.",
        hint: "A wire from b3 to d32. 0x44 is the SHT40's address.",
        points: { hole: "d32" },
        done: (seen) => found(seen, "['0x44']"),
      },
      {
        id: "air",
        say: "Ask it for a reading: sht40.py writes 0xFD, waits 10 ms and reads back temperature and humidity, each with a check byte. In the loop, print air, then the two numbers.",
        hint: "import sht40 at the top. Before the loop: air = sht40.SHT40(i2c). In the loop: temp, humidity = air.read() and then print(\"air\", temp, humidity)",
        points: { part: "sht1" },
        done: (seen) => airLine(seen),
      },
      {
        id: "post",
        say: "Send it to the hub. Swap the loop for a read() that returns temp and humidity, and hand it to gadget_link.run(\"filament-box\", read). It joins the Wi-Fi, posts at once, then every 60 s. Nothing here changes in a hurry, so there is nothing to watch.",
        hint: "import gadget_link. def read(): temp, humidity = air.read() then return {\"temp\": temp, \"humidity\": humidity}. Last line: gadget_link.run(\"filament-box\", read)",
        done: (seen) => taken(seen, "filament-box", ["temp", "humidity"]),
      },
      {
        id: "dry",
        say: "Filament keeps best under 20 % humidity. This box is at 55 %. Put the lid on with fresh drying beads: tap the sensor and slide the humidity under 20 %. The next post, within a minute, carries it.",
        hint: "Play again posts at once instead of waiting for the minute.",
        points: { part: "sht1" },
        done: (seen) => {
          const last = lastTaken(seen, "filament-box");
          return last !== null && typeof last.humidity === "number" && last.humidity < 20 && humidityOf(part(seen, "sht1")?.set ?? 1) < 20;
        },
      },
    ],
    after: "The hub does the judging: the board only reports. Under 20 % is dry, and the hub can tell you when the box needs its beads dried. The build guide puts it on a real Pico 2 W.",
    sources: [sht40Board, dryFilament, i2cDocs, ...sensorSources],
    guide: filamentGuide,
  },
  {
    id: "door-sensor",
    number: 16,
    title: "Build the door board",
    about: "A magnet switch that tells the hub the moment the door opens.",
    board: "full",
    start: boardStart("room-door", ["w2"], reedCode),
    steps: [
      {
        id: "ground",
        say: "A reed switch is two springy contacts in glass, and a magnet pulls them together. One lead is on GP14, held high by the Pico's own pull-up as in lesson 4. The other goes nowhere, so the door reads open whatever the magnet does. Wire it to GND, column 18.",
        hint: "A wire from b31 to b18. Then run: the door is shut, so it should print open False.",
        points: { hole: "b31" },
        done: (seen) => coding(seen) && part(seen, "reed1")?.set === 1 && lastLine(seen, "open") === "False",
      },
      {
        id: "open",
        say: "Shut, the switch joins GP14 to GND and the pin reads 0. Open, the pull-up wins and it reads 1. Open the door: tap the contact while it runs and pick Open.",
        points: { part: "reed1" },
        done: (seen) => coding(seen) && part(seen, "reed1")?.set === 0 && lastLine(seen, "open") === "True",
      },
      {
        id: "post",
        say: "Tell the hub. Swap the loop for is_open(), which is reed.value() == 1, and a read() that returns open. Then gadget_link.run(\"room-door\", read, is_open): it joins the Wi-Fi, posts every 60 s, and watches is_open for a change.",
        hint: "import gadget_link. def is_open(): return reed.value() == 1. def read(): return {\"open\": is_open()}. Last line: gadget_link.run(\"room-door\", read, is_open)",
        done: (seen) => taken(seen, "room-door", ["open"], (readings) => typeof readings.open === "boolean"),
      },
      {
        id: "at-once",
        say: "A door can't wait for the minute to come round. When is_open() changes and stays changed for two looks, the board posts at once, at most once every 5 s. Shut the door and open it, and watch a post go for each.",
        points: { part: "reed1" },
        done: (seen) => taken(seen, "room-door", ["open"], (readings) => readings.open === true) && taken(seen, "room-door", ["open"], (readings) => readings.open === false) && postsOf(seen).length >= 3,
      },
    ],
    after: "Two looks 100 ms apart is the debounce from lesson 5, done in code. The Door board starter is this, finished. The build guide puts it on a real Pico 2 W by the door.",
    sources: [doorContact, pullUps, debouncing, ...sensorSources],
    guide: doorGuide,
  },
  {
    id: "window-sensor",
    number: 17,
    title: "Build the window board, and break it",
    about: "The door board again, built from bare, then refused and broken on purpose.",
    board: "full",
    start: boardStart("room-window", ["w1", "w2"], boardPrograms["room-window"] ?? ""),
    steps: [
      {
        id: "wire",
        say: "The same board as the door, with its own name, from bare. The contact's leads are in columns 30 and 31. Wire one to GP14, column 19, and the other to GND, column 18. Either way round: a switch has no plus. Then run it.",
        hint: "Wires from b19 to b30 and from b18 to b31. The window is shut, so the first post should say open false.",
        points: { part: "reed1" },
        done: (seen) => part(seen, "reed1")?.set === 1 && lastTaken(seen, "room-window")?.open === false,
      },
      {
        id: "refused",
        say: "Each board has its own token, so one lost board can be shut out alone. On the pretend hub pick Wrong token, then open the window. The hub answers 401, the Pico's LED blinks slowly, and the board waits 5 minutes before it asks again.",
        done: (seen) => coding(seen) && postsOf(seen).some((post) => post.status === 401),
      },
      {
        id: "back",
        say: "A refused board is not coming back by itself any time soon, and it should not hammer the hub. Pick Hub says yes, then press Play to restart the board, as pulling its plug would. It joins and posts at once.",
        done: (seen) => lastTaken(seen, "room-window") !== null && !postsOf(seen).some((post) => post.status === 401),
      },
      {
        id: "broken",
        say: "Now shut the window and break the board: bin the wire to GND. The pull-up wins, and the board says open with the window shut. A broken wire reads as open, never as shut: the safe way to be wrong.",
        hint: "Tap the wire that runs to column 18 and bin it. The post follows within 5 s.",
        done: (seen) => part(seen, "reed1")?.set === 1 && !joinedToGround(seen, part(seen, "reed1")?.at[0] as Hole) && !joinedToGround(seen, part(seen, "reed1")?.at[1] as Hole) && lastTaken(seen, "room-window")?.open === true,
      },
    ],
    after: "Other answers are treated as a hub having a bad moment: the board waits 10 s, then 20, doubling up to 5 minutes. The line if __name__ == \"__main__\" means only when this file is run by itself, as here. The build guide puts it on a real Pico 2 W by the window, where the gadget program imports the file and does the posting.",
    sources: [doorContact, pullUps, ...sensorSources],
    guide: windowGuide,
  },
  {
    id: "doorway-sensor",
    number: 18,
    title: "Build the doorway board, and try to fool it",
    about: "A beam across the doorway and a contact on the frame, for the door that must never close on a dog.",
    board: "full",
    start: boardStart("doorway", ["w2", "w6"], boardPrograms.doorway ?? ""),
    steps: [
      {
        id: "ask",
        say: "This board never tells: it is asked. While the door closes the hub fetches /doorway from it five times a second. Two wires are missing here. Run it, give it two seconds to join, then tap Ask the board on the pretend hub.",
        hint: "Play, wait for answering on port 80 in the output, then Ask the board. The doorway is clear and the door is shut, yet it should answer clear false and shut false.",
        done: (seen) => part(seen, "beam1")?.set === 1 && part(seen, "reed1")?.set === 1 && doorwaySaid(seen)?.clear === false && doorwaySaid(seen)?.shut === false,
      },
      {
        id: "wire",
        say: "A missing wire read as the safe answer both times. The receiver's white lead is its answer, in column 39: wire it to GP17. The contact's second lead, column 31, goes to GND. Then ask again.",
        hint: "Wires from j19 to e39 and from b18 to b31. Give the board two seconds to prove its beam, then Ask the board: clear true, shut true.",
        points: { hole: "e39" },
        done: (seen) => doorwaySaid(seen)?.clear === true && doorwaySaid(seen)?.shut === true,
      },
      {
        id: "block",
        say: "The receiver lets its white lead go while it sees the sender's light, and pulls it low when it doesn't. Put something in the doorway: tap the beam, pick Something in the way, and ask.",
        points: { part: "beam1" },
        done: (seen) => part(seen, "beam1")?.set === 0 && doorwaySaid(seen)?.clear === false,
      },
      {
        id: "fool",
        say: "Clear the doorway. Now a fault a plain beam can't see: bin the green wire, the receiver's ground. It can no longer pull low, so the pin reads 1 whatever is there. But once a second the board darkens its sender, and a receiver that still sees light is lying. Ask.",
        hint: "Pick Clear on the beam, tap the green wire from column 40 and bin it. Wait for the output to say the receiver sees light with the sender dark, then Ask the board: clear false.",
        done: (seen) => part(seen, "beam1")?.set === 1 && !joinedToGround(seen, part(seen, "beam1")?.at[4] as Hole) && caughtThenAsked(seen) && doorwaySaid(seen)?.clear === false,
      },
      {
        id: "elsewhere",
        say: "It answers one question and nothing else, one caller at a time, and it has no way to move the door. Tap Ask for another page.",
        done: (seen) => lastSaid(seen)?.status === 404,
      },
    ],
    after: "The hub treats silence the same way: no answer within 0.4 s counts as not clear. The Doorway board starter is this, finished. The build guide puts it on a real Pico 2 W and ends with the test by hand, which comes before the dogs go near the door.",
    sources: [breakBeam, doorContact, pullUps, ...sensorSources],
    guide: doorwayGuide,
  },
  shortcutLesson(19, meterPrimer),
  {
    id: "controller",
    number: 20,
    title: "Build the controller",
    about: "A screen, a joystick and four buttons on one Pico, in your hand, moving the wall.",
    board: "full",
    start: controllerStart(),
    steps: [
      {
        id: "run",
        say: "The real one is a screen board that plugs onto the Pico: no wires. The studio has no such board, so nine buttons stand in for its joystick and keys, on the same pins, and the output prints what the screen would show. Run it.",
        hint: "Play, then give it a few seconds to join the pretend Wi-Fi and ask the pretend hub. The output says screen: On the wall, then a page.",
        done: (seen) => screenSaid(seen).startsWith("On the wall | "),
      },
      {
        id: "next",
        say: "The first four buttons are the joystick: up, down, left, right. Press the fourth. The controller says only which button and when. The hub decides that means next page, and its reply carries what to draw.",
        hint: "Tap the fourth button from the left while it runs. The output shows the press it would post, then the screen with the next page.",
        points: { part: "btn4" },
        done: (seen) => screenSaid(seen).includes("Next page: "),
      },
      {
        id: "menu",
        say: "The sixth button is A, the top one: the menu, favourites first. Open it, move down with the second button, and pick with the fifth, the joystick pressed in. Picking puts the page on the wall.",
        hint: "Sixth button, then the second once or twice, then the fifth. The output shows the list with a mark beside the highlighted page, then Opened and its name.",
        points: { part: "btn6" },
        done: (seen) => coding(seen) && seen.pico.text.includes("| >") && screenSaid(seen).includes("Opened "),
      },
      {
        id: "talk",
        say: "The ninth is Y, the bottom one. A tap is home. Held, it is hold to talk: the controller waits as long as the hub said, sends held, then alive every second, then up when you let go. Hold it for two seconds.",
        hint: "Press and hold the ninth button until the output says Listening, then let go.",
        points: { part: "btn9" },
        done: (seen) => coding(seen) && seen.pico.text.includes("Listening") && screenSaid(seen).includes("Stopped listening"),
      },
    ],
    after: "That is the whole controller: buttons timed, the hub asked, the reply drawn. What a button does is the hub's to say, so changing it on the phone needs nothing new on the Pico. The build guide puts it on a real Pico 2 W, where the screen, the Wi-Fi and the hub are real.",
    sources: [screenBoard, sleepDocs, wlanDocs, picoWSheet, ...sensorSources],
    guide: controllerGuide,
  },
  {
    id: "room-box",
    number: 21,
    title: "Build the room box",
    about: "Your own sensors on one Pico, run as a gadget: temperature, humidity, pressure, light and motion.",
    board: "full",
    start: boardStart("room-box", ["w5"], scanCode),
    steps: [
      {
        id: "bus",
        say: "Both sensors share I2C: yellow SCL is in, blue SDA is not. Run the code: nobody answers. Then wire SDA, from GP4 in column 6 to the BME280's SDA in column 32, and run it again.",
        hint: "A wire from b6 to b32. The light sensor's SDA already follows on from column 32. 0x10 is the VEML7700 and 0x77 the BME280.",
        points: { hole: "b32" },
        done: (seen) => found(seen, "['0x10', '0x77']"),
      },
      {
        id: "air",
        say: "0x77 is the BME280. It holds its own calibration numbers, and Bosch's sums turn its raw readings into degrees, percent and hectopascals. bme280.py does that. In the loop, print air, then the three numbers read() gives.",
        hint: "import bme280 at the top. Before the loop: air = bme280.BME280(i2c). In the loop: print(\"air\", *air.read())",
        points: { part: "bme1" },
        done: (seen) => {
          const sensor = part(seen, "bme1");
          const air = numbersAfter(lastLine(seen, "air") === null ? "" : `air ${lastLine(seen, "air")}`, "air", 3);
          if (!coding(seen) || sensor === null || air === null) return false;
          const [temp, humidity, pressure] = air as [number, number, number];
          return Math.abs(temp - (sensor.value ?? 0)) <= 0.2 && Math.abs(humidity - humidityOf(sensor.set ?? 0)) <= 0.5 && Math.abs(pressure - pressureOf(sensor.count ?? 43)) <= 0.3;
        },
      },
      {
        id: "light",
        say: "0x10 is the VEML7700. veml7700.py reads its count, turns it into lux and, above 100 lux, puts it through Vishay's correction for bright light. Print light and the lux. The motion sensor needs no bus: print motion and whether GP15 is high.",
        hint: "import veml7700. Before the loop: light = veml7700.VEML7700(i2c) and pir = Pin(15, Pin.IN). In the loop: print(\"light\", light.lux()) and print(\"motion\", pir.value() == 1)",
        points: { part: "veml1" },
        done: (seen) => {
          const lux = Number(lastLine(seen, "light"));
          const wanted = luxOf(part(seen, "veml1")?.set ?? 0);
          return coding(seen) && Number.isFinite(lux) && Math.abs(lux - wanted) <= Math.max(1, wanted * 0.02) && lastLine(seen, "motion") === (part(seen, "pir1")?.set === 1 ? "True" : "False");
        },
      },
      {
        id: "box",
        say: "The room box is a gadget, so you don't write its loop. Its own program brings the link up, asks the hub what's fitted, then runs each part. Load the Room box starter's code, the same files the real box runs, and press Play.",
        hint: "Tap the circuit's name at the top and pick Room box under Starting set. On its Code tab copy all the code. Then tap the three dots, Lessons, lesson 21, and paste it over the code there. It posts as test-1, the pretend hub's name for it.",
        done: (seen) => taken(seen, "test-1", ["temp", "humidity", "pressure", "motion", "light"], (readings) => typeof readings.pressure === "number"),
      },
      {
        id: "motion",
        say: "The sensors part posts once a minute, and at once when something moves or the light changes a lot, at most once every 5 s. Tap the motion sensor and pick Movement.",
        hint: "Wait for the first post, then pick Movement on the motion sensor. Sliding the light sensor a long way does the same.",
        points: { part: "pir1" },
        done: (seen) => part(seen, "pir1")?.set === 1 && lastTaken(seen, "test-1")?.motion === true && postsOf(seen).length >= 2,
      },
    ],
    after: "That is the room box: one link, and a part for each thing fitted. The Room box starter is this, finished. The build guide puts it on a real Pico, with the tag reader last because it needs solder.",
    sources: [bme280Sheet, veml7700Note, mfrc522Sheet, mosfetDriver, miniPir, i2cDocs, firmwareW, ...sensorSources],
    guide: roomBoxGuide,
  },
];

export const askerLesson = "doorway-sensor";

export const pretend: Readonly<Record<string, string>> = {
  pad: "The hub panel is pretend. It reads the lines the pad prints and nothing more. No real Jarvis is muted.",
  lights: "The hub panel is pretend. Its buttons send mode lines to the Pico over USB serial, as the real hub would.",
  glove: "The wall is pretend, and so is the link to it. It moves from the lines the code prints.",
  "room-sensors": sensorHub,
  "filament-sensor": sensorHub,
  "door-sensor": sensorHub,
  "window-sensor": sensorHub,
  "shortcut-pad": shortcutPretend,
  "doorway-sensor": "The hub is pretend, and so is the Wi-Fi. Its buttons ask the board the way the hub's door does, and the board's answer is shown here.",
  controller: "The hub is pretend, and so is the Wi-Fi. It knows ten made-up pages, answers each press the way the real one would, and shows the last press here.",
  "room-box": sensorHub,
};

export function lessonById(id: string): Lesson | null {
  return lessons.find((lesson) => lesson.id === id) ?? kitLesson(id);
}

export function stepNow(lesson: Lesson, seen: Seen, reached: number): number {
  const count = lesson.steps.length;
  const from = Number.isInteger(reached) ? Math.min(count, Math.max(0, reached)) : 0;
  const step = lesson.steps[from];
  if (step === undefined) return count;
  let passed = false;
  try {
    passed = step.done(seen);
  } catch {
    passed = false;
  }
  return passed ? from + 1 : from;
}
