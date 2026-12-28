import type { FastifyInstance } from "fastify";
import type { PersonalStore } from "../privacy/stores.js";
import type { GadgetsSetUp } from "../gadgets/setup.js";
import { createDrive, type Drive } from "./drive.js";
import { claimed, driveRoutes, sticksRoute } from "./drive-routes.js";
import { createEvolver, type Evolver } from "./evolver.js";
import { createKeptControls, type KeptControls } from "./kept-controls.js";
import { robotsPersonal } from "./privacy.js";
import { robotRoutes } from "./routes.js";
import { createRunner, type Ping, type Runner } from "./runner.js";
import { createRunStore, type RunStore } from "./runs.js";
import { createRobotStore, type RobotStore } from "./store.js";
import type { LookReader } from "../look/types.js";
import { createRobotWall, robotsLook, wallPageId, type RobotWall, type WallOpened } from "./wall.js";

export type RobotParts = { store?: RobotStore; runs?: RunStore; evolver?: Evolver; controls?: KeptControls; file?: string; folder?: string; controlsFile?: string };
export type RobotSet = { store: RobotStore; runs: RunStore; runner: Runner; evolver: Evolver; drive: Drive; personal: PersonalStore; wall: RobotWall; look: LookReader };
export type RobotSetUp = { prefix: string; parts?: RobotParts; guest: () => boolean; locked: () => boolean; busy?: () => boolean; ping?: Ping; openWall?: (by: "jarvis" | "wand", forMs?: number) => Exclude<WallOpened, "off">; held?: () => boolean; pad?: Pick<GadgetsSetUp, "gadgets" | "wallNow" | "takeOver"> };

export function setUpRobots(app: FastifyInstance, options: RobotSetUp): RobotSet {
  const parts = options.parts ?? {};
  const note = (facts: Record<string, string | number>, line: string): void => app.log.warn({ robots: facts }, line);
  const store = parts.store ?? createRobotStore({ file: parts.file, note });
  const runs = parts.runs ?? createRunStore({ folder: parts.folder, note });
  const evolver = parts.evolver ?? createEvolver();
  const runner = createRunner({ runs, evolver, busy: options.busy, ping: options.ping, note });
  const wall = createRobotWall();
  const kept = parts.controls ?? createKeptControls({ file: parts.controlsFile, note });
  const up = (): boolean => options.pad?.wallNow()?.at().open === wallPageId;
  const drive = createDrive({
    up,
    shut: () => options.guest() || options.locked(),
    held: options.held,
    task: (task) => evolver.task(task),
    ended: (why) => {
      app.log.info({ robots: { step: "drive ended", why } }, "a robot is no longer being driven");
      if (why === "quiet" || why === "stopped") options.openWall?.("wand");
      if (why === "shut" && up()) void options.pad?.wallNow()?.move("close", "wand").catch(() => undefined);
    },
  });
  app.register(robotRoutes, { prefix: options.prefix, store, runs, runner, evolver, guest: options.guest, locked: options.locked, wall, openWall: options.openWall, gone: (id) => kept.set(id, null), showing: () => void drive.stop("left") });
  app.register(driveRoutes, { prefix: options.prefix, drive, store, kept, guest: options.guest, locked: options.locked, openWall: options.openWall });
  if (options.pad !== undefined) {
    app.register(sticksRoute, { prefix: "/gadgets", drive, gadgets: options.pad.gadgets });
    options.pad.takeOver((press) => (options.held?.() === true ? null : claimed(drive, press)), () => drive.current() !== null);
  }
  app.addHook("onReady", async () => {
    await runner.resume().catch(() => note({ event: "not resumed" }, "the robot runs couldn't be read to carry one on"));
  });
  app.addHook("preClose", async () => {
    drive.close();
  });
  app.addHook("onClose", async () => {
    runner.close();
  });
  const stop = async (): Promise<void> => {
    const going = runner.active();
    if (going !== null) await runner.stop(going);
  };
  const look = robotsLook({ runs, wall, going: () => runner.active(), paused: () => runner.status().paused, down: () => runner.status().down, driving: () => drive.current() });
  return { store, runs, runner, evolver, drive, personal: robotsPersonal(store, runs, async () => (drive.stop("shut"), await stop(), await kept.forget()), parts.file, parts.folder, parts.controlsFile), wall, look };
}
