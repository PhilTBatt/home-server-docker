import { readFileSync } from "node:fs";
import { saveAtomically } from "../auth/sessions.js";
import { readLooksDay, type LookCount } from "../benchcam/looks.js";
import { londonDay } from "../google/calendar.js";

type Day = { date: string; count: number };
const dayMs = 86_400_000;

function kept(file: string, today: string, most: number): Day {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    return { date: today, count: (error as NodeJS.ErrnoException).code === "ENOENT" ? 0 : most };
  }
  const day = readLooksDay(text);
  return day.date === "" || Number.isNaN(Date.parse(day.date)) ? { date: today, count: most } : day;
}

export function createPictureCount(options: { most: number; file?: string; now?: () => number; note?: () => void; save?: (file: string, text: string) => Promise<unknown> }): LookCount {
  const { most, file } = options;
  const save = options.save ?? saveAtomically;
  let day: Day = file === undefined ? { date: "", count: 0 } : kept(file, londonDay(new Date((options.now ?? Date.now)())), most);
  let saving: Promise<unknown> = Promise.resolve();
  let stuck = false;
  let trying = false;
  const turn = (at: number): void => {
    const today = londonDay(new Date(at));
    if (today > day.date) day = { date: today, count: 0 };
    else if (Date.parse(day.date) - Date.parse(today) > dayMs) day = { date: today, count: day.count };
  };
  const keep = (): void => {
    if (file === undefined) return;
    trying = true;
    const text = `${JSON.stringify(day)}\n`;
    saving = saving.then(() => save(file, text)).then(
      () => void (stuck = trying = false),
      () => {
        trying = false;
        if (!stuck) options.note?.();
        stuck = true;
      },
    );
  };
  return {
    most,
    today(at) {
      turn(at);
      if (stuck && !trying) keep();
      return stuck ? most : Math.min(most, day.count);
    },
    spend(at) {
      turn(at);
      if (stuck) {
        keep();
        return false;
      }
      if (day.count >= most) return false;
      day.count += 1;
      keep();
      return true;
    },
  };
}
