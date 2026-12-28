export type Gadget =
  | { kind: "bme280"; id: string; sda: number; scl: number; low: boolean; temp: number; humidity: number; pressure: number }
  | { kind: "veml7700"; id: string; sda: number; scl: number; lux: number }
  | { kind: "oled"; id: string; sda: number; scl: number; sh1106: boolean }
  | { kind: "dial"; id: string; sda: number; scl: number; address: number };
export type DialPress = "click" | "double" | "hold" | "release";
export type DialMove = { id: string; turn?: number; press?: DialPress };
export type Screen = { id: string; lit: boolean; level: number; bits: Uint8Array };
export type GadgetDevice = { begin(reading: boolean): boolean; write(byte: number): void; read(): number; end?(): void };
export type GadgetSeat = { sda: number; scl: number; address: number; device: GadgetDevice };
export type Gadgets = {
  set(list: readonly Gadget[]): void;
  seats(): GadgetSeat[];
  dial(move: DialMove): void;
  miss(id: string, transfers: number): void;
  spoil(id: string, reads: number, byte: number, after?: number): void;
  screens(): Screen[];
  reset(): void;
};

export const gadgetLimits = { most: 16, id: /^[a-z]{1,4}[1-9][0-9]{0,2}$/, pins: 30 };

export const bmeFacts = {
  address: 0x77,
  addressLow: 0x76,
  chipId: 0x60,
  resetWord: 0xb6,
  skipped20: 0x80000,
  skipped16: 0x8000,
  trim: { t1: 27504, t2: 26435, t3: -1000, p1: 36477, p2: -10685, p3: 3024, p4: 2855, p5: 140, p6: -7, p7: 15500, p8: -14600, p9: 6000, h1: 75, h2: 361, h3: 0, h4: 322, h5: 50, h6: 30 },
} as const;

export const vemlFacts = { address: 0x10, id: 0xc481, shutDown: 0x0001, finest: 0.0042, longest: 800, strongest: 2, wakeNanos: 2.5e6, mostLux: 120000 } as const;
export const vemlGains: readonly number[] = [1, 2, 0.125, 0.25];
export const vemlTimes: Readonly<Record<number, number>> = { 0b1100: 25, 0b1000: 50, 0b0000: 100, 0b0001: 200, 0b0010: 400, 0b0011: 800 };
export const oledFacts = { address: 0x3c, wide: 128, tall: 64, pages: 8, ram: 132, shift: 2 } as const;
export const dialFacts = { first: 0x30, last: 0x37, resetByte: 170, states: { still: 0, click: 1, double: 2, long: 3, release: 4, back: 5, forward: 6 } } as const;

type Trim = typeof bmeFacts.trim;

export function bmeFine(rawT: number, trim: Trim = bmeFacts.trim): number {
  const one = (rawT / 16384 - trim.t1 / 1024) * trim.t2;
  const two = (rawT / 131072 - trim.t1 / 8192) ** 2 * trim.t3;
  return one + two;
}

export function bmeTemp(rawT: number, trim: Trim = bmeFacts.trim): number {
  return bmeFine(rawT, trim) / 5120;
}

export function bmePascals(rawP: number, fine: number, trim: Trim = bmeFacts.trim): number {
  let one = fine / 2 - 64000;
  let two = (one * one * trim.p6) / 32768;
  two += one * trim.p5 * 2;
  two = two / 4 + trim.p4 * 65536;
  one = ((trim.p3 * one * one) / 524288 + trim.p2 * one) / 524288;
  one = (1 + one / 32768) * trim.p1;
  if (one === 0) return 0;
  let pascals = 1048576 - rawP;
  pascals = ((pascals - two / 4096) * 6250) / one;
  one = (trim.p9 * pascals * pascals) / 2147483648;
  two = (pascals * trim.p8) / 32768;
  return pascals + (one + two + trim.p7) / 16;
}

export function bmeHumidity(rawH: number, fine: number, trim: Trim = bmeFacts.trim): number {
  let wet = fine - 76800;
  wet = (rawH - (trim.h4 * 64 + (trim.h5 / 16384) * wet)) * ((trim.h2 / 65536) * (1 + (trim.h6 / 67108864) * wet * (1 + (trim.h3 / 67108864) * wet)));
  wet *= 1 - (trim.h1 * wet) / 524288;
  return Math.max(0, Math.min(100, wet));
}

function seek(low: number, high: number, rising: boolean, wanted: number, read: (raw: number) => number): number {
  let from = low;
  let to = high;
  while (to - from > 1) {
    const middle = Math.floor((from + to) / 2);
    if (read(middle) < wanted === rising) from = middle;
    else to = middle;
  }
  return Math.abs(read(from) - wanted) <= Math.abs(read(to) - wanted) ? from : to;
}

export function bmeRaw(temp: number, hectopascals: number, humidity: number, trim: Trim = bmeFacts.trim): { t: number; p: number; h: number } {
  const t = seek(0, 0xfffff, true, temp, (raw) => bmeTemp(raw, trim));
  const fine = bmeFine(t, trim);
  const p = seek(0, 0xfffff, false, hectopascals * 100, (raw) => bmePascals(raw, fine, trim));
  const h = seek(0, 0xffff, true, humidity, (raw) => bmeHumidity(raw, fine, trim));
  return { t, p, h };
}

export function bmeTrimBytes(trim: Trim = bmeFacts.trim): { low: number[]; h1: number; high: number[] } {
  const word = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff];
  const low = [trim.t1, trim.t2, trim.t3, trim.p1, trim.p2, trim.p3, trim.p4, trim.p5, trim.p6, trim.p7, trim.p8, trim.p9].flatMap(word);
  const high = [...word(trim.h2), trim.h3 & 0xff, (trim.h4 >> 4) & 0xff, (trim.h4 & 0x0f) | ((trim.h5 & 0x0f) << 4), (trim.h5 >> 4) & 0xff, trim.h6 & 0xff];
  return { low, h1: trim.h1 & 0xff, high };
}

type Bme = GadgetDevice & { reset(): void; air(temp: number, humidity: number, pressure: number): void };

function createBme(nanos: () => number): Bme {
  const registers = new Uint8Array(256);
  let pointer = 0;
  let wrote = 0;
  let target = 0;
  let temp = 21;
  let humidity = 45;
  let pressure = 1013;
  let humidityOver = 0;
  let readyAt = Infinity;
  const stamp = (): void => {
    registers.fill(0);
    const trim = bmeTrimBytes();
    registers.set(trim.low, 0x88);
    registers[0xa1] = trim.h1;
    registers.set(trim.high, 0xe1);
    registers[0xd0] = bmeFacts.chipId;
    registers.set([0x80, 0, 0, 0x80, 0, 0, 0x80, 0], 0xf7);
    humidityOver = 0;
    readyAt = Infinity;
  };
  const span = (): number => {
    const control = registers[0xf4] ?? 0;
    const overT = Math.min(5, control >> 5);
    const overP = Math.min(5, (control >> 2) & 7);
    const overH = Math.min(5, humidityOver);
    const times = (over: number): number => (over === 0 ? 0 : 1 << (over - 1));
    return (1.25 + 2.3 * times(overT) + (overP === 0 ? 0 : 2.3 * times(overP) + 0.575) + (overH === 0 ? 0 : 2.3 * times(overH) + 0.575)) * 1e6;
  };
  const latch = (): void => {
    const control = registers[0xf4] ?? 0;
    const raw = bmeRaw(temp, pressure, humidity);
    const t = control >> 5 === 0 ? bmeFacts.skipped20 : raw.t;
    const p = ((control >> 2) & 7) === 0 ? bmeFacts.skipped20 : raw.p;
    const h = humidityOver === 0 ? bmeFacts.skipped16 : raw.h;
    registers.set([(p >> 12) & 0xff, (p >> 4) & 0xff, (p << 4) & 0xf0, (t >> 12) & 0xff, (t >> 4) & 0xff, (t << 4) & 0xf0, (h >> 8) & 0xff, h & 0xff], 0xf7);
  };
  const sync = (): void => {
    const mode = (registers[0xf4] ?? 0) & 3;
    if (mode === 0 || nanos() < readyAt) return;
    latch();
    if (mode === 3) readyAt = nanos();
    else {
      registers[0xf4] = (registers[0xf4] ?? 0) & 0xfc;
      readyAt = Infinity;
    }
  };
  const put = (register: number, value: number): void => {
    if (register === 0xe0) {
      if (value === bmeFacts.resetWord) stamp();
    } else if (register === 0xf2) registers[0xf2] = value & 0x07;
    else if (register === 0xf5) registers[0xf5] = value & 0xfd;
    else if (register === 0xf4) {
      sync();
      registers[0xf4] = value;
      humidityOver = (registers[0xf2] ?? 0) & 7;
      readyAt = (value & 3) === 0 ? Infinity : nanos() + span();
    }
  };
  stamp();
  return {
    reset: stamp,
    air(nextTemp, nextHumidity, nextPressure) {
      temp = nextTemp;
      humidity = nextHumidity;
      pressure = nextPressure;
    },
    begin(reading) {
      sync();
      if (!reading) wrote = 0;
      return true;
    },
    write(byte) {
      if (wrote === 0) pointer = byte;
      else if (wrote % 2 === 1) {
        target = wrote === 1 ? pointer : target;
        put(target, byte);
      } else target = byte;
      wrote += 1;
    },
    read() {
      const at = pointer;
      pointer = (pointer + 1) & 0xff;
      if (at === 0xf3) return (registers[0xf4] ?? 0) % 4 !== 0 && nanos() < readyAt && readyAt !== Infinity ? 0x08 : 0;
      return registers[at] ?? 0;
    },
  };
}

export function vemlCorrected(lux: number): number {
  return (((6.0135e-13 * lux - 9.3924e-9) * lux + 8.1488e-5) * lux + 1.0023) * lux;
}

export function vemlSeen(lux: number): number {
  let from = 0;
  let to = Math.max(1, lux);
  for (let round = 0; round < 60; round += 1) {
    const middle = (from + to) / 2;
    if (vemlCorrected(middle) < lux) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

export function vemlStep(config: number): number {
  const gain = vemlGains[(config >> 11) & 3] ?? 1;
  const time = vemlTimes[(config >> 6) & 15] ?? 100;
  return vemlFacts.finest * (vemlFacts.longest / time) * (vemlFacts.strongest / gain);
}

export function vemlCounts(lux: number, config: number): number {
  return Math.max(0, Math.min(65535, Math.round(vemlSeen(lux) / vemlStep(config))));
}

type Veml = GadgetDevice & { reset(): void; light(lux: number): void };

function createVeml(nanos: () => number): Veml {
  const words = new Uint16Array(4);
  let lux = 150;
  let command = 0;
  let got: number[] = [];
  let first = true;
  let out: number[] = [];
  let at = 0;
  let counts = 0;
  let readyAt = Infinity;
  let flags = 0;
  const stamp = (): void => {
    words.fill(0);
    words[0] = vemlFacts.shutDown;
    counts = 0;
    readyAt = Infinity;
    flags = 0;
    command = 0;
  };
  const measure = (): void => {
    const config = words[0] ?? 0;
    if ((config & 1) === 1 || nanos() < readyAt) return;
    counts = vemlCounts(lux, config);
    readyAt = nanos() + (vemlTimes[(config >> 6) & 15] ?? 100) * 1e6;
    if ((config & 2) !== 0) {
      if (counts > (words[1] ?? 0)) flags |= 0x4000;
      if (counts < (words[2] ?? 0)) flags |= 0x8000;
    }
  };
  stamp();
  return {
    reset: stamp,
    light(next) {
      lux = next;
    },
    begin(reading) {
      if (reading) {
        measure();
        const value = command <= 3 ? (words[command] ?? 0) : command === 4 || command === 5 ? counts : command === 6 ? flags : command === 7 ? vemlFacts.id : 0;
        if (command === 6) flags = 0;
        out = [value & 0xff, value >> 8];
        at = 0;
      } else {
        first = true;
        got = [];
      }
      return true;
    },
    write(byte) {
      if (first) {
        command = byte;
        first = false;
        return;
      }
      got.push(byte);
      if (got.length !== 2 || command > 3) return;
      const value = (got[0] ?? 0) | ((got[1] ?? 0) << 8);
      if (command === 0) {
        const before = words[0] ?? 0;
        if (value !== before) readyAt = (value & 1) === 1 ? Infinity : nanos() + vemlFacts.wakeNanos + (vemlTimes[(value >> 6) & 15] ?? 100) * 1e6;
      }
      words[command] = value;
    },
    read() {
      const value = out[at] ?? 0xff;
      at += 1;
      return value;
    },
  };
}

const ssdArgs: Readonly<Record<number, number>> = { 0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0x81: 1, 0x8d: 1, 0xa3: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1 };
const shArgs: Readonly<Record<number, number>> = { 0x81: 1, 0xa8: 1, 0xad: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1 };

type Oled = GadgetDevice & { reset(): void; chip(sh1106: boolean): void; version(): number; picture(): { lit: boolean; level: number; bits: Uint8Array } };

function createOled(): Oled {
  const ram = new Uint8Array(oledFacts.ram * oledFacts.pages);
  let sh1106 = false;
  let changes = 0;
  let stage: "control" | "commands" | "data" | "command" | "byte" = "control";
  let pending = -1;
  let args: number[] = [];
  let column = 0;
  let page = 0;
  let mode = 2;
  let columnFrom = 0;
  let columnTo = 127;
  let pageFrom = 0;
  let pageTo = 7;
  let startLine = 0;
  let offset = 0;
  let remap = false;
  let backwards = false;
  let on = false;
  let pump = false;
  let invert = false;
  let allOn = false;
  let contrast = 0x7f;
  const stamp = (): void => {
    ram.fill(0);
    stage = "control";
    pending = -1;
    args = [];
    column = 0;
    page = 0;
    mode = 2;
    columnFrom = 0;
    columnTo = 127;
    pageFrom = 0;
    pageTo = 7;
    startLine = 0;
    offset = 0;
    remap = false;
    backwards = false;
    on = false;
    pump = false;
    invert = false;
    allOn = false;
    contrast = 0x7f;
    changes += 1;
  };
  const finish = (code: number, given: readonly number[]): void => {
    const one = given[0] ?? 0;
    if (code === 0x81) contrast = one;
    else if (code === 0xd3) offset = one & 63;
    else if (code === 0x8d) pump = (one & 0x04) !== 0;
    else if (code === 0x20) mode = one & 3;
    else if (code === 0x21) {
      columnFrom = one & 127;
      columnTo = (given[1] ?? 127) & 127;
      column = columnFrom;
    } else if (code === 0x22) {
      pageFrom = one & 7;
      pageTo = (given[1] ?? 7) & 7;
      page = pageFrom;
    }
    changes += 1;
  };
  const command = (byte: number): void => {
    if (pending >= 0) {
      args.push(byte);
      if (args.length >= ((sh1106 ? shArgs : ssdArgs)[pending] ?? 0)) {
        finish(pending, args);
        pending = -1;
        args = [];
      }
      return;
    }
    if (((sh1106 ? shArgs : ssdArgs)[byte] ?? 0) > 0) {
      pending = byte;
      args = [];
      return;
    }
    if (byte <= 0x0f) column = (column & 0xf0) | byte;
    else if (byte <= 0x1f) column = (column & 0x0f) | ((byte & 0x0f) << 4);
    else if (byte >= 0x40 && byte <= 0x7f) startLine = byte & 63;
    else if (byte === 0xa0 || byte === 0xa1) remap = byte === 0xa1;
    else if (byte === 0xa4 || byte === 0xa5) allOn = byte === 0xa5;
    else if (byte === 0xa6 || byte === 0xa7) invert = byte === 0xa7;
    else if (byte === 0xae || byte === 0xaf) on = byte === 0xaf;
    else if (byte >= 0xb0 && byte <= (sh1106 ? 0xbf : 0xb7)) page = byte & 7;
    else if (byte >= 0xc0 && byte <= 0xcf) backwards = (byte & 0x08) !== 0;
    else return;
    changes += 1;
  };
  const data = (byte: number): void => {
    if (column < oledFacts.ram) {
      const index = page * oledFacts.ram + column;
      if (ram[index] !== byte) {
        ram[index] = byte;
        changes += 1;
      }
    }
    if (sh1106) {
      if (column < oledFacts.ram) column += 1;
      return;
    }
    if (mode === 1) {
      page = page >= pageTo ? pageFrom : page + 1;
      if (page === pageFrom) column = column >= columnTo ? columnFrom : column + 1;
    } else if (mode === 0) {
      column = column >= columnTo ? columnFrom : column + 1;
      if (column === columnFrom) page = page >= pageTo ? pageFrom : page + 1;
    } else column = column >= 127 ? 0 : column + 1;
  };
  stamp();
  return {
    reset: stamp,
    chip(next) {
      if (next === sh1106) return;
      sh1106 = next;
      stamp();
    },
    version: () => changes,
    picture() {
      const bits = new Uint8Array((oledFacts.wide * oledFacts.tall) / 8);
      const lit = on && (sh1106 || pump);
      if (lit) {
        for (let y = 0; y < oledFacts.tall; y += 1) {
          const line = ((backwards ? y : oledFacts.tall - 1 - y) + startLine + offset) & 63;
          for (let x = 0; x < oledFacts.wide; x += 1) {
            const across = (remap ? x : oledFacts.wide - 1 - x) + (sh1106 ? oledFacts.shift : 0);
            const stored = ((ram[(line >> 3) * oledFacts.ram + across] ?? 0) >> (line & 7)) & 1;
            if ((allOn ? 1 : stored) !== (invert ? 1 : 0)) bits[(y * oledFacts.wide + x) >> 3] = (bits[(y * oledFacts.wide + x) >> 3] ?? 0) | (0x80 >> (x & 7));
          }
        }
      }
      return { lit, level: contrast / 255, bits };
    },
    begin(reading) {
      if (!reading) stage = "control";
      return true;
    },
    write(byte) {
      if (stage === "control") {
        const single = (byte & 0x80) !== 0;
        const isData = (byte & 0x40) !== 0;
        stage = single ? (isData ? "byte" : "command") : isData ? "data" : "commands";
      } else if (stage === "commands") command(byte);
      else if (stage === "data") data(byte);
      else if (stage === "command") {
        command(byte);
        stage = "control";
      } else {
        data(byte);
        stage = "control";
      }
    },
    read: () => (on ? 0x00 : 0x40),
  };
}

type Dial = GadgetDevice & { reset(): void; move(move: DialMove): void };

function createDial(): Dial {
  let count = 0;
  let state = 0;
  let held = false;
  let got: number[] | null = null;
  let out: number[] = [];
  let at = 0;
  const close = (): void => {
    if (got !== null && got.length === 1 && got[0] === dialFacts.resetByte) count = 0;
    got = null;
  };
  return {
    reset() {
      count = 0;
      state = 0;
      held = false;
      got = null;
    },
    move(move) {
      const turn = typeof move.turn === "number" && Number.isFinite(move.turn) ? Math.max(-64, Math.min(64, Math.trunc(move.turn))) : 0;
      if (turn !== 0) {
        count = (count + turn) | 0;
        state = turn > 0 ? dialFacts.states.forward : dialFacts.states.back;
      }
      if (move.press === "click") state = dialFacts.states.click;
      else if (move.press === "double") state = dialFacts.states.double;
      else if (move.press === "hold") held = true;
      else if (move.press === "release" && held) {
        held = false;
        state = dialFacts.states.release;
      }
    },
    begin(reading) {
      close();
      if (reading) {
        out = [count & 0xff, (count >> 8) & 0xff, (count >> 16) & 0xff, (count >> 24) & 0xff, held ? dialFacts.states.long : state];
        at = 0;
        state = 0;
      } else got = [];
      return true;
    },
    write(byte) {
      got?.push(byte);
    },
    read() {
      const value = out[at] ?? 0xff;
      at += 1;
      return value;
    },
    end: close,
  };
}

type Kept = { gadget: Gadget; device: Bme | Veml | Oled | Dial; sent: number; missing: number; spoilt: { reads: number; byte: number; good: number } };

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

function between(value: unknown, least: number, most: number, otherwise: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(least, Math.min(most, value)) : otherwise;
}

export function readGadget(raw: unknown): Gadget | null {
  if (typeof raw !== "object" || raw === null) return null;
  const one = raw as Record<string, unknown>;
  const { id, sda, scl } = one;
  if (typeof id !== "string" || !gadgetLimits.id.test(id) || !whole(sda, 0, gadgetLimits.pins - 1) || !whole(scl, 0, gadgetLimits.pins - 1) || sda === scl) return null;
  if (one.kind === "bme280") return { kind: "bme280", id, sda, scl, low: one.low === true, temp: between(one.temp, -40, 85, 21), humidity: between(one.humidity, 0, 100, 45), pressure: between(one.pressure, 300, 1100, 1013) };
  if (one.kind === "veml7700") return { kind: "veml7700", id, sda, scl, lux: between(one.lux, 0, vemlFacts.mostLux, 150) };
  if (one.kind === "oled") return { kind: "oled", id, sda, scl, sh1106: one.sh1106 === true };
  if (one.kind === "dial" && whole(one.address, dialFacts.first, dialFacts.last)) return { kind: "dial", id, sda, scl, address: one.address };
  return null;
}

export function addressOf(gadget: Gadget): number {
  if (gadget.kind === "bme280") return gadget.low ? bmeFacts.addressLow : bmeFacts.address;
  if (gadget.kind === "veml7700") return vemlFacts.address;
  if (gadget.kind === "oled") return oledFacts.address;
  return gadget.address;
}

export function createGadgets(nanos: () => number): Gadgets {
  let kept: Kept[] = [];
  const tell = (one: Kept): void => {
    const gadget = one.gadget;
    if (gadget.kind === "bme280") (one.device as Bme).air(gadget.temp, gadget.humidity, gadget.pressure);
    else if (gadget.kind === "veml7700") (one.device as Veml).light(gadget.lux);
    else if (gadget.kind === "oled") (one.device as Oled).chip(gadget.sh1106);
  };
  const answering = (one: Kept): GadgetDevice => {
    let good = Infinity;
    return {
      begin(reading) {
        if (one.missing > 0) {
          one.missing -= 1;
          if (reading) one.device.begin(true);
          return false;
        }
        good = reading && one.spoilt.reads > 0 ? one.spoilt.good : Infinity;
        if (reading && one.spoilt.reads > 0) one.spoilt.reads -= 1;
        return one.device.begin(reading);
      },
      write: (byte) => one.device.write(byte),
      read() {
        const byte = one.device.read();
        good -= 1;
        return good < 0 ? one.spoilt.byte : byte;
      },
      end: () => one.device.end?.(),
    };
  };
  return {
    set(list) {
      const next: Kept[] = [];
      for (const raw of Array.isArray(list) ? list.slice(0, gadgetLimits.most) : []) {
        const gadget = readGadget(raw);
        if (gadget === null || next.some((one) => one.gadget.id === gadget.id)) continue;
        const before = kept.find((one) => one.gadget.id === gadget.id && one.gadget.kind === gadget.kind && one.gadget.sda === gadget.sda && one.gadget.scl === gadget.scl);
        const device = before?.device ?? (gadget.kind === "bme280" ? createBme(nanos) : gadget.kind === "veml7700" ? createVeml(nanos) : gadget.kind === "oled" ? createOled() : createDial());
        const one: Kept = { gadget, device, sent: before?.sent ?? -1, missing: before?.missing ?? 0, spoilt: before?.spoilt ?? { reads: 0, byte: 0, good: 0 } };
        tell(one);
        next.push(one);
      }
      kept = next;
    },
    seats: () => kept.map((one) => ({ sda: one.gadget.sda, scl: one.gadget.scl, address: addressOf(one.gadget), device: answering(one) })),
    miss(id, transfers) {
      if (!whole(transfers, 0, 1_000_000)) return;
      for (const one of kept) if (one.gadget.id === id) one.missing = transfers;
    },
    spoil(id, reads, byte, after = 0) {
      if (!whole(reads, 0, 1_000_000) || !whole(byte, 0, 255) || !whole(after, 0, 255)) return;
      for (const one of kept) if (one.gadget.id === id) one.spoilt = { reads, byte, good: after };
    },
    dial(move) {
      if (typeof move !== "object" || move === null || typeof move.id !== "string") return;
      for (const one of kept) if (one.gadget.kind === "dial" && one.gadget.id === move.id) (one.device as Dial).move(move);
    },
    screens() {
      const changed: Screen[] = [];
      for (const one of kept) {
        if (one.gadget.kind !== "oled") continue;
        const screen = one.device as Oled;
        if (screen.version() === one.sent) continue;
        one.sent = screen.version();
        changed.push({ id: one.gadget.id, ...screen.picture() });
      }
      return changed;
    },
    reset() {
      for (const one of kept) {
        one.device.reset();
        one.missing = 0;
        one.spoilt.reads = 0;
      }
    },
  };
}

export function screenPath(bits: Uint8Array): string {
  let path = "";
  for (let y = 0; y < oledFacts.tall; y += 1) {
    let from = -1;
    for (let x = 0; x <= oledFacts.wide; x += 1) {
      const lit = x < oledFacts.wide && (((bits[(y * oledFacts.wide + x) >> 3] ?? 0) >> (7 - (x & 7))) & 1) === 1;
      if (lit && from < 0) from = x;
      else if (!lit && from >= 0) {
        path += `M${from} ${y}h${x - from}v1h${from - x}z`;
        from = -1;
      }
    }
  }
  return path;
}

export function screenRows(bits: Uint8Array): string[] {
  const rows: string[] = [];
  for (let y = 0; y < oledFacts.tall; y += 1) {
    let row = "";
    for (let x = 0; x < oledFacts.wide; x += 1) row += (((bits[(y * oledFacts.wide + x) >> 3] ?? 0) >> (7 - (x & 7))) & 1) === 1 ? "#" : ".";
    rows.push(row);
  }
  return rows;
}
