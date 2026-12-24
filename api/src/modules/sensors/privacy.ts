import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { boardsFile, mostBoards, type Boards } from "./boards.js";
import { recentMs } from "./recent.js";
import { keptMs, readingsFile, stepMs, type Sensors } from "./sensors.js";

export function sensorsStore(parts: { boards: Boards; sensors: Sensors }, files: { boards?: string; readings?: string | null } = {}): PersonalStore {
  const readings = files.readings === undefined ? readingsFile : files.readings;
  return {
    id: "sensors",
    title: "Your sensor boards' readings",
    holds: "What each sensor board last sent (temperature, humidity, pressure, light, last movement, a door or window open or shut and since when) and temperature, humidity and pressure each quarter hour. Forgetting keeps the boards and their tokens",
    kept: `The last ${keptMs / 3_600_000} hours in ${stepMs / 60_000} minute steps, for up to ${mostBoards} boards (sensor-readings.json), and every reading of the last ${recentMs / 60_000} minutes in memory only; the boards until you remove them (sensor-boards.json)`,
    place: "disk",
    async count() {
      const held = parts.sensors.kept();
      return { items: held.items, unit: "readings", bytes: await bytesOn([...(readings === null ? [] : [readings]), files.boards ?? boardsFile]), oldest: held.oldest };
    },
    async forget() {
      await parts.sensors.forget();
      return "forgot";
    },
  };
}
