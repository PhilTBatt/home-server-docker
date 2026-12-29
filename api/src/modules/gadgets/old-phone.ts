import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { titleOfTarget } from "../wall/moves.js";
import { kindButtons, type ButtonSet } from "./defaults.js";
import { gadgetIdPattern, type Gadget } from "./gadgets.js";
import { moveOf, type MoveRef } from "./moves.js";
import { oldPhonesOff, picoOff } from "./pico-routes.js";
import type { Presses } from "./presses.js";
import { gadgetNotSaved, gadgetOf, gadgetOnly, gadgetsGuest, gadgetsLocked, gadgetUnknown, refusedTap, type GadgetsOptions } from "./routes.js";
import type { FollowShown } from "./screen.js";

export const oldPhoneKind = "oldphone";
export const codeLastsMs = 600_000;
export const mostWrongCodes = 5;
export const codePattern = /^\d{8}$/;
export const joinBodyLimit = 256;
export const notOldPhone = { error: "That gadget isn't an old phone or tablet, so it doesn't join with a code" };
export const joinShape = { error: "Type the 8 numbers from the Gadgets page" };
export const joinWrong = { error: "That code isn't right, or it's run out. Get a new one from the Gadgets page" };
export const joinPlain = { error: "An old phone joins over https only: put https:// in front of the address" };

type Held = { id: string; hash: Buffer; until: number; wrong: number };
export type JoinCodes = { make(id: string, now: number): { code: string; seconds: number }; take(code: string, now: number): string | null; forget(id: string): void; clear(): void; waiting(now: number): boolean };

const hashed = (code: string): Buffer => createHash("sha256").update(code).digest();

export function createJoinCodes(newCode: () => string = () => String(randomInt(0, 100_000_000)).padStart(8, "0")): JoinCodes {
  let held: Held | null = null;
  return {
    make(id, now) {
      const code = newCode();
      held = { id, hash: hashed(code), until: now + codeLastsMs, wrong: 0 };
      return { code, seconds: codeLastsMs / 1000 };
    },
    take(code, now) {
      if (held === null || now >= held.until) {
        held = null;
        return null;
      }
      if (!timingSafeEqual(hashed(code), held.hash)) {
        if (++held.wrong >= mostWrongCodes) held = null;
        return null;
      }
      const { id } = held;
      held = null;
      return id;
    },
    forget(id) {
      if (held?.id === id) held = null;
    },
    clear() {
      held = null;
    },
    waiting: (now) => held !== null && now < held.until,
  };
}

export function refName(ref: MoveRef | undefined, guest = false): string | null {
  const move = ref === undefined ? null : moveOf(ref.move);
  if (ref === undefined || move === null) return null;
  if (move.takes === undefined || ref.with === undefined || move.takes === "playlist" || move.takes === "set") return move.name;
  if (guest && (move.takes === "page" || move.takes === "scene")) return move.name;
  if (move.takes === "page") return `Open ${titleOfTarget(String(ref.with))}`;
  if (move.takes === "minutes") return `${ref.with} minute timer`;
  if (move.takes === "percent") return `${move.name} ${ref.with}%`;
  const scene = String(ref.with).replaceAll("-", " ");
  return scene.charAt(0).toUpperCase() + scene.slice(1);
}

export type PageButton = { id: string; name: string; hold: string | null };

export function pageButtons(sets: Readonly<Record<string, ButtonSet>>, guest = false): PageButton[] {
  return kindButtons[oldPhoneKind].flatMap((id) => {
    const press = refName(sets[id]?.press, guest);
    const hold = refName(sets[id]?.hold, guest);
    const name = press ?? hold;
    return name === null ? [] : [{ id, name, hold: press === null ? null : hold }];
  });
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const calendar = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });

export type OldPhoneOptions = Pick<GadgetsOptions, "gadgets" | "origins" | "guest" | "locked" | "now"> & { on: boolean; joins: boolean; server?: string; codes: JoinCodes; presses: Pick<Presses, "buttonsOf">; followed: (gadget: Gadget) => Promise<{ follow: FollowShown }> | undefined; heard: (id: string) => void };

export const oldPhoneRoutes: FastifyPluginAsync<OldPhoneOptions> = async (app, options) => {
  const { gadgets, codes } = options;
  const now = options.now ?? (() => new Date());

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.post<{ Params: { id: string } }>("/:id/code", { bodyLimit: 64, logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (!options.joins) return reply.code(404).send(oldPhonesOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = gadgetIdPattern.test(request.params.id) ? gadgets.find(request.params.id) : null;
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (gadget.kind !== oldPhoneKind) return reply.code(409).send(notOldPhone);
    return { id: gadget.id, ...codes.make(gadget.id, now().getTime()), ...(options.server ? { server: options.server } : {}) };
  });

  app.post("/join", { bodyLimit: joinBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    if (!options.joins) return reply.code(404).send(oldPhonesOff);
    if (request.protocol !== "https") return reply.code(403).send(joinPlain);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const body = request.body as Record<string, unknown> | null;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).join(",") !== "code" || typeof body.code !== "string" || !codePattern.test(body.code)) return reply.code(400).send(joinShape);
    const at = now();
    const waiting = codes.waiting(at.getTime());
    const id = codes.take(body.code, at.getTime());
    const gadget = id === null ? null : gadgets.find(id);
    if (gadget === null) {
      if (waiting) app.log.warn({ gadgets: { event: "wrong code" } }, "something tried to join as an old phone with a code that isn't right or has run out");
      return reply.code(401).send(joinWrong);
    }
    const token = await gadgets.reissue(gadget.id, at);
    if (token === "unknown") return reply.code(401).send(joinWrong);
    if (token === "not saved") return reply.code(500).send(gadgetNotSaved);
    app.log.info({ gadgets: { event: "joined", kind: gadget.kind } }, "an old phone or tablet joined with its code");
    return reply.code(201).send({ id: gadget.id, token, name: gadget.name });
  });

  app.get("/page", { logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(picoOff);
    const gadget = gadgetOf(gadgets, request.caller, request.headers.authorization);
    if (gadget === null || gadget.kind !== oldPhoneKind) return reply.code(403).send(gadgetOnly);
    options.heard(gadget.id);
    const at = now();
    const always = { name: gadget.name, time: clock.format(at), day: calendar.format(at).replace(",", "") };
    if (options.locked()) return { ...always, state: "locked", title: "", under: "", buttons: [] };
    const shown = (await options.followed(gadget))?.follow;
    return { ...always, state: options.guest() ? "guest" : "ok", title: shown?.title ?? "", under: shown?.under ?? "", buttons: pageButtons(options.presses.buttonsOf(gadget), options.guest()) };
  });
};
