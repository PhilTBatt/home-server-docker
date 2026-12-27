export const circuitReadTools = ["get_circuit"];
export const circuitNoYesTools = ["change_circuit"];
export const circuitKinds = ["battery", "supply", "resistor", "pot", "led", "capacitor", "button", "switch", "diode", "npn", "nmos", "motor", "buzzer", "ldr", "pico", "strip", "imu", "sht", "lux", "pir", "joystick", "keypad", "lcd", "servo", "sonar", "reed", "beam", "bme", "veml", "oled", "dial"];
export const circuitLedColours = ["red", "yellow", "green", "blue", "white"];
export const circuitWireColours = ["red", "black", "blue", "green", "yellow", "orange", "white", "purple"];
export const circuitOps = ["add", "set", "move", "connect", "disconnect", "remove"];
export const toolFinder = "ToolSearch";
export const benchTool = "bench_ask";
export const mostCircuitOps = 8;
export const circuitAskingWhy = "He's asking because words that aren't yours, from outside the house, have come into this chat";
export const ownTextTools = ["Read", "Grep", "Glob", "read_file", "list_folder", "search_files", "find_files"];
export const circuitOddChange = "change the open circuit in a way the hub won't accept";

export type CircuitGate = { spoke(own: boolean): void; saw(tool?: string): void; asks(): boolean; fresh(startOutside: boolean): void };

const kindWords: Record<string, string> = { battery: "a battery", supply: "a USB supply", resistor: "a resistor", pot: "a potentiometer", led: "an LED", capacitor: "a capacitor", button: "a button", switch: "a slide switch", diode: "a diode", npn: "an NPN transistor", nmos: "a MOSFET", motor: "a motor", buzzer: "a buzzer", ldr: "a light sensor", pico: "a Pico", strip: "an LED strip", imu: "a motion sensor", sht: "a temperature and humidity sensor", lux: "a lux sensor", pir: "a PIR sensor", joystick: "a joystick", keypad: "a keypad", lcd: "an LCD screen", servo: "a servo", sonar: "a distance sensor", reed: "a door contact", beam: "a break beam", bme: "a BME280 sensor", veml: "a VEML7700 light sensor", oled: "an OLED screen", dial: "a dial board" };
const holePattern = /^(?:[a-j]|tp|tn|bp|bn)(?:[1-9]|[1-5][0-9]|6[0-3])$/;
const partPattern = /^[a-z]{1,4}[1-9][0-9]{0,2}$/;
const wirePattern = /^w[1-9][0-9]{0,2}$/;
const fieldNames = ["value", "colour", "set", "count"];

export function isCircuitTool(name: string): boolean {
  return circuitReadTools.includes(name) || circuitNoYesTools.includes(name);
}

export function createCircuitGate(): CircuitGate {
  let open = false;
  let outside = false;
  return {
    spoke(own) {
      open = own && !outside;
    },
    saw(tool) {
      if (tool !== undefined && (circuitNoYesTools.includes(tool) || circuitReadTools.includes(tool) || ownTextTools.includes(tool) || tool === toolFinder || tool === benchTool)) return;
      outside = true;
      open = false;
    },
    asks() {
      return !open || outside;
    },
    fresh(startOutside) {
      outside = startOutside;
      open = false;
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function holes(value: unknown): string | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 40 || !value.every((one) => typeof one === "string" && holePattern.test(one))) return null;
  const list = value as string[];
  return list.length <= 4 ? list.join(" and ") : `${list.length} holes from ${list[0]} to ${list[list.length - 1]}`;
}

function fieldWords(op: Record<string, unknown>): string[] | null {
  const words: string[] = [];
  if (op.value !== undefined) {
    if (typeof op.value !== "number" || !Number.isFinite(op.value) || op.value < 0 || op.value > 1e7) return null;
    words.push(`value ${String(Number(op.value.toPrecision(4)))}`);
  }
  if (op.colour !== undefined) {
    if (typeof op.colour !== "string" || !circuitLedColours.includes(op.colour)) return null;
    words.push(`colour ${op.colour}`);
  }
  if (op.set !== undefined) {
    if (typeof op.set !== "number" || !(op.set >= 0 && op.set <= 1)) return null;
    words.push(`set to ${String(Number(op.set.toPrecision(3)))}`);
  }
  if (op.count !== undefined) {
    if (typeof op.count !== "number" || !Number.isInteger(op.count) || op.count < 1 || op.count > 60) return null;
    words.push(`${op.count} LEDs`);
  }
  return words;
}

function only(op: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(op).every((key) => key === "op" || keys.includes(key));
}

function opWords(op: unknown): string | null {
  if (!isObject(op) || typeof op.op !== "string" || !circuitOps.includes(op.op)) return null;
  if (op.op === "add") {
    const at = holes(op.at);
    const fields = fieldWords(op);
    if (!only(op, ["kind", "at", ...fieldNames]) || typeof op.kind !== "string" || !circuitKinds.includes(op.kind) || at === null || fields === null) return null;
    return `add ${kindWords[op.kind]}${fields.length === 0 ? "" : ` (${fields.join(", ")})`} at ${at}`;
  }
  if (op.op === "set") {
    const fields = fieldWords(op);
    if (!only(op, ["id", ...fieldNames]) || typeof op.id !== "string" || !partPattern.test(op.id) || fields === null || fields.length === 0) return null;
    return `change ${op.id} (${fields.join(", ")})`;
  }
  if (op.op === "move") {
    const at = holes(op.at);
    if (!only(op, ["id", "at"]) || typeof op.id !== "string" || !partPattern.test(op.id) || at === null) return null;
    return `move ${op.id} to ${at}`;
  }
  if (op.op === "connect") {
    if (!only(op, ["from", "to", "colour"]) || typeof op.from !== "string" || !holePattern.test(op.from) || typeof op.to !== "string" || !holePattern.test(op.to)) return null;
    if (op.colour !== undefined && (typeof op.colour !== "string" || !circuitWireColours.includes(op.colour))) return null;
    return `connect ${op.from} to ${op.to}${op.colour === undefined ? "" : ` with ${op.colour === "orange" ? "an" : "a"} ${op.colour} wire`}`;
  }
  if (op.op === "disconnect") return only(op, ["id"]) && typeof op.id === "string" && wirePattern.test(op.id) ? `take out the wire ${op.id}` : null;
  return only(op, ["id"]) && typeof op.id === "string" && partPattern.test(op.id) ? `remove ${op.id}` : null;
}

export function changeCircuitText(input: unknown): string {
  const ops = isObject(input) && Object.keys(input).join(",") === "ops" ? input.ops : null;
  if (!Array.isArray(ops) || ops.length < 1 || ops.length > mostCircuitOps) return `${circuitOddChange}. ${circuitAskingWhy}`;
  const words = ops.map(opWords);
  if (words.some((one) => one === null)) return `${circuitOddChange}. ${circuitAskingWhy}`;
  return `change the open circuit: ${words.join("; ")}. Undo on the phone takes it back. ${circuitAskingWhy}`;
}
