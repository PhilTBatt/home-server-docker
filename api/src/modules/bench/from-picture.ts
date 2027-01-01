import type { Adapted } from "./from-walk.js";

export type BenchPicture = { id: string; model: string; title: string; kind: "still" | "turn"; made: string; seconds: number };

const madeDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });
const madeTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function tookWords(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  return whole < 60 ? `${whole} s` : `${Math.round(whole / 60)} min`;
}

export function fromPicture(picture: BenchPicture): Adapted {
  const made = new Date(picture.made);
  return { what: "picture", id: picture.id, title: picture.title, draw: { by: "picture", id: picture.id, film: picture.kind === "turn" }, parts: [], joins: [], steps: [], at: 0, flash: null, notes: [["Made", `${madeDay.format(made)}, ${madeTime.format(made)}`], ["Took", tookWords(picture.seconds)]] };
}
