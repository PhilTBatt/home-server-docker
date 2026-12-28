import { catalogue, picoPins, stripOf } from "./model.js";
import type { Circuit, Kind, Part } from "./model.js";
import { emptyKit, keypadKeys, kitMost, lcdFacts, servoFacts, sonarFacts } from "./kit-types.js";
import type { KitReport, KitSetting, KitShow, LcdReport } from "./kit-types.js";
import type { Fault, PartReading, RunFrame } from "./runner.js";
import { ampsWords, voltsWords } from "./units.js";
import { trimmed } from "./words.js";

export const kitKinds: readonly Kind[] = ["joystick", "keypad", "lcd", "servo", "sonar"];
export const kitRules = { lcdWakeVolts: 2.7, lcdNeedsVolts: 4.5, lcdClearVolts: 3.8, lcdFaintVolts: 3, lowVolts: 0.8, litAmps: 0.005, sonarNeedsVolts: 4.5, pinSeesVolts: 2, pinMostVolts: 3.8, stickMostVolts: 3.6, someVolts: 0.5, firstAdcGpio: 26, lastAdcGpio: 28, restAngle: 90 } as const;

export function isKit(kind: string): boolean {
  return (kitKinds as readonly string[]).includes(kind);
}

export type EchoPath = { gpio: number; share: number; direct: boolean; top: string | null; bottom: string[] };
export type KitWiring = {
  pico: string | null;
  sticks: { part: string; x: number | null; y: number | null; sw: number | null }[];
  keypads: { part: string; lines: (number | null)[] }[];
  lcds: { part: string; rs: number | null; rw: number | null; e: number | null; data: (number | null)[] }[];
  servos: { part: string; gpio: number | null }[];
  sonars: { part: string; trig: number | null; echo: EchoPath | null; cm: number }[];
};

export const noKitWiring: KitWiring = { pico: null, sticks: [], keypads: [], lcds: [], servos: [], sonars: [] };

export function kitWiringOf(circuit: Circuit): KitWiring {
  if (!circuit.parts.some((part) => isKit(part.kind))) return noKitWiring;
  const parent = new Map<string, string>();
  const net = (strip: string): string => {
    let top = strip;
    while (parent.has(top) && parent.get(top) !== top) top = parent.get(top) as string;
    return top;
  };
  for (const wire of circuit.wires) {
    const a = net(stripOf(wire.from));
    const b = net(stripOf(wire.to));
    if (a !== b) parent.set(a, b);
  }
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const gpioOn = new Map<string, number>();
  const grounds = new Set<string>();
  if (pico !== undefined) {
    picoPins.forEach((pin, index) => {
      const hole = pico.at[index];
      if (hole === undefined) return;
      const home = net(stripOf(hole));
      if (pin.role === "gnd") grounds.add(home);
      else if (pin.gpio !== null && !gpioOn.has(home)) gpioOn.set(home, pin.gpio);
    });
  }
  const resistors: { id: string; a: string; b: string; ohms: number }[] = [];
  for (const part of circuit.parts) {
    if (part.kind !== "resistor") continue;
    const a = net(stripOf(part.at[0] as string));
    const b = net(stripOf(part.at[1] as string));
    if (a !== b) resistors.push({ id: part.id, a, b, ohms: part.value ?? 0 });
  }
  const netOf = (part: Part, leg: string): string => net(stripOf(part.at[catalogue[part.kind].legs.indexOf(leg)] as string));
  const pinOf = (part: Part, leg: string): number | null => {
    const home = netOf(part, leg);
    const direct = gpioOn.get(home);
    if (direct !== undefined) return direct;
    for (const one of resistors) {
      const far = one.a === home ? one.b : one.b === home ? one.a : null;
      const hop = far === null ? undefined : gpioOn.get(far);
      if (hop !== undefined) return hop;
    }
    return null;
  };
  const wiring: KitWiring = { pico: pico?.id ?? null, sticks: [], keypads: [], lcds: [], servos: [], sonars: [] };
  for (const part of circuit.parts) {
    if (part.kind === "joystick") wiring.sticks.push({ part: part.id, x: gpioOn.get(netOf(part, "vrx")) ?? null, y: gpioOn.get(netOf(part, "vry")) ?? null, sw: pinOf(part, "sw") });
    else if (part.kind === "keypad") wiring.keypads.push({ part: part.id, lines: catalogue.keypad.legs.map((leg) => pinOf(part, leg)) });
    else if (part.kind === "lcd") wiring.lcds.push({ part: part.id, rs: pinOf(part, "rs"), rw: pinOf(part, "rw"), e: pinOf(part, "e"), data: ["d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7"].map((leg) => pinOf(part, leg)) });
    else if (part.kind === "servo") wiring.servos.push({ part: part.id, gpio: pinOf(part, "sig") });
    else if (part.kind === "sonar") {
      const home = netOf(part, "echo");
      const floor = new Set([...grounds, netOf(part, "gnd")]);
      let echo: EchoPath | null = null;
      const direct = gpioOn.get(home);
      if (direct !== undefined) echo = { gpio: direct, share: 1, direct: true, top: null, bottom: [] };
      else {
        for (const top of resistors) {
          const middle = top.a === home ? top.b : top.b === home ? top.a : null;
          const gpio = middle === null ? undefined : gpioOn.get(middle);
          if (middle === null || gpio === undefined || echo !== null) continue;
          const below = resistors.filter((one) => one.id !== top.id && ((one.a === middle && floor.has(one.b)) || (one.b === middle && floor.has(one.a))));
          const siemens = below.reduce((sum, one) => sum + 1 / Math.max(1, one.ohms), 0);
          echo = { gpio, share: siemens === 0 ? 1 : 1 / siemens / (top.ohms + 1 / siemens), direct: false, top: top.id, bottom: below.map((one) => one.id) };
        }
      }
      wiring.sonars.push({ part: part.id, trig: pinOf(part, "trig"), echo, cm: part.value ?? 0 });
    }
  }
  return wiring;
}

export function kitSettingOf(wiring: KitWiring | undefined, frame: RunFrame | null): KitSetting {
  if (wiring === undefined || wiring === noKitWiring) return emptyKit;
  const shows = frame?.kit ?? {};
  const power = (part: string): number | null => (frame === null ? null : (frame.parts.find((one) => one.id === part)?.volts ?? null));
  const setting: KitSetting = { keypads: [], lcds: [], sonars: [], servos: [] };
  for (const pad of wiring.keypads.slice(0, kitMost.keypads)) setting.keypads.push({ id: pad.part, lines: pad.lines, down: shows[pad.part]?.keys ?? [] });
  for (const lcd of wiring.lcds.slice(0, kitMost.lcds)) {
    const volts = power(lcd.part);
    if (volts !== null && volts < kitRules.lcdWakeVolts) continue;
    setting.lcds.push({ id: lcd.part, rs: lcd.rs, rw: lcd.rw, e: lcd.e, data: lcd.data, writes: shows[lcd.part]?.writes !== false });
  }
  for (const servo of wiring.servos.slice(0, kitMost.servos)) if (servo.gpio !== null) setting.servos.push({ id: servo.part, gpio: servo.gpio });
  for (const sonar of wiring.sonars.slice(0, kitMost.sonars)) {
    const volts = power(sonar.part) ?? 5;
    if (sonar.trig === null || sonar.echo === null || sonar.trig === sonar.echo.gpio) continue;
    if (volts < kitRules.sonarNeedsVolts || volts * sonar.echo.share < kitRules.pinSeesVolts) continue;
    setting.sonars.push({ id: sonar.part, trig: sonar.trig, echo: sonar.echo.gpio, micros: sonar.cm >= sonarFacts.furthestCm ? null : Math.round(sonar.cm * sonarFacts.microsPerCm) });
  }
  return setting;
}

export function servoAngle(pulse: number): number {
  return Math.min(servoFacts.sweep, Math.max(0, ((pulse - servoFacts.leastMicros) / (servoFacts.mostMicros - servoFacts.leastMicros)) * servoFacts.sweep));
}

export function servoHears(report: { pulse: number | null; period: number | null } | undefined): "nothing" | "wrong" | "right" {
  if (report === undefined || report.pulse === null || report.period === null) return "nothing";
  return report.period >= servoFacts.leastPeriodMicros && report.period <= servoFacts.mostPeriodMicros ? "right" : "wrong";
}

export function kitPress(circuit: Circuit, id: string): boolean {
  const [name, key, more] = id.split(".");
  const part = circuit.parts.find((one) => one.id === name);
  if (part === undefined || more !== undefined) return false;
  if (part.kind === "joystick") return key === undefined;
  return part.kind === "keypad" && key !== undefined && /^([1-9]|1[0-6])$/.test(key);
}

export type KitRead = {
  volts(leg: number): number;
  amp(id: string): number;
  watt(id: string): number;
  solved: boolean;
  pressed: ReadonlySet<string>;
  rated: { lcd: string; servo: string; sonar: string; adc: string; pin: string; high: string };
  faults: Fault[];
  into: number[];
};

export type KitRun = {
  hear(report: KitReport): void;
  forget(): void;
  step(seconds: number, circuit: Circuit): boolean;
  read(circuit: Circuit, part: Part, reading: PartReading, at: KitRead): KitShow;
};

const blankRows: [string, string] = [" ".repeat(lcdFacts.columns), " ".repeat(lcdFacts.columns)];

export function createKitRun(): KitRun {
  let heard: KitReport = { lcds: [], servos: [], sonars: [] };
  let wiring: KitWiring = noKitWiring;
  let wiredFor: Circuit | null = null;
  const angles = new Map<string, number>();
  const powers = new Map<string, number>();
  const moving = new Set<string>();
  const wired = (circuit: Circuit): KitWiring => {
    if (wiredFor !== circuit) {
      wiring = kitWiringOf(circuit);
      wiredFor = circuit;
    }
    return wiring;
  };
  const wrong = (at: KitRead, part: string, rating: string, words: string, why: string): void => {
    at.faults.push({ part, kind: "wired-wrong", words, why, rating });
  };
  const over = (at: KitRead, part: string, words: string, why: string): void => {
    at.faults.push({ part, kind: "pin-over", words, why, rating: at.rated.pin });
  };
  return {
    hear(report) {
      heard = report;
    },
    forget() {
      heard = { lcds: [], servos: [], sonars: [] };
      angles.clear();
      moving.clear();
    },
    step(seconds, circuit) {
      let moved = false;
      for (const part of circuit.parts) {
        if (part.kind !== "servo") continue;
        const report = heard.servos.find((one) => one.id === part.id);
        const volts = powers.get(part.id) ?? 0;
        const here = angles.get(part.id) ?? kitRules.restAngle;
        if (servoHears(report) !== "right" || volts < servoFacts.needsVolts || volts > servoFacts.mostVolts) {
          if (moving.delete(part.id)) moved = true;
          continue;
        }
        const target = servoAngle(report?.pulse ?? 0);
        const reach = servoFacts.degreesPerSecond * seconds;
        const next = Math.abs(target - here) <= reach ? target : here + Math.sign(target - here) * reach;
        if (next !== here) {
          angles.set(part.id, next);
          moving.add(part.id);
          moved = true;
        } else if (moving.delete(part.id)) moved = true;
      }
      return moved;
    },
    read(circuit, part, reading, at) {
      const id = part.id;
      const map = wired(circuit);
      const show: KitShow = {};
      const into = at.into;
      if (part.kind === "joystick") {
        const xa = at.amp(`${id}.xa`);
        const xb = at.amp(`${id}.xb`);
        const ya = at.amp(`${id}.ya`);
        const yb = at.amp(`${id}.yb`);
        const press = at.amp(`${id}.s`);
        const down = at.pressed.has(id);
        reading.volts = at.volts(1) - at.volts(0);
        reading.amps = xa + ya;
        reading.watts = at.watt(`${id}.xa`) + at.watt(`${id}.xb`) + at.watt(`${id}.ya`) + at.watt(`${id}.yb`) + at.watt(`${id}.s`);
        reading.state = down ? "pressed" : "ok";
        into.splice(0, 2, -xb - yb - press, xa + ya, xb - xa, yb - ya, press);
        show.stick = { x: part.set ?? 0.5, y: part.value ?? 0.5, down };
        const stick = map.sticks.find((one) => one.part === id);
        if (at.solved && stick !== undefined) {
          const reads = [stick.x, stick.y].filter((gpio): gpio is number => gpio !== null);
          const deaf = reads.find((gpio) => gpio < kitRules.firstAdcGpio || gpio > kitRules.lastAdcGpio);
          if (reads.length > 0 && reading.volts > kitRules.stickMostVolts) {
            wrong(at, id, at.rated.pin, `Joystick ${id} is fed ${voltsWords(reading.volts)}, so its outputs swing that high.`, `Pushed to one side, VRx or VRy sends the whole ${voltsWords(reading.volts)} to the Pico, and a pin measures up to 3.3 V and breaks above 3.8 V. Feed the joystick from 3V3(OUT) instead: then the middle reads half way and the ends read 0 and full.`);
          } else if (deaf !== undefined) {
            wrong(at, id, at.rated.adc, `Joystick ${id}'s ${deaf === stick.x ? "VRx" : "VRy"} is on GP${deaf}, which can't measure a voltage.`, "Only GP26, GP27 and GP28 can read how far the stick is pushed. Any other pin only sees on or off. Move that lead to one of the three.");
          }
        }
      } else if (part.kind === "keypad") {
        const keys: number[] = [];
        let through = 0;
        let heat = 0;
        into.length = 0;
        for (let line = 0; line < 8; line += 1) into.push(0);
        for (let key = 0; key < 16; key += 1) {
          if (!at.pressed.has(`${id}.${key + 1}`)) continue;
          keys.push(key);
          const amps = at.amp(`${id}.k${key + 1}`);
          through += Math.abs(amps);
          heat += at.watt(`${id}.k${key + 1}`);
          into[key >> 2] = (into[key >> 2] ?? 0) + amps;
          into[4 + (key & 3)] = (into[4 + (key & 3)] ?? 0) - amps;
        }
        reading.volts = 0;
        reading.amps = through;
        reading.watts = heat;
        reading.state = keys.length > 0 ? "pressed" : "ok";
        show.keys = keys;
      } else if (part.kind === "lcd") {
        const load = at.amp(id);
        const ladder = at.amp(`${id}.v0`);
        const pull = at.amp(`${id}.rw`);
        const light = at.amp(`${id}.light`);
        const names = ["rs", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7"];
        const sunk = names.map((name) => at.amp(`${id}.${name}`));
        const volts = at.volts(1) - at.volts(0);
        const contrastVolts = at.volts(1) - at.volts(2);
        const writes = at.volts(4) - at.volts(0) <= kitRules.lowVolts;
        const awake = volts >= kitRules.lcdNeedsVolts;
        const contrast = !awake || contrastVolts < kitRules.lcdFaintVolts ? "blank" : contrastVolts < kitRules.lcdClearVolts ? "faint" : "clear";
        const lit = light > kitRules.litAmps;
        const report: LcdReport | undefined = volts >= kitRules.lcdWakeVolts ? heard.lcds.find((one) => one.id === id) : undefined;
        reading.volts = volts;
        reading.amps = load + ladder + pull;
        reading.watts = at.watt(id) + at.watt(`${id}.v0`) + at.watt(`${id}.light`);
        reading.state = !at.solved ? "off" : lit ? "lit" : "ok";
        into.splice(0, 2, -load - sunk.reduce((sum, one) => sum + one, 0), load + ladder + pull, -ladder, sunk[0] ?? 0, -pull, ...sunk.slice(1), light, -light);
        show.lcd = { rows: report?.rows ?? blankRows, contrast, lit, cursor: report?.cursor ?? null, glyphs: report?.glyphs ?? [] };
        show.writes = writes;
        if (at.solved && volts > kitRules.someVolts) {
          const wires = map.lcds.find((one) => one.part === id);
          const pushed = wires === undefined ? [] : wires.data.filter((gpio): gpio is number => gpio !== null);
          if (!awake) {
            wrong(at, id, at.rated.lcd, `Screen ${id} has ${voltsWords(volts)} and needs 5 V.`, "A plain LCD1602 is a 5 V part: on less, its chip may still listen but the glass can't darken, so nothing shows. Feed VDD from VBUS, the USB's 5 V. Its signal pins only listen while RW is on ground, so the Pico's 3.3 V signals are safe and are enough.");
          } else if (!writes && pushed.length > 0 && map.pico !== null) {
            over(at, map.pico, `GP${pushed[0]} can be pushed to 5 V by ${id}, because its RW pin isn't on ground.`, "RW chooses between writing to the screen (low) and reading from it (high). Left loose it floats high, and then the screen drives its data pins at its own 5 V, which a Pico pin can't take. Wire RW (pin 5) straight to ground.");
          } else if (!writes) {
            wrong(at, id, at.rated.lcd, `Screen ${id}'s RW pin isn't on ground, so it won't take anything written to it.`, "RW chooses between writing to the screen (low) and reading from it (high). Wire RW (pin 5) straight to ground.");
          } else if (contrast === "blank") {
            wrong(at, id, at.rated.lcd, `Screen ${id} has power but its contrast pin is at ${voltsWords(at.volts(2) - at.volts(0))}, so nothing shows.`, "V0 (pin 3) sets how dark the letters are, and it wants to sit near ground: left loose it floats up to 5 V and the screen stays blank however right the code is. Join it to ground through about 2.2 kΩ, or to the middle leg of a 10 kΩ pot with its ends on 5 V and ground, and turn the pot towards ground until letters show.");
          }
        }
      } else if (part.kind === "servo") {
        const load = at.amp(id);
        const signal = at.amp(`${id}.sig`);
        reading.volts = at.volts(1) - at.volts(0);
        reading.amps = load;
        reading.watts = at.watt(id);
        reading.state = !at.solved ? "off" : moving.has(id) ? "spinning" : "ok";
        into.splice(0, 2, -load - signal, load, signal);
        powers.set(id, at.solved ? reading.volts : 0);
        show.angle = Math.round((angles.get(id) ?? kitRules.restAngle) * 10) / 10;
        const pulses = heard.servos.find((one) => one.id === id);
        if (pulses !== undefined) show.servo = { pulse: pulses.pulse, period: pulses.period };
        if (at.solved && reading.volts > kitRules.someVolts && reading.volts < servoFacts.needsVolts) {
          wrong(at, id, at.rated.servo, `Servo ${id} has ${voltsWords(reading.volts)} on its red lead and needs 5 V.`, "A servo's motor wants 4.8 to 6 V and pulls a few hundred milliamps each time it moves, which is more than the Pico's 3.3 V pin should be asked for and enough to reset the Pico. Move the red lead to VBUS, the USB's 5 V. The signal lead stays on a Pico pin: 3.3 V pulses are enough.");
        } else if (at.solved && reading.volts > servoFacts.mostVolts) {
          wrong(at, id, at.rated.servo, `Servo ${id} has ${voltsWords(reading.volts)} on its red lead, which is too much.`, "A small servo is built for 4.8 to 6 V. More than that cooks the little driver inside it. Feed it from 5 V.");
        }
      } else if (part.kind === "sonar") {
        const load = at.amp(id);
        const trigger = at.amp(`${id}.trig`);
        const answer = at.amp(`${id}.echo`);
        reading.volts = at.volts(0) - at.volts(3);
        reading.amps = load;
        reading.watts = at.watt(id) + at.watt(`${id}.echo`);
        reading.state = at.solved ? "ok" : "off";
        into.splice(0, 2, load, trigger, answer, -load - trigger - answer);
        show.distance = part.value ?? 0;
        const pinged = heard.sonars.find((one) => one.id === id);
        if (pinged !== undefined) show.sonar = { pings: pinged.pings, short: pinged.short };
        const wires = map.sonars.find((one) => one.part === id);
        const echo = wires?.echo ?? null;
        if (at.solved && reading.volts > kitRules.someVolts) {
          const reaches = echo === null ? 0 : reading.volts * echo.share;
          if (reading.volts < kitRules.sonarNeedsVolts) {
            wrong(at, id, at.rated.sonar, `Distance sensor ${id} has ${voltsWords(reading.volts)} and needs 5 V.`, "An HC-SR04 is a 5 V part: on 3.3 V it can't drive its sounder and answers nothing, or nonsense. Feed VCC from VBUS, the USB's 5 V. Its Echo pin then answers at 5 V too, so Echo needs two resistors (a divider) before it reaches a Pico pin.");
          } else if (echo !== null && reaches > kitRules.pinMostVolts && map.pico !== null) {
            const why = echo.direct
              ? "Echo answers at the sensor's own 5 V, and a Pico pin is built for 3.3 V and breaks above 3.8 V. It needs two resistors between them, as a divider: 1 kΩ from Echo to the pin, and 2 kΩ from the pin to ground. That leaves 3.3 V at the pin. Trig is fine as it is: the Pico's 3.3 V is enough to trigger it."
              : echo.bottom.length === 0
                ? `There's a resistor in line (${echo.top}), but one resistor on its own doesn't lower the voltage: the pin takes almost no current, so all 5 V still arrives. It takes two resistors, as a divider: keep ${echo.top} from Echo to the pin and add a second, about twice its size, from the pin to ground.`
                : `The two resistors leave ${voltsWords(reaches)} at the pin, which is still over its 3.8 V limit. Make the one to ground about twice the one from Echo: 1 kΩ from Echo and 2 kΩ to ground leaves 3.3 V.`;
            over(at, map.pico, `GP${echo.gpio} would get ${voltsWords(reaches)} from ${id}'s Echo pin.`, why);
          } else if (echo !== null && reaches < kitRules.pinSeesVolts) {
            wrong(at, id, at.rated.high, `Distance sensor ${id}'s Echo only reaches GP${echo.gpio} at ${voltsWords(reaches)}.`, "A Pico pin needs 2 V or more to be sure of reading high, so the answer is never seen. The resistor to ground is too small next to the one from Echo: make it about twice as big (1 kΩ from Echo, 2 kΩ to ground leaves 3.3 V).");
          }
        }
      }
      return show;
    },
  };
}

export const kitNouns: Readonly<Record<string, string>> = { joystick: "joystick", keypad: "keypad", lcd: "screen", servo: "servo", sonar: "distance sensor" };

function keysWords(keys: readonly number[]): string {
  return keys.map((key) => keypadKeys[key] ?? "?").join(" and ");
}

export function kitPlain(circuit: Circuit, frame: RunFrame, part: Part, reading: PartReading): string[] {
  const show = frame.kit?.[part.id] ?? {};
  const wiring = kitWiringOf(circuit);
  const volts = reading.volts;
  const lines: string[] = [];
  if (part.kind === "joystick") {
    const stick = show.stick ?? { x: 0.5, y: 0.5, down: false };
    const wires = wiring.sticks.find((one) => one.part === part.id);
    if (volts <= kitRules.someVolts) lines.push("This joystick has no power, so both its outputs sit at nothing whichever way it's pushed.");
    else lines.push(`This joystick has ${voltsWords(volts)}. VRx is at ${voltsWords(volts * stick.x)} and VRy at ${voltsWords(volts * stick.y)}${stick.down ? ", and it's pressed, so SW is joined to ground" : ""}.`);
    if (wires !== undefined && wires.sw === null) lines.push("Its SW lead isn't on a Pico pin, so a press isn't seen.");
    else if (wires !== undefined) lines.push(`SW only pulls GP${wires.sw} to ground when pressed, so the code has to give that pin a pull-up.`);
  } else if (part.kind === "keypad") {
    const keys = show.keys ?? [];
    const wires = wiring.keypads.find((one) => one.part === part.id);
    const loose = wires === undefined ? 8 : wires.lines.filter((gpio) => gpio === null).length;
    lines.push(keys.length === 0 ? "No key on this keypad is held, so none of its rows touches a column." : `Key ${keysWords(keys)} is held, joining ${keys.map((key) => `row ${(key >> 2) + 1} to column ${(key & 3) + 1}`).join(" and ")}.`);
    if (loose === 8) lines.push("None of its eight leads is on a Pico pin yet, so no key can be read.");
    else if (loose > 0) lines.push(`${loose} of its eight leads ${loose === 1 ? "isn't" : "aren't"} on a Pico pin, so some keys can't be read.`);
    else lines.push("The code finds a key by driving one row at a time and reading the four columns, which need pull-ups or pull-downs.");
  } else if (part.kind === "lcd") {
    const lcd = show.lcd;
    const wires = wiring.lcds.find((one) => one.part === part.id);
    const said = lcd === undefined ? [] : lcd.rows.map((row) => row.replace(/\s+$/, "")).filter((row) => row !== "");
    if (volts <= kitRules.someVolts) lines.push("This screen has no power.");
    else if (volts < kitRules.lcdNeedsVolts) lines.push(`This screen has ${voltsWords(volts)}, and it needs 5 V before anything shows.`);
    else if (lcd === undefined || lcd.contrast === "blank") lines.push("This screen has power, but its contrast pin (V0) is too high for anything to show.");
    else if (said.length === 0) lines.push("This screen has power and its contrast is set, and nothing has been written to it yet.");
    else lines.push(`This screen ${lcd.contrast === "faint" ? "faintly shows" : "shows"} “${said.join("” and “")}”.`);
    if (lcd !== undefined && lcd.contrast === "faint") lines.push("The letters are faint: turn the contrast pot a little further towards ground.");
    if (lcd !== undefined && !lcd.lit) lines.push("Its backlight is off: A (pin 15) wants 5 V and K (pin 16) ground.");
    if (wires !== undefined) {
      const missing = [wires.rs === null ? "RS" : "", wires.e === null ? "E" : "", ...[4, 5, 6, 7].map((bit) => (wires.data[bit] === null ? `D${bit}` : ""))].filter((name) => name !== "");
      if (missing.length > 0) lines.push(`${missing.join(", ")} ${missing.length === 1 ? "isn't" : "aren't"} on a Pico pin yet. Four-bit mode needs RS, E and D4 to D7.`);
    }
  } else if (part.kind === "servo") {
    const report = show.servo;
    const wires = wiring.servos.find((one) => one.part === part.id);
    const heard = servoHears(report);
    if (volts <= kitRules.someVolts) lines.push("This servo has no power on its red lead.");
    else if (volts < servoFacts.needsVolts) lines.push(`This servo has ${voltsWords(volts)}, which isn't enough to move it. It needs 5 V.`);
    else if (wires === undefined || wires.gpio === null) lines.push("This servo has power, but its orange signal lead isn't on a Pico pin.");
    else if (heard === "nothing") lines.push(`This servo has power and is waiting for pulses on GP${wires.gpio}. The code has to send PWM at 50 Hz.`);
    else if (heard === "wrong") lines.push(`This servo is getting ${trimmed(1e6 / (report?.period ?? 1))} pulses a second on GP${wires.gpio} and wants 50, so it ignores them. Set the PWM's freq to 50.`);
    else lines.push(`This servo's horn is at ${Math.round(show.angle ?? kitRules.restAngle)}°. Each pulse is ${trimmed((report?.pulse ?? 0) / 1000)} ms long: about 0.5 ms is one end, 1.5 ms the middle and about 2.5 ms the other.`);
  } else if (part.kind === "sonar") {
    const wires = wiring.sonars.find((one) => one.part === part.id);
    const report = show.sonar;
    const cm = part.value ?? 0;
    if (volts <= kitRules.someVolts) lines.push("This distance sensor has no power.");
    else if (volts < kitRules.sonarNeedsVolts) lines.push(`This distance sensor has ${voltsWords(volts)}, and it needs 5 V to work.`);
    else if (wires === undefined || wires.trig === null) lines.push("This distance sensor has power, but its Trig pin isn't on a Pico pin, so nothing can ask it to measure.");
    else if (wires.echo === null) lines.push("This distance sensor has power, but its Echo pin doesn't reach a Pico pin, so its answer goes nowhere.");
    else if (cm >= sonarFacts.furthestCm) lines.push("Nothing is within 4 m of this distance sensor, so Echo stays high for about 38 ms and then gives up.");
    else lines.push(`Something is ${trimmed(cm)} cm in front of this distance sensor, so each time Trig is pulsed Echo goes high for ${trimmed((cm * sonarFacts.microsPerCm) / 1000)} ms: the time sound takes there and back.`);
    if (wires !== undefined && wires.echo !== null && !wires.echo.direct && wires.echo.bottom.length > 0) lines.push(`Echo reaches GP${wires.echo.gpio} through ${wires.echo.top} and ${wires.echo.bottom.join(" and ")}, which leave ${voltsWords(volts * wires.echo.share)} of its ${voltsWords(volts)}.`);
    if (report !== undefined && report.short > 0 && report.pings === 0) lines.push("Trig has been pulsed, but for less than 10 millionths of a second each time, which is too short for it to notice.");
    else if (report !== undefined && report.pings > 0) lines.push(`It has measured ${report.pings} ${report.pings === 1 ? "time" : "times"} since the code started.`);
  }
  if (part.kind !== "keypad") lines.push(`${voltsWords(volts)} across its power pins, ${ampsWords(reading.amps)} through it.`);
  return lines;
}

export function kitHow(part: Part): string | null {
  if (part.kind === "joystick") return `Slide ${part.id} left and right or up and down below, and hold Press for its switch.`;
  if (part.kind === "keypad") return `Hold a key below to press it on ${part.id}.`;
  if (part.kind === "sonar") return `Slide how far away something is below and ${part.id} answers with it next time the code asks.`;
  if (part.kind === "lcd") return `${part.id} shows whatever the code writes to it, as long as its contrast pin is set.`;
  if (part.kind === "servo") return `${part.id}'s horn turns to wherever the code's pulses send it.`;
  return null;
}

export function heldOf(frame: RunFrame | null): string[] {
  const held: string[] = [];
  for (const [id, show] of Object.entries(frame?.kit ?? {})) {
    if (show.stick?.down === true) held.push(id);
    for (const key of show.keys ?? []) held.push(`${id}.${key + 1}`);
  }
  return held;
}
