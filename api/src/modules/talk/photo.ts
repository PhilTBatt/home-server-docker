import { randomBytes } from "node:crypto";
import { londonDayOf } from "../rtt/clock.js";

export const photoKeptMs = 2 * 60_000;
export const mostPhotosADay = 30;
export const photoKeyPattern = /^[0-9a-f]{32}$/;

export type HeldPhoto = { bytes: Buffer; width: number; height: number };
export type PhotoHold = {
  hold(owner: string, photo: HeldPhoto, at: number): { key: string } | { refused: "day" };
  ask(key: string, owner: string, at: number): boolean;
  take(key: string, at: number): HeldPhoto | null;
  drop(key: string): void;
  sweep(at: number): void;
  held(): { photos: number; bytes: number; today: number };
};

type Entry = { owner: string; photo: HeldPhoto; at: number; asked: boolean };

export function createPhotoHold(makeKey: () => string = () => randomBytes(16).toString("hex")): PhotoHold {
  const entries = new Map<string, Entry>();
  let day = { date: "", count: 0 };

  function sweep(at: number): void {
    for (const [key, entry] of entries) if (at - entry.at > photoKeptMs || at < entry.at) entries.delete(key);
  }

  return {
    hold(owner, photo, at) {
      sweep(at);
      const date = londonDayOf(at);
      if (day.date !== date) day = { date, count: 0 };
      if (day.count >= mostPhotosADay) return { refused: "day" };
      for (const [key, entry] of entries) if (entry.owner === owner && !entry.asked) entries.delete(key);
      day.count += 1;
      const key = makeKey();
      entries.set(key, { owner, photo, at, asked: false });
      return { key };
    },
    ask(key, owner, at) {
      sweep(at);
      const entry = entries.get(key);
      if (entry === undefined || entry.owner !== owner || entry.asked) return false;
      entry.asked = true;
      entry.at = at;
      return true;
    },
    take(key, at) {
      sweep(at);
      const entry = entries.get(key);
      if (entry === undefined || !entry.asked) return null;
      entries.delete(key);
      return entry.photo;
    },
    drop(key) {
      entries.delete(key);
    },
    sweep,
    held: () => ({ photos: entries.size, bytes: [...entries.values()].reduce((sum, entry) => sum + entry.photo.bytes.length, 0), today: day.count }),
  };
}
