import type { FastifyInstance } from "fastify";
import type { PersonalStore } from "../privacy/stores.js";
import { createEvolver, type Evolver } from "./evolver.js";
import { robotsPersonal } from "./privacy.js";
import { robotRoutes } from "./routes.js";
import { createRunner, type Ping, type Runner } from "./runner.js";
import { createRunStore, type RunStore } from "./runs.js";
import { createRobotStore, type RobotStore } from "./store.js";
import type { LookReader } from "../look/types.js";
import { createRobotWall, robotsLook, type RobotWall, type WallOpened } from "./wall.js";

export type RobotParts = { store?: RobotStore; runs?: RunStore; evolver?: Evolver; file?: string; folder?: string };
export type RobotSet = { store: RobotStore; runs: RunStore; runner: Runner; evolver: Evolver; personal: PersonalStore; wall: RobotWall; look: LookReader };
export type RobotSetUp = { prefix: string; parts?: RobotParts; guest: () => boolean; locked: () => boolean; busy?: () => boolean; ping?: Ping; openWall?: (by: "jarvis" | "wand") => Exclude<WallOpened, "off"> };

export function setUpRobots(app: FastifyInstance, options: RobotSetUp): RobotSet {
  const parts = options.parts ?? {};
  const note = (facts: Record<string, string | number>, line: string): void => app.log.warn({ robots: facts }, line);
  const store = parts.store ?? createRobotStore({ file: parts.file, note });
  const runs = parts.runs ?? createRunStore({ folder: parts.folder, note });
  const evolver = parts.evolver ?? createEvolver();
  const runner = createRunner({ runs, evolver, busy: options.busy, ping: options.ping, note });
  const wall = createRobotWall();
  app.register(robotRoutes, { prefix: options.prefix, store, runs, runner, evolver, guest: options.guest, locked: options.locked, wall, openWall: options.openWall });
  app.addHook("onReady", async () => {
    await runner.resume().catch(() => note({ event: "not resumed" }, "the robot runs couldn't be read to carry one on"));
  });
  app.addHook("onClose", async () => {
    runner.close();
  });
  const stop = async (): Promise<void> => {
    const going = runner.active();
    if (going !== null) await runner.stop(going);
  };
  const look = robotsLook({ runs, wall, going: () => runner.active(), paused: () => runner.status().paused });
  return { store, runs, runner, evolver, personal: robotsPersonal(store, runs, stop, parts.file, parts.folder), wall, look };
}
