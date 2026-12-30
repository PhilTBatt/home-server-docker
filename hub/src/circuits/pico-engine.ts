import { GPIOPinState, Simulator, USBCDC } from "rp2040js";
import type { RP2040, RPI2C } from "rp2040js";
import { keep } from "./pico-keep.js";
import { createKit } from "./pico-kit.js";
import type { KitPin } from "./pico-kit.js";
import type { KitSetting, RoughWires } from "./kit-types.js";
import { adcChannels, adcFullVolts, gpioCount, stillAir, stillMotion } from "./pico-protocol.js";
import { quickSteps } from "./pico-quick.js";
import { createGadgets } from "./gadget-devices.js";
import type { DialMove, Gadget } from "./gadget-devices.js";
import type { Air, I2cSensor, ImuSetting, Motion, PicoError, PicoEvent, PicoState, PinPull, PinReport, PinUse, StripFrame } from "./pico-protocol.js";

export type PicoOptions = {
  bootrom: Uint8Array;
  firmware: Uint8Array;
  emit: (event: PicoEvent) => void;
  now?: () => number;
  reportEvery?: number;
  byteNanos?: number;
  keepLoaded?: number;
};

export type Pico = {
  boot(): void;
  run(code: string): void;
  stop(): void;
  softReset(): void;
  pause(paused: boolean): void;
  send(text: string): boolean;
  setInput(gpio: number, level: 0 | 1 | null): void;
  setAdc(channel: number, volts: number, ohms?: number): void;
  setImu(imu: ImuSetting | readonly ImuSetting[] | null): void;
  setMotion(motion: Motion, id?: string): void;
  setStrips(gpios: readonly number[]): void;
  setKit(kit: KitSetting): void;
  setSensors(sensors: readonly I2cSensor[]): void;
  setAir(air: Air): void;
  setGadgets(gadgets: readonly Gadget[]): void;
  moveDial(move: DialMove): void;
  spoilReads(id: string, reads: number, byte: number, after?: number): void;
  missTransfers(id: string, transfers: number): void;
  roughWires(id: string, wires: RoughWires | null): void;
  setFiles(files: Readonly<Record<string, string>> | null): void;
  setHubReply(reply: number): void;
  askBoard(ask: number): void;
  wire(port: 0 | 1, bytes: Uint8Array): void;
  turn(): number;
  advance(seconds: number): void;
  time(): number;
  state(): PicoState;
};

export const pace = { sliceMs: 12, idleMs: 4, maxDebtMs: 30, speedEveryMs: 250, reportEveryMs: 33 };
export const dutyRule = { longestCycleMs: 50, holdCycles: 1.5, sameCycle: 0.25 };
export const serialCaps = { perFrame: 4096, perSecond: 16384, trace: 8192, sendMost: 1024, inboxMost: 4096 };
export const stripTiming = { oneAboveNanos: 600, resetNanos: 50000, maxBits: 24 * 1024 };
export const imuFacts = { address: 0x68, whoAmI: 0x68, sleepAtReset: 0x40, temperatureRaw: Math.round((25 - 36.53) * 340), gyroNoise: 0.05, accelNoise: 0.004 };

export const climateFacts = { address: 0x44, measure: { 0xfd: 8.3e6, 0xf6: 4.5e6, 0xe0: 1.6e6 } as Readonly<Record<number, number>>, serial: 0x89, reset: 0x94 };
export const lightFacts = { address: 0x23, addressHigh: 0x5c, perLux: 1.2, slowNanos: 120e6, fastNanos: 16e6 };
export const fileRules = { name: /^[a-z_][a-z0-9_]{0,23}\.py$/, most: 16, chars: 72000 };
export const hubScratch = 0x4005800c;
export const askScratch = 0x40058010;

const readMode = 1;
const flashStart = 0x10000000;
const rawBanner = "raw REPL; CTRL-B to exit\r\n>";
const accelPerG = [16384, 8192, 4096, 2048];
const gyroPerDps = [131, 65.5, 32.8, 16.4];
const fifoStatus = 0x50;
const fifoWrite = 0x54;
const fifoRead = 0x58;
const powerBase = 0x40010;
const transmitEmpty = 1 << 4;
const firstAdcGpio = 26;
const pullOhms = 60000;
const roomTemperatureCounts = Math.round(((0.706 - (25 - 27) * 0.001721) / adcFullVolts) * 4095);
const forceOff = 0x04;
const secondCoreBit = 1 << 16;
export const linkPatienceNanos = 2e9;
const interruptGapNanos = 30e6;
export const stdinRing = { at: 0x2000446c, buffer: 0x20005678, size: 512, ahead: 256 };
export const stdinPace = { perMs: 1, most: 16 };
export const wireRules = { byteNanos: (10 / 115200) * 1e9, most: 65536, full: 1 << 6 };
const uartSent = 1 << 5;
const uses: Record<number, PinUse> = { 1: "spi", 2: "uart", 3: "i2c", 4: "pwm", 5: "gpio", 6: "pio", 7: "pio" };

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function clip16(value: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(value)));
}

export function imuBias(seed: number): [number, number, number] {
  const random = seeded(seed);
  const one = (): number => (1 + 2 * random()) * (random() < 0.5 ? -1 : 1);
  return [one(), one(), one()];
}

type Device = { begin(reading: boolean): boolean; write(byte: number): void; read(): number; end?(): void };
type Imu = Device & { reset(): void; configure(setting: ImuSetting): void; move(motion: Motion): void };
type Climate = Device & { reset(): void; set(air: Air): void };
type Light = Device & { reset(): void; set(air: Air): void };

export function sensirionCrc(high: number, low: number): number {
  let value = 0xff;
  for (const byte of [high, low]) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = ((value & 0x80) !== 0 ? (value << 1) ^ 0x31 : value << 1) & 0xff;
  }
  return value;
}

function createClimate(nanos: () => number): Climate {
  let air: Air = stillAir;
  let frame: number[] = [];
  let readyAt = Infinity;
  let at = 0;
  const word = (value: number): number[] => {
    const raw = Math.max(0, Math.min(65535, Math.round(value)));
    return [raw >> 8, raw & 0xff, sensirionCrc(raw >> 8, raw & 0xff)];
  };
  return {
    reset() {
      frame = [];
      readyAt = Infinity;
    },
    set(next) {
      air = next;
    },
    begin(reading) {
      if (!reading) return true;
      if (nanos() < readyAt) return false;
      at = 0;
      return true;
    },
    write(byte) {
      const wait = climateFacts.measure[byte];
      if (wait !== undefined) {
        frame = [...word(((air.temp + 45) / 175) * 65535), ...word(((air.humidity + 6) / 125) * 65535)];
        readyAt = nanos() + wait;
      } else if (byte === climateFacts.serial) {
        frame = [...word(0x0f4a), ...word(0x2c01)];
        readyAt = nanos();
      } else if (byte === climateFacts.reset) {
        frame = [];
        readyAt = Infinity;
      }
    },
    read() {
      const value = frame[at] ?? 0xff;
      at += 1;
      return value;
    },
  };
}

function createLight(nanos: () => number): Light {
  let air: Air = stillAir;
  let mode = 0;
  let startedAt = 0;
  let counts = 0;
  let out: number[] = [];
  let at = 0;
  const measure = (): void => {
    if (mode === 0) return;
    const fast = (mode & 0x03) === 0x03;
    if (nanos() - startedAt < (fast ? lightFacts.fastNanos : lightFacts.slowNanos)) return;
    const scale = (mode & 0x03) === 0x01 ? 2 : 1;
    counts = Math.max(0, Math.min(65535, Math.round(air.lux * lightFacts.perLux * scale)));
    if ((mode & 0x20) !== 0) mode = 0;
  };
  return {
    reset() {
      mode = 0;
      counts = 0;
    },
    set(next) {
      air = next;
    },
    begin(reading) {
      if (reading) {
        measure();
        out = [counts >> 8, counts & 0xff];
        at = 0;
      }
      return true;
    },
    write(byte) {
      if (byte === 0x00) mode = 0;
      else if (byte === 0x07) counts = 0;
      else if ([0x10, 0x11, 0x13, 0x20, 0x21, 0x23].includes(byte)) {
        mode = byte;
        startedAt = nanos();
      }
    },
    read() {
      const value = out[at] ?? 0xff;
      at += 1;
      return value;
    },
  };
}

function createImu(): Imu {
  const registers = new Uint8Array(128);
  let pointer = 0;
  let first = false;
  let motion: Motion = stillMotion;
  let drift = false;
  let bias: [number, number, number] = [0, 0, 0];
  let random = seeded(1);
  const noise = (): number => (random() + random() + random() + random() - 2) * Math.sqrt(3);
  const put = (at: number, value: number): void => {
    const raw = clip16(value) & 0xffff;
    registers[at] = raw >> 8;
    registers[at + 1] = raw & 0xff;
  };
  const reset = (): void => {
    registers.fill(0);
    registers[0x6b] = imuFacts.sleepAtReset;
    registers[0x75] = imuFacts.whoAmI;
    pointer = 0;
  };
  const sample = (): void => {
    if (((registers[0x6b] ?? 0) & 0x40) !== 0) return;
    const accel = accelPerG[((registers[0x1c] ?? 0) >> 3) & 3] ?? 16384;
    const gyro = gyroPerDps[((registers[0x1b] ?? 0) >> 3) & 3] ?? 131;
    const wobble = drift ? 1 : 0;
    put(0x3b, (motion.ax + wobble * imuFacts.accelNoise * noise()) * accel);
    put(0x3d, (motion.ay + wobble * imuFacts.accelNoise * noise()) * accel);
    put(0x3f, (motion.az + wobble * imuFacts.accelNoise * noise()) * accel);
    put(0x41, imuFacts.temperatureRaw);
    put(0x43, (motion.gx + wobble * (bias[0] + imuFacts.gyroNoise * noise())) * gyro);
    put(0x45, (motion.gy + wobble * (bias[1] + imuFacts.gyroNoise * noise())) * gyro);
    put(0x47, (motion.gz + wobble * (bias[2] + imuFacts.gyroNoise * noise())) * gyro);
  };
  reset();
  return {
    reset,
    configure(setting) {
      drift = setting.drift === true;
      const seed = setting.seed ?? 1;
      bias = imuBias(seed);
      random = seeded(seed ^ 0x9e3779b9);
    },
    move(next) {
      motion = next;
    },
    begin() {
      first = true;
      sample();
      return true;
    },
    write(byte) {
      if (first) {
        pointer = byte & 0x7f;
        first = false;
        return;
      }
      const at = pointer;
      pointer = (pointer + 1) & 0x7f;
      if (at === 0x75 || (at >= 0x3b && at <= 0x48)) return;
      if (at === 0x6b && (byte & 0x80) !== 0) {
        reset();
        return;
      }
      registers[at] = byte;
    },
    read() {
      const value = registers[pointer] ?? 0;
      pointer = (pointer + 1) & 0x7f;
      return value;
    },
  };
}

type Wire = { sda(high: boolean): void; scl(high: boolean): void; release(): void };

function createWire(find: (address: number) => Device | null, drive: (low: boolean) => void): Wire {
  let device: Device | null = null;
  let sdaHigh = true;
  let sclHigh = true;
  let phase: "idle" | "address" | "write" | "read" | "deaf" = "idle";
  let next: "write" | "read" = "write";
  let count = 0;
  let shift = 0;
  let out = 0;
  let acked = false;
  const rise = (): void => {
    if (phase === "address" || phase === "write") {
      if (count < 8) {
        shift = ((shift << 1) | (sdaHigh ? 1 : 0)) & 0xff;
        count += 1;
      } else count = 9;
    } else if (phase === "read") {
      if (count < 8) count += 1;
      else {
        acked = !sdaHigh;
        count = 9;
      }
    }
  };
  const fall = (): void => {
    if (phase === "address") {
      if (count === 8) {
        const found = find(shift >> 1);
        next = (shift & 1) === 1 ? "read" : "write";
        if (found !== null && found.begin(next === "read")) {
          device = found;
          drive(true);
        } else phase = "deaf";
      } else if (count === 9) {
        count = 0;
        shift = 0;
        phase = next;
        if (phase === "read") {
          out = device?.read() ?? 0xff;
          drive((out & 0x80) === 0);
        } else drive(false);
      }
    } else if (phase === "write") {
      if (count === 8) {
        device?.write(shift);
        drive(true);
      } else if (count === 9) {
        count = 0;
        shift = 0;
        drive(false);
      }
    } else if (phase === "read") {
      if (count < 8) drive(((out >> (7 - count)) & 1) === 0);
      else if (count === 8) drive(false);
      else if (acked) {
        out = device?.read() ?? 0xff;
        count = 0;
        drive((out & 0x80) === 0);
      } else {
        phase = "deaf";
        drive(false);
      }
    }
  };
  return {
    sda(high) {
      if (high === sdaHigh) return;
      sdaHigh = high;
      if (!sclHigh) return;
      device?.end?.();
      device = null;
      if (high) {
        phase = "idle";
        drive(false);
      } else {
        phase = "address";
        count = 0;
        shift = 0;
        drive(false);
      }
    },
    scl(high) {
      if (high === sclHigh) return;
      sclHigh = high;
      if (high) rise();
      else fall();
    },
    release() {
      phase = "idle";
      sdaHigh = true;
      sclHigh = true;
      drive(false);
    },
  };
}

export function readTrace(trace: string): PicoError | null {
  const text = trace.replace(/\r/g, "").trim();
  if (text === "") return null;
  const lines = text.split("\n");
  const found = [...text.matchAll(/File "<stdin>", line (\d+)/g)];
  const last = found[found.length - 1];
  return { line: last === undefined ? null : Number(last[1]), message: (lines[lines.length - 1] ?? "").trim(), trace: text };
}

type Strip = { bits: number[]; riseAt: number; fallAt: number };
type Bus = { sda: number; scl: number; seats: { address: number; device: Device }[]; low: boolean; wire: Wire };

export function installer(files: Readonly<Record<string, string>> | null): string | null {
  if (files === null || typeof files !== "object") return null;
  const names = Object.keys(files);
  if (names.length === 0 || names.length > fileRules.most) return null;
  let chars = 0;
  const lines = [
    "import sys",
    "class _Module:",
    "    def __init__(self, names):",
    "        self.names = names",
    "    def __getattr__(self, name):",
    "        try:",
    "            return self.names[name]",
    "        except KeyError:",
    "            raise AttributeError(name)",
    "def _put(name, text):",
    '    names = {"__name__": name}',
    "    exec(text, names)",
    "    sys.modules[name] = _Module(names)",
  ];
  for (const name of names) {
    const body = files[name];
    if (!fileRules.name.test(name) || typeof body !== "string") return null;
    chars += body.length;
    lines.push(`_put(${JSON.stringify(name.slice(0, -3))}, ${JSON.stringify(body.replace(/\r\n?/g, "\n")).replace(/[\u007f-\u{10ffff}]/gu, (one) => (one.length > 1 ? `\\U${(one.codePointAt(0) ?? 0).toString(16).padStart(8, "0")}` : `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`))})`);
  }
  if (chars > fileRules.chars) return null;
  lines.push("del _put");
  return `${lines.join("\n")}\n`;
}

type Call = { talking: boolean; device: Device | null };
type Phase = "boot" | "interrupt" | "enter" | "reset" | "hello" | "paste" | "ack" | "out" | "err" | "tail" | "prompt";

export function createPico(options: PicoOptions): Pico {
  const now = options.now ?? ((): number => performance.now());
  const reportEvery = options.reportEvery ?? pace.reportEveryMs;
  const emit = options.emit;
  const bootWords = new Uint32Array(options.bootrom.byteLength >> 2);
  const bootView = new DataView(options.bootrom.buffer, options.bootrom.byteOffset, options.bootrom.byteLength);
  for (let index = 0; index < bootWords.length; index += 1) bootWords[index] = bootView.getUint32(index * 4, true);
  const quiet = { debug(): void {}, warn(): void {}, error(): void {}, info(): void {} };
  const encoder = new TextEncoder();

  let sim: Simulator | null = null;
  const leads = [0, 1].map(() => ({ bytes: [] as number[], due: 0 }));
  let mcu: RP2040 | null = null;
  let quick: ReturnType<typeof quickSteps> | null = null;
  let cdc: USBCDC | null = null;
  let current: PicoState = "off";
  let halted = false;
  let paused = false;
  let faulted: "second-core" | null = null;
  let rebooted = false;

  const external: (0 | 1 | null)[] = new Array<0 | 1 | null>(gpioCount).fill(null);
  const inputs: boolean[] = new Array<boolean>(gpioCount).fill(false);
  const level = new Uint8Array(gpioCount);
  const edges = new Uint32Array(gpioCount);
  const since = new Float64Array(gpioCount);
  const high = new Float64Array(gpioCount);
  const lastRise = new Float64Array(gpioCount).fill(-1);
  const cycleHigh = new Float64Array(gpioCount);
  const wholeHigh = new Float64Array(gpioCount);
  const wholePeriod = new Float64Array(gpioCount);
  const lastDuty = new Float64Array(gpioCount);
  const lastPeriod = new Float64Array(gpioCount);
  const lastGap = new Float64Array(gpioCount);
  const sent: string[] = new Array<string>(gpioCount).fill("");
  let windowStart = 0;
  const adcVolts = new Float64Array(adcChannels);
  const adcOhms = new Float64Array(adcChannels);
  const kitPins: Readonly<Record<number, KitPin>> = { [GPIOPinState.High]: "high", [GPIOPinState.Low]: "low", [GPIOPinState.InputPullUp]: "up", [GPIOPinState.InputPullDown]: "down" };
  const kit = createKit({
    nanos: () => nanos(),
    pin: (gpio) => kitPins[mcu?.gpio[gpio]?.value ?? -1] ?? "float",
    refresh: (gpio) => refresh(gpio),
    after: (delay, run) => {
      const alarm = sim?.clock.createAlarm(run);
      alarm?.schedule(delay);
      return () => alarm?.cancel();
    },
  });
  let kitSent = "";

  const climate = createClimate(() => nanos());
  const light = createLight(() => nanos());
  const gadgets = createGadgets(() => nanos());
  let imus: { id: string; setting: ImuSetting; device: Imu }[] = [];
  let everyMotion: Motion = stillMotion;
  const motions = new Map<string, Motion>();
  let sensors: I2cSensor[] = [];
  let buses: Bus[] = [];
  let hubReply = 0;
  let files: Uint8Array | null = null;
  let filesText = "";
  let installed = false;
  let installing = false;
  let calm: (() => void) | null = null;
  let feed: Uint8Array | null = null;

  const strips = new Map<number, Strip>();
  let stripFrames = new Map<number, Uint8Array>();

  let phase: Phase = "boot";
  let tail = "";
  let outbox: number[] = [];
  let pending: Uint8Array | null = null;
  let pasteAt = 0;
  let pasteWindow = 0;
  let pasteStep = 0;
  let hello: number[] = [];
  let wantReset = false;
  let sawReboot = false;
  let stopAsked = false;
  let deadline = Infinity;
  let sendAt = Infinity;
  let trace: number[] = [];
  let decoder = new TextDecoder("utf-8");
  let text = "";
  let dropped = 0;
  let secondStart = 0;
  let secondCount = 0;
  let inbox: number[] = [];
  let paceCredit = 0;
  let paceLast = 0;

  let anchorReal: number | null = null;
  let anchorSim = 0;
  let speed = 1;
  let speedStart = 0;
  let speedSim = 0;
  let lastReport = 0;

  function nanos(): number {
    return sim === null ? 0 : sim.clock.nanos;
  }

  function setState(next: PicoState): void {
    if (next === current) return;
    current = next;
    emit({ type: "state", state: next });
  }

  function send(bytes: readonly number[]): void {
    for (const byte of bytes) outbox.push(byte);
  }

  function carry(at: number): void {
    leads.forEach((lead, port) => {
      if (lead.bytes.length === 0) return;
      const uart = mcu?.uart[port];
      lead.due = Math.max(lead.due, at - 32 * wireRules.byteNanos);
      while (lead.bytes.length > 0 && lead.due <= at) {
        const byte = lead.bytes.shift() ?? 0;
        if (uart?.enabled && uart.rxEnabled && (uart.flags & wireRules.full) === 0) uart.feedByte(byte);
        lead.due += wireRules.byteNanos;
      }
    });
  }

  function remember(): () => void {
    const chip = keep([sim, cdc, mailbox, calls, leads, inputs, level, edges, since, high, lastRise, cycleHigh, wholeHigh, wholePeriod, lastDuty, lastPeriod, lastGap, outbox, inbox, hello, trace].filter((one) => one !== null));
    const was = { sim, mcu, quick, cdc, mailbox, calls, calm, windowStart, installed, installing, phase, tail, outbox, inbox, hello, trace, pasteAt, pasteWindow, pasteStep, wantReset, sawReboot, stopAsked, deadline, sendAt, decoder, text, dropped, secondStart, secondCount, paceCredit, paceLast, lastReport };
    return () => {
      for (const part of mcu?.pio ?? []) part.stop();
      chip();
      ({ sim, mcu, quick, cdc, mailbox, calls, calm, windowStart, installed, installing, phase, tail, outbox, inbox, hello, trace, pasteAt, pasteWindow, pasteStep, wantReset, sawReboot, stopAsked, deadline, sendAt, decoder, text, dropped, secondStart, secondCount, paceCredit, paceLast, lastReport } = was);
      halted = false;
      faulted = null;
      rebooted = false;
      restartWith = undefined;
      anchorReal = null;
      sent.fill("");
      freshParts();
      rebus();
      for (let gpio = 0; gpio < gpioCount; gpio += 1) refresh(gpio);
      applyAdc();
      mcu?.writeUint32(hubScratch, hubReply);
    };
  }

  function freshParts(): void {
    for (const strip of strips.values()) {
      strip.bits = [];
      strip.riseAt = -1;
      strip.fallAt = 0;
    }
    stripFrames = new Map();
    kit.reset();
    kitSent = "";
    for (const one of imus) one.device.reset();
    climate.reset();
    light.reset();
    gadgets.reset();
  }

  function pump(): void {
    if (cdc === null) return;
    if (justLoaded) {
      justLoaded = false;
      if (loaded.size >= (options.keepLoaded ?? 0)) loaded.delete(loaded.keys().next().value ?? "");
      loaded.set(filesText, remember());
    }
    const at = nanos();
    carry(at);
    if (at >= sendAt) {
      sendAt = Infinity;
      send([13, 1]);
      phase = "enter";
      tail = "";
    }
    if (at >= deadline) {
      deadline = Infinity;
      emit({ type: "fault", reason: "stuck", message: "The Pico stopped answering, so it was restarted." });
      if (stopAsked && current === "running") {
        stopAsked = false;
        report(lastReport);
        emit({ type: "ended", error: null, stopped: true });
      }
      const keep = pending;
      halted = true;
      restartWith = keep;
      return;
    }
    const room = cdc.txFIFO.size - cdc.txFIFO.itemCount;
    let free = room;
    while (free > 0 && outbox.length > 0) {
      cdc.sendSerialByte(outbox.shift() ?? 0);
      free -= 1;
    }
    if (phase === "out" && !stopAsked && outbox.length === 0 && inbox.length > 0) {
      const known = unreadRoom();
      let allowed = Math.min(free, known ?? pacedRoom(at));
      while (allowed > 0 && inbox.length > 0) {
        cdc.sendSerialByte(inbox.shift() ?? 0);
        allowed -= 1;
        free -= 1;
        if (known === null) paceCredit -= 1;
      }
    }
    if (phase === "paste" && feed !== null && outbox.length === 0) {
      while (free > 0 && pasteWindow > 0 && pasteAt < feed.length) {
        cdc.sendSerialByte(feed[pasteAt] ?? 0);
        pasteAt += 1;
        pasteWindow -= 1;
        free -= 1;
      }
      if (pasteAt >= feed.length && free > 0) {
        cdc.sendSerialByte(4);
        feed = null;
        if (!installing) pending = null;
        phase = "ack";
      }
    }
  }

  let restartWith: Uint8Array | null | undefined = undefined;
  let mailbox: number[] = [];
  let calls: Call[] = [];
  let justLoaded = false;
  const loaded = new Map<string, () => void>();

  function pacedRoom(at: number): number {
    paceCredit = Math.min(stdinPace.most, paceCredit + (Math.max(0, at - paceLast) / 1e6) * stdinPace.perMs);
    paceLast = at;
    return Math.max(0, Math.floor(paceCredit) - (cdc?.txFIFO.itemCount ?? 0));
  }

  function unreadRoom(): number | null {
    if (mcu === null || cdc === null) return 0;
    if (mcu.readUint32(stdinRing.at) !== stdinRing.buffer || mcu.readUint16(stdinRing.at + 4) !== stdinRing.size) return null;
    const unread = (mcu.readUint16(stdinRing.at + 8) - mcu.readUint16(stdinRing.at + 6) + stdinRing.size) % stdinRing.size;
    return Math.max(0, stdinRing.ahead - unread - cdc.txFIFO.itemCount);
  }

  function pushText(bytes: number[]): void {
    if (bytes.length === 0) return;
    const piece = decoder.decode(new Uint8Array(bytes), { stream: true });
    const room = serialCaps.perFrame - text.length;
    if (piece.length <= room) text += piece;
    else {
      text += piece.slice(0, Math.max(0, room));
      dropped += piece.length - Math.max(0, room);
    }
  }

  function arrived(): void {
    deadline = Infinity;
    if (pending !== null) {
      installing = files !== null && !installed;
      feed = installing ? files : pending;
      send([5, 65, 1]);
      phase = "hello";
      hello = [];
      setState("loading");
      return;
    }
    phase = "prompt";
    setState("ready");
  }

  function finish(): void {
    const error = readTrace(new TextDecoder("utf-8").decode(new Uint8Array(trace)));
    if (installing) {
      installing = false;
      trace = [];
      installed = error === null;
      if (error === null && pending !== null) {
        arrived();
        justLoaded = (options.keepLoaded ?? 0) > 0;
        return;
      }
      const lost = pending !== null;
      pending = null;
      deadline = Infinity;
      phase = "prompt";
      if (lost) emit({ type: "fault", reason: "load", message: "The Pico would not take the board's files." });
      setState("ready");
      return;
    }
    const stopped = stopAsked;
    stopAsked = false;
    deadline = Infinity;
    trace = [];
    calm?.();
    phase = "prompt";
    report(lastReport);
    const clean = stopped && error !== null && error.message.startsWith("KeyboardInterrupt");
    emit({ type: "ended", error: clean ? null : error, stopped });
    setState("ready");
  }

  function receive(bytes: Uint8Array): void {
    if (phase === "out" || phase === "prompt") {
      const plain: number[] = [];
      let index = 0;
      for (; index < bytes.length; index += 1) {
        const byte = bytes[index] ?? 0;
        if (phase === "out" && byte === 4) break;
        plain.push(byte);
      }
      if (!installing) pushText(plain);
      if (index >= bytes.length) return;
      phase = "err";
      bytes = bytes.subarray(index + 1);
    }
    for (let index = 0; index < bytes.length; index += 1) {
      const byte = bytes[index] ?? 0;
      if (phase === "boot" || phase === "enter" || phase === "reset") {
        tail = (tail + String.fromCharCode(byte)).slice(-64);
        if (phase === "boot" && tail.endsWith(">>> ")) {
          send([1]);
          phase = "enter";
          tail = "";
        } else if (phase === "enter" && tail.endsWith(rawBanner)) {
          if (wantReset) {
            wantReset = false;
            sawReboot = false;
            send([4]);
            phase = "reset";
            tail = "";
          } else arrived();
        } else if (phase === "reset") {
          if (tail.endsWith("soft reboot\r\n")) sawReboot = true;
          if (sawReboot && tail.endsWith(rawBanner)) arrived();
        }
      } else if (phase === "hello") {
        hello.push(byte);
        if (hello.length === 2 && (hello[0] !== 82 || hello[1] !== 1)) {
          pending = null;
          feed = null;
          installing = false;
          phase = "prompt";
          emit({ type: "fault", reason: "load", message: "The Pico would not take the program." });
          setState("ready");
        } else if (hello.length === 4) {
          pasteStep = (hello[2] ?? 0) | ((hello[3] ?? 0) << 8);
          pasteWindow = pasteStep;
          pasteAt = 0;
          phase = "paste";
        }
      } else if (phase === "paste") {
        if (byte === 1) pasteWindow += pasteStep;
        else if (byte === 4) {
          send([4]);
          feed = null;
          if (!installing) pending = null;
          phase = "ack";
        }
      } else if (phase === "ack") {
        if (byte === 4) {
          phase = "out";
          if (!installing) {
            inbox = [];
            decoder = new TextDecoder("utf-8");
            setState("running");
          }
          receive(bytes.subarray(index + 1));
          return;
        }
      } else if (phase === "err") {
        if (byte === 4) {
          phase = "tail";
          tail = "";
        } else if (trace.length < serialCaps.trace) trace.push(byte);
      } else if (phase === "tail") {
        tail = (tail + String.fromCharCode(byte)).slice(-64);
        if (tail === ">" || tail.endsWith(rawBanner)) {
          finish();
          receive(bytes.subarray(index + 1));
          return;
        }
      }
    }
  }

  function settle(gpio: number): void {
    const pin = mcu?.gpio[gpio];
    if (pin === undefined) return;
    const value = pin.value;
    const outside = external[gpio] ?? null;
    const data = buses.find((bus) => bus.sda === gpio);
    const fromKit = kit.input(gpio);
    let next: boolean;
    if (value === GPIOPinState.High) next = true;
    else if (value === GPIOPinState.Low) next = false;
    else if (data !== undefined) next = !data.low;
    else if (buses.some((bus) => bus.scl === gpio)) next = true;
    else if (fromKit !== null) next = fromKit === 1;
    else if (outside !== null) next = outside === 1;
    else if (value === GPIOPinState.InputPullUp) next = true;
    else if (value === GPIOPinState.InputBusKeeper) next = inputs[gpio] === true;
    else next = false;
    if (inputs[gpio] !== next) {
      inputs[gpio] = next;
      pin.setInputValue(next);
    }
  }

  function flushStrip(gpio: number, strip: Strip): void {
    const count = Math.floor(strip.bits.length / 24);
    if (count > 0) {
      const pixels = new Uint8Array(count * 3);
      for (let led = 0; led < count; led += 1) {
        const colour = [0, 0, 0];
        for (let part = 0; part < 3; part += 1) {
          let byte = 0;
          for (let bit = 0; bit < 8; bit += 1) byte = (byte << 1) | (strip.bits[led * 24 + part * 8 + bit] ?? 0);
          colour[part] = byte;
        }
        pixels[led * 3] = colour[1] ?? 0;
        pixels[led * 3 + 1] = colour[0] ?? 0;
        pixels[led * 3 + 2] = colour[2] ?? 0;
      }
      stripFrames.set(gpio, pixels);
    }
    strip.bits = [];
  }

  function refresh(gpio: number): void {
    settle(gpio);
    const pin = mcu?.gpio[gpio];
    if (pin === undefined) return;
    const value = pin.value;
    const after = value === GPIOPinState.High ? 1 : value === GPIOPinState.Low ? 0 : inputs[gpio] === true ? 1 : 0;
    const before = level[gpio] ?? 0;
    if (after === before) return;
    const at = nanos();
    const from = since[gpio] ?? 0;
    level[gpio] = after;
    since[gpio] = at;
    edges[gpio] = (edges[gpio] ?? 0) + 1;
    const strip = strips.get(gpio);
    if (after === 0) {
      high[gpio] = (high[gpio] ?? 0) + at - Math.max(from, windowStart);
      cycleHigh[gpio] = (cycleHigh[gpio] ?? 0) + at - from;
      if (strip !== undefined && strip.riseAt >= 0) {
        if (strip.bits.length < stripTiming.maxBits) strip.bits.push(at - strip.riseAt > stripTiming.oneAboveNanos ? 1 : 0);
        strip.fallAt = at;
      }
      return;
    }
    const rose = lastRise[gpio] ?? -1;
    const period = at - rose;
    const gap = lastGap[gpio] ?? 0;
    lastGap[gpio] = rose >= 0 ? period : 0;
    if (rose >= 0 && period > 0 && period <= dutyRule.longestCycleMs * 1e6 && Math.abs(period - gap) <= gap * dutyRule.sameCycle) {
      wholeHigh[gpio] = (wholeHigh[gpio] ?? 0) + (cycleHigh[gpio] ?? 0);
      wholePeriod[gpio] = (wholePeriod[gpio] ?? 0) + period;
      lastDuty[gpio] = (cycleHigh[gpio] ?? 0) / period;
      lastPeriod[gpio] = period;
    } else lastPeriod[gpio] = 0;
    lastRise[gpio] = at;
    cycleHigh[gpio] = 0;
    if (strip !== undefined) {
      if (strip.bits.length > 0 && at - strip.fallAt > stripTiming.resetNanos) flushStrip(gpio, strip);
      strip.riseAt = at;
    }
  }

  function watch(gpio: number): void {
    const pin = mcu?.gpio[gpio];
    if (pin === undefined) return;
    pin.addListener((value) => {
      refresh(gpio);
      if (gpio >= firstAdcGpio && gpio < firstAdcGpio + adcChannels) applyAdc();
      kit.edge(gpio);
      for (const bus of buses) {
        if (gpio === bus.sda) bus.wire.sda(value !== GPIOPinState.Low);
        else if (gpio === bus.scl) bus.wire.scl(value !== GPIOPinState.Low);
      }
    });
  }

  function rebus(): void {
    const old = buses;
    for (const bus of old) bus.wire.release();
    const next: Bus[] = [];
    const seat = (sda: number, scl: number, address: number, device: Device): void => {
      let bus = next.find((one) => one.sda === sda && one.scl === scl);
      if (bus === undefined) {
        const made: Bus = { sda, scl, seats: [], low: false, wire: { sda() {}, scl() {}, release() {} } };
        made.wire = createWire(
          (wanted) => made.seats.find((one) => one.address === wanted)?.device ?? null,
          (low) => {
            if (low === made.low) return;
            made.low = low;
            refresh(made.sda);
          },
        );
        next.push(made);
        bus = made;
      }
      bus.seats.push({ address, device });
    };
    for (const { setting, device } of imus) seat(setting.sda, setting.scl, setting.ad0 === true ? imuFacts.address + 1 : imuFacts.address, device);
    for (const one of sensors) seat(one.sda, one.scl, one.kind === "sht40" ? climateFacts.address : one.high === true ? lightFacts.addressHigh : lightFacts.address, one.kind === "sht40" ? climate : light);
    for (const one of gadgets.seats()) seat(one.sda, one.scl, one.address, one.device);
    buses = next;
    for (const bus of [...old, ...next]) {
      refresh(bus.sda);
      refresh(bus.scl);
    }
  }

  function onBus(port: number, bus: Bus): boolean {
    if (mcu === null) return false;
    const sda = mcu.gpio[bus.sda];
    const scl = mcu.gpio[bus.scl];
    if (sda === undefined || scl === undefined) return false;
    if (sda.functionSelect !== 3 || scl.functionSelect !== 3) return false;
    if (bus.sda % 2 !== 0 || bus.scl % 2 !== 1) return false;
    return ((bus.sda >> 1) & 1) === port && ((bus.scl >> 1) & 1) === port;
  }

  function attach(bus: number, port: RPI2C): void {
    const call: Call = { talking: false, device: null };
    calls.push(call);
    const carried = (done: () => void): void => {
      if (options.byteNanos === undefined || sim === null) done();
      else sim.clock.createAlarm(done).schedule(options.byteNanos);
    };
    port.onStart = () => port.completeStart();
    port.onConnect = (address, mode) => {
      if (call.talking) call.device?.end?.();
      call.device = null;
      for (const one of buses) {
        if (call.device === null && onBus(bus, one)) call.device = one.seats.find((seated) => seated.address === address)?.device ?? null;
      }
      call.talking = call.device !== null && call.device.begin(mode === readMode);
      port.completeConnect(call.talking);
      if (!call.talking && (port.intRaw & transmitEmpty) === 0) {
        port.intRaw |= transmitEmpty;
        port.checkInterrupts();
      }
    };
    port.onWriteByte = (value) => {
      const heard = call.talking;
      if (heard) call.device?.write(value);
      carried(() => port.completeWrite(heard));
    };
    port.onReadByte = () => {
      const value = call.talking ? (call.device?.read() ?? 0xff) : 0xff;
      carried(() => port.completeRead(value));
    };
    port.onStop = () => {
      if (call.talking) call.device?.end?.();
      call.talking = false;
      port.completeStop();
    };
  }

  function applyAdc(): void {
    if (mcu === null) return;
    for (let channel = 0; channel < adcChannels; channel += 1) {
      const pin = mcu.gpio[firstAdcGpio + channel];
      const ohms = adcOhms[channel] ?? 0;
      const pull = pin?.value === GPIOPinState.InputPullUp ? adcFullVolts : pin?.value === GPIOPinState.InputPullDown ? 0 : null;
      const volts = adcVolts[channel] ?? 0;
      const seen = pull === null || ohms === 0 ? volts : ohms === Infinity ? pull : volts + ((pull - volts) * ohms) / (ohms + pullOhms);
      const share = Math.max(0, Math.min(1, seen / adcFullVolts));
      mcu.adc.channelValues[channel] = Math.round(share * 4095);
    }
    mcu.adc.channelValues[4] = roomTemperatureCounts;
  }

  function boot(): void {
    sim = new Simulator();
    mcu = sim.rp2040;
    quick = quickSteps(mcu, () => halted);
    mcu.logger = quiet;
    mcu.loadBootrom(bootWords);
    mcu.flash.set(options.firmware, 0);
    mcu.writeUint32(hubScratch, hubReply);
    mcu.writeUint32(askScratch, 0);
    installed = false;
    installing = false;
    feed = null;
    const chip = mcu;
    const sio = chip.sio;
    const read = sio.readUint32.bind(sio);
    const write = sio.writeUint32.bind(sio);
    const letters: number[] = [];
    mailbox = letters;
    calls = [];
    justLoaded = false;
    sio.readUint32 = (offset: number): number => {
      if (offset === fifoStatus) return letters.length > 0 ? 3 : 2;
      if (offset === fifoRead) return letters.shift() ?? 0;
      return read(offset);
    };
    const power = chip.peripherals[powerBase];
    if (power !== undefined) {
      const powerWrite = power.writeUint32.bind(power);
      power.writeUint32 = (offset: number, value: number): void => {
        const was = power.readUint32(forceOff);
        powerWrite(offset, value);
        if (offset === forceOff && (was & secondCoreBit) !== 0 && (value & secondCoreBit) === 0) letters.push(0);
      };
    }
    sio.writeUint32 = (offset: number, value: number): void => {
      if (offset === fifoWrite) {
        faulted = "second-core";
        halted = true;
        return;
      }
      write(offset, value);
    };
    for (const uart of chip.uart) {
      const kept = uart as unknown as { interruptStatus: number; interruptMask: number };
      uart.checkInterrupts = () => chip.setInterrupt(uart.irq, (kept.interruptStatus & kept.interruptMask) !== 0);
      uart.onByte = () => {
        kept.interruptStatus |= uartSent;
        uart.checkInterrupts();
      };
    }
    for (const part of Object.values(chip.peripherals)) {
      if ("onWatchdogTrigger" in part) {
        const dog = part as unknown as { onWatchdogTrigger: () => void; alarm: { enable: boolean }; timer: { enable: boolean } };
        calm = () => {
          dog.alarm.enable = false;
          dog.timer.enable = false;
        };
        dog.onWatchdogTrigger = () => {
          dog.alarm.enable = false;
          dog.timer.enable = false;
          rebooted = true;
          halted = true;
        };
      }
    }
    cdc = new USBCDC(chip.usbCtrl);
    const link = cdc;
    link.onDeviceConnected = () => link.sendSerialByte(13);
    link.onSerialData = (bytes) => receive(bytes);
    chip.i2c.forEach((port, bus) => attach(bus, port));
    for (const lead of leads) Object.assign(lead, { bytes: [], due: 0 });
    inputs.fill(false);
    level.fill(0);
    edges.fill(0);
    since.fill(0);
    high.fill(0);
    lastRise.fill(-1);
    cycleHigh.fill(0);
    wholeHigh.fill(0);
    wholePeriod.fill(0);
    lastDuty.fill(0);
    lastPeriod.fill(0);
    lastGap.fill(0);
    sent.fill("");
    windowStart = 0;
    freshParts();
    for (const bus of buses) {
      bus.low = false;
      bus.wire.release();
    }
    for (let gpio = 0; gpio < gpioCount; gpio += 1) watch(gpio);
    for (let gpio = 0; gpio < gpioCount; gpio += 1) refresh(gpio);
    applyAdc();
    phase = "boot";
    tail = "";
    outbox = [];
    inbox = [];
    wantReset = false;
    stopAsked = false;
    deadline = Infinity;
    sendAt = Infinity;
    trace = [];
    halted = false;
    faulted = null;
    rebooted = false;
    anchorReal = null;
    chip.core.PC = flashStart;
    current = "off";
    setState("booting");
  }

  function afterHalt(): void {
    if (!halted) return;
    halted = false;
    if (faulted === "second-core") {
      faulted = null;
      pending = null;
      report(lastReport);
      emit({ type: "fault", reason: "second-core", message: "The Pico's second core isn't simulated, so _thread can't start a thread here. The Pico was restarted." });
      emit({ type: "ended", error: { line: null, message: "_thread is not simulated", trace: "" }, stopped: false });
      boot();
      return;
    }
    if (rebooted) {
      rebooted = false;
      const wasRunning = current === "running";
      const keep = wasRunning ? null : pending;
      pending = null;
      if (wasRunning) {
        report(lastReport);
        emit({ type: "fault", reason: "restarted", message: "Your code restarted the Pico, with a reset or a watchdog it didn't feed." });
        emit({ type: "ended", error: null, stopped: false });
      }
      boot();
      pending = keep;
      return;
    }
    if (restartWith !== undefined) {
      const keep = restartWith;
      restartWith = undefined;
      boot();
      pending = keep;
    }
  }

  function runUntil(target: number, wallDeadline: number | null): void {
    if (sim === null || mcu === null || quick === null) return;
    const clock = sim.clock;
    const core = mcu.core;
    let steps = 0;
    try {
      pump();
      while (clock.nanos < target && !halted) {
        if (core.waiting) {
          const wait = clock.nanosToNextAlarm;
          const left = target - clock.nanos;
          clock.tick(wait > 0 && wait < left ? wait : left);
          steps += 64;
        } else {
          steps += quick(target, 1024 - steps);
        }
        if (steps >= 1024) {
          steps = 0;
          pump();
          if (wallDeadline !== null && now() >= wallDeadline) break;
        }
      }
      pump();
    } catch {
      halted = false;
      sim = null;
      mcu = null;
      cdc = null;
      emit({ type: "fault", reason: "crash", message: "The simulated Pico crashed. Restart it to carry on." });
      setState("off");
      return;
    }
    afterHalt();
  }

  function report(at: number): void {
    if (mcu === null) return;
    lastReport = at;
    const time = nanos();
    const window = time - windowStart;
    const pins: PinReport[] = [];
    for (let gpio = 0; gpio < gpioCount; gpio += 1) {
      const pin = mcu.gpio[gpio];
      if (pin === undefined) continue;
      const value = pin.value;
      const isOut = value === GPIOPinState.High || value === GPIOPinState.Low;
      const pull: PinPull = value === GPIOPinState.InputPullUp ? "up" : value === GPIOPinState.InputPullDown ? "down" : "none";
      const here = (level[gpio] ?? 0) === 1 ? 1 : 0;
      let highFor = high[gpio] ?? 0;
      if (here === 1) highFor += time - Math.max(since[gpio] ?? 0, windowStart);
      const whole = wholePeriod[gpio] ?? 0;
      const cycle = lastPeriod[gpio] ?? 0;
      const holding = cycle > 0 && time - (lastRise[gpio] ?? 0) <= cycle * dutyRule.holdCycles;
      const duty = whole > 0 ? (wholeHigh[gpio] ?? 0) / whole : holding ? (lastDuty[gpio] ?? 0) : window > 0 ? highFor / window : here;
      const one: PinReport = { gpio, mode: isOut ? "out" : "in", pull, level: here, duty: Math.round(Math.max(0, Math.min(1, duty)) * 10000) / 10000, edges: edges[gpio] ?? 0, use: uses[pin.functionSelect] ?? "none" };
      const mark = `${one.mode}${one.pull}${one.level}${one.duty}:${one.edges}${one.use}`;
      if (mark !== sent[gpio]) {
        sent[gpio] = mark;
        pins.push(one);
      }
      high[gpio] = 0;
      edges[gpio] = 0;
      wholeHigh[gpio] = 0;
      wholePeriod[gpio] = 0;
    }
    windowStart = time;
    for (const [gpio, strip] of strips) {
      if (strip.bits.length > 0 && (level[gpio] ?? 0) === 0 && time - strip.fallAt > stripTiming.resetNanos) flushStrip(gpio, strip);
    }
    const frames: StripFrame[] = [];
    for (const [gpio, pixels] of stripFrames) frames.push({ gpio, pixels });
    stripFrames = new Map();
    if (at - secondStart >= 1000 || at < secondStart) {
      secondStart = at;
      secondCount = 0;
    }
    const allowed = Math.max(0, serialCaps.perSecond - secondCount);
    let words = text;
    let lost = dropped;
    if (words.length > allowed) {
      lost += words.length - allowed;
      words = words.slice(0, allowed);
    }
    secondCount += words.length;
    text = "";
    dropped = 0;
    const told = kit.report();
    const kitMark = JSON.stringify(told);
    if (kitMark !== kitSent) {
      kitSent = kitMark;
      emit({ type: "kit", kit: told });
    }
    const screens = gadgets.screens();
    emit({ type: "frame", time: time / 1e9, speed, pins, text: words, dropped: lost, strips: frames, ...(screens.length === 0 ? {} : { screens }) });
  }

  function interrupt(): void {
    outbox = [];
    send([13, 3, 3]);
    calm?.();
    installed = false;
    phase = "interrupt";
    sendAt = nanos() + interruptGapNanos;
    deadline = nanos() + linkPatienceNanos;
    wantReset = true;
    stopAsked = false;
    trace = [];
    text = "";
    setState("loading");
  }

  return {
    boot,
    run(code) {
      const bytes = encoder.encode(code.replace(/\r\n?/g, "\n"));
      if (mcu === null) boot();
      pending = bytes;
      if (current === "off" || current === "booting") return;
      const again = files === null ? undefined : loaded.get(filesText);
      if (again !== undefined) {
        again();
        pending = bytes;
        feed = bytes;
        setState("loading");
        return;
      }
      interrupt();
    },
    stop() {
      if (current === "running" && phase === "out") {
        if (!stopAsked) deadline = Math.min(deadline, nanos() + linkPatienceNanos);
        stopAsked = true;
        inbox = [];
        send([3]);
      } else if (current === "booting") pending = null;
      else if (current === "loading") {
        pending = null;
        if (!installing && (phase === "hello" || phase === "paste" || phase === "ack")) {
          feed = null;
          interrupt();
        }
      }
    },
    softReset() {
      if (mcu === null || current === "off" || current === "booting") return;
      pending = null;
      kit.reset();
      kitSent = "";
      interrupt();
    },
    pause(next) {
      paused = next;
      anchorReal = null;
    },
    send(words) {
      if (current !== "running" || phase !== "out" || stopAsked || typeof words !== "string") return false;
      const bytes = encoder.encode(words.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ""));
      if (bytes.length === 0 || bytes.length > serialCaps.sendMost || inbox.length + bytes.length > serialCaps.inboxMost) return false;
      for (const byte of bytes) inbox.push(byte);
      return true;
    },
    setInput(gpio, value) {
      if (!Number.isInteger(gpio) || gpio < 0 || gpio >= gpioCount) return;
      external[gpio] = value;
      refresh(gpio);
    },
    setAdc(channel, volts, ohms = 0) {
      if (!Number.isInteger(channel) || channel < 0 || channel >= adcChannels || !Number.isFinite(volts) || !(ohms >= 0)) return;
      adcVolts[channel] = volts;
      adcOhms[channel] = ohms;
      applyAdc();
    },
    setImu(next) {
      const old = imus;
      const wanted: readonly ImuSetting[] = next === null ? [] : "sda" in next ? [next] : next;
      imus = wanted.map((setting, at) => {
        const id = setting.id ?? `imu${at + 1}`;
        const kept = old.find((one) => one.id === id && one.setting.sda === setting.sda && one.setting.scl === setting.scl);
        const device = kept?.device ?? createImu();
        device.configure(setting);
        device.move(motions.get(id) ?? everyMotion);
        return { id, setting, device };
      });
      rebus();
    },
    setSensors(next) {
      const good = (Array.isArray(next) ? next : []).filter(
        (one) => (one.kind === "sht40" || one.kind === "bh1750") && Number.isInteger(one.sda) && Number.isInteger(one.scl) && one.sda >= 0 && one.sda < gpioCount && one.scl >= 0 && one.scl < gpioCount && one.sda !== one.scl,
      );
      const had = new Set(sensors.map((one) => `${one.kind} ${one.sda} ${one.scl}`));
      sensors = good.filter((one, index) => good.findIndex((other) => other.kind === one.kind) === index).map((one) => ({ kind: one.kind, sda: one.sda, scl: one.scl, high: one.high === true }));
      if (!sensors.some((one) => one.kind === "sht40" && had.has(`sht40 ${one.sda} ${one.scl}`))) climate.reset();
      if (!sensors.some((one) => one.kind === "bh1750" && had.has(`bh1750 ${one.sda} ${one.scl}`))) light.reset();
      rebus();
    },
    setAir(air) {
      if (typeof air !== "object" || air === null || !Number.isFinite(air.temp) || !Number.isFinite(air.humidity) || !Number.isFinite(air.lux)) return;
      const next = { temp: Math.max(-40, Math.min(125, air.temp)), humidity: Math.max(0, Math.min(100, air.humidity)), lux: Math.max(0, Math.min(54612, air.lux)) };
      climate.set(next);
      light.set(next);
    },
    setGadgets(next) {
      gadgets.set(next);
      rebus();
    },
    moveDial(move) {
      gadgets.dial(move);
    },
    spoilReads(id, reads, byte, after) {
      gadgets.spoil(id, reads, byte, after);
    },
    missTransfers(id, transfers) {
      gadgets.miss(id, transfers);
    },
    roughWires(id, wires) {
      kit.rough(id, wires);
    },
    setFiles(next) {
      const text = installer(next);
      filesText = text ?? "";
      files = text === null ? null : encoder.encode(text);
    },
    setHubReply(reply) {
      if (!Number.isInteger(reply) || reply < 0 || reply > 599) return;
      hubReply = reply;
      mcu?.writeUint32(hubScratch, hubReply);
    },
    askBoard(ask) {
      if (!Number.isInteger(ask) || ask < 1 || ask > 9) return;
      mcu?.writeUint32(askScratch, ask);
    },
    wire(port, bytes) {
      const lead = leads[port];
      if (lead === undefined || lead.bytes.length + bytes.length > wireRules.most) return;
      for (const byte of bytes) lead.bytes.push(byte);
    },
    setMotion(motion, id) {
      if (id === undefined) {
        everyMotion = motion;
        motions.clear();
      } else motions.set(id, motion);
      for (const one of imus) if (id === undefined || one.id === id) one.device.move(motion);
    },
    setKit(next) {
      kit.set(next);
    },
    setStrips(gpios) {
      for (const gpio of [...strips.keys()]) if (!gpios.includes(gpio)) strips.delete(gpio);
      for (const gpio of gpios) if (!strips.has(gpio) && gpio >= 0 && gpio < gpioCount) strips.set(gpio, { bits: [], riseAt: -1, fallAt: 0 });
    },
    turn() {
      const real = now();
      if (sim === null || paused) return 50;
      if (anchorReal === null) {
        anchorReal = real;
        anchorSim = nanos();
        speedStart = real;
        speedSim = nanos();
        lastReport = real;
      }
      let target = anchorSim + (real - anchorReal) * 1e6;
      const debt = target - nanos();
      if (debt > pace.maxDebtMs * 1e6) {
        anchorSim -= debt - pace.maxDebtMs * 1e6;
        target = anchorSim + (real - anchorReal) * 1e6;
      }
      runUntil(target, real + pace.sliceMs);
      const after = now();
      if (after - speedStart >= pace.speedEveryMs) {
        speed = Math.max(0, Math.min(1, (nanos() - speedSim) / 1e6 / (after - speedStart)));
        speed = Math.round(speed * 100) / 100;
        speedStart = after;
        speedSim = nanos();
      }
      if (after - lastReport >= reportEvery) report(after);
      if (sim === null) return 50;
      return anchorSim + (after - (anchorReal ?? after)) * 1e6 - nanos() > 2e5 ? 0 : pace.idleMs;
    },
    advance(seconds) {
      let left = seconds * 1e9;
      while (left > 0 && sim !== null) {
        const chunk = Math.min(left, reportEvery * 1e6);
        runUntil(nanos() + chunk, null);
        left -= chunk;
        report(nanos() / 1e6);
      }
    },
    time() {
      return nanos() / 1e9;
    },
    state() {
      return current;
    },
  };
}
