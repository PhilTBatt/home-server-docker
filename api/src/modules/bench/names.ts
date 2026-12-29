import type { Kind, Part } from "../circuits/model.js";

export const labelNames: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "USB 5 V supply",
  resistor: "resistor",
  pot: "pot",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "switch",
  diode: "diode",
  npn: "NPN",
  nmos: "MOSFET",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "LDR",
  pico: "Pico",
  strip: "LED strip",
  imu: "motion sensor",
  sht: "temperature sensor",
  lux: "lux sensor",
  pir: "PIR sensor",
  joystick: "joystick",
  keypad: "keypad",
  lcd: "screen",
  servo: "servo",
  sonar: "distance sensor",
  reed: "door contact",
  beam: "break beam",
  bme: "BME280 sensor",
  veml: "VEML7700 sensor",
  oled: "OLED screen",
  dial: "dial",
};

const guideNames: Readonly<Partial<Record<Kind, string>>> = { lux: "light sensor", imu: "tilt sensor", pir: "motion sensor", reed: "contact", beam: "beam pair", supply: "5 volt supply", strip: "strip" };

function trimmed(value: number): string {
  return String(Number(value.toPrecision(3)));
}

function valueOf(part: Part): string {
  const value = part.value;
  if (part.kind === "led" && part.colour !== undefined) return `${part.colour} `;
  if (part.kind === "strip" && part.count !== undefined) return `${part.count} LED `;
  if (value === undefined) return "";
  if (part.kind === "battery") return `${trimmed(value)} V `;
  if (part.kind === "resistor" || part.kind === "pot") return value >= 1e6 ? `${trimmed(value / 1e6)}M ` : value >= 1e3 ? `${trimmed(value / 1e3)}k ` : `${trimmed(value)} ohm `;
  if (part.kind === "capacitor") return value >= 1e-6 ? `${trimmed(value * 1e6)} µF ` : value >= 1e-9 ? `${trimmed(value * 1e9)} nF ` : `${trimmed(value * 1e12)} pF `;
  return "";
}

export function partName(part: Part, guided = false): string {
  const name = guided ? (guideNames[part.kind] ?? labelNames[part.kind]) : part.kind === "strip" ? "strip" : labelNames[part.kind];
  const words = guided ? name : `${valueOf(part)}${name}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function plural(name: string): string {
  if (/[^aeiou]y$/.test(name)) return `${name.slice(0, -1)}ies`;
  return name.endsWith("s") ? name : `${name}${/(?:ch|sh|x)$/.test(name) ? "es" : "s"}`;
}

export function listed(names: readonly string[], most = 5): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  const said = [...counts].map(([name, count]) => (count === 1 ? name : `${count} ${plural(name)}`));
  const shown = said.length > most ? [...said.slice(0, most - 1), `${said.length - (most - 1)} more kinds`] : said;
  const low = shown.map((name, index) => (index === 0 || /^[A-Z]{2}|^Pico|^[0-9.]+ ?(?:V|k|M|µF|nF|pF)\b/.test(name) ? name : `${name.charAt(0).toLowerCase()}${name.slice(1)}`));
  return low.length <= 1 ? (low[0] ?? "") : `${low.slice(0, -1).join(", ")} and ${low[low.length - 1]}`;
}
