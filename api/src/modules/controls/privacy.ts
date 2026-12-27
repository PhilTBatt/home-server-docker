import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { missedDays, missedFile, type Missed } from "./missed.js";

export function missedStore(missed: Missed, file: string = missedFile): PersonalStore {
  const held = (now: Date) => missed.view(now).days;
  return {
    id: "wall-missed",
    title: "Presses that did nothing on the wall",
    holds: "How many times a day a press on a controller, the TV's remote or the phone's trackpad did nothing on the wall, by page and why; never which button, or the time",
    kept: `The last ${missedDays} days (wall-missed.json)`,
    place: "disk",
    shown: () => held(new Date()).length > 0,
    async count(now) {
      const days = held(now);
      const oldest = days.at(-1)?.day;
      return { items: days.length, unit: "days", bytes: await bytesOn([file]), oldest: oldest === undefined ? null : `${oldest}T00:00:00.000Z` };
    },
    async forget() {
      await missed.forget();
      return "forgot";
    },
  };
}
