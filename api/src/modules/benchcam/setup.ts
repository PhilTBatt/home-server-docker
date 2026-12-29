import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Walk } from "../guides/walk.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { createCameraDesk, type CameraDesk } from "./desk.js";
import { createLookCount, mostLooksADay, type LookCount } from "./looks.js";
import { cameraRoutes, type BenchPieces } from "./routes.js";
import type { LookAnswer, LookPiece } from "./types.js";
import { createWalkLink } from "./walk-link.js";
import { comeToBench } from "./words.js";

export { benchFrameRead } from "./routes.js";

export const benchNote: Notification = {
  title: "Build with Jarvis",
  message: comeToBench,
  tags: "camera",
  priority: 4,
  unbatched: true,
  click: `${appLinks.home}benchcam.html`,
};

export type CameraSetup = {
  prefix: string;
  on: boolean;
  walk: Walk;
  looksOn: boolean;
  looksFile?: string;
  jarvisToken: boolean;
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  whenLocked?: (listener: () => void) => void;
  ownerOf: (request: FastifyRequest) => Promise<string>;
  pieces?: BenchPieces & { says(answer: LookAnswer, piece: LookPiece): string };
  send?: (notification: Notification) => Promise<void>;
  changed?: () => void;
  showWall?: () => void;
  wallShows?: () => boolean;
  now?: () => number;
};
export type Bench = { desk: CameraDesk; looks: LookCount };

export function setUpBenchCamera(app: FastifyInstance, options: CameraSetup): Bench {
  const looks = createLookCount(mostLooksADay, options.looksFile, (line) => app.log.warn({ bench: { event: "look count" } }, line));
  const now = options.now ?? (() => Date.now());
  const desk = createCameraDesk({ link: createWalkLink(options.walk), looksOn: options.looksOn, count: looks, pieceSays: options.pieces?.says, changed: options.changed, now });
  options.whenLocked?.(() => desk.end("locked", now()));
  const { send } = options;
  app.register(cameraRoutes, {
    prefix: options.prefix,
    on: options.on,
    desk,
    origins: options.origins,
    jarvisToken: options.jarvisToken,
    guest: options.guest,
    locked: options.locked,
    ownerOf: options.ownerOf,
    openGuide: () => options.walk.open(),
    pieces: options.pieces,
    buzz: send === undefined ? undefined : () => send(benchNote).then(() => true, () => false),
    ticked: options.changed,
    showWall: options.showWall,
    wallShows: options.wallShows,
    now,
  });
  return { desk, looks };
}
