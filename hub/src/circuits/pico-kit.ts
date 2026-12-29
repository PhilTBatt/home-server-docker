import { emptyKit, kitMost, lcdFacts, servoFacts, sonarFacts } from "./kit-types.js";
import type { KeypadSetting, KitReport, KitSetting, LcdReport, LcdSetting, RoughWires, ServoSetting, SonarSetting } from "./kit-types.js";

export type KitPin = "high" | "low" | "up" | "down" | "float";
export type KitHost = {
  nanos(): number;
  pin(gpio: number): KitPin;
  refresh(gpio: number): void;
  after(nanos: number, run: () => void): () => void;
};
export type Kit = {
  set(setting: KitSetting): void;
  rough(id: string, wires: RoughWires | null): void;
  reset(): void;
  input(gpio: number): 0 | 1 | null;
  edge(gpio: number): void;
  report(): KitReport;
};

export function lcdChar(code: number): string {
  if (code < 16) return String.fromCharCode(lcdFacts.customFrom + (code & 7));
  if (code === 0x5c) return "¥";
  if (code === 0x7e) return "→";
  if (code === 0x7f) return "←";
  if (code === 0xdf) return "°";
  if (code === 0xff) return "█";
  if (code >= 0x20 && code <= 0x7d) return String.fromCharCode(code);
  return " ";
}

export type Lcd = { pulse(rs: boolean, data: number, at: number): void; report(id: string): LcdReport };

export function createLcd(): Lcd {
  const ddram = new Uint8Array(lcdFacts.memory * 2).fill(0x20);
  const cgram = new Uint8Array(64);
  let eight = true;
  let half: number | null = null;
  let lines: 1 | 2 = 1;
  let address = 0;
  let custom = false;
  let forwards = true;
  let follows = false;
  let shift = 0;
  let on = false;
  let line = false;
  let blink = false;
  let busyUntil = 0;
  let missed = 0;
  const place = (): number => ((address & 0x40) !== 0 ? lcdFacts.memory : 0) + Math.min(lcdFacts.memory - 1, address & 0x3f);
  const move = (by: number): void => {
    if (custom) {
      address = (address + by) & 0x3f;
      return;
    }
    const next = (place() + by + lcdFacts.memory * 2) % (lcdFacts.memory * 2);
    address = next >= lcdFacts.memory ? 0x40 + next - lcdFacts.memory : next;
  };
  const run = (rs: boolean, byte: number, at: number): void => {
    if (at < busyUntil) {
      missed += 1;
      return;
    }
    busyUntil = at + lcdFacts.busyNanos;
    if (rs) {
      if (custom) cgram[address & 0x3f] = byte & 0x1f;
      else ddram[place()] = byte;
      move(forwards ? 1 : -1);
      if (follows && !custom) shift = (shift + (forwards ? 1 : -1) + lcdFacts.memory) % lcdFacts.memory;
    } else if ((byte & 0x80) !== 0) {
      address = byte & 0x7f;
      custom = false;
    } else if ((byte & 0x40) !== 0) {
      address = byte & 0x3f;
      custom = true;
    } else if ((byte & 0x20) !== 0) {
      eight = (byte & 0x10) !== 0;
      lines = (byte & 0x08) !== 0 ? 2 : 1;
      half = null;
    } else if ((byte & 0x10) !== 0) {
      const right = (byte & 0x04) !== 0;
      if ((byte & 0x08) !== 0) shift = (shift + (right ? -1 : 1) + lcdFacts.memory) % lcdFacts.memory;
      else move(right ? 1 : -1);
    } else if ((byte & 0x08) !== 0) {
      on = (byte & 0x04) !== 0;
      line = (byte & 0x02) !== 0;
      blink = (byte & 0x01) !== 0;
    } else if ((byte & 0x04) !== 0) {
      forwards = (byte & 0x02) !== 0;
      follows = (byte & 0x01) !== 0;
    } else if ((byte & 0x02) !== 0) {
      address = 0;
      custom = false;
      shift = 0;
      busyUntil = at + lcdFacts.slowNanos;
    } else if ((byte & 0x01) !== 0) {
      ddram.fill(0x20);
      address = 0;
      custom = false;
      shift = 0;
      forwards = true;
      busyUntil = at + lcdFacts.slowNanos;
    }
  };
  return {
    pulse(rs, data, at) {
      if (eight) {
        run(rs, data & 0xff, at);
        return;
      }
      const nibble = (data >> 4) & 0x0f;
      if (half === null) half = nibble;
      else {
        const byte = (half << 4) | nibble;
        half = null;
        run(rs, byte, at);
      }
    },
    report(id) {
      const rows: [string, string] = ["", ""];
      for (let row = 0; row < lcdFacts.rows; row += 1) {
        let text = "";
        for (let column = 0; column < lcdFacts.columns; column += 1) text += on && row < lines ? lcdChar(ddram[row * lcdFacts.memory + ((column + shift) % lcdFacts.memory)] ?? 0x20) : " ";
        rows[row] = text;
      }
      const at = place();
      const column = ((at % lcdFacts.memory) - shift + lcdFacts.memory) % lcdFacts.memory;
      const row = at >= lcdFacts.memory ? 1 : 0;
      const shown = on && !custom && (line || blink) && column < lcdFacts.columns && row < lines;
      return { id, rows, on, lines, cursor: shown ? { row, column, blink, line } : null, glyphs: Array.from(cgram), missed };
    },
  };
}

type Sonar = { setting: SonarSetting; roseAt: number; flying: boolean; high: boolean; pings: number; short: number; cancel: (() => void) | null };
type Servo = { setting: ServoSetting; roseAt: number; pulse: number | null; period: number | null };
type Screen = { setting: LcdSetting; lcd: Lcd; high: boolean };

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 30;
}

function pinOrNull(value: unknown): number | null {
  return whole(value) ? value : null;
}

function named(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 8) : "";
}

export function cleanKit(raw: unknown): KitSetting {
  if (typeof raw !== "object" || raw === null) return emptyKit;
  const given = raw as { keypads?: unknown; lcds?: unknown; sonars?: unknown; servos?: unknown };
  const list = (value: unknown, most: number): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((one) => typeof one === "object" && one !== null).slice(0, most) : []);
  const keypads: KeypadSetting[] = list(given.keypads, kitMost.keypads).map((one) => ({
    id: named(one.id),
    lines: Array.from({ length: 8 }, (_, index) => pinOrNull(Array.isArray(one.lines) ? one.lines[index] : null)),
    down: Array.isArray(one.down) ? one.down.filter((key): key is number => Number.isInteger(key) && key >= 0 && key < 16).slice(0, 16) : [],
  }));
  const lcds: LcdSetting[] = list(given.lcds, kitMost.lcds).map((one) => ({
    id: named(one.id),
    rs: pinOrNull(one.rs),
    rw: pinOrNull(one.rw),
    e: pinOrNull(one.e),
    data: Array.from({ length: 8 }, (_, index) => pinOrNull(Array.isArray(one.data) ? one.data[index] : null)),
    writes: one.writes === true,
  }));
  const sonars: SonarSetting[] = list(given.sonars, kitMost.sonars)
    .filter((one) => whole(one.trig) && whole(one.echo) && one.trig !== one.echo)
    .map((one) => ({ id: named(one.id), trig: one.trig as number, echo: one.echo as number, micros: typeof one.micros === "number" && Number.isFinite(one.micros) && one.micros > 0 ? Math.min(sonarFacts.lostMicros, one.micros) : null }));
  const servos: ServoSetting[] = list(given.servos, kitMost.servos)
    .filter((one) => whole(one.gpio))
    .map((one) => ({ id: named(one.id), gpio: one.gpio as number }));
  return { keypads, lcds, sonars, servos };
}

export function createKit(host: KitHost): Kit {
  let keypads: KeypadSetting[] = [];
  let screens: Screen[] = [];
  let sonars: Sonar[] = [];
  let servos: Servo[] = [];
  const roughs = new Map<string, RoughWires>();
  const dips = new Map<string, number>();
  const driven = new Map<string, boolean>();

  const padGroup = (pad: KeypadSetting, from: number): number[] => {
    const seen = [from];
    for (let at = 0; at < seen.length; at += 1) {
      const line = seen[at] as number;
      for (const key of pad.down) {
        const row = key >> 2;
        const column = 4 + (key & 3);
        const other = line === row ? column : line === column ? row : -1;
        if (other >= 0 && !seen.includes(other)) seen.push(other);
      }
    }
    return seen;
  };

  const padInput = (pad: KeypadSetting, gpio: number): 0 | 1 | null => {
    const line = pad.lines.indexOf(gpio);
    if (line < 0) return null;
    const group = padGroup(pad, line);
    const wires = roughs.get(pad.id);
    if (group.length < 2 && wires === undefined) return null;
    let low = false;
    let high = false;
    let up = false;
    let down = false;
    for (const one of group) {
      const pin = pad.lines[one];
      if (pin === null || pin === undefined) continue;
      const state = host.pin(pin);
      if (state === "low") low = true;
      else if (state === "high") high = true;
      else if (state === "up") up = true;
      else if (state === "down") down = true;
    }
    if (low) return 0;
    if (high) return 1;
    if (wires !== undefined && group.some((one) => wires.low.includes(one) || (dips.get(`${pad.id} ${one}`) ?? 0) > host.nanos())) return 0;
    if (up) return 1;
    if (down) return 0;
    return null;
  };

  const land = (sonar: Sonar): void => {
    sonar.high = false;
    sonar.flying = false;
    sonar.cancel = null;
    host.refresh(sonar.setting.echo);
  };

  const fly = (sonar: Sonar): void => {
    sonar.high = true;
    sonar.pings += 1;
    host.refresh(sonar.setting.echo);
    sonar.cancel = host.after((sonar.setting.micros ?? sonarFacts.lostMicros) * 1000, () => land(sonar));
  };

  const refreshPads = (pads: readonly KeypadSetting[]): void => {
    for (const pad of pads) for (const pin of pad.lines) if (pin !== null) host.refresh(pin);
  };

  const dip = (pad: KeypadSetting, lines: readonly number[], nanos: number): void => {
    if (nanos <= 0) return;
    for (const line of lines) dips.set(`${pad.id} ${line}`, host.nanos() + nanos);
    host.after(nanos, () => refreshPads([pad]));
  };

  const shake = (pad: KeypadSetting, line: number, state: KitPin): void => {
    const wires = roughs.get(pad.id);
    if (wires === undefined) return;
    const key = `${pad.id} ${line}`;
    const was = driven.get(key) === true;
    driven.set(key, state === "low");
    if (state === "low" && !was) dip(pad, [line - 1, line + 1].filter((one) => one >= 0 && one < pad.lines.length), wires.crossNanos);
    else if (state !== "low" && state !== "high" && was) dip(pad, padGroup(pad, line), wires.riseNanos);
  };

  return {
    rough(id, wires) {
      if (wires === null) roughs.delete(id);
      else roughs.set(id, wires);
      refreshPads(keypads);
    },
    set(raw) {
      const next = cleanKit(raw);
      const oldPads = keypads;
      keypads = next.keypads;
      screens = next.lcds.map((setting) => {
        const kept = screens.find((one) => one.setting.id === setting.id);
        return { setting, lcd: kept?.lcd ?? createLcd(), high: setting.e !== null && host.pin(setting.e) === "high" };
      });
      const flown = sonars;
      sonars = next.sonars.map((setting) => {
        const kept = flown.find((one) => one.setting.id === setting.id && one.setting.trig === setting.trig && one.setting.echo === setting.echo);
        if (kept !== undefined) {
          kept.setting = setting;
          return kept;
        }
        return { setting, roseAt: -1, flying: false, high: false, pings: 0, short: 0, cancel: null };
      });
      for (const old of flown) {
        if (sonars.includes(old)) continue;
        old.cancel?.();
        old.high = false;
        host.refresh(old.setting.echo);
      }
      servos = next.servos.map((setting) => servos.find((one) => one.setting.id === setting.id && one.setting.gpio === setting.gpio) ?? { setting, roseAt: -1, pulse: null, period: null });
      refreshPads(oldPads);
      refreshPads(keypads);
      for (const sonar of sonars) host.refresh(sonar.setting.echo);
    },
    reset() {
      dips.clear();
      driven.clear();
      for (const sonar of sonars) {
        sonar.cancel = null;
        sonar.high = false;
        sonar.flying = false;
        sonar.roseAt = -1;
        sonar.pings = 0;
        sonar.short = 0;
      }
      for (const servo of servos) {
        servo.roseAt = -1;
        servo.pulse = null;
        servo.period = null;
      }
      screens = screens.map((one) => ({ setting: one.setting, lcd: createLcd(), high: false }));
    },
    input(gpio) {
      for (const sonar of sonars) if (sonar.setting.echo === gpio) return sonar.high ? 1 : 0;
      for (const pad of keypads) {
        const level = padInput(pad, gpio);
        if (level !== null) return level;
      }
      return null;
    },
    edge(gpio) {
      const state = host.pin(gpio);
      const at = host.nanos();
      for (const pad of keypads) {
        if (!pad.lines.includes(gpio)) continue;
        shake(pad, pad.lines.indexOf(gpio), state);
        for (const pin of pad.lines) if (pin !== null && pin !== gpio) host.refresh(pin);
      }
      for (const screen of screens) {
        const setting = screen.setting;
        if (setting.e !== gpio) continue;
        const high = state === "high";
        if (screen.high && !high) {
          const reading = setting.rw === null ? !setting.writes : host.pin(setting.rw) !== "low";
          if (!reading) {
            let data = 0;
            for (let bit = 0; bit < 8; bit += 1) {
              const pin = setting.data[bit];
              if (pin !== null && pin !== undefined && host.pin(pin) === "high") data |= 1 << bit;
            }
            screen.lcd.pulse(setting.rs !== null && host.pin(setting.rs) === "high", data, at);
          }
        }
        screen.high = high;
      }
      for (const sonar of sonars) {
        if (sonar.setting.trig !== gpio) continue;
        if (state === "high") sonar.roseAt = at;
        else if (sonar.roseAt >= 0) {
          const held = at - sonar.roseAt;
          sonar.roseAt = -1;
          if (held < sonarFacts.triggerNanos) sonar.short += 1;
          else if (!sonar.flying) {
            sonar.flying = true;
            sonar.cancel = host.after(sonarFacts.startNanos, () => fly(sonar));
          }
        }
      }
      for (const servo of servos) {
        if (servo.setting.gpio !== gpio) continue;
        if (state === "high") {
          if (servo.roseAt >= 0) servo.period = (at - servo.roseAt) / 1000;
          servo.roseAt = at;
        } else if (state === "low" && servo.roseAt >= 0) servo.pulse = (at - servo.roseAt) / 1000;
      }
    },
    report() {
      const at = host.nanos();
      return {
        lcds: screens.map((one) => one.lcd.report(one.setting.id)),
        servos: servos.map((one) => {
          const live = one.roseAt >= 0 && at - one.roseAt <= servoFacts.quietNanos;
          return { id: one.setting.id, pulse: live && one.pulse !== null ? Math.round(one.pulse) : null, period: live && one.period !== null ? Math.round(one.period) : null };
        }),
        sonars: sonars.map((one) => ({ id: one.setting.id, pings: one.pings, short: one.short })),
      };
    },
  };
}
