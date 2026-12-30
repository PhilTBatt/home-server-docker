// @ts-check
import { readFileSync } from "node:fs";
import { Simulator } from "rp2040js";
import { bench, engine, files, quickSteps } from "./circuits-pico-bench.js";

const { keep } = await import(new URL("./src/circuits/pico-keep.ts", import.meta.url).href);

export const wires = `import math
import time


def turn(axis, degrees):
    c = math.cos(math.radians(degrees))
    s = math.sin(math.radians(degrees))
    if axis == 0:
        return [[1, 0, 0], [0, c, -s], [0, s, c]]
    if axis == 1:
        return [[c, 0, s], [0, 1, 0], [-s, 0, c]]
    return [[c, -s, 0], [s, c, 0], [0, 0, 1]]


def times(a, b):
    return [[sum(a[r][n] * b[n][c] for n in range(3)) for c in range(3)] for r in range(3)]


def by(a, v):
    x, y, z = v
    return [one[0] * x + one[1] * y + one[2] * z for one in a]


def swing(degrees):
    angle = math.radians(degrees)
    return math.cos(angle), math.sin(angle)


def within(low, value, high):
    return max(low, min(high, int(value + 0.5)))


FLAT = turn(0, 0)
UPRIGHT = turn(0, 90)


class Wires:
    def __init__(self, move, plus=False, gyro=False, copy=False, grip=UPRIGHT, mount=FLAT):
        self.move = move
        self.plus = plus
        self.gyro = gyro
        self.copy = copy
        self.grip = grip
        self.mount = mount
        self.gone = self.awake = self.plain = self.live = self.first = False
        self.asked = self.leant = None
        self.turning = True
        self.registers = {0x75: 0x68, 0x6B: 0x40}
        self.log = []

    def row(self, a, b, d, side):
        c, s = side
        a, d = a * c - d * s, a * s + d * c
        _, (_, c, _), (_, s, _) = self.grip
        return a, b * c + d * s, d * c - b * s

    def up(self, fore, lean):
        if (fore, lean) != self.leant:
            c, s = swing(-fore)
            self.leant = fore, lean
            self.high = self.row(0, s, c, swing(lean))
        return self.high

    def held(self, fore, lean, twist):
        c, s = swing(-twist)
        high, low = swing(-fore)
        side = swing(lean)
        return self.row(c, -s * high, s * low, side), self.row(s, c * high, -c * low, side), self.row(0, low, high, side)

    def body(self, turning=True):
        at = time.ticks_ms()
        fore, lean, twist, x, y, c, z = self.move(at)
        rate = None
        if turning:
            was = self.move(at - 5)[:3]
            rate = [0, 0, 0]
            if was != (fore, lean, twist):
                now = self.held(fore, lean, twist)
                was = self.held(*was)
                rate = [math.degrees(sum(now[r][a] * ((now[r][b] - was[r][b]) / 0.005) for r in range(3))) for a, b in ((2, 1), (0, 2), (1, 0))]
        return self.up(fore, lean), rate, x, y, c, z

    def parts(self):
        up, _, x, y, c, z = self.body(False)
        far, middle, much, off = (78, (121, 139), 188, (12, -9, 20)) if self.copy else (100, (128, 128), 205, (0, 0, 0))
        side, back, high = [within(0, one, 1023) for one in (512 - much * up[0] + off[0], 512 - much * up[1] + off[1], 512 + much * up[2] + off[2])]
        return within(0, middle[0] + far * x, 255), within(0, middle[1] + far * y, 255), side, back, high, 0 if c else 2, 0 if z else 1

    def alone(self):
        x, y, side, back, high, c, z = self.parts()
        return bytes((x, y, side >> 2, back >> 2, high >> 2, (high & 3) << 6 | (back & 3) << 4 | (side & 3) << 2 | c | z))

    def through(self):
        x, y, side, back, high, c, z = self.parts()
        return bytes((x, y, side >> 2, back >> 2, (high >> 3) << 1 | 1, (high >> 1 & 3) << 6 | (back >> 1 & 1) << 5 | (side >> 1 & 1) << 4 | c << 2 | z << 2))

    def turned(self):
        rate = by(self.mount, self.body()[1])
        slow = [abs(one) < 440 for one in rate]
        pitch, roll, yaw = [within(0, 8063 + (-400, 400, 400)[n] + one * 13.768 * (1 if slow[n] else 0.22), 16383) for n, one in enumerate(rate)]
        return bytes((yaw & 255, roll & 255, pitch & 255, (yaw >> 8) << 2 | slow[2] << 1 | slow[0], (roll >> 8) << 2 | slow[1] << 1 | 1, (pitch >> 8) << 2 | 2))

    def imu(self):
        up, rate = self.body()[:2]
        words = [int(one * 16384) for one in by(self.mount, up)] + [0] + [int((one + (-30, 30, 30)[n]) * 65.5) for n, one in enumerate(by(self.mount, rate))]
        return b"".join(bytes((one >> 8 & 255, one & 255)) for one in words)

    def writeto(self, address, data):
        data = bytes(data)
        if len(self.log) < 12:
            self.log.append((address, data))
        if self.gone or address not in (0x52, 0x53, 0x68):
            raise OSError(5)
        if address == 0x53:
            if not self.plus or self.live:
                raise OSError(5)
            self.live = self.first and data == b"\\xfe\\x05"
            self.first = data == b"\\xf0\\x55"
        elif address == 0x68:
            if not self.gyro:
                raise OSError(5)
            self.registers[data[0]] = data[1]
        elif data == b"\\xf0\\x55":
            self.live = False
            self.awake = True
        elif data == b"\\xfb\\x00":
            self.plain = self.awake
        elif data == b"\\x00":
            self.asked = time.ticks_us()

    def wait(self, began, micros):
        left = micros - time.ticks_diff(time.ticks_us(), began)
        if left > 0:
            time.sleep_us(left)

    def readfrom_into(self, address, into):
        began = time.ticks_us()
        if self.gone or address != 0x52:
            raise OSError(5)
        soon = self.asked is None or time.ticks_diff(time.ticks_us(), self.asked) < (300 if self.copy else 150)
        self.asked = None
        if soon:
            into[:] = bytes([255] * 6)
        elif self.live:
            self.turning = not self.turning
            into[:] = self.turned() if self.turning else self.through()
        elif self.plain:
            into[:] = self.alone()
        else:
            into[:] = bytes((one - 0x17 & 0xFF) ^ 0x17 for one in self.alone())
        self.wait(began, 10500 if self.live else 6000)

    def readfrom_mem(self, address, register, count):
        into = bytearray(count)
        self.readfrom_mem_into(address, register, into)
        return bytes(into)

    def readfrom_mem_into(self, address, register, into):
        if self.gone or not self.gyro or address != 0x68:
            raise OSError(5)
        began = time.ticks_us()
        if register == 0x3B:
            into[:] = self.imu() if self.registers[0x6B] == 0 else bytes(len(into))
        else:
            into[:] = bytes((self.registers.get(register, 0),))
        self.wait(began, 16000)


def between(now, start, end):
    return start <= now < end


def ease(now, start, end):
    if not start < now < end:
        return 0 if now <= start else 1
    x = (now - start) / (end - start)
    return x * x * (3 - 2 * x)


def lean(now, start, much, long=1):
    if not start < now < start + long:
        return 0
    return much * (ease(now, start, start + long / 2) - ease(now, start + long / 2, start + long))
`;

const pad = { "drive_mix.py": files.boardShared["drive_mix.py"], "nunchuk.py": files.boardShared["nunchuk.py"], "wires.py": wires };

export const played = `import json, math, time
import nunchuk, wires
from wires import between, ease, lean
def play(move, seconds, tilts=True, every=100, change=None, **more):
    began = time.ticks_ms()
    at = lambda now: (now - began) / 1000
    bus = wires.Wires(lambda now: move(at(now)), **more)
    pad = nunchuk.Nunchuk(bus)
    held = nunchuk.Held(pad, tilts)
    due = 0
    while at(time.ticks_ms()) < seconds:
        now = time.ticks_ms()
        if change:
            change(at(now), bus)
        held.step(now)
        taps = held.taps[:]
        del held.taps[:]
        if taps or time.ticks_diff(now, began) >= due:
            due += 0 if taps else every
            print("@", json.dumps([round(at(now), 3), held.go, round(held.drive, 3), round(held.slide, 3), round(held.spin, 3), taps, pad.there]))
        time.sleep_ms(4)
    return bus, pad
`;

/**
 * @typedef {{ at: number, go: boolean, drive: number, slide: number, spin: number, taps: number[], there: boolean }} Seen
 */

/**
 * @param {string} code
 * @param {readonly string[]} [also]
 */
export function hold(code, also = []) {
  const run = bench(`${also.map((name) => engine.installer({ [name]: files.boardShared[name] })).join("")}${played}${code}\n`, pad);
  run.until(() => run.state.ended, 60);
  /** @type {Seen[]} */
  const seen = [];
  /** @type {string[]} */
  const said = [];
  for (const line of run.lines()) {
    if (!line.startsWith("@ ")) said.push(line);
    else {
      const [at, go, drive, slide, spin, taps, there] = JSON.parse(line.slice(2));
      seen.push({ at, go, drive, slide, spin, taps, there });
    }
  }
  return { ended: run.state.ended, error: run.state.error, seen, said, run };
}

/** @param {Seen[]} seen @param {number} at */
export const near = (seen, at) => seen.reduce((best, one) => (Math.abs(one.at - at) < Math.abs(best.at - at) ? one : best));
/** @param {Seen[]} seen */
export const taps = (seen) => seen.flatMap((one) => one.taps);
/** @param {Seen[]} seen @param {"drive" | "slide" | "spin"} what @param {number} from @param {number} to */
export const most = (seen, what, from, to) => seen.filter((one) => one.at >= from && one.at < to).map((one) => one[what]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);

const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/**
 * @typedef {{ type: number, ask: number, value: number, index: number, long: number, data?: Uint8Array }} Setup
 * @typedef {{ device: number[], whole: number[], names: string[], says: number[], reports: { at: number, bytes: number[] }[] }} Found
 */

function makeHost() {
  const sim = new Simulator();
  const steps = quickSteps(sim.rp2040, () => false);
  const chip = sim.rp2040;
  chip.logger = { debug() {}, warn() {}, error() {}, info() {} };
  const words = new Uint32Array(bootrom.byteLength >> 2);
  const view = new DataView(bootrom.buffer, bootrom.byteOffset, bootrom.byteLength);
  for (let i = 0; i < words.length; i += 1) words[i] = view.getUint32(i * 4, true);
  chip.loadBootrom(words);
  chip.flash.set(firmware, 0);
  chip.core.PC = 0x10000000;
  const usb = /** @type {any} */ (chip.usbCtrl);
  /** @type {Found} */
  const found = { device: [], whole: [], names: [], says: [], reports: [] };
  const state = { awake: true, plugged: true, polls: true, resets: 0, ready: false, text: "" };
  /** @type {{ asking: { setup: Setup, got: number[], done: (bytes: number[]) => void } | null, waiting: { end: number, bytes: number[] }[], typed: number[], typing: number, pulled: boolean, frame: number }} */
  const line = { asking: null, waiting: [], typed: [], typing: 0, pulled: false, frame: 0 };
  const words2 = (/** @type {number} */ value) => [value & 255, value >> 8];
  const ask = (/** @type {Setup} */ setup, /** @type {(bytes: number[]) => void} */ done) => {
    line.asking = { setup, got: [], done };
    usb.sendSetupPacket(new Uint8Array([setup.type, setup.ask, ...words2(setup.value), ...words2(setup.index), ...words2(setup.long)]));
  };
  const read = (/** @type {number} */ value, /** @type {number} */ index, /** @type {number} */ long, /** @type {(bytes: number[]) => void} */ done, type = 0x80) => ask({ type, ask: 6, value, index, long }, done);
  const next = () => {
    const now = line.asking;
    line.asking = null;
    now?.done(now.got);
  };
  const named = (/** @type {number[]} */ which, /** @type {() => void} */ then) => {
    const [first, ...rest] = which;
    if (first === undefined) return then();
    read(0x0300 | first, 0x0409, 255, (bytes) => {
      found.names.push(String.fromCharCode(...bytes.slice(2).filter((_, i) => i % 2 === 0)));
      named(rest, then);
    });
  };
  const configured = () => {
    const whole = found.whole;
    let hid = -1;
    for (let at = 0, here = -1; at < whole.length; at += whole[at] ?? 255) {
      if (whole[at + 1] === 4) here = whole[at + 5] === 3 ? (whole[at + 2] ?? -1) : -1;
      if (whole[at + 1] === 0x21 && here >= 0) hid = here;
    }
    const talk = () => ask({ type: 0x21, ask: 0x22, value: 3, index: 0, long: 0 }, () => {
      state.ready = true;
    });
    if (hid < 0) return talk();
    read(0x2200, hid, 255, (bytes) => {
      found.says = bytes;
      ask({ type: 0x21, ask: 10, value: 0, index: hid, long: 0 }, talk);
    }, 0x81);
  };
  const enumerate = () => {
    Object.assign(found, { device: [], whole: [], names: [], says: [] });
    read(0x0100, 0, 18, (device) => {
      found.device = device;
      ask({ type: 0, ask: 5, value: 9, index: 0, long: 0 }, () => {
        read(0x0200, 0, 9, (top) => {
          read(0x0200, 0, (top[2] ?? 0) | (top[3] ?? 0) << 8, (whole) => {
            found.whole = whole;
            named([device[14] ?? 0, device[15] ?? 0], () => ask({ type: 0, ask: 9, value: 1, index: 0, long: 0 }, configured));
          });
        });
      });
    });
  };
  usb.onUSBEnabled = () => {
    if (state.plugged) usb.resetDevice();
  };
  const control = usb.handleSieCtrlWrite.bind(usb);
  usb.handleSieCtrlWrite = (/** @type {number} */ value) => {
    const up = (value & 1 << 16) !== 0;
    if (up && !line.pulled && state.plugged) usb.resetDevice();
    if (!up) {
      state.ready = false;
      line.asking = null;
    }
    line.pulled = up;
    control(value);
  };
  usb.onResetReceived = () => {
    state.resets += 1;
    state.ready = false;
    line.waiting = [];
    line.typing = 0;
    enumerate();
  };
  usb.onEndpointRead = (/** @type {number} */ end, /** @type {number} */ long) => {
    if (end === 0) usb.endpointReadDone(0, new Uint8Array(0));
    if (end === 2) line.typing = long;
  };
  usb.onEndpointWrite = (/** @type {number} */ end, /** @type {Uint8Array} */ bytes) => {
    if (end === 0 && line.asking !== null) {
      const inwards = (line.asking.setup.type & 0x80) !== 0;
      line.asking.got.push(...bytes);
      if (!inwards || bytes.length < 64 || line.asking.got.length >= line.asking.setup.long) {
        if (inwards) usb.endpointReadDone(0, new Uint8Array(0));
        next();
      }
      return;
    }
    if (end === 2) state.text += new TextDecoder().decode(bytes);
    if (end === 3) found.reports.push({ at: sim.clock.nanos / 1e6, bytes: [...bytes] });
  };
  const ready = usb.indicateBufferReady.bind(usb);
  usb.indicateBufferReady = (/** @type {number} */ end, /** @type {boolean} */ out) => {
    if (end === 3 && !out && !(state.polls && state.awake && state.plugged)) line.waiting.push({ end, bytes: [] });
    else ready(end, out);
  };
  const each = () => {
    const now = Math.floor(sim.clock.nanos / 1e6);
    if (now === line.frame) return;
    line.frame = now;
    if (state.awake && state.plugged) usb.sofFrameNumber = now & 0x7ff;
    if (state.polls && state.awake && state.plugged) for (const one of line.waiting.splice(0)) ready(one.end, false);
    if (state.ready && line.typing > 0 && line.typed.length > 0) {
      const some = line.typed.splice(0, Math.min(line.typing, 32));
      line.typing = 0;
      usb.endpointReadDone(2, new Uint8Array(some));
    }
  };
  return {
    found,
    state,
    keep: () => keep([sim, line, state, found]),
    now: () => sim.clock.nanos / 1e6,
    start() {
      const there = this.until(() => state.ready, 3000);
      this.go(20);
      this.type("\r");
      return there && this.until(() => state.text.includes(">>>"), 2000);
    },
    /** @param {number} gpio @param {0 | 1} level */
    input: (gpio, level) => chip.gpio[gpio]?.setInputValue(level === 1),
    /** @param {number} reply */
    hub: (reply) => chip.writeUint32(0x4005800c, reply),
    /** @param {number} ms */
    go(ms) {
      const end = sim.clock.nanos + ms * 1e6;
      while (sim.clock.nanos < end) {
        if (chip.core.waiting) {
          const wait = sim.clock.nanosToNextAlarm;
          sim.clock.tick(Math.max(8, Math.min(wait > 0 ? wait : 1e5, 1e5, end - sim.clock.nanos)));
        } else steps(end, 1024);
        each();
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 10) this.go(10);
      return done();
    },
    /** @param {string} text */
    type(text) {
      line.typed.push(...new TextEncoder().encode(text));
    },
  };
}

/** @type {{ host: ReturnType<typeof makeHost>, back: () => void } | null} */
let kept = null;

export function createHost() {
  if (kept !== null) {
    kept.back();
    return kept.host;
  }
  const host = makeHost();
  if (!host.start()) return host;
  host.type("\r\x01");
  host.go(50);
  const from = host.state.text.length;
  const sent = gadgetFiles(engine.installer);
  host.type(sent.join(""));
  if (!host.until(() => host.state.text.slice(from).split("OK\x04\x04>").length > sent.length, 20000)) throw new Error(`the files didn't load: ${host.state.text.slice(-400)}`);
  kept = { host, back: host.keep() };
  return host;
}

const simFiles = ["secrets.py", "network.py", "socket.py", "ssl.py", "ntptime.py"];
const boardFiles = ["drive_mix.py", "nunchuk.py", "nunchuk_usb.py", "part_nunchuk.py", "gadget_link.py"];
const program = `import gc
gc.collect()
import json, sys, time, socket, wires
from wires import between, lean
import part_nunchuk
MINE = {"id": "nunchuk-1", "name": "Nunchuk", "kind": "nunchuk", "parts": ["nunchuk"], "options": {"tilt": True}}
SAID = {"v": 1, "on": True, "yours": True, "top": 60, "wheels": "two", "menu": False, "view": None, "stopped": None, "near": None}
socket.PRETEND["GET /api/gadgets/mine"] = MINE
socket.PRETEND["POST /api/drive/hand"] = lambda query, body: (200, SAID)
began = time.ticks_ms()
def seconds():
    return time.ticks_diff(time.ticks_ms(), began) / 1000
bus = wires.Wires(lambda at: move(seconds()))
sys.modules["part_nunchuk"].names["I2C"] = lambda *a, **k: bus
`;
const asKept = "def kept():\n    return dict(MINE)\nprint('began')\nmain()\n";

/** @param {string} move */
export const gadget = (move) => `${program}${move}\n${files.gadgetProgram.replace(/main\(\)\n$/, asKept)}`;

/** @param {(files: Record<string, string>) => string | null} installer */
function gadgetFiles(installer) {
  const all = [...simFiles.map((name) => [name, files.boardSim[name]]), ...boardFiles.map((name) => [name, files.boardShared[name]]), ["wires.py", wires]];
  return all.map(([name, text]) => `${installer({ [name]: text })}\x04`);
}
