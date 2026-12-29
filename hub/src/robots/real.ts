import { jointNameAndId } from "./names.js";
import { gramsOf, isPrinted, motorJoints, netShape, sensorParts, totalGrams, type Part, type Robot } from "./model.js";
import { fixed, motors, pla, type MotorId } from "./parts.js";
import { listed, pinsOf, type MotorPin, type PinPlan, type SensorPin } from "./pins.js";

export type Line = { count: number; what: string; note: string };
export type Pin = { gp: number; what: string; note: string };
export type Wiring = { pins: Pin[]; short: string[]; power: string[]; amps: { stalled: number; known: boolean; says: string } };
export type GuideStep = { title: string; say: string };

export const pulse = { low: 500, mid: 1500, high: 2500, spin: 500, hz: 50 };
export const driverHz = 1000;

export function partsList(robot: Robot): Line[] {
  const lines: Line[] = [];
  const counts = new Map<MotorId, number>();
  for (const joint of motorJoints(robot)) counts.set(joint.motor as MotorId, (counts.get(joint.motor as MotorId) ?? 0) + 1);
  for (const [id, count] of counts) lines.push({ count, what: motors[id].name, note: id === "tt" ? `${motors[id].grams} g each` : `${motors[id].grams} g each. Each comes with its horns and screws` });
  const geared = counts.get("tt") ?? 0;
  if (geared > 0) lines.push({ count: Math.ceil(geared / 2), what: "Motor driver board, two motors each (a DRV8833, say)", note: "A TT motor can't be driven from a Pico pin. Pick one with two inputs a motor" });
  for (const kind of ["omni", "pico", "battery", "tilt", "distance", "touch"] as const) {
    const count = robot.parts.filter((part) => part.kind === kind).length;
    if (count > 0) lines.push({ count, what: fixed[kind].name, note: fixed[kind].says });
  }
  if (!robot.parts.some((part) => part.kind === "pico")) lines.push({ count: 1, what: fixed.pico.name, note: "Not on the body yet: it needs one to move by itself" });
  const eyes = robot.parts.filter((part) => part.kind === "distance").length;
  if (eyes > 0) lines.push({ count: eyes * 2, what: "Resistors, 1 kΩ and 2 kΩ", note: `${eyes === 1 ? "To bring the distance sensor's" : "One of each for every distance sensor, to bring its"} 5 V echo down for the Pico's pin` });
  const printedParts = robot.parts.filter((part) => isPrinted(part.kind));
  const plastic = printedParts.reduce((sum, part) => sum + gramsOf(part), 0);
  if (printedParts.length > 0) lines.push({ count: printedParts.length, what: "Printed parts", note: `About ${Math.round(plastic)} g of ${pla.name}, as a guess at ${Math.round(pla.fill * 100)}% of solid` });
  const feet = robot.parts.filter((part) => part.kind === "foot").length;
  if (feet > 0) lines.push({ count: feet, what: "Grippy pads for the feet", note: "A dab of hot glue or a slice of rubber band on each: the simulator takes them as rubber" });
  lines.push({ count: 1, what: "Jumper wires and a small breadboard", note: "Or solder a strip of header pins as a power rail" });
  return lines;
}

function motorLines(robot: Robot, motor: MotorPin): Pin[] {
  const name = `${jointNameAndId(robot, motor.joint.id)}: ${motors[motor.joint.motor as MotorId].name}`;
  if (motor.way !== "driver") return motor.pins.map((gp) => ({ gp, what: `${name}, signal wire`, note: "Orange or yellow. Red goes to the battery's plus, brown to the shared ground" }));
  return motor.pins.map((gp, at) => ({ gp, what: `${name}, the driver board's ${at === 0 ? "first" : "second"} input for it`, note: at === 0 ? "The motor's two wires go to that driver output, the driver's supply to the battery's plus and its ground to the shared ground" : "" }));
}

function sensorLines(sensor: SensorPin): Pin[] {
  if (sensor.pins === null) return [];
  if (sensor.kind === "tilt") {
    const ad0 = sensor.pins.address === 0x68 ? "" : ". This one's AD0 goes to 3V3 too, so it answers at 0x69 beside the other one on the same two wires";
    return [
      { gp: sensor.pins.sda, what: `${sensor.part.id}: tilt sensor SDA`, note: `Its VCC to the Pico's 3V3 pin, GND to ground${ad0}` },
      { gp: sensor.pins.scl, what: `${sensor.part.id}: tilt sensor SCL`, note: "" },
    ];
  }
  if (sensor.kind === "distance") {
    return [
      { gp: sensor.pins.trig, what: `${sensor.part.id}: distance sensor Trig`, note: "Its VCC to 5 V (the Pico's VBUS pin on USB power)" },
      { gp: sensor.pins.echo, what: `${sensor.part.id}: distance sensor Echo, through the two resistors`, note: "Echo is 5 V: 1 kΩ from Echo to the pin, 2 kΩ from the pin to ground" },
    ];
  }
  return [{ gp: sensor.pins.pin, what: `${sensor.part.id}: touch switch`, note: "Its other leg to ground; the code turns on the pin's pull-up" }];
}

export function wiringOf(robot: Robot): Wiring {
  const plan = pinsOf(robot);
  const pins = [...plan.motors.flatMap((motor) => motorLines(robot, motor)), ...plan.sensors.flatMap(sensorLines)];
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
    "Power the motors from their own supply: 4 AA cells in a holder, or a USB power bank through a USB breakout. Never from the Pico's 3V3 pin, which can't supply a motor.",
    ...(plan.motors.some((one) => one.way === "driver") ? ["TT motors never touch the Pico: they go on a motor driver board, and the driver takes its power from the battery."] : []),
    "Power the Pico from its USB socket: a power bank or the laptop.",
    `Join the grounds: ${listed(["the battery's minus", ...(plan.motors.some((one) => one.way !== "driver") ? ["every servo's brown wire"] : []), ...(plan.motors.some((one) => one.way === "driver") ? ["the driver board's ground"] : []), "a Pico GND pin"])} all meet.`,
    "Unplug the battery and the USB lead before you move a wire.",
    "AA cells or USB only. No loose lithium cells: a shorted one can burn.",
    "Four fresh alkaline AAs are about 6 V. Don't feed that into the Pico's VSYS pin without checking the Pico's datasheet for what VSYS takes: this guide didn't open that page, so it keeps the Pico on USB.",
  ];
  const says = known ? `Every motor stalled at once would draw about ${stalled.toFixed(1)} A, from their datasheets.` : `Every motor stalled at once would draw about ${stalled.toFixed(1)} A. The SG90 sheet gives no stall current, so each is counted as the MG90S's 0.7 A.`;
  return { pins, short: plan.short, power, amps: { stalled: Math.round(stalled * 100) / 100, known, says } };
}

function number(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

function pinWords(pins: readonly number[]): string {
  return pins.length === 0 ? "None" : pins.length === 1 ? String(pins[0]) : `(${pins.join(", ")})`;
}

function motorRow(motor: MotorPin): string {
  const { joint } = motor;
  const turns = motor.way !== "servo";
  return `    (${pinWords(motor.pins)}, ${turns ? "True" : "False"}, ${turns ? (motor.flip ? "1, -1" : "-1, 1") : `${number(joint.min)}, ${number(joint.max)}`}),  # ${joint.id}${motor.flip ? ", its motor faces the other way" : ""}${motor.pins.length === 0 ? ", no pin left for it" : ""}`;
}

const usesDriver = (plan: PinPlan): boolean => plan.motors.some((one) => one.way === "driver" && one.pins.length > 0);
const usesPulses = (plan: PinPlan): boolean => !usesDriver(plan) || plan.motors.some((one) => one.way !== "driver" && one.pins.length > 0);

export function hasServos(robot: Robot): boolean {
  return pinsOf(robot).motors.some((one) => one.way !== "driver");
}

function motorCode(plan: PinPlan): string[] {
  const driven = usesDriver(plan);
  const pulses = usesPulses(plan);
  const missing = plan.motors.some((one) => one.pins.length === 0);
  const lines = [
    `# (pin${driven ? "s" : ""}, turns all the way round, its two ends: degrees, or 1 and -1 for one that turns)`,
    "# One that goes the wrong way: change the sign of both its last two numbers.",
    "MOTORS = [",
    ...plan.motors.map(motorRow),
    "]",
  ];
  if (!driven && !missing) lines.push("pwms = [PWM(Pin(m[0])) for m in MOTORS]", `for p in pwms: p.freq(${pulse.hz})`);
  else {
    lines.push("def pwm_for(pin):");
    if (missing) lines.push("    if pin is None: return None");
    if (driven) lines.push(`    ${pulses ? "if isinstance(pin, tuple): " : ""}return [PWM(Pin(p), freq=${driverHz}, duty_u16=0) for p in pin]`);
    if (pulses) lines.push("    p = PWM(Pin(pin))", `    p.freq(${pulse.hz})`, "    return p");
    lines.push("pwms = [pwm_for(m[0]) for m in MOTORS]");
  }
  return lines;
}

function driveCode(plan: PinPlan): string[] {
  const driven = usesDriver(plan);
  const missing = plan.motors.some((one) => one.pins.length === 0);
  const turning = plan.motors.some((one) => one.way === "turning");
  const send = ["pwms[i][0].duty_u16(int(65535 * max(0.0, u)))", "pwms[i][1].duty_u16(int(65535 * max(0.0, -u)))"];
  const first = [
    "def drive(i, u):",
    "    pin, turns, low, high = MOTORS[i]",
    ...(missing ? ["    if pin is None: return"] : []),
    "    u = (low + high) / 2 + max(-1.0, min(1.0, u)) * (high - low) / 2",
  ];
  if (!usesPulses(plan)) return [...first, ...send.map((line) => `    ${line}`)];
  return [
    ...first,
    ...(driven ? ["    if isinstance(pin, tuple):", ...send.map((line) => `        ${line}`), "        return"] : []),
    ...(turning ? ["    if turns:", "        us = MID_US + u * SPIN_US", "    else:", "        us = MID_US + (u + TRIM.get(pin, 0)) / 90 * (HIGH_US - MID_US)"] : ["    us = MID_US + (u + TRIM.get(pin, 0)) / 90 * (HIGH_US - MID_US)"]),
    "    pwms[i].duty_ns(int(us * 1000))",
  ];
}

function sensorCode(plan: PinPlan): { setup: string[]; read: string[] } {
  const tilts = plan.sensors.flatMap((one) => (one.kind === "tilt" && one.pins !== null ? [one.pins] : []));
  const setup: string[] = [];
  const read: string[] = ["def senses():", "    out = []"];
  if (tilts.length > 0) {
    for (const bus of [0, 1] as const) {
      const on = tilts.find((one) => one.bus === bus);
      if (on !== undefined) setup.push(`i2c${bus} = I2C(${bus}, sda=Pin(${on.sda}), scl=Pin(${on.scl}), freq=400000)`);
    }
    setup.push(
      `TILTS = [${tilts.map((one) => `(i2c${one.bus}, 0x${one.address.toString(16)})`).join(", ")}]`,
      "def wake(bus, at):",
      "    try:",
      '        bus.writeto_mem(at, 0x6B, b"\\x00")',
      "        return True",
      "    except OSError:",
      '        print("No tilt sensor answers at", hex(at), "so it reads as level")',
      "        return False",
      "awake = [wake(bus, at) for bus, at in TILTS]",
      "",
      "def tilt(n):",
      "    bus, at = TILTS[n]",
      "    if not awake[n]: return [0.0, 0.0]",
      "    try:",
      "        raw = bus.readfrom_mem(at, 0x3B, 6)",
      "    except OSError:",
      "        return [0.0, 0.0]",
      "    ax, ay, az = [int.from_bytes(raw[i:i + 2], 'big') - (65536 if raw[i] > 127 else 0) for i in (0, 2, 4)]",
      "    return [math.atan2(ax, az) / (math.pi / 2), math.atan2(ay, az) / (math.pi / 2)]",
      "",
    );
  }
  if (plan.sensors.some((one) => one.kind === "distance" && one.pins !== null)) {
    setup.push("def distance(trig, echo):", "    trig.low(); time.sleep_us(2); trig.high(); time.sleep_us(10); trig.low()", "    us = time_pulse_us(echo, 1, 25000)", "    return 1.0 if us < 0 else min(1.0, us * 0.000343 / 2 / 4)", "");
  }
  let tilted = 0;
  for (const sensor of plan.sensors) {
    const id = sensor.part.id;
    if (sensor.pins === null) read.push(`    out += ${sensor.kind === "tilt" ? "[0.0, 0.0]" : sensor.kind === "distance" ? "[1.0]" : "[0.0]"}  # ${id} has no pin`);
    else if (sensor.kind === "tilt") {
      read.push(`    out += tilt(${tilted})  # ${id}`);
      tilted += 1;
    } else if (sensor.kind === "distance") {
      const { trig, echo } = sensor.pins;
      setup.push(`trig${trig}, echo${echo} = Pin(${trig}, Pin.OUT), Pin(${echo}, Pin.IN)`);
      read.push(`    out.append(distance(trig${trig}, echo${echo}))  # ${id}`);
    } else {
      const { pin } = sensor.pins;
      setup.push(`touch${pin} = Pin(${pin}, Pin.IN, Pin.PULL_UP)`);
      read.push(`    out.append(0.0 if touch${pin}.value() else 1.0)  # ${id}`);
    }
  }
  read.push("    return out");
  return { setup, read };
}

export function microPython(robot: Robot): string {
  const brain = robot.brain;
  if (brain.kind === "code") return brain.source;
  const plan = pinsOf(robot);
  const sensors = sensorCode(plan);
  const head = [
    "# Made by the robotics studio. Hold the robot off the desk the first time you run it.",
    "from machine import Pin, PWM, I2C, time_pulse_us",
    "import math, time",
    "",
    ...(usesPulses(plan)
      ? [
          `# Pulse widths: ${pulse.low} us is a servo's one end, ${pulse.mid} us the middle, ${pulse.high} us the other. Real servos differ.`,
          "# If one buzzes at an end, bring LOW_US and HIGH_US nearer the middle. If it falls short, widen them a little.",
          `LOW_US, MID_US, HIGH_US = ${pulse.low}, ${pulse.mid}, ${pulse.high}`,
        ]
      : []),
    ...(plan.motors.some((one) => one.way === "turning") ? [`SPIN_US = ${pulse.spin}  # how far from the middle is a turning servo's top speed`] : []),
    ...(usesPulses(plan) ? ["TRIM = {}  # pin: degrees, to straighten a servo that sits off centre, like {0: 4, 3: -6}"] : []),
    `HZ = ${number(brain.hz)}`,
    ...motorCode(plan),
    ...sensors.setup,
    "",
    ...driveCode(plan),
    "",
    ...sensors.read,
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
  const motorsOn = pinsOf(robot).motors;
  const servos = motorsOn.filter((one) => one.way !== "driver").length;
  const geared = motorsOn.length - servos;
  const wheels = motorsOn.filter((one) => one.way !== "servo");
  const horns = "Each joint on screen is a servo's shaft: the servo's body goes on the part nearer the body, the horn on the part it moves. Use the screws that came with them.";
  const boxes = "A TT motor's body goes on the part nearer the body, and the wheel on its shaft.";
  const bySignal = "Signal wires to the Pico, every red wire to the battery's plus, every brown wire and a Pico GND to the battery's minus.";
  const byDriver = "A TT motor's two wires go to its output on the driver board, and that output's two inputs to the pins in the list. The driver's supply goes to the battery's plus, and its ground and a Pico GND to the battery's minus.";
  const facing = wheels.some((one) => one.flip) && wheels.some((one) => !one.flip) ? " The wheels on one side have theirs changed already, since their motors face the other way. If the whole robot drives backwards, change every wheel's." : "";
  const printedParts = robot.parts.filter((part: Part) => isPrinted(part.kind)).length;
  return [
    { title: "Print the parts", say: `${printedParts} printed parts. Send them to the model library from here, then to the print list. Print legs and arms lying flat, so the layers run along their length: a beam printed standing up snaps between layers.` },
    ...(servos === 0 ? [] : [{ title: "Centre every servo first", say: "Before any horn goes on, run the centring program below with each servo plugged in, so its shaft is at its middle. Then push the horn on pointing the way the robot stands on screen." }]),
    { title: geared === 0 ? "Fit the servos" : "Fit the motors", say: `${motorsOn.length} motors.${servos === 0 ? "" : ` ${horns}`}${geared === 0 ? "" : ` ${boxes}`}` },
    { title: "Wire it", say: `${servos === 0 ? "Follow the pin list." : "Follow the pin list, or open the wiring in the Circuit studio and follow it wire by wire."}${servos === 0 ? "" : ` ${bySignal}`}${geared === 0 ? "" : ` ${byDriver}`} The Pico itself runs from USB. Unplug both before you move a wire.` },
    { title: "Load the brain", say: "Copy the MicroPython below into Thonny and save it to the Pico as main.py." },
    { title: "First run, off the ground", say: `Hold the robot in the air or sit its body on a mug. Check each joint moves the way it does on screen. One that goes the wrong way is only facing the other way, as legs on the two sides of a body do: change the sign of both its last two numbers in MOTORS.${facing}` },
    { title: "Put it down", say: `It weighs about ${Math.round(totalGrams(robot))} g on screen. Weigh the real one: if it's much heavier, type the real weights into the parts here and evolve again.` },
  ];
}

export function centringOf(robot: Robot): string {
  const pins = pinsOf(robot).motors.flatMap((one) => (one.way === "driver" ? [] : one.pins));
  return ["from machine import Pin, PWM", "import time", `for pin in (${pins.map((pin) => `${pin},`).join(" ")}):`, "    p = PWM(Pin(pin))", `    p.freq(${pulse.hz})`, `    p.duty_ns(${pulse.mid} * 1000)`, "time.sleep(2)", ""].join("\n");
}

export const leftOut: readonly GuideStep[] = [
  { title: "Slop in cheap servos", say: "A real SG90's gears have play: the horn wobbles a few degrees before the motor pushes back. On screen every joint is exact." },
  { title: "Flex", say: "Printed legs bend and horns twist. On screen every part is perfectly stiff." },
  { title: "Slipping feet", say: "The floor on screen grips the same everywhere. A real foot slides on dust, carpet pile or a glossy desk, and bare PLA slides much more than a rubber pad." },
  { title: "Battery sag", say: "On screen every servo always has its datasheet torque. Real AAs droop when several servos push at once, and all of them get weaker and slower together." },
  { title: "Parts bumping each other", say: "On screen a robot's own parts pass through each other; only the joint limits stop a leg. A real leg hits the body." },
  { title: "Omni wheels and echoes", say: "On screen an omni wheel's rollers turn freely, and every wall sends an echo back. Real rollers drag a little, and the distance sensor can miss something soft, or a wall it meets at a slant." },
  { title: "Servo travel and timing", say: "Real servos don't all reach the same angle for the same pulse, and a Pico's loop isn't perfectly even." },
];

export const tuning: readonly GuideStep[] = [
  { title: "It leans or walks in a curve", say: "One servo sits off centre. Find it with the robot held up, and give its pin a few degrees in TRIM." },
  { title: "Every joint moves too far, or about half as far as on screen", say: "Your servos answer different pulses. Bring LOW_US and HIGH_US nearer the middle if they go too far or buzz at the ends, and widen them a little at a time if they fall short." },
  { title: "It shuffles on the spot", say: "The feet are slipping. Add rubber to the feet first; if it still slips, lower HZ so each push is slower." },
  { title: "It falls forward or back", say: "The real one's weight is somewhere else. Move the battery a little, or weigh the parts, type the weights in and evolve again." },
  { title: "It twitches or resets", say: "The battery is sagging. Use fresh cells, or evolve for 'Use the least energy' and try that brain." },
  { title: "It does nothing like the screen", say: "Evolve with a tilt sensor and 'Stay up when pushed' for a few generations after 'Go far': a brain that has been shoved copes better with a world that isn't exact." },
];

export const safety: readonly string[] = [
  "USB or AA power only. No loose lithium cells.",
  "Motors run from their own supply, never from the Pico's 3V3 pin.",
  "Unplug the battery before changing any wiring.",
  "A stalled servo gets hot and can strip its gears: if one is held against something and buzzing, switch off.",
  "Keep fingers out of the joints the first time it runs.",
];
