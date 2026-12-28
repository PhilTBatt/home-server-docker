import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Features } from "../../config.js";
import type { Chores, Requested } from "../chores/chores.js";
import { flippingOf, type JarvisSwitches } from "../wall/switchboard.js";
import type { JarvisVolumes } from "../wall/jarvis-volumes.js";
import { generalPage, jarvisSoon, type GeneralFacts, type GeneralGroup } from "./general.js";
import type { Change, CheckAnswer } from "./check.js";
import { createFlipRepeats, flipBody, flipBodyOf, flipCallers, flipElsewhere, flipGuest, flipNotRunning, flipOff, flipRepeatRounds, flipRequestBad, flipRequestOf, flipRequestReused, flipWontStart, fromOwnPage, phoneTap, switchState, type FlipRepeats } from "./flip.js";
import { settingsPage } from "./page.js";
import { withWaiting } from "./waiting.js";
import type { Seen } from "./registry.js";
import { switchesSaid, type Described } from "./described.js";

export const settingsOff = { error: "The Switches page is switched off" };
export const settingsReaders = { error: "The settings are read from the phone or with the hub's or Jarvis's token, never the wall's" };
export const generalOff = { error: "The Settings page is switched off" };
export const generalReaders = { error: "The Settings page is read from the phone or with the hub's token, never Jarvis's or the wall's" };
export const describedOff = { error: "The hub has no description of its settings" };
export const describedReaders = { error: "The described settings are read from the phone or with the hub's token, never Jarvis's or the wall's" };
export const settingsGuest = { error: "The hub's in guest mode, so its settings aren't shown until that's off" };

export type SettingsOptions = { seen?: Readonly<Record<string, Seen>>; flip?: boolean; check?: (changes: readonly Change[]) => CheckAnswer; origins?: readonly string[]; chores?: Chores; general?: () => Promise<Omit<GeneralFacts, "switches" | "jarvis" | "his" | "volumes">>; features: Features; jarvisSwitches: JarvisSwitches; jarvisVolumes?: JarvisVolumes; guest: () => boolean; waiting?: GeneralGroup | null; described?: () => Promise<Pick<Described, "place" | "settings" | "missing">>; now?: () => number; startedAt?: number; repeats?: FlipRepeats<Requested> };

export const settingsRoutes: FastifyPluginAsync<SettingsOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.get("/", async (request, reply) => {
    if (options.seen === undefined) return reply.code(404).send(settingsOff);
    if (request.caller !== "hub" && request.caller !== "login" && request.caller !== "jarvis") return reply.code(403).send(settingsReaders);
    if (options.guest()) return reply.code(403).send(settingsGuest);
    return reply.header("cache-control", "no-store").send(settingsPage(options.seen, options.features, options.jarvisSwitches.view(now()), options.flip === true && request.caller !== "jarvis", jarvisSoon(options.startedAt, now())));
  });

  app.get("/general", async (request, reply) => {
    if (options.general === undefined) return reply.code(404).send(generalOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(generalReaders);
    if (options.guest()) return reply.code(403).send(settingsGuest);
    const his = options.jarvisSwitches.view(now());
    const switches = options.seen === undefined ? null : settingsPage(options.seen, options.features, his);
    return reply.header("cache-control", "no-store").send(withWaiting(generalPage({ ...(await options.general()), switches: switches === null ? null : { on: switches.hub.on, off: switches.hub.off }, jarvis: switches === null || switches.jarvis === null ? null : { on: switches.jarvis.on, off: switches.jarvis.off }, his: his === null ? null : Object.fromEntries(his.switches), volumes: options.jarvisVolumes?.view(now()) ?? null, soon: jarvisSoon(options.startedAt, now()) }), options.waiting ?? null));
  });

  app.get("/described", async (request, reply) => {
    if (options.described === undefined || options.seen === undefined) return reply.code(404).send(describedOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(describedReaders);
    if (options.guest()) return reply.code(403).send(settingsGuest);
    const described: Described = { ...(await options.described()), ...switchesSaid(settingsPage(options.seen, options.features, options.jarvisSwitches.view(now()))) };
    return reply.header("cache-control", "no-store").send(described);
  });

  type Refusal = { status: 400 | 403 | 404 | 409; body: { error: string; key?: string } };

  const repeats = options.repeats ?? createFlipRepeats<Requested>();

  function changesOf(request: FastifyRequest): Change[] | Refusal {
    if (options.seen === undefined || options.flip !== true) return { status: 404, body: flipOff };
    if (request.caller !== "hub" && request.caller !== "login") return { status: 403, body: flipCallers };
    if (options.guest()) return { status: 403, body: flipGuest };
    if (!fromOwnPage(request.headers, options.origins ?? [], request.caller === "login")) return { status: 403, body: flipElsewhere };
    const changes = flipBodyOf(request.body);
    if (changes === null) return { status: 400, body: flipBody };
    for (const change of changes) {
      const tap = phoneTap(change.key, change.on);
      if (!tap.allowed) return { status: tap.status, body: { error: tap.why, key: change.key } };
    }
    return changes;
  }

  function askedOf(request: FastifyRequest): { changes: Change[]; check: (changes: readonly Change[]) => CheckAnswer; chores: Chores } | Refusal {
    const { seen, chores, check } = options;
    const changes = changesOf(request);
    if (!Array.isArray(changes)) return changes;
    if (seen === undefined || chores === undefined || check === undefined || flippingOf(options.features) !== "on") return { status: 409, body: flipNotRunning };
    for (const change of changes) {
      const now = switchState(change.key, options.features, seen);
      if (now === null) return { status: 409, body: { error: `${change.key} is set to something that isn't on or off, so it's put right by hand, in the hub's settings file on the server`, key: change.key } };
      if (now === change.on) return { status: 409, body: { error: `${change.key} is already ${change.on ? "on" : "off"}`, key: change.key } };
    }
    return { changes, check, chores };
  }

  app.post("/check", { bodyLimit: 2048 }, async (request, reply) => {
    const asked = askedOf(request);
    if ("status" in asked) return reply.code(asked.status).send(asked.body);
    return reply.header("cache-control", "no-store").send(asked.check(asked.changes));
  });

  app.post("/flip", { bodyLimit: 2048 }, async (request, reply) => {
    const wanted = changesOf(request);
    if (!Array.isArray(wanted)) return reply.code(wanted.status).send(wanted.body);
    const page = flipRequestOf(request.headers);
    if (page === null) return reply.code(400).send(flipRequestBad);
    const same = JSON.stringify(wanted);
    const key = `${request.caller} ${page}`;
    const earlier = () => (page === undefined ? undefined : repeats.find(key, same, now()));
    for (let before = earlier(), rounds = 0; before !== undefined; before = earlier(), rounds++) {
      if (before === "other") return reply.code(400).send(flipRequestReused);
      if (rounds === flipRepeatRounds) break;
      const first = await before;
      if (first !== null) {
        request.log.info({ flip: { repeat: true, caller: request.caller, id: first.id } }, "the Switches page's request came again, so it got the first one's answer");
        return first;
      }
    }
    const asked = askedOf(request);
    if ("status" in asked) return reply.code(asked.status).send(asked.body);
    const check = asked.check(asked.changes);
    if (!check.ok) return reply.code(409).send({ ...flipWontStart, check });
    if (asked.chores.apply === undefined) return reply.code(409).send(flipNotRunning);
    const applying = asked.chores.apply(asked.changes, new Date(now()));
    if (page !== undefined) repeats.keep(key, same, applying.then((given) => ("refused" in given ? null : given), () => null), now());
    const requested = await applying;
    if ("refused" in requested) return reply.code(requested.status).send({ error: requested.refused });
    request.log.info({ flip: { changes: asked.changes.map((change) => `${change.key}=${change.on ? "on" : "off"}`), caller: request.caller, id: requested.id } }, "switch changes asked for from the Switches page");
    return requested;
  });
};
