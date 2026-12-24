import { catalogue, humidityOf, luxOf, picoPins, stripOf, type Circuit, type Part } from "./model.js";
import { kitSettingOf, kitWiringOf, type KitWiring } from "./kit.js";
import type { KitSetting } from "./kit-types.js";
import { stillAir } from "./pico-protocol.js";
import type { Air, I2cSensor, ImuSetting, PinReport, StripFrame } from "./pico-protocol.js";
import type { Gadget } from "./gadget-devices.js";
import { gadgetRules, gadgetsOf } from "./gadget-parts.js";
import type { RunFrame, Runner } from "./runner.js";

export type Wiring = {
  pico: string | null;
  gpios: { gpio: number; strip: string; alone: boolean }[];
  strips: { gpio: number; part: string }[];
  kit?: KitWiring;
  imu: { part: string; sda: number; scl: number; ad0: boolean } | null;
  sensors: (I2cSensor & { part: string })[];
  air: Air;
  gadgets?: Gadget[];
};

export type PicoPort = {
  pins(): readonly PinReport[];
  setInput(gpio: number, level: 0 | 1 | null): void;
  setAdc(channel: number, volts: number): void;
  setImu(imu: ImuSetting | null): void;
  setStrips(gpios: readonly number[]): void;
  setKit?(kit: KitSetting): void;
  setSensors(sensors: readonly I2cSensor[]): void;
  setAir(air: Air): void;
  setGadgets?(gadgets: readonly Gadget[]): void;
};

export const loopRules = { mostTick: 0.05, adcStep: 0.002, firstAdcGpio: 26, lastAdcGpio: 28, imuNeedsVolts: 2.3, ownPullAmps: 1e-8 } as const;

function netsOf(circuit: Circuit): (strip: string) => string {
  const parent = new Map<string, string>();
  const find = (strip: string): string => {
    let top = strip;
    while (parent.has(top) && parent.get(top) !== top) top = parent.get(top) as string;
    return top;
  };
  for (const wire of circuit.wires) {
    const a = find(stripOf(wire.from));
    const b = find(stripOf(wire.to));
    if (a !== b) parent.set(a, b);
  }
  return find;
}

export function wiringOf(circuit: Circuit): Wiring {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const climate = circuit.parts.find((part) => part.kind === "sht");
  const light = circuit.parts.find((part) => part.kind === "lux");
  const air: Air = { temp: climate?.value ?? stillAir.temp, humidity: climate === undefined ? stillAir.humidity : humidityOf(climate.set ?? 0), lux: light === undefined ? stillAir.lux : luxOf(light.set ?? 0) };
  const wiring: Wiring = { pico: pico?.id ?? null, gpios: [], strips: [], imu: null, sensors: [], air };
  if (pico === undefined) return wiring;
  wiring.gadgets = gadgetsOf(circuit);
  wiring.kit = kitWiringOf(circuit);
  const net = netsOf(circuit);
  const legsOn = new Map<string, number>();
  const netOfLeg = (part: Part, leg: string): string | null => {
    const hole = part.at[catalogue[part.kind].legs.indexOf(leg)];
    return hole === undefined ? null : net(stripOf(hole));
  };
  for (const part of circuit.parts) for (const hole of part.at) legsOn.set(net(stripOf(hole)), (legsOn.get(net(stripOf(hole))) ?? 0) + 1);
  const gpioOn = new Map<string, number>();
  picoPins.forEach((pin, index) => {
    const hole = pico.at[index];
    if (pin.gpio === null || hole === undefined) return;
    const home = net(stripOf(hole));
    wiring.gpios.push({ gpio: pin.gpio, strip: stripOf(hole), alone: (legsOn.get(home) ?? 0) <= 1 });
    if (!gpioOn.has(home)) gpioOn.set(home, pin.gpio);
  });
  const through = new Map<string, string[]>();
  for (const part of circuit.parts) {
    if (part.kind !== "resistor") continue;
    const a = netOfLeg(part, "a");
    const b = netOfLeg(part, "b");
    if (a === null || b === null || a === b) continue;
    through.set(a, [...(through.get(a) ?? []), b]);
    through.set(b, [...(through.get(b) ?? []), a]);
  }
  for (const part of circuit.parts) {
    if (part.kind === "strip") {
      const data = netOfLeg(part, "d");
      if (data === null) continue;
      const direct = gpioOn.get(data);
      const hop = (through.get(data) ?? []).map((other) => gpioOn.get(other)).find((gpio) => gpio !== undefined);
      const gpio = direct ?? hop;
      if (gpio !== undefined) wiring.strips.push({ gpio, part: part.id });
    } else if (part.kind === "imu") {
      const sdaNet = netOfLeg(part, "sda");
      const sclNet = netOfLeg(part, "scl");
      const sda = sdaNet === null ? undefined : gpioOn.get(sdaNet);
      const scl = sclNet === null ? undefined : gpioOn.get(sclNet);
      const high = netOfLeg(part, "ad0");
      if (sda !== undefined && scl !== undefined && sda !== scl) wiring.imu = { part: part.id, sda, scl, ad0: high !== null && high === netOfLeg(part, "vcc") };
    } else if (part.kind === "sht" || part.kind === "lux") {
      const sdaNet = netOfLeg(part, "sda");
      const sclNet = netOfLeg(part, "scl");
      const sda = sdaNet === null ? undefined : gpioOn.get(sdaNet);
      const scl = sclNet === null ? undefined : gpioOn.get(sclNet);
      const addr = part.kind === "lux" ? netOfLeg(part, "addr") : null;
      const high = addr !== null && (addr === netOfLeg(part, "vin") || addr === netOfLeg(part, "3vo"));
      if (sda !== undefined && scl !== undefined && sda !== scl) wiring.sensors.push({ part: part.id, kind: part.kind === "sht" ? "sht40" : "bh1750", sda, scl, high });
    }
  }
  return wiring;
}

export function inputFor(pin: { mode: "in" | "out"; level: number; amps: number }, alone: boolean): 0 | 1 | null {
  if (alone || Math.abs(pin.amps) < loopRules.ownPullAmps) return null;
  return pin.level >= 0.5 ? 1 : 0;
}

export type Cosim = {
  wire(port: PicoPort, wiring: Wiring, frame: RunFrame | null): void;
  before(runner: Runner, port: PicoPort): void;
  after(frame: RunFrame, port: PicoPort, wiring: Wiring): void;
  strips(frames: readonly StripFrame[], wiring: Wiring, runner: Runner): string[];
  forget(): void;
};

export function createCosim(): Cosim {
  const inputs = new Map<number, 0 | 1 | null>();
  const adc = new Map<number, number>();
  let stripsSent: string | null = null;
  let kitSent = JSON.stringify(kitSettingOf(undefined, null));
  let imuSent: string | null = null;
  let sensorsSent: string | null = null;
  let airSent: string | null = null;
  let gadgetsSent: string | null = null;
  let aloneFor: Wiring | null = null;
  let alone = new Map<number, boolean>();
  return {
    wire(port, wiring, frame) {
      const gpios = [...new Set(wiring.strips.map((one) => one.gpio))].sort((a, b) => a - b);
      const stripKey = gpios.join(",");
      if (stripKey !== stripsSent) {
        stripsSent = stripKey;
        port.setStrips(gpios);
      }
      const kit = kitSettingOf(wiring.kit, frame);
      const kitKey = JSON.stringify(kit);
      if (kitKey !== kitSent) {
        kitSent = kitKey;
        port.setKit?.(kit);
      }
      const reading = wiring.imu === null || frame === null ? undefined : frame.parts.find((part) => part.id === wiring.imu?.part);
      const powered = wiring.imu !== null && (reading === undefined || Math.abs(reading.volts) >= loopRules.imuNeedsVolts);
      const setting: ImuSetting | null = wiring.imu !== null && powered ? { sda: wiring.imu.sda, scl: wiring.imu.scl, ad0: wiring.imu.ad0, drift: true } : null;
      const imuKey = JSON.stringify(setting);
      if (imuKey !== imuSent) {
        imuSent = imuKey;
        port.setImu(setting);
      }
      const awake = wiring.sensors.filter((one) => {
        const power = frame === null ? undefined : frame.parts.find((part) => part.id === one.part);
        return power === undefined || Math.abs(power.volts) >= loopRules.imuNeedsVolts;
      });
      const sensors: I2cSensor[] = awake.map((one) => ({ kind: one.kind, sda: one.sda, scl: one.scl, high: one.high === true }));
      const sensorsKey = JSON.stringify(sensors);
      if (sensorsKey !== sensorsSent) {
        sensorsSent = sensorsKey;
        port.setSensors(sensors);
      }
      const airKey = JSON.stringify(wiring.air);
      if (airKey !== airSent) {
        airSent = airKey;
        port.setAir(wiring.air);
      }
      const gadgets = (wiring.gadgets ?? []).filter((one) => {
        const power = frame === null ? undefined : frame.parts.find((part) => part.id === one.id);
        return power === undefined || power.volts >= gadgetRules.wakeVolts;
      });
      const gadgetsKey = JSON.stringify(gadgets);
      if (gadgetsKey !== gadgetsSent) {
        gadgetsSent = gadgetsKey;
        port.setGadgets?.(gadgets);
      }
    },
    before(runner, port) {
      runner.setPins(port.pins());
    },
    after(frame, port, wiring) {
      if (aloneFor !== wiring) {
        alone = new Map(wiring.gpios.map((one) => [one.gpio, one.alone] as const));
        aloneFor = wiring;
      }
      for (const pin of frame.pins) {
        if (pin.mode !== "in") {
          inputs.delete(pin.gpio);
          continue;
        }
        const level = inputFor(pin, alone.get(pin.gpio) ?? true);
        if (!inputs.has(pin.gpio) || inputs.get(pin.gpio) !== level) {
          inputs.set(pin.gpio, level);
          port.setInput(pin.gpio, level);
        }
        if (pin.gpio >= loopRules.firstAdcGpio && pin.gpio <= loopRules.lastAdcGpio) {
          const volts = Math.min(3.3, Math.max(0, pin.volts));
          const before = adc.get(pin.gpio);
          if (before === undefined || Math.abs(before - volts) >= loopRules.adcStep) {
            adc.set(pin.gpio, volts);
            port.setAdc(pin.gpio - loopRules.firstAdcGpio, volts);
          }
        }
      }
    },
    strips(frames, wiring, runner) {
      const changed: string[] = [];
      for (const one of frames) {
        for (const strip of wiring.strips) {
          if (strip.gpio !== one.gpio) continue;
          runner.setStrip(strip.part, one.pixels);
          changed.push(strip.part);
        }
      }
      return changed;
    },
    forget() {
      inputs.clear();
      adc.clear();
      stripsSent = null;
      kitSent = "";
      imuSent = null;
      sensorsSent = null;
      airSent = null;
      gadgetsSent = null;
    },
  };
}

export function tickSeconds(elapsedMs: number): number {
  return Math.min(loopRules.mostTick, Math.max(0, elapsedMs / 1000));
}

export const clockRules = { quietMs: 250, mostCatchUp: 0.2, holdBackAt: 0.08, letGoAt: 0.02 } as const;

export type Clock = {
  heard(picoSeconds: number, nowMs: number): void;
  resumed(nowMs: number): void;
  take(elapsedMs: number, nowMs: number): number;
  takeAll(): number;
  owed(): number;
  following(nowMs: number): boolean;
  known(): boolean;
  forget(): void;
};

export function createClock(): Clock {
  let lastPico: number | null = null;
  let heardAt = 0;
  let owed = 0;
  const following = (nowMs: number): boolean => lastPico !== null && (owed > 0 || nowMs - heardAt <= clockRules.quietMs);
  return {
    heard(picoSeconds, nowMs) {
      if (!Number.isFinite(picoSeconds)) return;
      if (lastPico !== null && picoSeconds >= lastPico) owed += picoSeconds - lastPico;
      lastPico = picoSeconds;
      heardAt = nowMs;
    },
    resumed(nowMs) {
      if (lastPico !== null) heardAt = nowMs;
    },
    take(elapsedMs, nowMs) {
      if (following(nowMs)) {
        const seconds = Math.min(owed, clockRules.mostCatchUp);
        owed -= seconds;
        return seconds;
      }
      lastPico = null;
      owed = 0;
      return tickSeconds(elapsedMs);
    },
    takeAll() {
      const seconds = owed;
      owed = 0;
      return seconds;
    },
    owed: () => owed,
    known: () => lastPico !== null,
    following,
    forget() {
      lastPico = null;
      owed = 0;
      heardAt = 0;
    },
  };
}

export function piecesFor(seconds: number, least = 1): number {
  return Math.max(least, Math.ceil(seconds / loopRules.mostTick - 1e-9));
}

export const stepSizes: readonly number[] = [0.001, 0.01, 0.1];

export function clockWords(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.floor(seconds - minutes * 60)} s`;
}

export function paceWords(speed: number | null): string | null {
  if (speed === null || !Number.isFinite(speed) || speed >= 0.9) return null;
  return `running at ${Math.max(1, Math.round(speed * 100))}%`;
}
