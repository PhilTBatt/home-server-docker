import type { FastifyInstance } from "fastify";
import type { GadgetsSetUp } from "../gadgets/setup.js";
import type { Gadget } from "../gadgets/gadgets.js";
import { kindDefaults, type ButtonSet } from "../gadgets/defaults.js";
import type { RunAsk, RunDone } from "../gadgets/moves.js";
import type { MenuGroup } from "../gadgets/tv-moves.js";
import type { JarvisDesk } from "../wall/jarvis.js";
import { pageShownMs, shownMsOf } from "../wall/pages.js";
import { askWords, yesKinds, type PadAsks } from "./asks.js";
import { menuOf, type Menu, type MenuParts } from "./menu.js";
import { createMissed, type Missed } from "./missed.js";
import { createMenuOrder, usualOrder, type MenuOrderStore } from "./order.js";
import { createTwice, padHereRoutes } from "./pad-here.js";
import { controlsLocked, controlsPhoneOnly, controlsRoutes, controlsWallOff, noScreen, phoneGadget, type ControlsRouteParts, type Favourites } from "./routes.js";
import { byOf, createControls, type By, type Controls, type StepDo, type WallControls } from "./steps.js";

export const screenDos: Readonly<Record<string, StepDo>> = { "menu-up": "up", "menu-down": "down", "menu-left": "left", "menu-right": "right", pick: "choose", close: "back", "menu-close": "back", menu: "menu", "all-of-it": "all", "what-buttons-do": "buttons", "tell-me-more": "more" };
export const placeDos: Readonly<Record<string, StepDo>> = { "previous-tab": "lb", "next-tab": "rb" };
export const stepSaid: Readonly<Record<StepDo, string>> = { up: "Up", down: "Down", left: "Left", right: "Right", choose: "Chosen", back: "Back", more: "Tell me more", all: "What you can do with it", menu: "The menu", buttons: "What every button does", lb: "The place before", rb: "The next place", used: "" };
export const toldKinds: readonly Gadget["kind"][] = ["pad", "controller", "clipon"];
export const notTold: readonly string[] = ["talk"];
export const tabMoves: readonly string[] = ["next-tab", "previous-tab"];
export const touchButton = "touch";
export const usedNowMs = 2_000;
export const screenAwayMs = 10 * 60_000;

export type ControlsWiring = {
  prefix: string;
  on: boolean;
  gadgets: Pick<GadgetsSetUp, "gadgets" | "presses" | "onScreen" | "runnerOf" | "wallNow" | "menuUp">;
  desk: JarvisDesk;
  tvUp: () => boolean;
  menu: Omit<MenuParts, "order" | "guest">;
  asks?: PadAsks;
  says: ControlsRouteParts["says"];
  pageThere: (id: string) => boolean;
  favourites: () => Favourites;
  aside?: <T extends { code: number }>(id: string, work: () => Promise<T>) => Promise<T>;
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  now?: () => number;
  orderFile?: string;
  missedFile?: string;
  polled?: () => void;
};
export type ControlsSetUp = { controls: Controls; order: MenuOrderStore; missed: Missed; wall: WallControls; over: () => boolean; menu: () => Promise<Menu>; drawn: () => Promise<{ at: string | null; groups: MenuGroup[] } | null>; step: (what: StepDo, gadget: Gadget, by: By) => Promise<RunDone> | null; told: (name: string, away: boolean, by?: By) => void; first: (ask: RunAsk, by: By) => Promise<RunDone> | RunDone | null };

export function setUpControls(app: FastifyInstance, wiring: ControlsWiring): ControlsSetUp {
  const now = wiring.now ?? (() => Date.now());
  const controls = createControls({ stir: () => wiring.desk.stir() });
  const order = createMenuOrder({ file: wiring.orderFile, note: (line) => app.log.warn({ controls: { event: "order" } }, line) });
  const missed = createMissed({ file: wiring.missedFile, note: (line) => app.log.warn({ controls: { event: "missed" } }, line) });
  const twice = createTwice(now);
  const { gadgets } = wiring;
  const menu = () => menuOf({ ...wiring.menu, order: order.now, guest: wiring.guest });
  const allowed = () => menuOf({ ...wiring.menu, order: () => usualOrder, guest: wiring.guest });
  const asking = () => (wiring.guest() || wiring.locked() ? null : (wiring.asks?.view() ?? null));

  const keepPage = (at: number) => {
    const open = wiring.desk.view(at).page;
    if (open !== null && open.ageMs < shownMsOf(open)) wiring.desk.keepPage?.(open.id, at, at + pageShownMs);
  };
  const step = (what: StepDo, gadget: Gadget, button: string, more: { by?: Parameters<Controls["press"]>[0]["by"]; ago?: number } = {}): Promise<RunDone> | null => {
    const at = now();
    if (controls.lead(at) === null) return null;
    const madeAt = at - (more.ago ?? 0);
    const asks = wiring.asks;
    if (asks !== undefined && button !== touchButton && asking() !== null && (what === "choose" || what === "back")) {
      if (asks.showing() || (what === "choose" && !yesKinds.includes(gadget.kind))) return asks.answer(what === "choose", { gadget, madeAt });
      if (what === "choose") {
        controls.press({ do: "used", from: null, at, ...(more.by === undefined ? {} : { by: more.by }) });
        return Promise.resolve({ ok: false, why: "nothing there", said: askWords.again });
      }
    }
    keepPage(at);
    controls.press({ do: what, from: { gadget: { id: gadget.id, kind: gadget.kind, name: gadget.name }, button }, at: madeAt, ...(more.by === undefined ? {} : { by: more.by }) });
    return Promise.resolve({ ok: true, said: stepSaid[what] });
  };
  const told = (name: string | undefined, away: boolean, by?: By) => {
    const at = now();
    if (controls.lead(at) === null) return;
    keepPage(at);
    controls.press({ do: "used", from: null, at, ...(name === undefined ? {} : { name }), ...(by === undefined ? {} : { by }), ...(away ? { away: true as const } : {}) });
  };
  const runnerOf = (group: Parameters<GadgetsSetUp["runnerOf"]>[0]): ReturnType<GadgetsSetUp["runnerOf"]> => {
    const run = gadgets.runnerOf(group);
    return (ask) => {
      gadgets.presses.moved(ask.move.id);
      return run(ask);
    };
  };
  const buttonsOf = (ask: RunAsk) => byOf(ask.gadget.kind, gadgets.presses.buttonsOf(ask.gadget, ask.pad ?? null));

  const stepOf = (id: string): StepDo | undefined => screenDos[id] ?? (controls.places(now()) ? placeDos[id] : undefined);
  const stepFor = (what: StepDo, ask: RunAsk, by?: By): Promise<RunDone> | RunDone | null => {
    if (controls.lead(now()) === null && controls.seenLately(now(), screenAwayMs)) return { ok: false, why: "nothing there", said: noScreen.error };
    if (what === "more" && gadgets.wallNow()?.at().more === false && controls.drawer(now()) === null) return null;
    return step(what, ask.gadget, ask.button, { ...(by === undefined ? {} : { by }), ago: ask.ago });
  };

  gadgets.onScreen({
    first(ask) {
      const what = stepOf(ask.move.id);
      if (what === undefined && (ask.how === "press" || ask.how === "hold") && toldKinds.includes(ask.gadget.kind) && twice.already("service", ask.move.id)) return Promise.resolve({ ok: true, said: "" });
      if (what === undefined || ask.how === "let-go" || ask.how === "lost") return null;
      return stepFor(what, ask, toldKinds.includes(ask.gadget.kind) ? buttonsOf(ask) : undefined);
    },
    after(ask, done) {
      if (!done.ok || !toldKinds.includes(ask.gadget.kind) || notTold.includes(ask.move.id) || ask.how === "let-go" || ask.how === "lost") return;
      told(tabMoves.includes(ask.move.id) ? done.said.split(":")[0] : ask.move.name, ask.move.group === "wall");
    },
  });
  gadgets.presses.padFirst(() => asking() !== null);
  gadgets.menuUp(() => controls.drawer(now()) !== null || wiring.tvUp());

  const buttonsFor = (name: string | null): Record<string, ButtonSet> => {
    const pads = gadgets.gadgets.list().filter((one) => one.kind === "pad");
    const all = pads.flatMap((gadget) => (gadgets.presses.padsOf(gadget)?.pads ?? []));
    const own = name === null ? undefined : all.find((pad) => pad.name === name || (pad.name !== null && name.startsWith(`${pad.name} (`)));
    return own?.buttons ?? (all.length === 1 ? all[0].buttons : pads.length > 0 ? gadgets.presses.buttonsOf(pads[0]) : { ...kindDefaults.pad.buttons });
  };

  app.addHook("onReady", async () => {
    await Promise.all([order.load(), missed.load()]);
  });
  app.register(controlsRoutes, { prefix: wiring.prefix, on: wiring.on, controls, wall: gadgets.wallNow, runner: runnerOf, menu, allowed, order, missed, pageThere: wiring.pageThere, favourites: wiring.favourites, aside: wiring.aside, says: wiring.says, step: (what, gadget, button) => step(what, gadget, button, { by: { kind: "touch", buttons: {} } }), moved: (name) => told(name, true), origins: wiring.origins, guest: wiring.guest, locked: wiring.locked, now });

  app.register(padHereRoutes, {
    prefix: wiring.prefix,
    on: wiring.on,
    gadget: phoneGadget,
    twice,
    runner: runnerOf,
    buttonsFor,
    answer: (id, yes, press) => (asking()?.id === id ? (wiring.asks as PadAsks).answer(yes, press) : null),
    moved: told,
    locked: wiring.locked,
    now,
    offWords: controlsWallOff,
    callerWords: controlsPhoneOnly,
    lockedWords: controlsLocked,
  });

  return {
    controls,
    order,
    missed,
    menu,
    step: (what, gadget, by) => step(what, gadget, touchButton, { by }),
    told,
    first(ask, by) {
      const what = stepOf(ask.move.id);
      return what === undefined ? null : stepFor(what, { ...ask, button: touchButton }, by);
    },
    over: () => controls.lead(now()) !== null && (controls.drawer(now()) !== null || asking() !== null),
    wall: {
      polled(screen, at) {
        if (screen.says.ask !== null && controls.lead(at) === screen.id) wiring.asks?.shown(screen.says.ask, at);
        const left = controls.polled(screen.id, screen.says, at);
        wiring.polled?.();
        if (screen.says.usedMs !== null && screen.says.usedMs < usedNowMs && controls.lead(at) === screen.id) keepPage(at);
        return left;
      },
      view: (id, at) => controls.view(id, at, asking()),
    },
    async drawn() {
      const open = controls.drawer(now());
      if (open === null || open.drawer !== "menu") return null;
      return { at: open.on, groups: (await menu()).sections.map((section) => ({ name: section.title, entries: section.items.map((item) => ({ id: item.id, title: item.title })) })) };
    },
  };
}
export { phoneGadget };
