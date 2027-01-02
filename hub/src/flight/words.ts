import type { Why } from "./link.js";
import type { Sums } from "./measure.js";

export const startWords = "Film a throw or a flight, and it finds what's flying, follows it and measures it. Leave the camera running and it picks out every throw.";
export const sideWords = "From the side: prop the phone up, so it sees the whole flight. Gives speed, angles and where the nose drops.";
export const behindWords = "From behind: hold it as you throw. Gives how far and how long, and a rougher path.";
export const privateWords = "The video stays on this device. Saving keeps the numbers and a short film of the flight on your server.";
export const noneWords = "Nothing that looks like a flight turned up. It helps if the whole flight is in the picture, it's well lit, and what's flying isn't the same colour as what's behind it.";
export const doorWords = "Put one end at the top edge of the door, and the other where it meets the floor.";
export const craftWords = "The line should run from the nose to the tail. Drag the ends if it doesn't. If it's small in the picture, a door gives a truer number.";
export const otherWords = "Put the ends on something you know the size of, about as far from the phone as the flight was.";
export const standsWords = "Put one end on top of something standing on the floor, and the other where it meets the floor.";
export const badMarksWords = "Those marks don't work out. Check both ends, and the sizes.";
export const lostWords = "You're logged out, so nothing was saved. Log in on the hub in another tab, then tap Save again.";
export const offlineWords = "The hub can't be reached. It's all still here: try again in a moment.";
export const lockedWords = "The hub's locked down, so flights are shut until that's undone.";
export const oddWords = "The hub couldn't do that. Try again in a moment.";
export const noFilmWords = "The numbers are saved, but the film isn't.";

export const noCutWords = "The film couldn't be cut out. The numbers can still be saved.";

export const whys: Record<Why, string> = {
  odd: "That file couldn't be read. It takes MP4 videos, like the ones the phone's camera makes.",
  empty: "There's nothing in that video.",
  codec: "That kind of video can't be read here.",
  cant: "This browser can't open that kind of video. Try it in Chrome on your phone, or in the Camera's settings, turn off “Store videos efficiently” and film again.",
  long: "That's over 3 minutes. Trim it to the flights, then pick it again.",
  broke: "It stopped part way. Try again, or trim the video shorter.",
};

const fixed = (value: number, places: number): string => value.toFixed(places).replace(/^-(0(?:\.0+)?)$/, "$1");
export const metres = (value: number): string => `${fixed(value, value < 9.95 ? 2 : 1)} m`;
export const short = (value: number): string => `${fixed(value, 1)} m`;
export const seconds = (value: number): string => `${fixed(value, 2)} s`;
export const perSecond = (value: number): string => `${fixed(value, 1)} m/s`;
export const degrees = (value: number): string => `${fixed(Math.abs(value), 0)}°`;

export function throwWords(angle: number): string {
  if (Math.abs(angle) < 2.5) return "level";
  return `${degrees(angle)} ${angle > 0 ? "up" : "down"}`;
}

export function storyOf(sums: Sums, at: (seconds: number) => number): string {
  const said: string[] = [];
  if (sums.dropAt !== null) said.push(sums.dropAt < 0.05 ? "The nose dropped as soon as it left." : `The nose dropped ${seconds(sums.dropAt)} in, ${short(at(sums.dropAt))} out.`);
  else if (sums.steepest !== null) said.push("The nose never dropped.");
  if (sums.steepest !== null && sums.steepest > 5) said.push(`At its steepest it came down at ${degrees(sums.steepest)}.`);
  if (sums.glide !== null) said.push(`It went ${fixed(sums.glide, 1)} m for every metre it came down.`);
  return said.join(" ");
}

export function betweenWords(a: { name: string; distance: number; spread: number | null }, b: { name: string; distance: number; spread: number | null }): string {
  const off = a.distance - b.distance;
  const unsure = Math.hypot(a.spread ?? 0, b.spread ?? 0);
  if (Math.abs(off) <= unsure) return `Too close to call: ${short(Math.abs(off))} apart, and these are only good to about ${short(unsure)}.`;
  const [far, near] = off > 0 ? [a, b] : [b, a];
  return `${far.name} went ${short(Math.abs(off))} further than ${near.name}.`;
}

export const dayOf = (iso: string): string => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(",", "");
