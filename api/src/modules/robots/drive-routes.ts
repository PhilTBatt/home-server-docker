import { PassThrough } from "node:stream";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { withAside } from "../../aside.js";
import type { Caller } from "../../caller.js";
import type { ButtonSet } from "../gadgets/defaults.js";
import type { Gadget, Gadgets } from "../gadgets/gadgets.js";
import { gadgetOf, gadgetOnly } from "../gadgets/routes.js";
import { cantDrive, controlsFor, readControls } from "./controls.js";
import { drivePageMs, readSticks, type Drive, type PadSeen, type Screen, type ToScreen } from "./drive.js";
import type { KeptControls } from "./kept-controls.js";
import { robotIdPattern, robotsFileBad, type RobotStore } from "./store.js";
import { wallSays, type WallOpened } from "./wall.js";

export const driveWallReads: readonly string[] = ["GET /robots/drive/live"];
export const sticksRoutes: readonly string[] = ["GET /gadgets/sticks", "POST /gadgets/sticks"];
export const takenButtons: readonly string[] = ["a", "lt", "rt", "stick-up", "stick-down", "stick-left", "stick-right", "rstick-up", "rstick-down", "rstick-left", "rstick-right"];
export const leaveButtons: readonly string[] = ["b", "y"];
export const smallBody = 2 * 1024;
export const sticksBody = 256;

export const driveOwn = { error: "Only the hub's token or a login may ask about driving a robot" };
export const driveCallers = { error: "Only a login, the hub's token or Jarvis may put a robot on the wall to drive" };
export const driveScreens = { error: "Only a screen of the wall's or a login may follow a robot being driven" };
export const controlsPhone = { error: "Only the phone's login may choose what a robot's sticks do" };
export const driveShape = { error: 'Send { robot }: a saved robot\'s id, or "open" for the one open in the studio' };
export const controlsShape = { error: "Send { controls }: for each motor's joint { to, flip }, or null to put them back" };
export const sticksShape = { error: "Send { s, a }: s is left x, left y, right x, right y from -1 to 1 and the two triggers from 0 to 1, and a is how many times A has been pressed. While drive mode's on, b adds up the buttons held: 1 next view, 2 menu, 4 slower, 8 faster, 16 leave" };
export const sticksAfter = { error: "after is the rev the last answer gave, or left out" };
export const sticksPads = { error: "Only the service that reads game controllers sends sticks" };
export const notDriving = { error: "No robot is being driven on the wall" };
export const driveGuest = { error: "The hub's in guest mode, so robots aren't driven until that's off" };
export const driveLocked = { error: "The hub's locked down, so robots aren't driven until that's undone" };
export const noRobot = { error: "There's no saved robot with that id" };
export const noneOpen = { error: "No robot is open in the studio, so say which one" };
export const controlsNotSaved = { error: "What its sticks do couldn't be saved" };
export const padWords: Readonly<Record<PadSeen, string>> = {
  there: "Your controller's connected.",
  none: "No controller is connected yet. Turn yours on and it joins in by itself.",
  old: "Your controller's connected, but its service on the server is an older one that can't send how far a stick is pushed. It needs installing again: README's “A game controller” has the two lines.",
};

export type DriveRouteOptions = { drive: Drive; store: Pick<RobotStore, "get" | "opened" | "damaged">; kept: KeptControls; guest: () => boolean; locked: () => boolean; openWall?: (by: "jarvis" | "wand", forMs?: number) => Exclude<WallOpened, "off"> };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const only = (value: unknown, key: string): value is Record<string, unknown> => isObject(value) && Object.keys(value).join(",") === key;

export function claimed(drive: Drive, press: { gadget: Pick<Gadget, "kind">; button: string }): ButtonSet | null {
  if ((press.gadget.kind !== "pad" && press.gadget.kind !== "clipon") || drive.current() === null) return null;
  if (leaveButtons.includes(press.button)) return { press: { move: "close" } };
  if (!takenButtons.includes(press.button)) return null;
  if (press.gadget.kind === "pad") drive.pressed();
  return {};
}

export function screenOn(stream: PassThrough): Screen {
  let full = false;
  let late: string | null = null;
  const write = (text: string): void => {
    if (!stream.writableEnded && !stream.destroyed) full = !stream.write(text);
  };
  stream.on("drain", () => {
    full = false;
    if (late === null) return;
    const text = late;
    late = null;
    write(text);
  });
  return {
    send(message: ToScreen) {
      const text = `data: ${JSON.stringify(message)}\n\n`;
      if (full && "s" in message) late = text;
      else write(text);
    },
    beat: () => write(":\n\n"),
    close: () => void stream.end(),
  };
}

export const driveRoutes: FastifyPluginAsync<DriveRouteOptions> = async (app, options) => {
  const { drive, store, kept } = options;
  const isOwn = (caller: Caller): boolean => caller === "login" || caller === "hub";
  const shut = (reply: FastifyReply): FastifyReply | null => (options.locked() ? reply.code(423).send(driveLocked) : options.guest() ? reply.code(409).send(driveGuest) : null);
  const viewOf = () => {
    const going = drive.current();
    const pad = drive.pad();
    return { driving: going === null ? null : { robot: going.robot.id, name: going.robot.name, since: going.since }, pad, padSay: padWords[pad] };
  };
  const isOlder = async (): Promise<boolean> => {
    const going = drive.current();
    if (going === null) return false;
    const saved = await store.get(going.robot.id).catch(() => null);
    return saved !== null && saved.rev !== going.robot.rev && JSON.stringify(saved.robot) !== JSON.stringify(going.robot.robot);
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/drive", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(driveOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const older = await isOlder();
    return reply.send({ ...viewOf(), ...(older ? { older } : {}) });
  });

  app.post("/drive", { bodyLimit: smallBody }, async (request, reply) => {
    if (!isOwn(request.caller) && request.caller !== "jarvis") return reply.code(403).send(driveCallers);
    if (shut(reply) !== null) return reply;
    const body = request.body;
    if (!only(body, "robot") || typeof body.robot !== "string" || (body.robot !== "open" && !robotIdPattern.test(body.robot))) return reply.code(400).send(driveShape);
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    const saved = body.robot === "open" ? await store.opened() : await store.get(body.robot);
    if (saved === null) return reply.code(404).send(body.robot === "open" ? noneOpen : noRobot);
    const own = await kept.of(saved.id);
    const cant = cantDrive(saved.robot, controlsFor(saved.robot, own));
    if (cant !== null) return reply.code(409).send({ error: cant });
    const opened: WallOpened = options.openWall?.(request.caller === "jarvis" ? "jarvis" : "wand", drivePageMs) ?? "off";
    if (opened !== "opened") return reply.send({ shown: false, wall: opened, say: wallSays[opened], ...viewOf() });
    drive.start({ id: saved.id, name: saved.name, rev: saved.rev, robot: saved.robot }, own);
    app.log.info({ robots: { step: "drive", id: saved.id } }, "a robot is being driven on the wall");
    const view = viewOf();
    return reply.send({ shown: view.driving !== null, wall: opened, say: `${saved.name} is on the wall. ${view.padSay}`, ...view });
  });

  app.post("/drive/stop", { bodyLimit: smallBody }, async (request, reply) => {
    if (!isOwn(request.caller) && request.caller !== "jarvis") return reply.code(403).send(driveCallers);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    const stopped = drive.stop("stopped");
    return reply.send({ stopped, ...viewOf() });
  });

  app.get<{ Querystring: { moving?: string } }>("/drive/live", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "wall" && !isOwn(request.caller)) return reply.code(403).send(driveScreens);
    if (shut(reply) !== null) return reply;
    if (drive.current() === null) return reply.code(404).send(notDriving);
    if (request.query.moving === "yes" && request.caller === "login") drive.moving();
    const stream = new PassThrough();
    const leave = drive.screen(screenOn(stream));
    reply.raw.on("close", () => {
      leave();
      stream.destroy();
    });
    return reply.type("text/event-stream").send(stream);
  });

  app.get<{ Params: { id: string } }>("/:id/controls", async (request, reply) => {
    if (!isOwn(request.caller)) return reply.code(403).send(driveOwn);
    if (request.caller !== "login" && shut(reply) !== null) return reply;
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    if (!robotIdPattern.test(request.params.id) || (await store.get(request.params.id)) === null) return reply.code(404).send(noRobot);
    return reply.send({ controls: await kept.of(request.params.id), ...withAside(await kept.aside?.()) });
  });

  app.put<{ Params: { id: string } }>("/:id/controls", { bodyLimit: smallBody }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(controlsPhone);
    if (await store.damaged()) return reply.code(409).send(robotsFileBad);
    if (!robotIdPattern.test(request.params.id) || (await store.get(request.params.id)) === null) return reply.code(404).send(noRobot);
    const body = request.body;
    const controls = only(body, "controls") ? (body.controls === null ? null : readControls(body.controls)) : undefined;
    if (controls === undefined || (controls === null && (body as { controls: unknown }).controls !== null)) return reply.code(400).send(controlsShape);
    try {
      await kept.set(request.params.id, controls);
    } catch {
      return reply.code(500).send(controlsNotSaved);
    }
    drive.controls(request.params.id, controls);
    return reply.send({ controls });
  });
};

export const sticksRoute: FastifyPluginAsync<{ drive: Drive; gadgets: Gadgets }> = async (app, options) => {
  const { drive, gadgets } = options;
  const refused = (request: FastifyRequest): object | null => {
    const gadget = gadgetOf(gadgets, request.caller, request.headers.authorization);
    return gadget === null ? gadgetOnly : gadget.kind === "pad" ? null : sticksPads;
  };

  app.get<{ Querystring: { after?: string } }>("/sticks", { logLevel: "warn" }, async (request, reply) => {
    const no = refused(request);
    if (no !== null) return reply.code(403).send(no);
    const { after } = request.query;
    if (after !== undefined && !/^\d{1,12}$/.test(after)) return reply.code(400).send(sticksAfter);
    const told = await drive.ask(after === undefined ? -1 : Number(after), (leave) => void reply.raw.on("close", leave));
    return reply.header("cache-control", "no-store").send(told);
  });

  app.post("/sticks", { bodyLimit: sticksBody, logLevel: "warn" }, async (request, reply) => {
    const no = refused(request);
    if (no !== null) return reply.code(403).send(no);
    const read = readSticks(request.body);
    if (read === null) return reply.code(400).send(sticksShape);
    return reply.header("cache-control", "no-store").send(drive.sticks(read.sticks, read.again, read.held));
  });
};
