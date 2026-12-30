import type { createPython } from "./micropython.js";
import { dirname, join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PersonalStore } from "../privacy/stores.js";
import type { PadAsks } from "../controls/asks.js";
import type { WallDoes } from "../wall/routes.js";
import type { PadHeard, PadService } from "./bluetooth.js";
import { createSavedButtons, type SavedButtons } from "./buttons.js";
import { createCable } from "./cable.js";
import type { ButtonSet } from "./defaults.js";
import { createGadgets, type Gadget, type Gadgets, type GadgetsNote } from "./gadgets.js";
import { houseLevels, houseRunner, type HouseAsk } from "./house-moves.js";
import type { Face } from "./face.js";
import type { Lamp } from "./lamp.js";
import { liveGadget, type LiveGadget } from "./live.js";
import { createRunners, runsAny, type MoveGroup, type Runner } from "./moves.js";
import { createJoinCodes, oldPhoneRoutes } from "./old-phone.js";
import { padRoutes } from "./pad-routes.js";
import { createPads, padsFileName } from "./pads.js";
import { createPairing, type Pairing } from "./pairing.js";
import { isPicoKind } from "./pico.js";
import { picoOff } from "./pico-routes.js";
import { setUpPico, type PicoWiring } from "./pico-wiring.js";
import { createPresses, type OnScreen, type Presses } from "./presses.js";
import { pressRoutes, shownGadget } from "./press-routes.js";
import { gadgetsStore } from "./privacy.js";
import { gadgetAt, ownNets, type Net } from "./reach.js";
import { createRefusedWords, screenParts, type RefusedWords } from "./refused-words.js";
import type { TestReadings } from "./run.js";
import { gadgetsRoutes } from "./routes.js";
import type { FollowOf, ScreenOf } from "./screen.js";
import type { Levels } from "./turns.js";
import { wallRunner } from "./wall-moves.js";

export type GadgetParts = { gadgets?: Gadgets; pairing?: Pairing; file?: string; buttonsFile?: string; nets?: () => readonly Net[]; now?: () => Date; waitMs?: number; partsFile?: string; root?: () => Promise<string | null>; python?: ReturnType<typeof createPython>; later?: (ms: number, work: () => void) => () => void; asks?: (asks: PadAsks) => void };
export type GadgetsWiring = { prefix: string; parts?: GadgetParts; origins: readonly string[]; guest: () => boolean; locked: () => boolean; tabs: () => boolean; as: () => string; pico?: PicoWiring };
export type GadgetsSetUp = {
  gadgets: Gadgets;
  presses: Presses;
  stores: PersonalStore[];
  seen(routeKey: string, bearer: string | undefined, request: FastifyRequest): Gadget | "refused" | null;
  register(group: MoveGroup, runner: Runner): void;
  runnerOf(group: MoveGroup): Runner;
  levels: () => Levels;
  onScreen(screen: OnScreen): void;
  menuUp(up: () => boolean): void;
  takeOver(first: (press: { gadget: Gadget; button: string }) => ButtonSet | null, on?: () => boolean): void;
  heard(id: string): void;
  live(): LiveGadget[];
  wall(does: WallDoes): void;
  wallNow(): WallDoes | undefined;
  screen(of: ScreenOf): void;
  testReadings(minutes: number): TestReadings | undefined;
  forgetPrinted(): void;
  forgetCodes(): void;
  saved: SavedButtons;
  refusedWords: RefusedWords;
  lamp(lamp: Lamp | undefined): void;
  face(face: Face | undefined): void;
  follow(of: FollowOf): void;
  pressedAt(): number | null;
  padsHeard(): PadHeard[];
  padService(): PadService;
};

export async function setUpGadgets(app: FastifyInstance, wiring: GadgetsWiring): Promise<GadgetsSetUp> {
  const note: GadgetsNote = (facts, line) => app.log.warn({ gadgets: facts }, line);
  const gadgets = wiring.parts?.gadgets ?? createGadgets({ file: wiring.parts?.file, note });
  if (wiring.parts?.gadgets === undefined) await gadgets.load();
  const saved = createSavedButtons({ file: wiring.parts?.buttonsFile, note: (line) => app.log.warn({ gadgets: { event: "buttons" } }, line) });
  await saved.load();
  const pairing = wiring.parts?.pairing ?? createPairing();
  const nets = wiring.parts?.nets ?? ownNets;
  const clock = wiring.parts?.now;
  const runners = createRunners();
  let wallDoes: WallDoes | undefined;
  let screenOf: ScreenOf | undefined;
  const ask: HouseAsk = async (method, url, payload) => {
    const reply = await app.inject({ method, url, headers: { authorization: `Bearer ${wiring.as()}` }, ...(payload === undefined ? {} : { payload }) });
    let body: unknown = {};
    try {
      body = reply.json();
    } catch {
      body = {};
    }
    return { code: reply.statusCode, body: typeof body === "object" && body !== null ? body : {} };
  };
  runners.register("wall", wallRunner(() => wallDoes, { tabs: wiring.tabs, guest: wiring.guest }));
  const lit = { ids: [] };
  runners.register("house", houseRunner(ask, { guest: wiring.guest, lit, now: clock === undefined ? undefined : () => clock().getTime() }));
  const levels = houseLevels(ask, { guest: wiring.guest, lit });
  const presses = createPresses({ saved, runners, locked: wiring.locked, levels: () => levels, now: clock === undefined ? undefined : () => clock().getTime(), later: wiring.parts?.later, note: (facts) => app.log.info({ gadgets: { event: "press", ...facts } }, "a gadget's button did something") });
  const cable = createCable({ on: wiring.pico?.on === true, off: picoOff, gadgets, now: clock === undefined ? undefined : () => clock().getTime() });
  gadgets.watch((id) => {
    presses.forget(id);
    cable.forget(id);
    void saved.clear(id);
  });
  const padsAt = wiring.parts?.buttonsFile === undefined ? undefined : join(dirname(wiring.parts.buttonsFile), padsFileName);
  const pads = createPads({ file: padsAt, start: (id) => (saved.readable() ? saved.of(id) : null), now: clock === undefined ? undefined : () => clock().getTime(), note: (line) => app.log.warn({ gadgets: { event: "pads" } }, line) });
  await pads.load();
  presses.keepPads(pads);
  gadgets.watch((id) => void pads.drop(id));
  const shared = { gadgets, pads, origins: wiring.origins, guest: wiring.guest, locked: wiring.locked };
  app.register(padRoutes, { prefix: wiring.prefix, ...shared });
  const pico = await setUpPico(app, { prefix: wiring.prefix, ...shared, now: clock, file: wiring.parts?.partsFile, root: wiring.parts?.root, python: wiring.parts?.python, screen: () => screenOf }, wiring.pico);
  const refusedWords = createRefusedWords({ hasScreen: (gadget) => isPicoKind(gadget.kind) && pico.saved.of(gadget).some((part) => screenParts.includes(part)), now: clock === undefined ? undefined : () => clock().getTime() });
  app.register(gadgetsRoutes, { prefix: wiring.prefix, ...shared, pairing, cable, now: clock, shownOf: (gadget) => ({ ...shownGadget(presses, saved)(gadget), ...pico.shown(gadget) }), mine: pico.mine });
  app.register(pressRoutes, { prefix: wiring.prefix, ...shared, presses, saved, runners, cable, waitMs: wiring.parts?.waitMs, refusedWords, screen: (gadget) => (wiring.pico?.on === true ? (screenOf?.(gadget) ?? pico.followed(gadget)) : undefined) });
  const codes = createJoinCodes();
  gadgets.watch((id) => codes.forget(id));
  app.register(oldPhoneRoutes, { prefix: wiring.prefix, ...shared, on: wiring.pico?.on === true, joins: wiring.pico?.oldPhones === true, server: wiring.pico?.server, codes, presses, followed: pico.followed, heard: pico.heard, now: clock });
  pico.reads((id, yes) => presses.reads(id, yes));
  const padGadgets = () => gadgets.list().filter((gadget) => gadget.kind === "pad");
  return {
    gadgets,
    presses,
    saved,
    refusedWords,
    stores: [gadgetsStore(gadgets, wiring.parts?.file, saved, wiring.parts?.buttonsFile, wiring.parts?.partsFile)],
    seen: (routeKey, bearer, request) => pico.seen(gadgetAt(gadgets, routeKey, bearer, { protocol: request.protocol, ip: request.ip }, nets())),
    register: (group, runner) => runners.register(group, runner),
    runnerOf: (group) => runners.of(group),
    levels: () => levels,
    onScreen: (screen) => presses.onScreen(screen),
    menuUp: (up) => presses.menuUp(up),
    takeOver: (first, on) => presses.takeOver(first, on),
    heard: pico.heard,
    live: () => gadgets.list().map((gadget) => liveGadget(gadget, presses, pico.updateOf(gadget), (clock?.() ?? new Date()).getTime())),
    wall: (does) => void (wallDoes = does),
    wallNow: () => wallDoes,
    forgetPrinted: pico.forgetPrinted,
    forgetCodes: () => codes.clear(),
    screen: (of) => void (screenOf = of),
    lamp: (lamp) => pico.lamp(lamp),
    face: (face) => pico.face(face),
    follow: (of) => pico.follow(of),
    pressedAt: () => gadgets.list().reduce((last: number | null, gadget) => {
      const heardAt = runsAny(gadget.kind) ? presses.heard(gadget.id).heardAt : null;
      return heardAt === null ? last : Math.max(last ?? -Infinity, Date.parse(heardAt));
    }, null),
    testReadings: pico.testReadings,
    padsHeard: () =>
      padGadgets().flatMap((gadget) => {
        const { heardAt, from } = presses.heard(gadget.id);
        const own: PadHeard[] = pads.shown(gadget.id).pads.map((pad) => ({ name: pad.name, at: pad.heardAt, connected: pad.connected > 0 }));
        return from === null && heardAt !== null ? [...own, { name: null, at: heardAt, connected: false }] : own;
      }),
    padService: () => (padGadgets().length === 0 ? "none" : padGadgets().some((gadget) => pads.shown(gadget.id).told === true) ? "on" : "quiet"),
  };
}
