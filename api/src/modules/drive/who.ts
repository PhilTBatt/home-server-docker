import type { FastifyRequest } from "fastify";
import type { Gadget, GadgetKind } from "../gadgets/gadgets.js";

export const driveKinds = ["robot", "nunchuk", "camera", "controller", "handheld"] as const satisfies readonly GadgetKind[];
export type DriveKind = (typeof driveKinds)[number];
export type DriveCaller = "login" | "hub" | "jarvis" | "wall" | DriveKind;

export const mayDrive = {
  "GET /drive": ["login", "hub", "jarvis", "wall", "controller", "handheld"],
  "GET /drive/live": ["login", "wall", "controller", "handheld"],
  "POST /drive/start": ["login", "hub", "jarvis", "controller", "handheld"],
  "POST /drive/stop": ["login", "hub", "jarvis", "robot", "nunchuk", "controller", "handheld"],
  "PUT /drive/setup": ["login"],
  "POST /drive/view": ["login", "controller", "handheld"],
  "POST /drive/menu": ["login", "controller", "handheld"],
  "POST /drive/wiring": ["login", "controller"],
  "POST /drive/sticks": ["login", "nunchuk", "controller", "handheld"],
  "POST /drive/hand": ["login", "nunchuk"],
  "GET /drive/hand": ["login"],
  "PUT /drive/hand": ["login"],
  "POST /drive/robot": ["login", "robot"],
  "POST /drive/cameras/:id/ready": ["login", "camera"],
  "POST /drive/cameras/:id/frame": ["login", "camera"],
  "GET /drive/cameras/:id/frame": ["login", "wall", "handheld"],
  "GET /drive/race": ["login", "wall"],
  "POST /drive/race": ["login"],
  "POST /drive/film": ["login"],
  "GET /drive/himself": ["login", "wall", "jarvis"],
  "GET /drive/himself/live": ["login", "wall"],
  "GET /drive/himself/frame": ["login", "wall"],
  "POST /drive/himself/go": ["jarvis"],
  "POST /drive/himself/look": ["jarvis"],
  "POST /drive/himself/plan": ["jarvis"],
  "POST /drive/himself/move": ["jarvis"],
  "POST /drive/himself/hold": ["jarvis"],
  "POST /drive/himself/end": ["login", "jarvis"],
  "GET /drive/wander": ["login", "wall"],
  "POST /drive/wander/start": ["login"],
  "POST /drive/wander/keep": ["login"],
  "POST /drive/wander/stop": ["login", "hub", "jarvis", "robot", "nunchuk", "controller", "handheld"],
  "GET /drive/logs": ["login", "hub", "jarvis"],
  "GET /drive/logs/:id": ["login"],
  "DELETE /drive/logs/:id": ["login"],
  "GET /drive/logs/:id/film": ["login"],
  "GET /drive/logs/:id/film/:n": ["login"],
  "DELETE /drive/logs/:id/film": ["login"],
} as const satisfies Readonly<Record<string, readonly DriveCaller[]>>;
export type DriveRoute = keyof typeof mayDrive;

const routes = Object.entries(mayDrive) as [DriveRoute, readonly DriveCaller[]][];
export const driveModeKeys: readonly string[] = routes.map(([route]) => route);
export const notYourKey = { error: "That key may not do that" };
export const driveModeWallReads: readonly string[] = routes.filter(([, who]) => who.includes("wall")).map(([route]) => route);

export type Asker = { who: DriveCaller; gadget: Gadget | null };

export function askerOf(request: Pick<FastifyRequest, "caller">, gadget: Gadget | null): Asker | null {
  const { caller } = request;
  if (caller === "login" || caller === "hub" || caller === "jarvis" || caller === "wall") return { who: caller, gadget: null };
  const kind = caller === "gadget" && gadget !== null ? driveKinds.find((one) => one === gadget.kind) : undefined;
  return kind === undefined ? null : { who: kind, gadget };
}

export function mayUse(route: DriveRoute, who: DriveCaller): boolean {
  return (mayDrive[route] as readonly DriveCaller[]).includes(who);
}
