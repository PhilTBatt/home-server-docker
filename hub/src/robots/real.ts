import { gramsOf, isPrinted, motorJoints, netShape, sensorParts, totalGrams, type Joint, type Part, type Robot } from "./model.js";
import { fixed, motors, pla, type MotorId } from "./parts.js";

export type Line = { count: number; what: string; note: string };
export type Pin = { gp: number; what: string; note: string };
export type Wiring = { pins: Pin[]; power: string[]; amps: { stalled: number; known: boolean; says: string } };
export type GuideStep = { title: string; say: string };

export const motorPins = 0;
export const tiltPins = { sda: 16, scl: 17 };
export const distancePins = { trig: 18, echo: 19, simAdc: 0 };
export const touchFrom = 20;
export const pulse = { low: 1000, mid: 1500, high: 2000, hz: 50 };
export const pulseSource = "https://tams.informatik.uni-hamburg.de/lehre/2023ss/vorlesung/es/doc/sg90.pdf";

export function partsList(robot: Robot): Line[] {
  const lines: Line[] = [];
  const counts = new Map<MotorId, number>();
  for (const joint of motorJoints(robot)) counts.set(joint.motor as MotorId, (counts.get(joint.motor as MotorId) ?? 0) + 1);
  for (const [id, count] of counts) lines.push({ count, what: motors[id].name, note: `${motors[id].grams} g each. Each comes with its horns and screws` });
  if ((counts.get("tt") ?? 0) > 0) lines.push({ count: 1, what: "Motor driver board", note: "A TT motor can't be driven from a Pico pin" });
  for (const kind of ["pico", "battery", "tilt", "distance", "touch"] as const) {
    const count = robot.parts.filter((part) => part.kind === kind).length;
    if (count > 0) lines.push({ count, what: fixed[kind].name, note: fixed[kind].says });
  }
  if (!robot.parts.some((part) => part.kind === "pico")) lines.push({ count: 1, what: fixed.pico.name, note: "Not on the body yet: it needs one to move by itself" });
  if (robot.parts.some((part) => part.kind === "distance")) lines.push({ count: 2, what: "Resistors, 1 kΩ and 2 kΩ", note: "To bring the distance sensor's 5 V echo down for the Pico's pin" });
  const printedParts = robot.parts.filter((part) => isPrinted(part.kind));
  const plastic = printedParts.reduce((sum, part) => sum + gramsOf(part), 0);
  if (printedParts.length > 0) lines.push({ count: printedParts.length, what: "Printed parts", note: `About ${Math.round(plastic)} g of ${pla.name}, as a guess at ${Math.round(pla.fill * 100)}% of solid` });
  const feet = robot.parts.filter((part) => part.kind === "foot").length;
  if (feet > 0) lines.push({ count: feet, what: "Grippy pads for the feet", note: "A dab of hot glue or a slice of rubber band on each: the simulator takes them as rubber" });
  lines.push({ count: 1, what: "Jumper wires and a small breadboard", note: "Or solder a strip of header pins as a power rail" });
  return lines;
}

export function wiringOf(robot: Robot): Wiring {
  const pins: Pin[] = [];
  motorJoints(robot).forEach((joint, at) => pins.push({ gp: motorPins + at, what: `${joint.id}: ${motors[joint.motor as MotorId].name}, signal wire`, note: "Orange or yellow. Red goes to the battery's plus, brown to the shared ground" }));
  let touch = touchFrom;
  for (const part of sensorParts(robot)) {
    if (part.kind === "tilt") {
      pins.push({ gp: tiltPins.sda, what: `${part.id}: tilt sensor SDA`, note: "Its VCC to the Pico's 3V3 pin, GND to ground" });
      pins.push({ gp: tiltPins.scl, what: `${part.id}: tilt sensor SCL`, note: "" });
    } else if (part.kind === "distance") {
      pins.push({ gp: distancePins.trig, what: `${part.id}: distance sensor Trig`, note: "Its VCC to 5 V (the Pico's VBUS pin on USB power)" });
      pins.push({ gp: distancePins.echo, what: `${part.id}: distance sensor Echo, through the two resistors`, note: "Echo is 5 V: 1 kΩ from Echo to the pin, 2 kΩ from the pin to ground" });
    } else {
      pins.push({ gp: touch, what: `${part.id}: touch switch`, note: "Its other leg to ground; the code turns on the pin's pull-up" });
      touch += 1;
    }
  }
  let stalled = 0;
  let known = true;
  for (const joint of motorJoints(robot)) {
    const amps = motors[joint.motor as MotorId].stallAmps;
    if (amps === null) {
      known = false;
      stalled += motors.mg90s.stallAmps as number;
    } else stalled += amps;
  }
  const power = [
    "Power the servos from their own supply: 4 AA cells in a holder, or a USB power bank through a USB breakout. Never from the Pico's 3V3 pin, which can't supply a motor.",
    "Power the Pico from its USB socket: a power bank or the laptop.",
    "Join the grounds: the battery's minus, every servo's brown wire and a Pico GND pin all meet.",
    "AA cells or USB only. No loose lithium cells: a shorted one can burn.",
    "Four fresh alkaline AAs are about 6 V. Don't feed that into the Pico's VSYS pin without checking the Pico's datasheet for what VSYS takes: this guide didn't open that page, so it keeps the Pico on USB.",
  ];
  const says = known ? `Every motor stalled at once would draw about ${stalled.toFixed(1)} A, from their datasheets.` : `Every motor stalled at once would draw about ${stalled.toFixed(1)} A. The SG90 sheet gives no stall current, so each is counted as the MG90S's 0.7 A.`;
  return { pins, power, amps: { stalled: Math.round(stalled * 100) / 100, known, says } };
}

function number(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

function motorRows(robot: Robot): string {
  return motorJoints(robot)
    .map((joint: Joint, at) => `    (${motorPins + at}, ${joint.kind === "spin" ? "True" : "False"}, ${number(joint.min)}, ${number(joint.max)}),`)
    .join("\n");
}

function sensorCode(robot: Robot): { setup: string; read: string } {
  const setup: string[] = [];
  const read: string[] = ["def senses():", "    out = []"];
  let touch = touchFrom;
  for (const part of sensorParts(robot)) {
    if (part.kind === "tilt") {
      setup.push(`i2c = I2C(0, sda=Pin(${tiltPins.sda}), scl=Pin(${tiltPins.scl}), freq=400000)`, 'i2c.writeto_mem(0x68, 0x6B, b"\\x00")');
      read.push("    raw = i2c.readfrom_mem(0x68, 0x3B, 6)", "    ax, ay, az = [int.from_bytes(raw[i:i + 2], 'big') - (65536 if raw[i] > 127 else 0) for i in (0, 2, 4)]", "    out.append(math.atan2(ax, az) / (math.pi / 2))", "    out.append(math.atan2(ay, az) / (math.pi / 2))");
    } else if (part.kind === "distance") {
      setup.push(`trig = Pin(${distancePins.trig}, Pin.OUT)`, `echo = Pin(${distancePins.echo}, Pin.IN)`);
      read.push("    trig.low(); time.sleep_us(2); trig.high(); time.sleep_us(10); trig.low()", "    us = time_pulse_us(echo, 1, 25000)", "    out.append(1.0 if us < 0 else min(1.0, us * 0.000343 / 2 / 4))");
    } else {
      setup.push(`touch${touch} = Pin(${touch}, Pin.IN, Pin.PULL_UP)`);
      read.push(`    out.append(0.0 if touch${touch}.value() else 1.0)`);
      touch += 1;
    }
  }
  read.push("    return out");
  return { setup: setup.join("\n"), read: read.join("\n") };
}

export function microPython(robot: Robot): string {
  const brain = robot.brain;
  if (brain.kind === "code") return brain.source;
  const sensors = sensorCode(robot);
  const head = [
    "# Made by the robotics studio. Hold the robot off the desk the first time you run it.",
    "from machine import Pin, PWM, I2C, time_pulse_us",
    "import math, time",
    "",
    `# Pulse widths from the SG90's sheet: ${pulse.low} us one end, ${pulse.mid} us the middle, ${pulse.high} us the other.`,
    "# If a servo doesn't reach its ends, widen these a little at a time. If it buzzes at an end, narrow them.",
    `LOW_US, MID_US, HIGH_US = ${pulse.low}, ${pulse.mid}, ${pulse.high}`,
    "TRIM = {}  # pin: degrees, to straighten a servo that sits off centre, like {0: 4, 3: -6}",
    `HZ = ${number(brain.hz)}`,
    "# (pin, turns all the way round, lowest angle, highest angle)",
    "MOTORS = [",
    motorRows(robot),
    "]",
    `pwms = [PWM(Pin(m[0])) for m in MOTORS]`,
    `for p in pwms: p.freq(${pulse.hz})`,
    sensors.setup,
    "",
    "def drive(i, u):",
    "    pin, spins, low, high = MOTORS[i]",
    "    u = max(-1.0, min(1.0, u))",
    "    if spins:",
    "        us = MID_US + u * (HIGH_US - MID_US)",
    "    else:",
    "        angle = (low + high) / 2 + u * (high - low) / 2 + TRIM.get(pin, 0)",
    "        us = MID_US + angle / 90 * (HIGH_US - MID_US)",
    `    pwms[i].duty_ns(int(us * 1000))`,
    "",
    sensors.read,
    "",
  ];
  const body: string[] = [];
  if (brain.kind === "pattern") {
    body.push("# (how far it swings, where in the beat it starts, where its middle is)", "WAVES = [", ...brain.waves.map((wave) => `    (${number(wave.amp)}, ${number(wave.phase)}, ${number(wave.mid)}),`), "]", "", "def think(t, seen):", "    return [mid + amp * math.sin(2 * math.pi * HZ * t + phase) for amp, phase, mid in WAVES]");
  } else {
    const shape = netShape(robot, brain.hidden);
    const first = brain.weights.slice(0, shape.inputs * shape.hidden);
    const second = brain.weights.slice(shape.inputs * shape.hidden);
    const rows = (flatRow: number[], wide: number): string[] => {
      const out: string[] = [];
      for (let at = 0; at < flatRow.length; at += wide) out.push(`    [${flatRow.slice(at, at + wide).map(number).join(", ")}],`);
      return out;
    };
    body.push("W1 = [", ...rows(first, shape.inputs), "]", "W2 = [", ...rows(second, shape.hidden + 1), "]", "", "def tanh(x):", "    x = max(-10.0, min(10.0, x))", "    e = math.exp(2 * x)", "    return (e - 1) / (e + 1)", "", "def think(t, seen):", "    x = seen + [math.sin(2 * math.pi * HZ * t), math.cos(2 * math.pi * HZ * t), 1.0]", "    hidden = [tanh(sum(w * v for w, v in zip(row, x))) for row in W1]", "    return [tanh(sum(w * v for w, v in zip(row, hidden)) + row[-1]) for row in W2]");
  }
  const loop = ["", "start = time.ticks_ms()", "while True:", "    t = time.ticks_diff(time.ticks_ms(), start) / 1000", "    out = think(t, senses())", "    for i, u in enumerate(out):", "        drive(i, u)", "    time.sleep_ms(20)", ""];
  return [...head, ...body, ...loop].join("\n");
}

export function walkThrough(robot: Robot): GuideStep[] {
  const count = motorJoints(robot).length;
  const printedParts = robot.parts.filter((part: Part) => isPrinted(part.kind)).length;
  return [
    { title: "Print the parts", say: `${printedParts} printed parts. Send them to the model library from here, then to the print list. Print legs and arms lying flat, so the layers run along their length: a beam printed standing up snaps between layers.` },
    { title: "Centre every servo first", say: "Before any horn goes on, run the centring program below with each servo plugged in, so its shaft is at its middle. Then push the horn on pointing the way the robot stands on screen." },
    { title: "Fit the servos", say: `${count} motors. Each joint on screen is a servo's shaft: the servo's body goes on the part nearer the body, the horn on the part it moves. Use the screws that came with them.` },
    { title: "Wire it", say: "Follow the pin list. Signal wires to the Pico, every red wire to the battery's plus, every brown wire and a Pico GND to the battery's minus. The Pico itself runs from USB." },
    { title: "Load the brain", say: "Copy the MicroPython below into Thonny and save it to the Pico as main.py." },
    { title: "First run, off the ground", say: "Hold the robot in the air or sit its body on a mug. Check each joint moves the way it does on screen. One that goes the wrong way has its horn on backwards or its servo flipped: swap its lowest and highest angles in MOTORS." },
    { title: "Put it down", say: `It weighs about ${Math.round(totalGrams(robot))} g on screen. Weigh the real one: if it's much heavier, type the real weights into the parts here and evolve again.` },
  ];
}

export const centring = ["from machine import Pin, PWM", "import time", `for pin in range(${motorPins}, 12):`, "    p = PWM(Pin(pin))", `    p.freq(${pulse.hz})`, `    p.duty_ns(${pulse.mid} * 1000)`, "time.sleep(2)", ""].join("\n");

export const leftOut: readonly GuideStep[] = [
  { title: "Slop in cheap servos", say: "A real SG90's gears have play: the horn wobbles a few degrees before the motor pushes back. On screen every joint is exact." },
  { title: "Flex", say: "Printed legs bend and horns twist. On screen every part is perfectly stiff." },
  { title: "Slipping feet", say: "The floor on screen grips the same everywhere. A real foot slides on dust, carpet pile or a glossy desk, and bare PLA slides much more than a rubber pad." },
  { title: "Battery sag", say: "On screen every servo always has its datasheet torque. Real AAs droop when several servos push at once, and all of them get weaker and slower together." },
  { title: "Parts bumping each other", say: "On screen a robot's own parts pass through each other; only the joint limits stop a leg. A real leg hits the body." },
  { title: "Servo travel and timing", say: "Real servos don't all reach the same angle for the same pulse, and a Pico's loop isn't perfectly even." },
];

export const tuning: readonly GuideStep[] = [
  { title: "It leans or walks in a curve", say: "One servo sits off centre. Find it with the robot held up, and give its pin a few degrees in TRIM." },
  { title: "It shuffles on the spot", say: "The feet are slipping. Add rubber to the feet first; if it still slips, lower HZ so each push is slower." },
  { title: "It falls forward or back", say: "The real one's weight is somewhere else. Move the battery a little, or weigh the parts, type the weights in and evolve again." },
  { title: "It twitches or resets", say: "The battery is sagging. Use fresh cells, or evolve for 'Use the least energy' and try that brain." },
  { title: "It does nothing like the screen", say: "Evolve with a tilt sensor and 'Stay up when pushed' for a few generations after 'Go far': a brain that has been shoved copes better with a world that isn't exact." },
];

export const safety: readonly string[] = [
  "USB or AA power only. No loose lithium cells.",
  "Servos run from their own supply, never from the Pico's 3V3 pin.",
  "Unplug the battery before changing any wiring.",
  "A stalled servo gets hot and can strip its gears: if one is held against something and buzzing, switch off.",
  "Keep fingers out of the joints the first time it runs.",
];
