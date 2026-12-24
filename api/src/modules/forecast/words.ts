import type { Sky } from "./types.js";

const numbers = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const clockPattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function numberWords(value: number): string {
  return numbers[value] ?? String(value);
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function hourWords(time: string): string {
  const found = clockPattern.exec(time);
  if (found === null) return time;
  const hour = Number(found[1]);
  const name = (value: number) => (value % 24 === 0 ? "midnight" : value === 12 ? "midday" : numberWords(value % 12));
  if (found[2] === "00") return name(hour);
  return found[2] === "30" && hour !== 0 ? `half ${numberWords(hour % 12 === 0 ? 12 : hour % 12)}` : time;
}

export function degreesWords(value: number): string {
  const whole = Math.round(value);
  return whole < 0 ? `\u2212${-whole}\u00b0` : `${whole === 0 ? 0 : whole}\u00b0`;
}

export function degreesSaid(value: number): string {
  const whole = Math.round(value);
  if (whole === 0) return "Zero degrees";
  const size = Math.abs(whole);
  return capital(`${whole < 0 ? "minus " : ""}${numberWords(size)} degree${size === 1 ? "" : "s"}`);
}

const wetSkies: Readonly<Partial<Record<Sky, { name: string; now: string }>>> = {
  drizzle: { name: "rain", now: "drizzling" },
  rain: { name: "rain", now: "raining" },
  "heavy-rain": { name: "rain", now: "pouring" },
  showers: { name: "rain", now: "raining" },
  thunder: { name: "thunder", now: "thundery" },
  sleet: { name: "sleet", now: "sleeting" },
  hail: { name: "hail", now: "hailing" },
  snow: { name: "snow", now: "snowing" },
};
const drySkies: Readonly<Partial<Record<Sky, string>>> = { clear: "bright", partly: "bright", cloudy: "cloudy", fog: "foggy" };

export function isWetSky(sky: Sky): boolean {
  return wetSkies[sky] !== undefined;
}

export function wetName(sky: Sky): string {
  return wetSkies[sky]?.name ?? "rain";
}

export function wetNow(sky: Sky): string | null {
  return wetSkies[sky]?.now ?? null;
}

export function dryLook(sky: Sky): string | null {
  return drySkies[sky] ?? null;
}
