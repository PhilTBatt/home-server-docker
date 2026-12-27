import { catalogue, gadgetElectrics, gadgetKinds, stripOf, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { calledIn } from "./looks.js";
import type { Net, Nets } from "./nets.js";
import { workedOut, type Trouble, type Worked } from "./sums.js";

export const kitLimits = { lcdNeedsVolts: 4.5, lcdFaintVolts: 3, lowVolts: 0.8, sonarNeedsVolts: 4.5, pinSeesVolts: 2, pinMostVolts: 3.8, stickMostVolts: 3.6, someVolts: 0.5, firstAdcGpio: 26, lastAdcGpio: 28 } as const;
export const servoLimits = { needsVolts: 4, mostVolts: 6.5 } as const;
export const gadgetLimits = { wakeVolts: 2.3, mostVolts: 3.6, backwardsVolts: -0.3 } as const;
export const kitKinds: readonly Kind[] = ["joystick", "keypad", "lcd", "servo", "sonar"];

type Found = { stops: Trouble[]; minds: Trouble[] };

const again = "in the studio, then start again.";

function said(volts: number): string {
  return `${Number(Math.abs(volts).toPrecision(2))}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function pinOn(nets: Nets, hole: Hole): string | null {
  const net = nets.of(hole);
  return net.role === "minus" || net.role === "plus" ? null : net.gpio;
}

function pastOne(nets: Nets, hole: Hole): { pin: string; at: Hole } | null {
  const net: Net = nets.of(hole);
  if (net.role === "minus" || net.role === "plus") return null;
  if (net.gpio !== null) return { pin: net.gpio, at: hole };
  for (const { part, leg } of net.legs) {
    const far = part.kind === "resistor" ? (part.at[1 - leg] as Hole) : null;
    const pin = far === null ? null : pinOn(nets, far);
    if (far !== null && pin !== null) return { pin, at: far };
  }
  return null;
}

function kitPart(circuit: Circuit, nets: Nets, part: Part, rest: Worked, found: Found): void {
  const own = calledIn(circuit, part);
  const leg = (name: string): Hole => part.at[catalogue[part.kind].legs.indexOf(name)] as Hole;
  const at = (hole: Hole, worked = rest): number => worked.at[stripOf(hole)] ?? 0;
  const across = (plus: string, minus: string): number => at(leg(plus)) - at(leg(minus));
  const stop = (say: string): void => void found.stops.push({ part: part.id, say });
  const mind = (say: string): void => void found.minds.push({ part: part.id, say });
  if (part.kind === "joystick") {
    const volts = across("vcc", "gnd");
    const [x, y] = [pinOn(nets, leg("vrx")), pinOn(nets, leg("vry"))];
    const deaf = [x, y].find((pin) => pin !== null && !(Number(pin.slice(2)) >= kitLimits.firstAdcGpio && Number(pin.slice(2)) <= kitLimits.lastAdcGpio)) ?? null;
    if ((x !== null || y !== null) && volts > kitLimits.stickMostVolts) stop(`${own} is fed ${said(volts)} volts, so pushed to one side it would send that to ${x ?? y}, and a pin is made for 3.3. Its power lead wants the Pico's 3V3 pin`);
    else if (deaf !== null) mind(`${capital(own)}'s ${deaf === x ? "VRx" : "VRy"} is on ${deaf}, which can't measure how far it's pushed. Only GP26, GP27 and GP28 can. Move it ${again}`);
  } else if (part.kind === "lcd") {
    const volts = across("vdd", "vss");
    if (volts <= kitLimits.someVolts) return;
    const pushed = catalogue.lcd.legs.slice(6, 14).map((name) => pastOne(nets, leg(name))).find((one) => one !== null) ?? null;
    const writes = nets.same(leg("rw"), leg("vss")) || nets.of(leg("rw")).role === "minus" || at(leg("rw")) - at(leg("vss")) <= kitLimits.lowVolts;
    if (volts >= kitLimits.lcdNeedsVolts && !writes && pushed !== null) stop(`${own}'s RW pin isn't on ground, so the screen can push 5 volts into ${pushed.pin}. RW wants to go straight to ground`);
    else if (volts < kitLimits.lcdNeedsVolts) mind(`${capital(own)} gets ${said(volts)} volts and needs 5, so nothing will show. Move its VDD to VBUS, the Pico's 5 volt pin, ${again}`);
    else if (!writes) mind(`${capital(own)}'s RW pin isn't on ground, so it won't take anything written to it. Wire RW to ground ${again}`);
    else if (at(leg("vdd")) - at(leg("v0")) < kitLimits.lcdFaintVolts) mind(`${capital(own)}'s contrast pin, V0, isn't held near ground, so nothing will show. Join V0 to ground through about 2.2 kilohms ${again}`);
  } else if (part.kind === "servo") {
    const volts = across("v", "gnd");
    if (volts > servoLimits.mostVolts) stop(`${own} would get ${said(volts)} volts on its red lead, and it's built for 5`);
    else if (volts > kitLimits.someVolts && volts < servoLimits.needsVolts) mind(`${capital(own)} gets ${said(volts)} volts on its red lead and needs 5, and it pulls more than the 3V3 pin should give. Move the red lead to VBUS, the Pico's 5 volt pin, ${again}`);
  } else if (part.kind === "sonar") {
    const volts = across("vcc", "gnd");
    if (volts <= kitLimits.someVolts) return;
    const echo = pastOne(nets, leg("echo"));
    const loud = echo === null ? null : workedOut(circuit, { pressed: [part.id] });
    const reaches = echo === null || loud === null ? 0 : at(echo.at, loud) - at(leg("gnd"), loud);
    if (volts < kitLimits.sonarNeedsVolts) mind(`${capital(own)} gets ${said(volts)} volts and needs 5, so it won't answer. Feed it from VBUS, with two resistors to bring Echo down for the Pico, ${again}`);
    else if (echo !== null && reaches > kitLimits.pinMostVolts) stop(`${own}'s Echo would put ${said(reaches)} volts on ${echo.pin}, and a pin is made for 3.3. It wants 1 kilohm from Echo to the pin and 2 kilohms from the pin to ground`);
    else if (echo !== null && loud !== null && reaches < kitLimits.pinSeesVolts) mind(`${capital(own)}'s Echo only reaches ${echo.pin} at ${said(reaches)} volts, and a pin needs 2 to see it. Make the resistor to ground about twice the one from Echo ${again}`);
  }
}

function gadgetPart(circuit: Circuit, nets: Nets, part: Part, rest: Worked, found: Found): void {
  const own = calledIn(circuit, part);
  const legs = catalogue[part.kind].legs;
  const power = gadgetElectrics[part.kind]?.power ?? "vcc";
  const leg = (name: string): Hole => part.at[legs.indexOf(name)] as Hole;
  const volts = (rest.at[stripOf(leg(power))] ?? 0) - (rest.at[stripOf(leg("gnd"))] ?? 0);
  const name = power === "3v3" ? "3V3" : power.toUpperCase();
  if (volts < gadgetLimits.backwardsVolts) return void found.stops.push({ part: part.id, say: `${own}'s ${name} and GND are the wrong way round` });
  if (volts > gadgetLimits.mostVolts) return void found.stops.push({ part: part.id, say: `${own} is fed ${said(volts)} volts, and it pulls the Pico's pins up to whatever feeds it. It wants the Pico's 3V3 pin` });
  if (volts < gadgetLimits.wakeVolts) return void found.minds.push({ part: part.id, say: `${capital(own)} gets ${volts < 0.05 ? "no power" : `${said(volts)} volts, which won't wake it`}. Its ${name} goes to the Pico's 3V3 and its GND to ground: put that right ${again}` });
  if (nets.same(leg("sda"), leg("scl"))) return void found.minds.push({ part: part.id, say: `${capital(own)}'s SDA and SCL are joined together, and each needs a pin of its own. Part them ${again}` });
  const [sda, scl] = [pinOn(nets, leg("sda")), pinOn(nets, leg("scl"))];
  const loose = sda === null ? "SDA" : scl === null ? "SCL" : null;
  if (loose !== null) return void found.minds.push({ part: part.id, say: `${capital(own)}'s ${loose} isn't on a Pico pin, so the two can't talk. Wire it up ${again}` });
  if (Number((sda as string).slice(2)) % 2 === 1 && Number((scl as string).slice(2)) % 2 === 0) found.minds.push({ part: part.id, say: `${capital(own)}'s SDA is on ${sda} and its SCL on ${scl}, and the Pico's own I2C has those two the other way round. Swap them ${again}` });
}

export function kitFaults(circuit: Circuit, nets: Nets): Found {
  const found: Found = { stops: [], minds: [] };
  const parts = circuit.parts.filter((part) => kitKinds.includes(part.kind) || gadgetKinds.includes(part.kind));
  const pico = circuit.parts.some((part) => part.kind === "pico");
  const rest = parts.length === 0 ? null : workedOut(circuit);
  if (rest === null) return found;
  for (const part of parts) {
    if (kitKinds.includes(part.kind)) kitPart(circuit, nets, part, rest, found);
    else if (pico) gadgetPart(circuit, nets, part, rest, found);
  }
  return found;
}
