import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { controlsFile } from "./kept-controls.js";
import { mostRuns, runsFolder, type RunStore } from "./runs.js";
import { mostRobots, robotsFile, type RobotStore } from "./store.js";

export function robotsPersonal(store: RobotStore, runs: RunStore, stop: () => Promise<void>, file = robotsFile, folder = runsFolder, controls = controlsFile): PersonalStore {
  return {
    id: "robots",
    title: "Your robots and their runs",
    holds: "Each robot saved in the robotics studio (name, parts, joints, brain, and what the sticks do when you drive it), your tries at the challenges, and each evolution run: name, settings, the robot it started from and the best of each generation",
    kept: `Until you remove them in the studio or forget them here, up to ${mostRobots} robots (robots.json and robots-controls.json) and ${mostRuns} runs (robots-runs)`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      const lines = await runs.kept().catch(() => null);
      const oldest = [held?.oldest, lines?.oldest].filter((one): one is string => typeof one === "string").sort()[0] ?? null;
      return { items: held === null || lines === null ? null : held.items + lines.items, unit: "robots, tries and runs", bytes: await bytesOn([file, folder, controls]), oldest };
    },
    async forget() {
      await stop();
      await runs.forget();
      await store.forget();
      return "forgot";
    },
  };
}
